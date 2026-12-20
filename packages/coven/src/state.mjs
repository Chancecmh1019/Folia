import fs from 'node:fs';
import path from 'node:path';
import { BRANCH_PREFIX, TAG_PREFIX, catalogueTagOf, integrationBranchOf, nextRunNumber, runIdOf, runLabel, scopeLabel, taskBranchOf, taskLabel, tempoLabel } from './catalogue.mjs';
import { githubIo, keysOfTask, updateClaims } from './claim.mjs';
import { BLOCKED_CODE } from './codes.mjs';
import { STATE_FILE, covenPath, gh, ghApiLines, git, hasState, isDryRun, loadState, localDate, nowIso, parseArgs, prLabel, readJson, requireCurrentFormat, saveState, tryGit, writeJson, writeText } from './common.mjs';
import { contractFile, isApprovedCurrent } from './contract.mjs';
import { DECISIONS, applyDecision, closeOpenEscalations, decisionProblems, openEscalations, openItemsOf, resolutionLabel, waitingItems } from './escalations.mjs';
import { configLabel } from './host.mjs';
import { riskRank } from './risk.mjs';
// packages/coven/src/state.mjs
// 監控 session 的賬本 .coven/state.json：範圍、認領、任務（planner 分的組）和它們的階段、升級和維護者的決定、人類介入、
// 每一筆用量、所有 GitHub 寫操作。監控 session 中途被關掉，新開的 session 讀它和認領評論對賬，接著往下走。
// 用法見 usage（coven state --help）。

export const usage = () => [
    'coven state init --scope <范围名> [--live] [--owner <账号>] [--base origin/main]',
    '    取下一个作品号（真跑 Op. n，干跑 WoO n），从 base 切出集成分支 coven/op<n>，真跑时推上去占号',
    'coven state show',
    '    这次运行到哪了；没有运行时会说从哪一步开始',
    'coven state phase <任务> <阶段> [--code Dxxx] [--note …] [--session …] [--worktree …] [--branch …] [--unblock-by <账号>]',
    `    任务换阶段（${PHASES.join('、')}）；blocked 要带 --code，从 blocked 回去干活要 --unblock-by`,
    'coven state cost [<任务>] --tokens <数> [--role <角色>] [--approx]',
    '    记一笔用量。不属于任务的（planner 的、监控 session 自己的）不写任务、写 --role；只拿得到上下文大小这类估算的加 --approx',
    'coven state hd <HD1–HD5> --note "…"',
    '    记一次人类介入',
    `coven state hd HD4 --escalation <升级编号> --decision ${Object.keys(DECISIONS).join('|')} --by <账号> --note "维护者选了什么"`,
    '    记维护者对一条升级的决定：replan 把条目改回 claimed、下一次 planner 提示会带上这条决定；release 释放认领；hold 先放着，认领保持 blocked',
    'coven state finish [--force]',
    '    释放没完成的认领，写运行记录 .coven/runs/',
    'coven state audit',
    '    对照 GitHub：运行期间这个账号的评论和 PR 是不是都由脚本发的',
].join('\n');

/**
 * @typedef {{ items: string[], title?: string, risk: string, phase: string, rounds: number, tokens: number,
 *   history: Array<{ at: string, phase: string, code?: string, note?: string }>, code?: string|null, pr?: number|string|null,
 *   session?: string, worktree?: string, branch?: string, reviewHead?: string, prTitle?: string,
 *   lastVerdict?: { round: number, verdict?: string, passes: boolean, escalation?: object|null } }} CovenTask
 * @typedef {{ id?: string, items: string[], code: string, question?: string|null, options?: string[], lean?: string|null, at?: string,
 *   decision?: { at: string, by: string, outcome: string, note: string }|null,
 *   resolution?: { at: string, how: string, tasks?: string[], by?: string }|null }} CovenEscalation
 * @typedef {{ at: string, task: string|null, role: string|null, tokens: number, approx?: boolean }} CovenCost
 * @typedef {{ version: number, run: string, date: string, scope: string, owner: string, integrationBranch: string,
 *   trackingIssue: number|null, dryRun: boolean, startedAt: string, finishedAt: string|null,
 *   items: Record<string, any>, tasks: Record<string, CovenTask>, order: string[],
 *   escalations: CovenEscalation[], costs?: CovenCost[],
 *   interventions: Array<{ at?: string, kind: string, note?: string|null }>,
 *   github: Array<Record<string, any>>, dryComments: Array<Record<string, any>> }} CovenState
 */

export const PHASES = ['planning', 'spec-review', 'building', 'evaluating', 'pr', 'done', 'blocked', 'released'];
const TERMINAL = new Set(['done', 'released']);

