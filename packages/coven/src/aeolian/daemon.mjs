import fs from 'node:fs';
import path from 'node:path';
import { claimItems, githubIo, updateClaims } from '../claim.mjs';
import { tempoLabel } from '../catalogue.mjs';
import { covenPath, git, nowIso, parseArgs, readJson, trackedFilesUnder, tryGit, writeJson } from '../common.mjs';
import { maxRisk, riskRank, sensitiveRiskOf } from '../risk.mjs';
import { createRunner, parseAgentOverride } from './agents/index.mjs';
import { aeolianAdapterOf, aeolianConfigOf } from './config.mjs';
import {
    evaluatorPrompt, fixPrompt, judgeEvaluation, manualCriteria, relatedIssueNumbers, renderAeolianContract, reviewerPrompt, screenPrompt,
    unsafeFiles, validateBuild, validateReview, validateScreen, validateWork, workerPrompt,
} from './implement.mjs';
import { ACTIVE_PHASES, closeIntended, decide, reduce } from './machine.mjs';
import { MOVEMENTS, parseMarker, redactLocalPaths, renderNote, renderReply, renderUpdate, sanitizeReply } from './reply.mjs';
import { ciStateOf, createTracker, labeledAfter, triggerOf } from './tracker.mjs';
import { createWorkbench } from './workbench.mjs';
// packages/coven/src/aeolian/daemon.mjs
// Aeolian 的常駐程序（coven aeolian run）：每隔 pollSeconds 拉一次帶觸發標籤的 issue（aeolian: go）和 PR（aeolian: review），
// 逐條按 machine.mjs 的 decide 執行動作、reduce 記結果，直到這一條停在 idle。排程是確定性的程式碼：
// 代理（worker、reviewer 兩個角色）只返回 JSON；寫 GitHub 只在這裡經 tracker 做，
// 提交、推送只在這裡經 workbench 做。賬本在 .coven/aeolian/state.json（幹跑是 state.dry.json，互不影響），動作日誌在 log.jsonl。

export const usage = () => [
    'coven aeolian run [--once] [--dry-run] [--item issue:<号>|pr:<号>] [--agent <代理> | --agent <角色>=<代理>,…] [--poll <秒>]',
    '    常驻：每隔 aeolian.pollSeconds 拉一次带 aeolian 触发标签的条目并处理；--once 只跑一遍；',
    '    --dry-run 照常读 GitHub、照常调用代理，但不写 GitHub（评论、标签、关闭只打日志；实现走到推送前为止）',
    'coven aeolian status [--dry-run]           本机账本里每个条目的阶段',
    'coven aeolian labels                       在仓库里建出配置里的 aeolian 标签（已有的不动）',
].join('\n');

const STATE_VERSION = 1;
const MAX_STEPS_PER_ITEM = 20;
/** 調代理的動作：跑完要重新看一眼 GitHub，觸發變了就作廢結論。 */
const AGENT_ACTIONS = new Set(['intake', 'screen', 'review', 'build', 'verify']);
/** 不碰 GitHub、不調代理的動作：做完不用重新拉事實。 */
const PURE_ACTIONS = new Set(['start', 'stop', 'finish', 'hold', 'cifail', 'rescreen', 'claim', 'reintake']);
/** 執行時出錯按失敗算（消耗重試次數）的動作；別的（認領、開始）出錯下一輪再來。 */
const FAILABLE_ACTIONS = new Set(['reply', 'close', 'plan', 'screen', 'review', 'build', 'verify', 'publish', 'merge']);
/** 要 PR 事實（頭、CI、風險）的階段。 */
const PR_PHASES = new Set(['review', 'build', 'verify', 'publish', 'ci']);
const STATUS_KEYS = ['working', 'waiting', 'blocked', 'done'];