/**
 * run 是這次執行的作品號（catalogue.mjs：真跑 op<n>，幹跑 woo<n>），整合分支是 coven/<run>。
 * @param {{ run: string, scope: string, owner: string, trackingIssue: number|null, dryRun: boolean, now?: string, timeZone?: string }} input
 * @returns {CovenState}
 */
export function createState({ run, scope, owner, trackingIssue, dryRun, now = nowIso(), timeZone = 'UTC' }) {
    const date = localDate(now, timeZone);
    return {
        version: 2,
        run,
        date, scope, owner, integrationBranch: integrationBranchOf(run), trackingIssue, dryRun,
        startedAt: now, finishedAt: null,
        items: {}, tasks: {}, order: [], escalations: [], costs: [],
        interventions: [], github: [], dryComments: [],
    };
}

/**
 * 任務換階段。不合規的返回原因（字串），合規的直接改 task 並返回 null。
 * - 進 building：R4 不行；R2 以上要先過 HD2（契約已批准）；從 evaluating 回來算新一輪，輪數到上限報 D811；用量到上限報 D813。
 *   預算按 token 算（HD0：Max 訂閱按次不花錢，真正的上限是訂閱的用量視窗）。
 * - 進 evaluating：輪數加一。
 * - blocked 要帶 D8xx 程式碼；從 blocked 回去幹活（不是 released）要寫明哪位維護者解封的（unblockedBy），
 *   否則監控 session 自己連跑 blocked → building 就繞過了 D811 的輪數上限。done、released 之後不再變。
 * - approved 指當前契約和批准的那一版指紋一致（isApprovedCurrent），不只是批准檔案存在。
 * @param {CovenTask} task
 * @param {string} phase
 * @param {{ code?: string|null, note?: string|null, approved?: boolean, maxRounds?: number, unblockedBy?: string|null,
 *   budget?: { perTaskTokens?: number|null, perRunTokens?: number|null }, runTokens?: number, now?: string }} [options]
 * @returns {string|null}
 */
export function transition(task, phase, { code = null, note = null, approved = false, maxRounds = 2, unblockedBy = null, budget = {}, runTokens = 0, now = nowIso() } = {}) {
    if (!PHASES.includes(phase)) return `不认识的阶段 ${phase}（${PHASES.join('、')}）`;
    const from = task.phase;
    if (TERMINAL.has(from)) return `任务已经 ${from}，不能再改`;
    if (from === 'blocked' && !['blocked', 'released'].includes(phase) && !unblockedBy) {
        return `任务因 ${task.code} 停着：维护者决定继续后，用 --unblock-by <维护者账号> 解封`;
    }
    const allowed = {
        planning: ['blocked'],
        'spec-review': ['planning', 'blocked'],
        building: ['planning', 'spec-review', 'evaluating', 'blocked'],
        evaluating: ['building'],
        pr: ['evaluating'],
        done: ['pr'],
        blocked: PHASES.filter(entry => !TERMINAL.has(entry)),
        released: PHASES.filter(entry => !TERMINAL.has(entry)),
    }[phase];
    if (!allowed.includes(from)) return `不能从 ${from} 直接到 ${phase}`;
    if (phase === 'blocked' && !BLOCKED_CODE.test(code ?? '')) return 'blocked 要带原因代码（D805、D810–D813 等）';
    if (phase === 'building') {
        if (task.risk === 'R4') return 'R4 只写方案草稿，不进实现';
        if (!approved) return riskRank(task.risk) <= riskRank('R1') ? '契约还没批准：R0/R1 先跑 coven contract approve <任务> --auto' : `${task.risk} 要先过 HD2（coven contract approve <任务> --by <账号>）`;
        if (from === 'evaluating' && task.rounds >= maxRounds) return `D811：已经评审 ${task.rounds} 轮还没过，改成 blocked 交给维护者`;
        if (budget.perTaskTokens && task.tokens >= budget.perTaskTokens) return `D813：任务用了 ${task.tokens} token，到了上限 ${budget.perTaskTokens}`;
        if (budget.perRunTokens && runTokens >= budget.perRunTokens) return `D813：本次运行用了 ${runTokens} token，到了上限 ${budget.perRunTokens}`;
    }
    if (phase === 'pr' && !task.lastVerdict?.passes) return '最近一轮评审没有通过，不能开 PR';
    if (phase === 'evaluating') task.rounds += 1;
    task.phase = phase;
    task.code = phase === 'blocked' ? code : null;
    task.history.push({ at: now, phase, ...(code ? { code } : {}), ...(note ? { note } : {}), ...(from === 'blocked' && unblockedBy ? { unblockedBy } : {}) });
    return null;
}

/** 階段對應的認領評論狀態；沒列的階段不動評論。pr → working 由 coven pr 帶著 PR 編號改。 */
export function claimChangeFor(phase, { code, from } = {}) {
    if (phase === 'blocked') return { state: 'blocked', code };
    if (phase === 'done') return { state: 'done' };
    if (phase === 'released') return { state: 'released' };
    if (from === 'blocked') return { state: 'claimed' };
    return null;
}

/** 不屬於任何任務的用量（planner 的、監控 session 自己的），記在執行本身。 */
const runLevelTokens = state => (state.costs ?? []).filter(entry => !entry.task).reduce((sum, entry) => sum + entry.tokens, 0);

/** 本次執行的用量：各任務的加上不屬於任務的。D813 的整次預算按它算。 */
export const runTokens = state => Object.values(state.tasks).reduce((sum, task) => sum + (task.tokens ?? 0), 0) + runLevelTokens(state);

/** 用量裡有沒有估算值（工作 session 報不出用量，只拿得到上下文大小）。 */
const hasApprox = (state, task = undefined) => (state.costs ?? []).some(entry => entry.approx && (task === undefined || entry.task === task));

/**
 * 執行記錄：能算出人類介入次數和每一次的內容、每個任務的時長與花費、評審輪數、全部升級和維護者的決定
 * （plan/coven-v1-plan.md 第 4 節的通過標準）。
 */
export function runRecord(state, now = nowIso()) {
    const escalations = state.escalations ?? [];
    const tasks = Object.entries(state.tasks).map(([id, task]) => {
        const first = task.history[0]?.at ?? state.startedAt;
        const last = task.history.at(-1)?.at ?? now;
        // 任務停過的原因：階段歷史裡的程式碼，加上它的條目升級過的（升級在任務匯入之前，階段歷史裡看不到）
        const raised = escalations.filter(entry => entry.resolution?.tasks?.includes(id));
        const codes = [...new Set([...task.history.map(entry => entry.code).filter(Boolean), ...raised.map(entry => entry.code)])];
        return {
            task: id, title: task.title ?? null, items: task.items, risk: task.risk, phase: task.phase, rounds: task.rounds,
            tokens: task.tokens ?? 0, approxTokens: hasApprox(state, id), pr: task.pr ?? null, prTitle: task.prTitle ?? null, code: task.code ?? null,
            codes, escalations: raised.map(entry => entry.id),
            minutes: Math.round((Date.parse(last) - Date.parse(first)) / 60_000),
        };
    });
    const interventions = {};
    for (const entry of state.interventions) interventions[entry.kind] = (interventions[entry.kind] ?? 0) + 1;
    const overhead = {};
    for (const entry of (state.costs ?? []).filter(cost => !cost.task)) overhead[entry.role ?? '其他'] = (overhead[entry.role ?? '其他'] ?? 0) + entry.tokens;
    return {
        run: state.run, scope: state.scope, owner: state.owner, dryRun: state.dryRun,
        startedAt: state.startedAt, finishedAt: now,
        interventions, interventionCount: state.interventions.length,
        interventionLog: state.interventions.map(entry => ({ at: entry.at ?? null, kind: entry.kind, note: entry.note ?? null })),
        tasks,
        escalations: [
            ...escalations.map(entry => ({
                id: entry.id ?? null, items: entry.items, code: entry.code, question: entry.question ?? null, options: entry.options ?? [],
                decision: entry.decision ?? null, resolution: entry.resolution ?? null,
            })),
            // 評審時升級、或者輪數和預算用完停下的任務
            ...tasks.filter(task => task.phase === 'blocked').map(task => ({
                id: null, items: task.items, code: task.code, question: state.tasks[task.task].lastVerdict?.escalation?.question ?? null, options: [],
                decision: null, resolution: null, task: task.task,
            })),
        ],
        totals: {
            tasks: tasks.length,
            done: tasks.filter(task => task.phase === 'done').length,
            prs: tasks.filter(task => task.pr).length,
            blocked: tasks.filter(task => task.phase === 'blocked').length,
            tokens: runTokens(state),
            approxTokens: hasApprox(state),
            overhead,
            githubWrites: state.github.filter(entry => !entry.dryRun).length,
        },
    };
}

/**
 * 執行後審計：GitHub 上這段時間這個賬號的評論和 PR，和指令碼日誌逐條對照。日誌裡沒有的就是指令碼以外發的（可能是維護者本人手發的，要報告）。
 * @param {Array<{ action: string, commentId?: number|string, pr?: number, dryRun?: boolean }>} logged
 * @param {{ comments: Array<{ id: number, url: string }>, prs: Array<{ number: number, url: string }> }} observed
 */