/** 終端日誌裡的一句：第一段非空的行，去掉 Markdown 的強調和程式碼記號，超長截斷。 */
export function brief(text, max = 160) {
    const line = String(text ?? '').split(/\r?\n/).map(entry => entry.trim()).find(entry => entry && !/^[-*#>]+$/.test(entry)) ?? '';
    const plain = line.replace(/\*\*|`/g, '');
    return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

/** 到秒的 ISO 時間（和 GitHub 的 createdAt 同一格式，可以按字典序比）。 */
const nowSecond = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

/** 停下時公開說明的預設話：不帶出錯的原文（原文在本機 log.jsonl）。 */
function publicReasonOf(code) {
    if (code === 'D813') return '这一条的用量到了上限。';
    if (code === 'D851') return '代理的输出不合格式，重试用完了。细节在维护者本机的日志里。';
    if (code === 'D854') return '干跑到此为止：不推送、不开 PR。';
    if (code === 'D855') return 'Aeolian 的分支上有别人推的提交，不覆盖。要重来，先删掉这个分支再重新加标签。';
    return '处理出错，重试用完了。细节在维护者本机的日志里。';
}

const stateFileOf = (root, dryRun) => covenPath(root, 'aeolian', dryRun ? 'state.dry.json' : 'state.json');

export function loadAeolianState(root, dryRun) {
    const state = readJson(stateFileOf(root, dryRun), null) ?? { version: STATE_VERSION, items: {}, claims: null };
    if (state.version !== STATE_VERSION) throw new Error(`${stateFileOf(root, dryRun)} 的格式版本是 ${state.version}，这一版只认 ${STATE_VERSION}`);
    return state;
}

/** 階段對應的狀態標籤（null 表示不掛狀態標籤）。new 還沒認領到，不掛 working：認領可能輸給別的維護者。 */
export function statusLabelOf(phase) {
    if (['intake', 'reply', 'close', 'plan', 'screen', 'review', 'build', 'verify', 'publish', 'ci'].includes(phase)) return 'working';
    if (phase === 'waiting') return 'waiting';
    if (phase === 'blocked') return 'blocked';
    if (phase === 'done') return 'done';
    return null;
}

/**
 * 一個 Aeolian 例項：給定宿主、GitHub、代理呼叫器，跑一遍（pass）或處理一個條目。守護程序和測試共用。
 * @param {{ host: any, tracker: ReturnType<typeof createTracker>, runRole: Function, state: any, save: () => void,
 *   log?: (line: string) => void, workspace?: () => string, claimIo?: any, workbench?: any, shouldStop?: () => boolean }} deps workspace、claimIo、workbench 只給測試替換；
 *   shouldStop 為真時做完手上這一步就不再往下走
 */
export function createAeolian({ host, tracker, runRole, state, save, log = () => {}, workspace, claimIo: injectedClaimIo, workbench, shouldStop = () => false }) {
    const { config } = host;
    const aeolian = aeolianConfigOf(config);
    const hooks = aeolianAdapterOf(host.adapter, config);
    const labels = Object.fromEntries(Object.entries(aeolian.labels).map(([key, def]) => [key, def.name]));
    const limits = {
        maxAttempts: aeolian.maxAttempts, maxIntakeRounds: aeolian.maxIntakeRounds, answerCloseConfidence: aeolian.answerCloseConfidence, implement: Boolean(aeolian.implement),
        maxBuildRounds: aeolian.maxBuildRounds, autoMergeMaxRisk: aeolian.autoMergeMaxRisk,
    };
    const baseBranch = config.baseBranch ?? 'main';
    const bench = workbench ?? createWorkbench({ host, aeolian, log });
    const tag = item => (item.kind === 'pr' ? `PR #${item.number}` : `#${item.number}`);
    // 發到 GitHub 上的模型文字、檢查輸出：清洗，再去掉本機路徑
    const clean = (text, maxChars, allowedRefs = []) => sanitizeReply(redactLocalPaths(text), { linkPrefixes: aeolian.linkPrefixes, scrub: hooks.scrub, maxChars, allowedRefs });
    /** 一行的標題、提交資訊：清洗後只留第一行；別的 issue 的編號去掉連結效果（合進預設分支時 closes #12 會關掉它）。 */
    const oneLine = (text, allowedRefs) => clean(String(text ?? '').split('\n')[0], 100, allowedRefs).split('\n')[0].trim();
    const ownRefs = item => (item.kind === 'issue' ? [item.number] : []);
    const subjectOf = item => {
        const title = issueCache.get(item.number)?.title;
        return `${item.kind === 'pr' ? 'PR' : 'issue'} #${item.number}${title ? `（${String(title).slice(0, 80)}）` : ''}`;
    };
    const unsafePaths = [...aeolian.unsafePaths, ...aeolian.extraUnsafePaths];
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const filesUnder = entry => {
        try {
            return trackedFilesUnder(host.root, entry);
        } catch {
            return [];
        }
    };
    const owner = tracker.me();
    state.claims ??= { owner, scope: 'aeolian', run: null, trackingIssue: null, items: {}, github: [], dryComments: [] };
    state.claims.owner = owner;
    const claimConfig = { ...config, leaseHours: config.leaseHours };
    const claimIo = injectedClaimIo ?? githubIo(state.claims, claimConfig, { dryRun: tracker.dryRun, readRemote: true, persist: save });
    const closesThisPass = { count: 0 };
    const issueCache = new Map();
    let candidatesCache = null;
    // 每次拉取都會看到的情況（PR 打了 issue 的標籤、標籤不是維護者加的）只提醒一次
    const warned = new Set();
    const warnOnce = (key, line) => {
        if (warned.has(key)) return;
        warned.add(key);
        log(line);
    };

    const record = (item, event) => {
        const line = { at: nowIso(), key: item?.key, phase: item?.phase, ...event };
        try {
            fs.mkdirSync(covenPath(host.root, 'aeolian'), { recursive: true });
            fs.appendFileSync(covenPath(host.root, 'aeolian', tracker.dryRun ? 'log.dry.jsonl' : 'log.jsonl'), `${JSON.stringify(line)}\n`);
        } catch (error) {
            log(`写不了动作日志：${error?.message ?? error}`);
        }
    };

    /** 現在 GitHub 上的事實。issue 看 aeolian: go，PR 看 aeolian: review；PR 本身也是 issue（標籤、時間線、開關都走 issues 介面）。 */
    function factsOf(kind, number, listed) {
        const issue = listed ?? tracker.issue(number);
        issueCache.set(number, issue);
        const timeline = tracker.timeline(number);
        const trigger = triggerOf(timeline, kind === 'pr' ? labels.review : labels.go, issue.labels);
        const byMaintainer = trigger ? trigger.by === owner || tracker.isMaintainer(trigger.by) : false;
        return { issue, timeline, facts: { trigger: trigger ? { ...trigger, byMaintainer } : null, open: issue.state === 'open', lastAuthorAt: null, pr: null } };
    }

    /** PR 的事實：頭、CI、按改到的路徑算的風險。 */
    function prFactsOf(number) {
        const pull = tracker.pull(number);
        const files = tracker.pullFiles(number);
        const { ci, failing, needsApproval } = ciStateOf(tracker.checks(pull.head), aeolian.ignoreChecks, aeolian.requiredChecks);
        if (needsApproval) warnOnce(`approve:${number}:${pull.head}`, `PR #${number} 的工作流要维护者批准才会跑（fork 来的 PR），CI 先等着`);
        return {
            state: pull.merged ? 'merged' : pull.state === 'closed' ? 'closed' : 'open',
            head: pull.head, ci, failing, risk: sensitiveRiskOf(files, config.risk ?? {}).risk ?? 'R0',
        };
    }

    /** 條目在要看 PR 的階段時補上 PR 的事實。 */
    function withPr(facts, item) {
        if (item?.pr && PR_PHASES.has(item.phase) && facts.trigger && item.trigger.at === facts.trigger.at && facts.open) facts.pr = prFactsOf(item.pr);
        return facts;
    }

    /** Aeolian、認領、機器人發的評論（作者是維護者本人時，Aeolian 的回覆也是“作者”發的，不能算）。 */
    const isMachineComment = comment => comment.authorType === 'Bot' || comment.author.endsWith('[bot]')
        || /^coven:/i.test(comment.body.trimStart()) || parseMarker(comment.body) !== null;

    function lastAuthorCommentAt(issue) {
        const comments = tracker.comments(issue.number).filter(comment => comment.author === issue.author && !isMachineComment(comment));
        return comments.at(-1)?.createdAt ?? null;
    }

    /** 這一次觸發裡 Aeolian 已經發過的評論（標記裡的 trigger 對得上）。 */
    const markersOf = (comments, trigger) => comments
        .map(comment => ({ comment, marker: parseMarker(comment.body) }))
        .filter(entry => entry.marker && entry.marker.trigger === trigger.at);

    // ---- 認領 ----

    function claim(item) {
        state.claims.items[item.key] = { action: item.kind === 'pr' ? 'review' : 'issue' };
        const { won, skipped } = claimItems({ keys: [item.key], state: state.claims, config: claimConfig, io: claimIo });
        return { won: won.includes(item.key), reason: skipped[0]?.reason ?? null };
    }

    function setClaim(item, change) {
        const mine = state.claims.items[item.key];
        if (!mine?.commentId || !['claimed', 'working', 'blocked'].includes(mine.claim?.state)) return;
        const { lost } = updateClaims({ keys: [item.key], state: state.claims, config: claimConfig, io: claimIo, change });
        if (lost.length > 0) log(`${tag(item)} 的认领已经不归这里：${lost[0].holder ? `@${lost[0].holder.owner} 持有` : '没有有效认领'}`);
    }

    // ---- 動作 ----

    function ensureWorkspace() {
        if (workspace) return workspace();
        const dir = path.resolve(host.root, aeolian.workspace, 'main');
        const base = config.baseBranch ?? 'main';
        const fetched = tryGit(host.root, ['fetch', 'origin', base]);
        if (!fetched.ok) log(`git fetch 失败，用本地已有的 origin/${base}：${fetched.output.slice(0, 200)}`);
        if (!fs.existsSync(dir)) git(host.root, ['worktree', 'add', '--detach', dir, `origin/${base}`]);
        else {
            git(dir, ['checkout', '--detach', '--force', `origin/${base}`]);
            git(dir, ['clean', '-fd']);
        }
        return dir;
    }

    /**
     * worker 第一輪：一次做完判斷、契約、實現。實現開啟時在 issue 的 worktree（裝好依賴）裡做，判成 actionable、要實現的，
     * 編排器按它給的提交資訊提交；別的結論改過的檔案不要（下次開工重置）。實現關著時在乾淨的檢出裡只判斷、寫契約。
     */
    async function intake(item) {
        const over = overBudget(item);
        if (over) return over;
        // 輪數到了就不再調代理（reduce 看到 intakeRounds 到頂會停在 waiting）
        if (item.intakeRounds >= limits.maxIntakeRounds) return { ok: true, verdict: null, tokens: 0 };
        const issue = issueCache.get(item.number) ?? tracker.issue(item.number);
        const comments = tracker.comments(item.number);
        // 給代理看的是人寫的討論：機器人的評論（分類機器人的結論另由 triageFacts 摘出來）、認領評論、Aeolian 自己的評論不放進去
        const discussion = comments.filter(comment => !isMachineComment(comment) && !comment.body.includes('<!-- aeolian:v1'));
        const authorSeenAt = discussion.filter(comment => comment.author === issue.author).at(-1)?.createdAt ?? null;
        candidatesCache ??= tracker.recentOpenIssues();
        const implementing = limits.implement;
        const prepared = implementing ? bench.prepareIssue(item, { fresh: true }) : { dir: ensureWorkspace(), start: null };
        const prompt = workerPrompt({
            issue, comments: discussion, candidates: candidatesCache, triage: hooks.triageFacts(comments),
            related: relatedOf(item.number, [issue.body, ...discussion.map(comment => comment.body)]),
            workspace: prepared.dir, branch: implementing ? bench.branchOf(item) : `origin/${baseBranch}`, baseBranch, implement: implementing,
            maxRounds: limits.maxBuildRounds, project: hooks.prompts.worker({ config, issue }), prepare: hooks.prepare,
        });
        const candidates = candidatesCache.map(entry => entry.number);
        const called = await callAgent(item, 'worker', prompt, prepared.dir,
            json => validateWork(json, { number: item.number, candidates, checks: host.adapter.checks, riskRules: config.risk ?? {}, filesUnder, implement: implementing }),
            { stage: 'intake' });
        if (!called.ok) return called;
        const { value, tokens } = called;
        const { verdict, contract, risk, build } = value;
        const manual = contract ? manualCriteria(contract, host.adapter.checks).map(criterion => criterion.id) : [];
        log(`#${item.number} worker → ${verdict.verdict}（${verdict.confidence}）${contract ? ` · ${contract.title}（${risk}）` : ''}${manual.length > 0 ? `，${manual.join('、')} 要维护者实测` : ''}${verdict.injection ? ' · 疑似注入 D805' : ''}：${brief(verdict.summary)}`);
        if (!build || verdict.injection) return { ok: true, verdict, contract, risk, manual, tokens, authorSeenAt };
        let head;
        try {
            head = bench.commit(prepared.dir, oneLine(build.commitMessage, ownRefs(item)) || oneLine(contract.prTitle, ownRefs(item)), prepared.start);
        } catch (error) {
            return { ok: false, code: 'D851', error: `判了 actionable 但没有可提交的改动：${String(error?.message ?? error).slice(0, 300)}`, tokens };
        }
        record(item, { action: 'build', round: 1, head, notDone: build.notDone });
        log(`${tag(item)} 第 1 轮实现 → ${head.slice(0, 7)}${build.notDone.length > 0 ? `，没做完 ${build.notDone.length} 项` : ''}`);
        for (const entry of build.notDone.slice(0, 5)) log(`  没做完：${brief(entry)}`);
        return { ok: true, verdict, contract, risk, manual, head, report: { summary: build.summary, notDone: build.notDone }, tokens, authorSeenAt };
    }

    function reply(item, timeline) {
        const verdict = item.verdict;
        // 冪等：這一次觸發、這一輪的回覆已經發出去了（上次發完沒來得及記賬就崩了、gh 超時但其實發成功了），不再發
        const sent = markersOf(tracker.comments(item.number), item.trigger)
            .find(entry => entry.marker.kind === 'reply' && entry.marker.round === item.intakeRounds && entry.comment.author === owner);
        if (sent) {
            record(item, { action: 'reply', alreadySent: sent.comment.id });
            return { ok: true, at: sent.comment.createdAt };
        }
        const allowedRefs = verdict.duplicateOf ? [verdict.duplicateOf] : [];
        const body = sanitizeReply(verdict.reply, { linkPrefixes: aeolian.linkPrefixes, allowedRefs, scrub: hooks.scrub });
        if (!body) return { ok: false, error: '清洗后回复是空的' };
        // 回覆裡說“會先關閉”之前先問護欄：護欄不放行（作者是維護者、有指派人、重開過……）就不這麼說
        const closing = closeIntended(verdict, limits) && guardOf(item, timeline).allowed;
        const footer = verdict.verdict === 'duplicate' ? `和 #${verdict.duplicateOf} 是同一个问题，后续请在那边跟进。` : null;
        const created = tracker.comment(item.number, renderReply({ body, owner, verdict: verdict.verdict, trigger: item.trigger, round: item.intakeRounds, closing, footer }));
        record(item, { action: 'reply', verdict: verdict.verdict, closing });
        // 標籤是附帶的：失敗了只記一筆，不能讓回覆按失敗重試（那會再發一遍）
        try {
            const issue = issueCache.get(item.number) ?? tracker.issue(item.number);
            if (verdict.verdict === 'needs-info') tracker.addLabels(item.number, aeolian.needsInfoLabels);
            else for (const label of aeolian.needsInfoLabels.filter(name => issue.labels.includes(name))) tracker.removeLabel(item.number, label);
        } catch (error) {
            log(`#${item.number} 回复后改标签失败：${error?.message ?? error}`);
        }
        return { ok: true, at: created?.createdAt ?? nowSecond() };
    }

    function guardOf(item, timeline) {
        const issue = issueCache.get(item.number) ?? tracker.issue(item.number);
        return hooks.canClose({ issue, verdict: item.verdict, timeline, closesSoFar: closesThisPass.count, requestedBy: item.trigger.by });
    }

    function close(item, timeline) {
        const guard = guardOf(item, timeline);
        if (!guard.allowed) {
            record(item, { action: 'close', allowed: false, blockedBy: guard.blockedBy });
            return { closed: false, blockedBy: guard.blockedBy };
        }
        tracker.addLabels(item.number, aeolian.closeLabels[item.verdict.verdict] ?? []);
        tracker.close(item.number, 'not_planned');
        closesThisPass.count++;
        record(item, { action: 'close', allowed: true });
        return { closed: true };
    }

    // ---- 實現、評審 ----

    function overBudget(item) {
        const budget = config.budget?.perTaskTokens;
        return budget && item.tokens >= budget ? { ok: false, fatal: true, code: 'D813', error: `用量 ${item.tokens} 已经到了每条 ${budget} 的上限` } : null;
    }

    /** 人寫的討論：機器人、認領、Aeolian 自己的評論不放進去。 */
    const discussionOf = number => tracker.comments(number).filter(comment => !isMachineComment(comment) && !comment.body.includes('<!-- aeolian:v1'));

    /** 調一個角色，按 validate 核對輸出。不合格（D851）、調用出錯（D810）都返回 ok: false，用量照記。 */
    /**
     * @param {'worker'|'reviewer'} role
     * @param {{ stage?: string, access?: string|null }} [call] stage：這次在做什麼（intake、fix、screen、review、evaluate），記賬和日誌用；
     *   access：這次要求的訪問級別（screen 固定只讀）
     */
    async function callAgent(item, role, prompt, cwd, validate, { stage = role, access = null } = {}) {
        let result;
        try {
            result = await runRole({ role, stage, access, subject: subjectOf(item), prompt, cwd });
        } catch (error) {
            if (shouldStop()) throw error;
            return { ok: false, code: /D851/.test(String(error?.message)) ? 'D851' : 'D810', error: String(error?.message ?? error).slice(0, 500), tokens: error?.usage?.tokens ?? 0 };
        }
        const tokens = result.usage.tokens;
        try {
            const value = validate(result.json);
            record(item, { action: stage, role, agent: result.agent, model: result.model, tokens, approx: result.usage.approx, denied: result.denied });
            return { ok: true, value, tokens };
        } catch (error) {
            return { ok: false, code: 'D851', error: String(error?.message ?? error).slice(0, 500), tokens };
        }
    }

    /** 這一次觸發裡自己發過的某種通知（冪等：gh 超時但其實發成功了、發完沒來得及記賬就崩了）。 */
    const alreadyPosted = (number, trigger, match) => markersOf(tracker.comments(number), trigger).some(entry => entry.comment.author === owner && match(entry.marker));

    function postUpdate(number, item, update) {
        if (alreadyPosted(number, item.trigger, marker => marker.kind === update.kind && (marker.round ?? null) === (update.round ?? null) && (marker.ref ?? null) === (update.ref ?? null))) return;
        tracker.comment(number, renderUpdate({ ...update, trigger: item.trigger }));
    }

    /** 提到的別的 issue（worker 第一輪自己核對）：讀不到的跳過，PR 也跳過。 */
    function relatedOf(number, texts) {
        const related = [];
        for (const other of relatedIssueNumbers(texts, number)) {
            try {
                const entry = issueCache.get(other) ?? tracker.issue(other);
                if (!entry.isPullRequest) related.push(entry);
            } catch (error) {
                log(`#${number} 读不到提到的 #${other}：${brief(error?.message ?? error)}`);
            }
        }
        return related;
    }

    const pullSummary = pull => ({ number: pull.number, author: pull.author, title: pull.title, body: pull.body });

    async function screen(item) {
        const over = overBudget(item);
        if (over) return over;
        const pull = tracker.pull(item.number);
        // 維護者自己的 PR 不用先讀：程式碼本來就是他們會在本機跑的。但分支得也在維護者手裡：
        // 維護者從貢獻者的 fork 開的 PR，貢獻者照樣能往上推
        const isMaintainerLogin = login => login === owner || tracker.isMaintainer(login);
        const branchOwner = pull.crossRepo ? String(pull.headRepo ?? '').split('/')[0] : null;
        if (isMaintainerLogin(pull.author) && (!pull.crossRepo || (branchOwner && isMaintainerLogin(branchOwner)))) {
            record(item, { action: 'screen', trusted: pull.author });
            return { ok: true, safe: true, head: pull.head, risk: sensitiveRiskOf(tracker.pullFiles(item.number), config.risk ?? {}).risk ?? 'R0', tokens: 0 };
        }
        // 只檢出、不裝依賴（單獨的目錄，從來不裝）：screen 之前不執行這個 PR 的任何東西。
        // 攔截看的是檢出的這個提交本身改了什麼，不是另一次 API 讀到的檔案列表（兩次之間作者可能又推了）
        const prepared = bench.preparePr(item, pull, { sha: pull.head, install: false, fresh: true });
        const head = bench.head(prepared.dir);
        const files = bench.changedFiles(prepared.dir, prepared.base);
        const pathRisk = sensitiveRiskOf(files, config.risk ?? {}).risk ?? 'R0';
        const risky = unsafeFiles(files, unsafePaths);
        if (risky.length > 0) {
            record(item, { action: 'screen', unsafeFiles: risky });
            return { ok: true, safe: false, head, reason: `改了装依赖、构建、检查时会自动执行的文件：${risky.slice(0, 5).map(file => `\`${file}\``).join('、')}`, tokens: 0 };
        }
        const prompt = screenPrompt({ pr: pullSummary(pull), files, worktree: prepared.dir, base: prepared.base, head, project: hooks.prompts.reviewer({ config, pull }), prepare: hooks.prepare });
        const called = await callAgent(item, 'reviewer', prompt, prepared.dir, validateScreen, { stage: 'screen', access: 'read-only' });
        if (!called.ok) return called;
        const { value, tokens } = called;
        log(`${tag(item)} screen → ${value.safe ? '可以在本机跑' : `不在本机跑：${value.reason}`}`);
        return { ok: true, safe: value.safe, reason: value.reason, head, risk: maxRisk(value.risk, pathRisk), tokens };
    }

    async function review(item) {
        const over = overBudget(item);
        if (over) return over;
        const pull = tracker.pull(item.number);
        const files = tracker.pullFiles(item.number);
        const prepared = bench.preparePr(item, pull, { sha: item.head, install: true, fresh: true });
        const prompt = reviewerPrompt({
            pr: pullSummary(pull), comments: discussionOf(item.number), files, worktree: prepared.dir, base: prepared.base, head: item.head,
            project: hooks.prompts.reviewer({ config, pull }), prepare: hooks.prepare,
        });
        const called = await callAgent(item, 'reviewer', prompt, prepared.dir, json => validateReview(json, { number: item.number, checks: host.adapter.checks, topLevel: bench.topLevel(prepared.dir) }), { stage: 'review' });
        bench.resetTo(prepared.dir, item.head);
        if (!called.ok) return called;
        const { value, tokens } = called;
        const risk = maxRisk(item.risk ?? 'R0', value.risk);
        const canPush = !pull.crossRepo || pull.canModify;
        log(`${tag(item)} reviewer → ${value.approve ? '通过' : `要改 ${value.issues.length} 处`}${value.injection ? ' · 疑似注入 D805' : ''}`);
        // 評審意見等重新核對過觸發和 PR 的頭才發（afterCheck）：代理在跑的時候標籤被撤、作者又推了的，不發
        const body = clean(value.comment, 6000);
        const afterCheck = value.injection ? null : () => postUpdate(item.number, item, {
            movement: MOVEMENTS.reply, kind: 'review', ref: item.head,
            headline: value.approve ? `评审通过（${tempoLabel(risk)}），等 CI` : `评审意见（${tempoLabel(risk)}）`,
            body: body || null,
            footer: value.approve ? null
                : riskRank(risk) >= riskRank('R4') ? '改到的地方风险是 R4，Aeolian 不自动修改，请作者或维护者按意见改。'
                    : canPush ? 'Aeolian 会按这些意见改好推到这个分支上。' : '这个 PR 的分支推不上去（没有允许维护者修改），请作者按意见修改。',
        });
        // 範圍是整個儲存庫：風險至少是 PR 已經改到的路徑的風險，不然 verify 的 D807 會把作者原有的改動算成超出
        const contract = { ...value.contract, risk: maxRisk(value.contract.risk, risk) };
        return { ok: true, approve: value.approve, injection: value.injection, canPush, contract, risk: value.risk, feedback: value.feedback, tokens, afterCheck };
    }

    async function build(item) {
        const over = overBudget(item);
        if (over) return over;
        // 第一輪從頭開（issue：最新的 base；PR：評審過的頭），之後的輪次接著上一輪的提交
        const fresh = item.round <= 1;
        const prepared = item.kind === 'pr'
            ? bench.preparePr(item, tracker.pull(item.number), { sha: item.head, install: true, fresh })
            : bench.prepareIssue(item, { fresh });
        const { contract } = item;
        const prompt = fixPrompt({
            item, contract, feedback: item.feedback, worktree: prepared.dir, branch: bench.branchOf(item), maxRounds: limits.maxBuildRounds,
            project: hooks.prompts.worker({ config, contract }), checks: host.adapter.checks,
        });
        const called = await callAgent(item, 'worker', prompt, prepared.dir, json => validateBuild(json, contract), { stage: 'fix' });
        if (!called.ok) return called;
        const { value, tokens } = called;
        let head;
        try {
            head = bench.commit(prepared.dir, oneLine(value.commitMessage, ownRefs(item)) || oneLine(contract.prTitle, ownRefs(item)), prepared.start);
        } catch (error) {
            return { ok: false, code: 'D810', error: String(error?.message ?? error).slice(0, 500), tokens };
        }
        record(item, { action: 'build', round: item.round, head, notDone: value.notDone });
        log(`${tag(item)} 第 ${item.round} 轮实现 → ${head.slice(0, 7)}${value.notDone.length > 0 ? `，没做完 ${value.notDone.length} 项` : ''}`);
        for (const entry of value.notDone.slice(0, 5)) log(`  没做完：${brief(entry)}`);
        return { ok: true, head, tokens, report: { summary: value.summary, notDone: value.notDone } };
    }

    /** reviewer 複核時用 Coven 的 evaluator 模板：它的 reviewChecks 換成複核實現時要看的 evaluateChecks。 */
    function evaluateFragment(contract) {
        const fragment = hooks.prompts.reviewer({ config, contract });
        return { ...fragment, reviewChecks: fragment.evaluateChecks };
    }

    async function verifyStep(item) {
        const over = overBudget(item);
        if (over) return over;
        const dir = bench.dirOf(item);
        const base = item.kind === 'pr' ? `origin/${tracker.pull(item.number).base}` : `origin/${baseBranch}`;
        const result = bench.verify(item, { dir, base, contract: item.contract });
        record(item, { action: 'verify', head: result.head, ok: result.ok, failing: result.checks.filter(check => !check.ok).map(check => check.id) });
        // 確定性的檢查沒過就不用 reviewer 複核了：直接按失敗的檢查再來一輪
        if (!result.ok) {
            const feedback = result.checks.filter(check => !check.ok).map(check => `- ${check.id}（${check.kind}）：${check.summary}`).join('\n');
            log(`${tag(item)} verify 没过：${result.checks.filter(check => !check.ok).map(check => check.id).join('、')}`);
            return { ok: true, pass: false, feedback, head: result.head, tokens: 0 };
        }
        const prompt = evaluatorPrompt({
            item, contract: item.contract, verify: result, worktree: dir, maxRounds: limits.maxBuildRounds, adapter: host.adapter,
            project: evaluateFragment(item.contract), report: item.report ?? null,
        });
        const called = await callAgent(item, 'reviewer', prompt, dir, json => judgeEvaluation(json, { contract: item.contract, verify: result, checks: host.adapter.checks, head: result.head }), { stage: 'evaluate' });
        // reviewer 可以改檔案做實驗：做完回到被評審的提交（下一輪接著它改，推送也只推它）
        bench.resetTo(dir, result.head);
        if (!called.ok) return called;
        const { value, tokens } = called;
        log(`${tag(item)} reviewer 复核 → ${value.pass ? '通过' : value.escalate ? '要维护者决定' : '没过'}`);
        if (!value.pass) for (const line of value.feedback.split('\n').filter(entry => entry.startsWith('- ')).slice(0, 6)) log(`  ${brief(line, 200)}`);
        return { ok: true, pass: value.pass, escalate: value.escalate, feedback: value.feedback, reason: value.escalate ? value.summary || null : null, head: result.head, tokens };
    }

    /**
     * Aeolian 開的 PR 的正文：關聯 issue、契約、worker 的說明（沒做完的項）、要維護者實測的項、署名。
     * 契約和說明是模型根據 issue 寫的，照樣清洗。
     */
    function pullBody(item) {
        const contract = clean(renderAeolianContract(item.contract), 20000, [item.number]);
        const report = item.report ?? null;
        const summary = report?.summary ? clean(report.summary, 6000, [item.number]) : '';
        const notDone = (report?.notDone ?? []).map(entry => clean(entry, 1000, [item.number]).replace(/\r?\n/g, ' ')).filter(Boolean);
        const manual = manualCriteria(item.contract, host.adapter.checks).map(criterion => `- [ ] ${criterion.id} ${clean(criterion.description, 2000, [item.number]).replace(/\r?\n/g, '\n  ')}`);
        return [
            `Closes #${item.number}`,
            '',
            contract,
            '',
            ...(summary ? ['### 实现说明', '', summary, ''] : []),
            ...(notDone.length > 0 ? ['### 没做完、没证实的', '', ...notDone.map(entry => `- ${entry}`), ''] : []),
            ...(manual.length > 0 ? ['### 要维护者实测', '', 'Aeolian 做不到这些实测，这个 PR 不会自动合并，测过后请维护者合并。', '', ...manual, ''] : []),
            `<sub>*by Aeolian Composer* · 维护者 ${owner} 请求处理 · 第 ${item.round} 轮通过确定性验收和独立评审</sub>`,
        ].join('\n');
    }

    /** 推完以後等 GitHub 把 PR 的頭更新過來（非同步的，通常幾秒），免得下一步把自己的提交當成別人推的。 */
    async function waitForHead(number, sha) {
        for (let tries = 0; tries < 10; tries++) {
            if (tracker.pull(number).head === sha) return;
            await sleep(3000);
        }
        log(`PR #${number} 的头 30 秒内还没变成 ${sha.slice(0, 7)}，下一轮再看`);
    }

    async function publish(item) {
        if (tracker.dryRun) return { ok: false, fatal: true, code: 'D854', error: '干跑：到这里为止，不推送、不开 PR' };
        const dir = bench.dirOf(item);
        if (item.kind === 'pr') {
            const pull = tracker.pull(item.number);
            const sha = bench.push(item, { dir, sha: item.built, pull });
            await waitForHead(item.number, sha);
            const previousHead = pull.head === sha ? null : pull.head;
            postUpdate(item.number, item, {
                movement: MOVEMENTS.fix, kind: 'fix', round: item.round, ref: sha,
                headline: `按评审意见改好了，推到 \`${sha.slice(0, 7)}\`（第 ${item.round} 轮）`,
                body: clean(item.contract?.goal ?? '', 4000) || null,
                footer: '等 CI 跑完；全绿而且风险在自动合并的范围内就合并。',
            });
            return { ok: true, pr: item.number, head: sha, previousHead };
        }
        const branch = bench.branchOf(item);
        // 跨觸發記著這個分支上次推的是什麼：遠端是別的提交（維護者推過）就不覆蓋
        state.pushed ??= {};
        let sha;
        try {
            sha = bench.push(item, { dir, sha: item.built, expected: state.pushed[branch] ?? null });
        } catch (error) {
            if (error?.code === 'D855') return { ok: false, fatal: true, code: 'D855', error: String(error.message) };
            throw error;
        }
        state.pushed[branch] = sha;
        save();
        let pull = tracker.findPull(branch);
        // 推之前 PR 的頭就是上一輪推的那個（item.head）
        const previousHead = item.head && item.head !== sha ? item.head : null;
        if (pull?.state === 'open') await waitForHead(pull.number, sha);
        else pull = tracker.createPull({ title: oneLine(item.contract.prTitle, ownRefs(item)), body: pullBody(item), head: branch, base: baseBranch, labels: config.prLabels ?? [] });
        // 每次都調：已經發過的不再發（開完 PR 沒來得及發通知就崩了的，這次補上）
        postUpdate(item.number, item, {
            movement: MOVEMENTS.pr, kind: 'pr', round: null, ref: null,
            headline: `开了 PR #${pull.number}（${tempoLabel(item.risk ?? 'R2')}）`,
            footer: (item.manual ?? []).length > 0 ? '有要维护者实测的项，不自动合并：CI 跑完后等维护者实测、合并。' : '等 CI 跑完；全绿而且风险在自动合并的范围内就合并，否则等维护者。',
        });
        return { ok: true, pr: pull.number, head: sha, previousHead };
    }

    function merge(item) {
        tracker.mergePull(item.pr, item.head, aeolian.mergeMethod);
        record(item, { action: 'merge', pr: item.pr, head: item.head });
        postUpdate(item.number, item, {
            movement: MOVEMENTS.close, kind: 'merged', round: null, ref: item.head,
            headline: `${item.kind === 'pr' ? '' : `PR #${item.pr} `}已合并（${tempoLabel(item.risk ?? 'R2')}，CI 全绿）`,
        });
        return { ok: true };
    }

    async function execute(item, action, context) {
        switch (action.type) {
            case 'start': return { kind: context.kind, number: context.number };
            case 'claim': return claim(item);
            case 'intake': return intake(item);
            case 'reply': return reply(item, context.timeline);
            case 'close': return close(item, context.timeline);
            case 'screen': return screen(item);
            case 'review': return review(item);
            case 'build': return build(item);
            case 'verify': return verifyStep(item);
            case 'publish': return publish(item);
            case 'merge': return merge(item);
            default: return {};
        }
    }

    // ---- 進了新階段之後：狀態標籤、認領、給維護者的說明 ----

    function syncStatusLabels(item, issue) {
        const wanted = statusLabelOf(item.phase);
        const current = new Set(issue.labels);
        const add = wanted && !current.has(labels[wanted]) ? [labels[wanted]] : [];
        tracker.addLabels(item.number, add);
        for (const key of STATUS_KEYS) {
            if (key !== wanted && current.has(labels[key])) tracker.removeLabel(item.number, labels[key]);
        }
        issue.labels = [...issue.labels.filter(label => !STATUS_KEYS.some(key => labels[key] === label)), ...(wanted ? [labels[wanted]] : [])];
    }

    /** 停下等維護者時說明下面附的內容（都是模型寫的，清洗過）。 */
    function waitingDetail(item, code) {
        if (code === 'D853' && item.contract) return clean(renderAeolianContract(item.contract), 6000, [item.number]);
        if (code === 'D812' && item.question) return clean(item.question, 4000);
        // 可以實現、但實現沒開啟：worker 的總結後面附上它寫的契約
        if (code === 'D812' && item.contract && item.verdict?.summary) return clean(`${item.verdict.summary}\n\n${renderAeolianContract(item.contract)}`, 8000, [item.number]);
        if (['D811', 'D856'].includes(code) && item.feedback) return clean(item.feedback, 4000);
        if (['D820', 'D854', 'D855'].includes(code)) return null;
        return item.verdict?.summary ? clean(item.verdict.summary, 4000) : null;
    }

    function enterPhase(before, item, issue) {
        if (before?.phase === item.phase && before?.trigger?.at === item.trigger.at) return;
        // 認領輸給了別的維護者：狀態標籤是對方的，不動
        if (item.phase !== 'skipped') syncStatusLabels(item, issue);
        if (item.phase === 'blocked' || item.phase === 'waiting') {
            setClaim(item, { state: 'blocked', code: item.code ?? 'D812' });
            // 公開的說明只用 note（machine 只往裡放能公開的話）和模型給維護者的總結；出錯的原文只在本機日誌
            const reason = clean(item.note ?? publicReasonOf(item.code), 300).replace(/\s*\n\s*/g, ' ');
            const code = item.code ?? 'D812';
            const summary = item.phase === 'waiting' ? waitingDetail(item, code) : null;
            // 補做同步時說明可能已經發出去了（gh 超時但其實成功）：同一次觸發、同一個程式碼的說明只發一次
            const posted = markersOf(tracker.comments(item.number), item.trigger).some(entry => entry.marker.kind === 'note' && entry.marker.code === code && entry.comment.author === owner);
            if (!posted) tracker.comment(item.number, renderNote({ owner, code, reason, summary, trigger: item.trigger, label: labels.go, phase: item.phase }));
        } else if (['done', 'stopped', 'skipped', 'author-wait'].includes(item.phase)) {
            setClaim(item, { state: 'released' });
        }
        const detail = item.note ?? item.error;
        log(`${tag(item)} ${before?.phase ?? '—'} → ${item.phase}${item.code ? `（${item.code}）` : ''}${detail ? `：${brief(detail)}` : ''}`);
        record(item, { event: 'phase', from: before?.phase ?? null, code: item.code, note: item.note, error: item.error });
    }

    /** 處理一個條目，直到它停在 idle（或者走滿步數）。kind 是 issue 或 pr。 */
    async function processItem(kind, number, listed) {
        const key = `${kind}:${number}`;
        const label = kind === 'pr' ? `PR #${number}` : `#${number}`;
        let item = state.items[key] ?? null;
        let { issue, timeline, facts } = factsOf(kind, number, listed);
        withPr(facts, item);
        const refresh = () => {
            ({ issue, timeline, facts } = factsOf(kind, number));
            withPr(facts, item);
        };
        if (item?.phase === 'author-wait') facts.lastAuthorAt = lastAuthorCommentAt(issue);
        // 上次進新階段後的同步（狀態標籤、認領、說明）沒做完：補上
        // 觸發已經換了、撤了，或者條目關了：不再補舊的那次，下面的 decide 會收尾
        if (item && item.synced === false) {
            if (facts.open && facts.trigger?.byMaintainer && facts.trigger.at === item.trigger.at) enterPhase(null, item, issue);
            state.items[key] = item = { ...item, synced: true };
            save();
        }
        if (facts.trigger && !facts.trigger.byMaintainer) {
            warnOnce(`D850:${key}:${facts.trigger.at}`, `${label} 的 ${kind === 'pr' ? labels.review : labels.go} 是 @${facts.trigger.by} 加的，不是维护者，不处理（D850）`);
        }
        for (let step = 0; step < MAX_STEPS_PER_ITEM; step++) {
            const action = decide(item, facts, limits);
            if (action.type === 'idle') return;
            // 本機沒有記錄、別的維護者的 Aeolian 已經處理過這一次觸發（掛過狀態標籤）：不重做
            if (action.type === 'start' && STATUS_KEYS.filter(statusKey => statusKey !== 'working').some(statusKey => labeledAfter(timeline, labels[statusKey], facts.trigger.at))) {
                log(`${label} 这一次触发已经有人处理过，跳过`);
                return;
            }
            // 這一次觸發裡已經有 Aeolian 的評論：別的維護者的 Aeolian 回覆過（等作者時認領已經放掉、也不掛狀態標籤），歸它；
            // 本機自己發過（換了檢出、清了 .coven/，賬本沒了），這次觸發已經處理過。都不重做，要重來維護者重新加一次觸發標籤。
            // 上面的狀態標籤認不出改名前的舊名字（時間線記的是當時的名字），這裡按標記再看一遍
            if (action.type === 'start') {
                // 只認維護者發的標記：標記誰都能貼，不然外人貼一條就能讓這次觸發被跳過
                const earlier = markersOf(tracker.comments(number), facts.trigger).find(entry => entry.comment.author === owner || tracker.isMaintainer(entry.comment.author));
                if (earlier) {
                    log(earlier.comment.author === owner
                        ? `${label} 这一次触发本机已经处理过（本地账本里没有记录），跳过；要重来请重新加 ${kind === 'pr' ? labels.review : labels.go}`
                        : `${label} 这一次触发由 @${earlier.comment.author} 的 Aeolian 在处理，跳过`);
                    return;
                }
            }
            const before = item;
            let outcome;
            try {
                outcome = await execute(item, action, { kind, number, timeline });
            } catch (error) {
                if (shouldStop() && AGENT_ACTIONS.has(action.type)) throw error;
                log(`${label} ${action.type} 出错：${error?.message ?? error}`);
                record(item, { action: action.type, error: String(error?.message ?? error).slice(0, 500) });
                // 認領、開始這類寫 GitHub 出錯的，下一輪再來；會消耗重試次數的動作按失敗算
                if (!FAILABLE_ACTIONS.has(action.type)) return;
                outcome = action.type === 'close' ? { closed: false, error: String(error?.message ?? error) } : { ok: false, error: String(error?.message ?? error) };
            }
            // 代理可能跑了很久：先重新看一眼 GitHub。維護者在這期間撤了標籤、關了條目、重新加了標籤，或者 PR 的頭被別人改了的，
            // 這次的結論作廢（用量照記），下一步由 decide 按新的事實收尾或重來，不發說明、不掛標籤
            if (AGENT_ACTIONS.has(action.type)) {
                refresh();
                if (decide(item, facts, limits).type !== action.type) {
                    state.items[key] = item = { ...item, tokens: item.tokens + (outcome?.tokens ?? 0) };
                    save();
                    record(item, { action: action.type, discarded: true, reason: '代理在跑的时候触发、开关或 PR 的头变了' });
                    continue;
                }
            }
            // 代理的結論通過了核對才做的寫操作（評審意見）
            if (outcome?.afterCheck) {
                try {
                    outcome.afterCheck();
                } catch (error) {
                    log(`${label} ${action.type} 之后发评论失败：${error?.message ?? error}`);
                }
            }
            item = reduce(item, action, outcome, facts, limits);
            state.items[key] = item = { ...item, synced: false };
            save();
            if (action.type === 'start' && before) setClaimReleased(key);
            enterPhase(action.type === 'start' ? null : before, item, issue);
            state.items[key] = item = { ...item, synced: true };
            save();
            if (shouldStop()) return;
            // 寫過 GitHub、進了要看 PR 的階段：下一步按最新的事實來
            if (!PURE_ACTIONS.has(action.type) || (PR_PHASES.has(item.phase) && !facts.pr)) refresh();
            if (item.phase === 'author-wait') facts.lastAuthorAt = lastAuthorCommentAt(issue);
        }
        log(`${label} 一轮里走了 ${MAX_STEPS_PER_ITEM} 步还没停，下一轮再看`);
    }

    /** 新的一次觸發開始前，上一次的認領要是還佔著就放掉。 */
    function setClaimReleased(key) {
        const previous = state.claims.items[key];
        if (previous?.commentId && ['claimed', 'working', 'blocked'].includes(previous.claim?.state)) {
            updateClaims({ keys: [key], state: state.claims, config: claimConfig, io: claimIo, change: { state: 'released' } });
        }
        delete state.claims.items[key];
    }

    /** 跑一遍：帶觸發標籤的 issue（和打開了評審時帶評審標籤的 PR），加上本機賬本里還在進行中的（標籤被撤、被關掉的要收尾）。 */
    async function pass({ only = null } = {}) {
        closesThisPass.count = 0;
        candidatesCache = null;
        issueCache.clear();
        const entries = new Map();
        for (const entry of tracker.listLabeled(labels.go)) {
            if (entry.isPullRequest) warnOnce(`pr-go:${entry.number}`, `#${entry.number} 是 PR：PR 用 ${labels.review}，${labels.go} 只管 issue`);
            else entries.set(`issue:${entry.number}`, entry);
        }
        for (const entry of tracker.listLabeled(labels.review)) {
            if (!entry.isPullRequest) warnOnce(`issue-review:${entry.number}`, `#${entry.number} 不是 PR：${labels.review} 只管 PR`);
            else if (!aeolian.review) warnOnce(`review:${entry.number}`, `PR #${entry.number} 带 ${labels.review}：PR 评审没打开（aeolian.review），先跳过`);
            else entries.set(`pr:${entry.number}`, entry);
        }
        for (const item of Object.values(state.items)) {
            if (ACTIVE_PHASES.has(item.phase) && !entries.has(item.key)) entries.set(item.key, null);
        }
        const keys = [...entries.keys()].filter(key => !only || only === key)
            .sort((a, b) => Number(a.split(':')[1]) - Number(b.split(':')[1]) || a.localeCompare(b));
        for (const key of keys) {
            if (shouldStop()) break;
            const [kind, number] = key.split(':');
            try {
                await processItem(kind, Number(number), entries.get(key) ?? undefined);
            } catch (error) {
                log(`${kind === 'pr' ? 'PR ' : ''}#${number} 这一轮出错，下一轮再来：${error?.message ?? error}`);
            }
        }
        // 進行中的認領續租（一小時內續過的只核對、不改評論）；等作者時認領已經放掉
        const held = Object.values(state.items).filter(item => ACTIVE_PHASES.has(item.phase) && item.phase !== 'author-wait').map(item => item.key);
        if (held.length > 0) {
            const { lost } = updateClaims({ keys: held.filter(key => state.claims.items[key]?.commentId), state: state.claims, config: claimConfig, io: claimIo });
            // 停機超過租約、被別的維護者接手了：這邊不再碰
            for (const entry of lost) {
                const item = state.items[entry.item];
                if (!item) continue;
                state.items[entry.item] = { ...item, phase: 'skipped', note: `认领已归 @${entry.holder?.owner ?? '?'}` };
                log(`${tag(item)} 的认领被接手了，这边停下`);
            }
        }
        save();
    }

    return { pass, processItem, processIssue: (number, listed) => processItem('issue', number, listed), owner, labels, aeolian };
}

/** 發訊號 0 只檢查程序在不在，不打擾它。 */
function processAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

/** 同一個檢出只許一個守護程序：兩個程序寫同一份賬本會互相覆蓋。 */
function acquireLock(root, dryRun) {
    const file = covenPath(root, 'aeolian', dryRun ? 'daemon.dry.lock' : 'daemon.lock');
    if (fs.existsSync(file)) {
        const pid = Number(fs.readFileSync(file, 'utf8'));
        if (pid !== process.pid && processAlive(pid)) throw new Error(`另一个 Aeolian（进程 ${pid}）已经在这个检出里跑着`);
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, String(process.pid));
    return () => fs.rmSync(file, { force: true });
}

const stamp = () => new Date().toTimeString().slice(0, 8);

export async function run(host, argv) {
    const { positional, options } = parseArgs(argv, ['once', 'dry-run'], ['item', 'agent', 'poll']);
    const command = positional[0] ?? 'run';
    const dryRun = Boolean(options['dry-run']) || !host.config.hd0Confirmed;
    const aeolian = aeolianConfigOf(host.config);
    const log = line => console.log(`[Aeolian ${stamp()}]${dryRun ? ' [干跑]' : ''} ${line}`);
    if (command === 'status') {
        const state = loadAeolianState(host.root, dryRun);
        const items = Object.values(state.items).sort((a, b) => a.number - b.number);
        if (items.length === 0) console.log('账本里还没有条目。');
        for (const item of items) console.log(`${item.key.padEnd(12)} ${item.phase.padEnd(12)} ${item.code ?? ''} ${item.verdict?.verdict ?? ''}${item.pr && item.kind === 'issue' ? ` PR #${item.pr}` : ''}${item.round ? ` 第 ${item.round} 轮` : ''} ${item.tokens} token${item.note ? ` · ${String(item.note).slice(0, 80)}` : ''}`);
        return;
    }
    const tracker = createTracker({ repo: host.config.repo, dryRun, log });
    if (command === 'labels') {
        tracker.ensureLabels(Object.fromEntries(Object.values(aeolian.labels).map(def => [def.name, def])));
        return;
    }
    if (command !== 'run') throw new Error(`用法：\n${usage()}`);
    const release = acquireLock(host.root, dryRun);
    const state = loadAeolianState(host.root, dryRun);
    const save = () => writeJson(stateFileOf(host.root, dryRun), state);
    const runRole = createRunner({ aeolian, overrides: parseAgentOverride(options.agent), log });
    let stopping = false;
    const instance = createAeolian({ host, tracker, runRole, state, save, log, shouldStop: () => stopping });
    process.on('SIGINT', () => {
        if (stopping) process.exit(130);
        stopping = true;
        log('收到中断：做完手上这一步就停（再按一次立刻退出）');
    });
    const pollMs = (options.poll ? Number(options.poll) : aeolian.pollSeconds) * 1000;
    log(`上线：@${instance.owner}，触发标签 ${instance.labels.go}${aeolian.review ? `、${instance.labels.review}` : ''}${aeolian.implement ? '（自动实现已打开）' : ''}，每 ${Math.round(pollMs / 1000)} 秒拉一次${options.item ? `，只处理 ${options.item}` : ''}`);
    try {
        while (!stopping) {
            try {
                await instance.pass({ only: options.item ?? null });
            } catch (error) {
                log(`这一轮出错：${error?.message ?? error}`);
            }
            if (options.once) break;
            const until = Date.now() + pollMs;
            while (!stopping && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 1000));
        }
    } finally {
        release();
        log('下线');
    }
}