export function auditWrites(logged, observed) {
    const real = logged.filter(entry => !entry.dryRun);
    const commentIds = new Set(real.filter(entry => entry.commentId !== undefined).map(entry => String(entry.commentId)));
    const prNumbers = new Set(real.filter(entry => entry.pr !== undefined).map(entry => entry.pr));
    return {
        unexpectedComments: observed.comments.filter(comment => !commentIds.has(String(comment.id))),
        unexpectedPrs: observed.prs.filter(pr => !prNumbers.has(pr.number)),
    };
}

const tokensLabel = (tokens, approx) => `${approx ? '约 ' : ''}${tokens} token${approx ? '（含估算值）' : ''}`;

/** 執行記錄裡的時間寫到分鐘，UTC（和開始、結束時間一致）。 */
const minuteOf = iso => (iso ? `${iso.slice(0, 16).replace('T', ' ')}Z` : '');

export function renderSummary(record) {
    const overhead = Object.entries(record.totals.overhead ?? {}).map(([role, tokens]) => `${role} ${tokens}`).join('、');
    const lines = [
        `# Coven ${runLabel(record.run)}${record.dryRun ? '（干跑）' : ''}`,
        '',
        `- 范围：${scopeLabel(record.scope)}，维护者 @${record.owner}`,
        `- 时间：${record.startedAt} → ${record.finishedAt}`,
        `- 任务 ${record.totals.tasks} 个：完成 ${record.totals.done}，开 PR ${record.totals.prs}，blocked ${record.totals.blocked}`,
        `- 人类介入 ${record.interventionCount} 次：${Object.entries(record.interventions).map(([kind, count]) => `${kind} ×${count}`).join('、') || '无'}`,
        `- 用量：${tokensLabel(record.totals.tokens, record.totals.approxTokens)}${overhead ? `，其中不属于任务的 ${overhead}` : ''}；GitHub 写操作 ${record.totals.githubWrites} 次`,
        '',
        '| 任务 | 风险 | 阶段 | 轮数 | 分钟 | token | PR | 停过 |',
        '| --- | --- | --- | --- | --- | --- | --- | --- |',
        ...record.tasks.map(task => `| ${taskLabel(task.task, task.title)} | ${tempoLabel(task.risk)} | ${task.phase} | ${task.rounds} | ${task.minutes} | ${task.approxTokens ? '约 ' : ''}${task.tokens} | ${prLabel(task.pr)} | ${[...(task.codes ?? []), ...(task.escalations ?? [])].join('、')} |`),
    ];
    if (record.escalations.length > 0) {
        lines.push('', '## 升级');
        for (const entry of record.escalations) {
            lines.push(`- ${entry.id ? `${entry.id} ` : ''}${entry.code}：${entry.items.map(item => `\`${item}\``).join('、')}${entry.task ? `（任务 ${entry.task}）` : ''}${entry.question ? ` —— ${entry.question}` : ''}`);
            if (entry.options?.length) lines.push(`  - 选项：${entry.options.join('；')}`);
            if (entry.decision) lines.push(`  - 决定（HD4，@${entry.decision.by}）：${entry.decision.outcome} —— ${entry.decision.note}`);
            if (entry.id) lines.push(`  - 结果：${resolutionLabel(entry)}`);
        }
    }
    if (record.interventionLog?.length) {
        lines.push('', '## 人类介入', ...record.interventionLog.map(entry => `- ${minuteOf(entry.at)} ${entry.kind}${entry.note ? `：${entry.note}` : ''}`));
    }
    return `${lines.join('\n')}\n`;
}

function printState(state) {
    if (state.finishedAt) console.log(`这次运行已经在 ${state.finishedAt} 收尾。新开一次从 coven scope 开始（init 会把它挪进 .coven/runs/${state.run}/）。\n`);
    console.log(`运行 ${runLabel(state.run)}${state.dryRun ? '（干跑）' : ''}：范围 ${scopeLabel(state.scope)}，集成分支 ${state.integrationBranch}，跟踪 issue ${state.trackingIssue ?? '无'}`);
    const overhead = runLevelTokens(state);
    console.log(`认领 ${Object.values(state.items).filter(item => item.claim?.state && item.claim.state !== 'released').length}/${Object.keys(state.items).length} 条；人类介入 ${state.interventions.length} 次；用量 ${tokensLabel(runTokens(state), hasApprox(state))}${overhead ? `（不属于任务的 ${overhead}）` : ''}`);
    for (const id of state.order.length > 0 ? state.order : Object.keys(state.tasks)) {
        const task = state.tasks[id];
        if (!task) continue;
        console.log(`  ${id.padEnd(12)} ${(task.title ?? '').padEnd(28)} ${task.risk} ${task.phase.padEnd(11)} 第 ${task.rounds} 轮${task.session ? ` session ${task.session}` : ''}${task.pr ? ` ${prLabel(task.pr)}` : ''}${task.code ? ` ${task.code}` : ''}`);
        if (task.prTitle) console.log(`  ${''.padEnd(12)} PR 标题：${task.prTitle}`);
    }
    for (const entry of openEscalations(state)) {
        console.log(`  升级 ${entry.id} ${entry.code}：${openItemsOf(state, entry).join('、')} —— ${resolutionLabel(entry)}${entry.decision ? `（@${entry.decision.by}：${entry.decision.note}）` : ''}`);
    }
    const settled = (state.escalations ?? []).length - openEscalations(state).length;
    if (settled > 0) console.log(`  已了结的升级 ${settled} 条（运行记录里有全部）`);
    const waiting = waitingItems(state);
    const unassigned = Object.keys(state.items).filter(key => !state.items[key].task && !waiting.has(key) && state.items[key].claim?.state === 'claimed');
    if (unassigned.length > 0) console.log(`  还没分进任务的认领：${unassigned.length} 条（下一步 coven prompt planner）`);
}

/** 沒有 .coven/state.json：這是預期的“沒有執行”，不是出錯。 */
const NO_RUN = '没有进行中的运行（这个检出里没有 .coven/state.json）。从第 1 步开始：coven scope --help 看来源，生成范围，给维护者确认后 coven state init。';

/** 一次執行的檔案按任務名存；新開一次執行前整批挪進 runs/<上次的執行>/，上次的批准、評審不會被同名任務帶過來。 */
const PER_RUN_DIRS = ['contracts', 'verify', 'reviews', 'prs', 'plan', 'prompts'];

function archivePreviousRun(root, previousRun) {
    const target = covenPath(root, 'runs', previousRun ?? `unknown-${nowIso().replace(/[:.]/g, '-')}`);
    const stateFile = path.join(root, STATE_FILE);
    const moves = [...PER_RUN_DIRS.map(dir => [covenPath(root, dir), path.join(target, dir)]), [stateFile, path.join(target, 'state.json')]]
        .filter(([from]) => fs.existsSync(from));
    if (moves.length === 0) return;
    fs.mkdirSync(target, { recursive: true });
    for (const [from, to] of moves) fs.renameSync(from, to);
}

/** git push --porcelain 的輸出裡，這個 ref（完整名字）是不是新建的（標記 *）；= 是遠端早就有了，! 是被拒。 */
export const pushCreatedRef = (output, ref) => output.split('\n').some(line => line.startsWith('*\t') && line.includes(`:${ref}\t`));

/** 用過的作品號：本地 coven/ 下的分支和 coven- 標籤、.coven/runs/ 下的執行記錄，真跑時再加遠端的分支和標籤。 */
function usedRunNames(root, live) {
    const names = git(root, ['for-each-ref', '--format=%(refname)', `refs/heads/${BRANCH_PREFIX}`, `refs/tags/${TAG_PREFIX}*`]).split('\n').filter(Boolean);
    const runsDir = covenPath(root, 'runs');
    if (fs.existsSync(runsDir)) names.push(...fs.readdirSync(runsDir));
    if (live) names.push(...git(root, ['ls-remote', 'origin', `refs/heads/${BRANCH_PREFIX}*`, `refs/tags/${TAG_PREFIX}*`]).split('\n').map(line => line.split('\t')[1]).filter(Boolean));
    return names;
}

/**
 * 取號並切出整合分支。真跑時立刻把整合分支和佔號標籤 coven-op<n> 一起推上去（--atomic，要麼都成要麼都不成）：
 * 推送只在遠端還沒有它們時成功（--force-with-lease 的期望值為空），兩位維護者同時取到同一個號時後到的會失敗，
 * 刪掉本地分支和標籤換下一個號，最多試三次。標籤不隨分支刪除，之後在別的檢出裡取號也看得到這個號用過。
 * 遠端已經有同名的 ref、而且正好指著同一個提交（兩邊都從同一個 origin/main 切出）時，git 只說“已是最新”、退出碼也是 0，
 * 所以要看 --porcelain 的輸出：兩個 ref 都標著 *（新建）才算佔到。
 * @returns {{ run: string, branch: string, tag: string|null, pushed: boolean }}
 */
function allocateRun(root, { live, base }) {
    let lastError = '';
    for (let attempt = 0; attempt < 3; attempt++) {
        const run = runIdOf({ dryRun: !live, number: nextRunNumber(usedRunNames(root, live), !live) });
        const branch = integrationBranchOf(run);
        git(root, ['branch', branch, base]);
        if (!live) return { run, branch, tag: null, pushed: false };
        const tag = catalogueTagOf(run);
        git(root, ['tag', tag, base]);
        const refs = [`refs/heads/${branch}`, `refs/tags/${tag}`];
        const push = tryGit(root, ['push', '--porcelain', '--atomic', ...refs.map(ref => `--force-with-lease=${ref}:`), 'origin', ...refs.map(ref => `${ref}:${ref}`)]);
        if (push.ok && refs.every(ref => pushCreatedRef(push.output, ref))) return { run, branch, tag, pushed: true };
        lastError = push.output;
        git(root, ['branch', '-D', branch]);
        git(root, ['tag', '-d', tag]);
        console.log(`${runLabel(run)} 推不上去（可能被别的监控 session 先占了），换下一个号。`);
    }
    throw new Error(`连续三次没能占到作品号：${lastError.slice(0, 500)}`);
}

function currentLogin() {
    return gh(['api', 'user', '--jq', '.login']).trim();
}

export async function run(host, argv) {
    const { root: ROOT, config } = host;
    const { positional, options } = parseArgs(argv, ['live', 'force', 'approx'], ['scope', 'base', 'branch', 'owner', 'note', 'tokens', 'role', 'code', 'session', 'worktree', 'unblock-by', 'escalation', 'decision', 'by']);
    const [command, ...rest] = positional;
    if (command === 'show' && !hasState(ROOT)) {
        console.log(NO_RUN);
        return;
    }
    if (command === 'init') {
        const file = path.join(ROOT, STATE_FILE);
        if (fs.existsSync(file)) {
            const previous = readJson(file);
            if (!previous.finishedAt) throw new Error(`上一次运行 ${previous.run} 还没收尾：接着跑就直接用它（coven state show），放弃就先 coven state finish --force`);
        }
        archivePreviousRun(ROOT, fs.existsSync(file) ? readJson(file).run : null);
        if (!options.scope || !fs.existsSync(covenPath(ROOT, 'scopes', `${options.scope}.json`))) throw new Error('--scope 要是 .coven/scopes/ 下已有的范围（先 coven scope）');
        if (options.branch) throw new Error('集成分支由 init 按作品号自己切（coven/op<n>），不用 --branch；要从别的提交切出就用 --base');
        const live = Boolean(options.live);
        if (live && !config.hd0Confirmed) throw new Error(`HD0 还没拍板（${configLabel(host)} 的 hd0Confirmed），只能干跑`);
        if (live && !config.trackingIssue) throw new Error(`真跑要先开跟踪 issue，把编号填进 ${configLabel(host)} 的 trackingIssue`);
        const owner = options.owner ?? currentLogin();
        const baseBranch = config.baseBranch ?? 'main';
        const base = options.base ?? `origin/${baseBranch}`;
        if (!options.base) git(ROOT, ['fetch', 'origin', baseBranch]);
        const { run, branch, tag, pushed } = allocateRun(ROOT, { live, base });
        const state = createState({ run, scope: options.scope, owner, trackingIssue: config.trackingIssue, dryRun: !live, timeZone: config.timeZone });
        if (pushed) state.github.push({ at: nowIso(), dryRun: false, action: 'push', branch, tag });
        saveState(ROOT, state);
        console.log(`已开始运行 ${runLabel(run)}，集成分支 ${branch}（从 ${base} 切出${pushed ? `，已推上去，占号标签 ${tag}` : ''}）${state.dryRun ? '。干跑：认领和 PR 只记在本地' : ''}。下一步：coven claim claim`);
        return;
    }
    const state = loadState(ROOT);
    // 舊格式（代號改成樂譜編目之前）的執行只能看、收尾、審計，不能接著跑
    if (!['show', 'finish', 'audit'].includes(command)) requireCurrentFormat(state);
    if (command === 'show') {
        printState(state);
        return;
    }
    if (command === 'hd') {
        const kind = rest[0];
        if (!/^HD[0-5]$/.test(kind ?? '')) throw new Error('hd 后面写 HD0–HD5');
        if (options.escalation || options.decision) {
            if (kind !== 'HD4') throw new Error('对升级的决定是 HD4：coven state hd HD4 --escalation <编号> --decision …');
            decide(host, state, options);
            return;
        }
        state.interventions.push({ at: nowIso(), kind, note: options.note ?? null });
        saveState(ROOT, state);
        console.log(`记下 ${kind}（第 ${state.interventions.length} 次人类介入）。`);
        return;
    }
    if (command === 'cost') {
        const taskId = rest[0] ?? null;
        const role = options.role ?? null;
        const roles = [...Object.keys(config.roles ?? {}), 'supervisor'];
        if (role !== null && !roles.includes(role)) throw new Error(`--role 只能是 ${roles.join('、')}`);
        const task = taskId ? state.tasks[taskId] : null;
        if (taskId && !task) throw new Error(`没有任务 ${taskId}（这次运行的任务：${Object.keys(state.tasks).join('、') || '还没有'}）`);
        if (!taskId && !role) throw new Error('写明记到哪个任务；不属于任务的用量（planner 没出任务时的、监控 session 自己的）不写任务，写 --role planner 之类，记到运行本身');
        const added = Number(options.tokens);
        if (!Number.isInteger(added) || added < 0) throw new Error('--tokens 要写这次用掉的 token 数（只拿得到上下文大小这类估算的，再加 --approx）');
        if (task) task.tokens = (task.tokens ?? 0) + added;
        state.costs.push({ at: nowIso(), task: taskId, role, tokens: added, ...(options.approx ? { approx: true } : {}) });
        saveState(ROOT, state);
        console.log(`${task ? `${taskId} 累计 ${task.tokens} token` : `记到运行本身（${role}）`}；本次运行 ${tokensLabel(runTokens(state), hasApprox(state))}。`);
        return;
    }
    if (command === 'phase') {
        const [id, phase] = rest;
        const task = state.tasks[id];
        if (!task) throw new Error(`没有任务 ${id}`);
        if (phase === 'pr') throw new Error('开 PR 走 coven pr，它会自己改阶段');
        if (options.branch && options.branch !== taskBranchOf(id)) throw new Error(`--branch 要是这个任务的工作分支 ${taskBranchOf(id)}`);
        const from = task.phase;
        const unblockedBy = options['unblock-by'] ?? null;
        // 進評審時記下這一輪要審的提交（verify 跑的那個）；評審結論必須是這個提交的
        let reviewHead = null;
        if (phase === 'evaluating') {
            const latest = covenPath(ROOT, 'verify', `${id}-latest.json`);
            const verify = fs.existsSync(latest) ? readJson(latest) : null;
            if (verify?.task !== id) throw new Error(`先跑 coven verify --task ${id} --worktree …，再进评审`);
            reviewHead = verify.head;
        }
        const problem = transition(task, phase, {
            code: options.code, note: options.note, approved: isApprovedCurrent(ROOT, id, readJson(contractFile(ROOT, id))),
            maxRounds: config.maxReviewRounds, budget: config.budget, runTokens: runTokens(state), unblockedBy,
        });
        if (problem) throw new Error(problem);
        if (reviewHead) task.reviewHead = reviewHead;
        if (from === 'blocked' && unblockedBy) state.interventions.push({ at: nowIso(), kind: 'unblock', note: `@${unblockedBy} 解封 ${id}（${task.history.at(-2)?.code ?? ''}）` });
        if (options.session) task.session = options.session;
        if (options.worktree) task.worktree = options.worktree;
        if (options.branch) task.branch = options.branch;
        const change = claimChangeFor(phase, { code: options.code, from });
        if (change) {
            const io = githubIo(state, config, { dryRun: isDryRun(state, config), readRemote: Boolean(state.trackingIssue), persist: () => saveState(ROOT, state) });
            const { lost } = updateClaims({ keys: keysOfTask(state, id), state, config, io, change, itemPattern: host.adapter.itemKeyPattern ?? null });
            for (const entry of lost) console.log(`D830 ${entry.item} 已经不归这个监控 session，停掉这条，告诉维护者。`);
        }
        saveState(ROOT, state);
        console.log(`${id}：${from} → ${phase}${phase === 'evaluating' ? `（第 ${task.rounds} 轮）` : ''}`);
        return;
    }
    if (command === 'finish') {
        // pr 階段的認領還是 working，沒人續租會過期，PR 開著卻能被別人接手：也要先處理完
        const active = Object.entries(state.tasks).filter(([, task]) => ['building', 'evaluating', 'pr'].includes(task.phase));
        if (active.length > 0 && !options.force) throw new Error(`还有任务没走完：${active.map(([id, task]) => `${id}（${task.phase}）`).join('、')}（PR 合了就 phase done；确定要收尾就加 --force）`);
        const io = githubIo(state, config, { dryRun: isDryRun(state, config), readRemote: Boolean(state.trackingIssue), persist: () => saveState(ROOT, state) });
        const open = Object.keys(state.items).filter(key => {
            const item = state.items[key];
            return item.claim?.state && ['claimed', 'blocked'].includes(item.claim.state);
        });
        updateClaims({ keys: open, state, config, io, change: { state: 'released' }, itemPattern: host.adapter.itemKeyPattern ?? null });
        const now = nowIso();
        closeOpenEscalations(state, now);
        const record = runRecord(state, now);
        state.finishedAt = now;
        const stem = state.run;
        writeJson(covenPath(ROOT, 'runs', `${stem}.json`), record);
        writeText(covenPath(ROOT, 'runs', `${stem}.md`), renderSummary(record));
        saveState(ROOT, state);
        console.log(renderSummary(record));
        console.log(`运行记录在 .coven/runs/${stem}.json；接下来跑 coven state audit。`);
        return;
    }
    if (command === 'audit') {
        if (isDryRun(state, config) && state.github.every(entry => entry.dryRun)) console.log('这次是干跑，脚本没有写过 GitHub；下面只看这段时间这个账号在仓库里的真实动作。');
        const since = state.startedAt;
        const comments = ghApiLines(`repos/${config.repo}/issues/comments?since=${since}`, `.[] | select(.user.login == "${state.owner}") | {id, url: .html_url}`);
        // 搜尋只精確到天，再按建立時間篩掉執行開始之前的
        const prs = ghApiLines(`search/issues?q=${encodeURIComponent(`repo:${config.repo} is:pr author:${state.owner} created:>=${since.slice(0, 10)}`)}`, '.items[] | {number, url: .html_url, createdAt: .created_at}')
            .filter(pr => Date.parse(pr.createdAt) >= Date.parse(since));
        const { unexpectedComments, unexpectedPrs } = auditWrites(state.github, { comments, prs });
        if (unexpectedComments.length === 0 && unexpectedPrs.length === 0) console.log('审计通过：运行期间这个账号的评论和 PR 都在脚本日志里。');
        else {
            console.log('这些不在脚本日志里（可能是维护者本人手发的，逐条确认）：');
            for (const comment of unexpectedComments) console.log(`  评论 ${comment.url}`);
            for (const pr of unexpectedPrs) console.log(`  PR ${pr.url}`);
        }
        return;
    }
    throw new Error(`用法：\n${usage()}`);
}

/**
 * HD4：維護者對一條升級的決定。認領評論跟著改：replan 把 blocked 改回 claimed（下一次 coven prompt planner 會帶上這條決定），
 * release 釋放，hold 改成（或者保持）blocked。決定和它的內容都留在賬本和執行記錄裡，審計看得到。
 */
function decide(host, state, options) {
    const { root, config } = host;
    if (!options.escalation) throw new Error('--decision 要配 --escalation <升级编号>（coven state show 列着）');
    const decision = { id: options.escalation, outcome: options.decision, by: options.by, note: options.note, now: nowIso() };
    const problems = decisionProblems(state, decision);
    if (problems.length > 0) throw new Error(`不能记这个决定：\n${problems.map(problem => `- ${problem}`).join('\n')}`);
    const outcome = decision.outcome;
    const current = state.escalations.find(candidate => candidate.id === decision.id);
    const change = { replan: { state: 'claimed' }, release: { state: 'released' }, hold: { state: 'blocked', code: current.code } }[outcome];
    // 只改狀態不對的（已經是目標狀態的不用再編輯評論）
    const from = { replan: ['blocked'], release: ['claimed', 'blocked'], hold: ['claimed'] }[outcome];
    const targets = openItemsOf(state, current).filter(key => from.includes(state.items[key]?.claim?.state));
    if (targets.length > 0) {
        // 先改認領評論，改成了再記決定：中途出錯時什麼都沒記，原樣重跑
        const io = githubIo(state, config, { dryRun: isDryRun(state, config), readRemote: Boolean(state.trackingIssue), persist: () => saveState(root, state) });
        const { lost } = updateClaims({ keys: targets, state, config, io, change, itemPattern: host.adapter.itemKeyPattern ?? null });
        for (const item of lost) console.log(`D830 ${item.item} 已经不归这个监控 session，告诉维护者。`);
    }
    const entry = applyDecision(state, decision);
    state.interventions.push({ at: decision.now, kind: 'HD4', note: `@${decision.by} 对 ${entry.id}（${entry.code}）：${outcome} —— ${decision.note}` });
    saveState(root, state);
    console.log(`记下 HD4（第 ${state.interventions.length} 次人类介入）：${entry.id} ${DECISIONS[outcome]}。`);
    if (outcome === 'replan') console.log(`下一步：coven prompt planner --out .coven/prompts/planner-<轮>.md，提示里会带上这条决定。`);
}
