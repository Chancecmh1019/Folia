import { tempoLabel } from '../catalogue.mjs';
import { maxRisk, riskRank } from '../risk.mjs';
// packages/coven/src/aeolian/machine.mjs
// 一個條目（打了觸發標籤的 issue 或 PR）在 Aeolian 裡的階段，純函式：decide 看當前階段和 GitHub 上的事實給出下一步動作，
// reduce 按動作的結果算出新的階段。守護程序（daemon.mjs）只負責執行動作、把事實和結果喂回來。
//
// 對外的承諾（test/aeolian/machine.test.mjs 窮舉核對）：
//   - 寫 GitHub 的動作（認領、回覆、關閉）只在觸發標籤還在、而且是維護者加的、條目還開著的時候發出。
//   - 關閉只發生在同一次觸發裡已經成功回覆之後，而且結論是可以關的（answer 且置信度夠、duplicate）。
//   - 每個階段失敗最多重試 maxAttempts 次，用完停在 blocked；外部事實不變時，反覆 decide/reduce 一定會停在 idle。
//   - 標籤被撤掉（或換成不是維護者加的）時停下，之後什麼都不做，直到維護者重新加標籤（新的一次觸發，從頭開始）。
//   - 合併只發生在 CI 全綠、風險不超過 autoMergeMaxRisk、契約裡沒有要維護者實測的項、PR 的頭正是這次觸發裡 reviewer 複核或評審通過的那個提交時。
//   - 實現的輪數（reviewer 複核沒過、CI 沒過各算一輪）不超過 maxBuildRounds；R4 不實現。
//   - PR 評審：PR 的頭被別人改了，就回到 screen 從頭看（新提交也要先靜態讀過才在本機跑）。
//
// 兩條路（兩個角色：worker 判斷、寫契約、實現；reviewer 篩查、評審、複核）：
//   issue：new → intake（worker 一次做完判斷、契約、實現）→（回覆、關閉那一套）或 actionable → verify ⇄ build → publish → ci → 合併
//   PR：   new → screen（reviewer 只讀地看，判斷在本機跑安全不安全）→ review → 通過就 ci；要改就 build ⇄ verify → publish → ci → 合併

/** 進行中的階段：標籤被撤或條目關掉時要收尾。 */
// plan 是舊版本（單獨的 planner）的階段，賬本里留著的按 intake 重來
export const ACTIVE_PHASES = new Set(['new', 'intake', 'reply', 'close', 'author-wait', 'plan', 'screen', 'review', 'build', 'verify', 'publish', 'ci']);
/** PR 評審裡和 PR 的頭綁在一起的階段：頭被別人改了要重新 screen。 */
const HEAD_BOUND = new Set(['review', 'build', 'verify', 'publish', 'ci']);
/** 停下等人的階段（waiting：要維護者決定；blocked：出錯重試用完）和結束的階段。重新加標籤才會再動。 */
export const RESTING_PHASES = new Set(['waiting', 'blocked', 'done', 'stopped', 'skipped']);
/** intake 的結論。 */
export const VERDICTS = ['answer', 'needs-info', 'duplicate', 'actionable', 'escalate'];
/** 會寫 GitHub 的動作。 */
export const WRITE_ACTIONS = new Set(['claim', 'reply', 'close', 'review', 'publish', 'merge']);

/**
 * @typedef {{ at: string, by: string }} Trigger
 * @typedef {{
 *   key: string, kind: 'issue'|'pr', number: number, trigger: Trigger, phase: string,
 *   attempts: number, intakeRounds: number, verdict: any, seenAuthorAt: string|null,
 *   code: string|null, note: string|null, tokens: number,
 *   round: number, contract: any, risk: string|null, pr: number|null, head: string|null, built: string|null, feedback: string|null,
 *   question: string|null, previousHead: string|null, manual?: string[], report?: { summary: string, notDone: string[] }|null,
 * }} AeolianItem
 * round：實現到第幾輪；contract：worker 第一輪寫的契約（PR 評審時由編排器按評審意見拼）；risk：風險級；
 * pr：PR 號（issue 這條路是 Aeolian 開的那個，PR 這條路就是它自己）；head：PR 上和這次評審繫結的提交（PR 這條路是 screen 過的頭，
 * 推過修復以後是推上去的提交）；built：本地 verify 通過的提交；feedback：下一輪 worker 要處理的問題；
 * question：舊版本 planner 要維護者決定的事（停在 waiting 時貼出來，現在由 verdict.summary 說明）；previousHead：推之前 PR 的頭（GitHub 更新 PR 的頭有延遲，
 * 還看到它時等一下）；manual：契約裡要維護者實測的驗收項（有就不自動合併）；report：最近一輪 generator 的說明（進 evaluator 的提示和 PR 正文）。
 * @typedef {{ state: 'open'|'merged'|'closed', head: string, ci: 'pending'|'success'|'failure', risk: string|null, failing?: string[] }} PrFacts
 * @typedef {{ trigger: (Trigger & { byMaintainer: boolean })|null, open: boolean, lastAuthorAt: string|null, pr?: PrFacts|null }} ItemFacts
 * @typedef {{ maxAttempts: number, maxIntakeRounds: number, answerCloseConfidence: number, implement: boolean,
 *   maxBuildRounds?: number, autoMergeMaxRisk?: string }} Limits
 */

/** 新的一次觸發：從頭開始。 */
export function newItem({ kind, number, trigger }) {
    return {
        key: `${kind}:${number}`, kind, number, trigger: { at: trigger.at, by: trigger.by }, phase: 'new', attempts: 0, intakeRounds: 0, verdict: null, seenAuthorAt: null, code: null, note: null, tokens: 0,
        round: 0, contract: null, risk: null, pr: kind === 'pr' ? number : null, head: null, previousHead: null, built: null, feedback: null, question: null,
        manual: [], report: null,
    };
}

/** 事實裡的觸發是不是這個條目的這一次。 */
export const sameTrigger = (item, facts) => Boolean(item && facts.trigger && item.trigger.at === facts.trigger.at);

/** 兩個 ISO 時間（到秒、Z 結尾，可以按字典序比）裡晚的那個。 */
const laterOf = (a, b) => (!a ? b ?? null : !b ? a : a > b ? a : b);

/**
 * 下一步做什麼。
 * @param {AeolianItem|null} item 沒有記錄時是 null
 * @param {ItemFacts} facts
 * @param {Partial<Limits>} [limits] 等 CI 時決定合不合要 autoMergeMaxRisk
 * @returns {{ type: string, reason?: string, code?: string }}
 */

export function decide(item, facts, limits = {}) {
    const valid = facts.trigger?.byMaintainer === true;
    if (!valid) {
        if (item && ACTIVE_PHASES.has(item.phase)) return { type: 'stop', reason: facts.trigger ? '触发标签不是维护者加的（D850）' : '触发标签被撤掉了' };
        return { type: 'idle', reason: facts.trigger ? 'D850' : 'no-trigger' };
    }
    if (!item || !sameTrigger(item, facts)) return facts.open ? { type: 'start' } : { type: 'idle', reason: 'closed' };
    if (!facts.open) return ACTIVE_PHASES.has(item.phase) ? { type: 'finish', reason: '条目已经关了' } : { type: 'idle', reason: 'closed' };
    // Aeolian 開的 PR 被維護者合了、關了（不只是等 CI 的時候：CI 紅了正在修下一輪時也一樣）
    if (item.kind === 'issue' && item.pr && ACTIVE_PHASES.has(item.phase) && facts.pr && facts.pr.state !== 'open') {
        return facts.pr.state === 'merged' ? { type: 'finish', reason: `PR #${item.pr} 已经合并` } : { type: 'stop', reason: `PR #${item.pr} 被关了` };
    }
    // 剛推上去，GitHub 還沒把 PR 的頭更新過來（還是推之前的那個）：等一下，不算別人改了
    if (facts.pr && item.previousHead && item.previousHead !== item.head && facts.pr.head === item.previousHead && HEAD_BOUND.has(item.phase)) return { type: 'idle', reason: 'head-sync' };
    // 評審的 PR 上有了別人的新提交：從頭看。頭是自己 verify 過、正要推（或推了還沒記賬）的那個提交不算
    if (item.kind === 'pr' && HEAD_BOUND.has(item.phase) && facts.pr && item.head && facts.pr.head !== item.head && facts.pr.head !== item.built) return { type: 'rescreen' };
    switch (item.phase) {
        case 'new': return { type: 'claim' };
        case 'intake': return { type: 'intake' };
        case 'reply': return { type: 'reply' };
        case 'close': return { type: 'close' };
        case 'plan': return { type: 'intake' };
        case 'screen': return { type: 'screen' };
        case 'review': return { type: 'review' };
        case 'build': return { type: 'build' };
        case 'verify': return { type: 'verify' };
        case 'publish': return { type: 'publish' };
        case 'ci': return ciStep(item, facts, limits);
        case 'author-wait':
            return facts.lastAuthorAt && (!item.seenAuthorAt || facts.lastAuthorAt > item.seenAuthorAt) ? { type: 'reintake' } : { type: 'idle', reason: 'author-wait' };
        default: return { type: 'idle', reason: item.phase };
    }
}

/** 等 CI：綠了按風險決定合不合，紅了再來一輪，還在跑就等。 */
function ciStep(item, facts, limits) {
    const pr = facts.pr;
    if (!pr) return { type: 'idle', reason: 'ci-unknown' };
    // issue 這條路的分支上有了別人的提交（維護者自己推了修改）：那是維護者在接手，不自動合
    if (pr.head !== item.head) return { type: 'hold', code: 'D854', reason: `PR #${item.pr} 上有别人的新提交，等维护者` };
    if (pr.ci === 'pending') return { type: 'idle', reason: 'ci-pending' };
    if (pr.ci === 'failure') return { type: 'cifail' };
    // 代理做不到的實測（manual）還沒做：CI 綠了也等維護者實測、合併
    if ((item.manual ?? []).length > 0) return { type: 'hold', code: 'D854', reason: `${item.manual.join('、')} 要维护者实测，PR #${item.pr} 等维护者实测后合并` };
    const risk = maxRisk(item.risk ?? 'R4', pr.risk ?? 'R0');
    if (riskRank(risk) > riskRank(limits.autoMergeMaxRisk ?? 'R2')) return { type: 'hold', code: 'D854', reason: `${tempoLabel(risk)}，PR #${item.pr} 等维护者合并` };
    return { type: 'merge' };
}

/** 再來一輪實現；輪數用完停下等維護者。 */
function nextRound(item, limits, feedback, code) {
    if (item.round >= (limits.maxBuildRounds ?? 3)) return { ...item, attempts: 0, phase: 'waiting', code, note: `实现了 ${item.round} 轮还没过`, feedback };
    return { ...item, attempts: 0, phase: 'build', round: item.round + 1, feedback, built: null };
}

/** 失敗一次：重試用完（或 fatal，比如預算用完 D813，重試也沒用）就停在 blocked。 */
// 出錯的原文（stderr、被拒工具、本機路徑）只進 error，留在本機；note 是會公開貼到 issue 上的說明，這裡不放
const failed = (item, limits, code, error, fatal = false) => {
    const attempts = item.attempts + 1;
    return fatal || attempts >= limits.maxAttempts ? { ...item, attempts, phase: 'blocked', code, error, note: null } : { ...item, attempts, error };
};

/**
 * worker 第一輪之後去哪。actionable 時 outcome 裡有契約，要實現的還有提交（head）和說明（report）。
 * @param {AeolianItem} item
 * @param {{ verdict: any, contract?: any, risk?: string|null, manual?: string[], head?: string|null, report?: any }} outcome
 */
function routeWork(item, outcome, limits) {
    const { verdict } = outcome;
    if (verdict.injection) return { ...item, phase: 'blocked', code: 'D805', note: '正文像是在对代理下指令' };
    // note 只放一句原因；模型寫的總結在 verdict.summary 裡，說明裡單獨排
    if (verdict.verdict === 'escalate') return { ...item, phase: 'waiting', code: 'D812', note: '要维护者拿主意' };
    if (verdict.verdict !== 'actionable') return { ...item, phase: 'reply' };
    const contracted = { ...item, contract: outcome.contract ?? null, risk: outcome.risk ?? verdict.risk ?? null, manual: outcome.manual ?? [] };
    if (!limits.implement) return { ...contracted, phase: 'waiting', code: 'D812', note: verdict.risk ? `可以实现，${tempoLabel(verdict.risk)}，等维护者安排` : '可以实现，等维护者安排' };
    if (contracted.risk === 'R4') return { ...contracted, phase: 'waiting', code: 'D853', note: `${tempoLabel('R4')}：只出方案，不自动实现` };
    return { ...contracted, phase: 'verify', round: 1, report: outcome.report ?? null, feedback: null, built: null };
}

/** 結論本身夠不夠關：answer、duplicate 都要把握到 answerCloseConfidence。 */
export function closeIntended(verdict, limits) {
    return ['answer', 'duplicate'].includes(verdict?.verdict) && (verdict.confidence ?? 0) >= limits.answerCloseConfidence;
}

/** 回覆之後：能關的去關，缺資訊的等作者，沒把握的停下等維護者。 */
export function afterReply(verdict, limits) {
    if (verdict.verdict === 'needs-info') return 'author-wait';
    return closeIntended(verdict, limits) ? 'close' : 'waiting';
}

/**
 * 動作做完之後的新狀態。
 * @param {AeolianItem|null} item
 * @param {{ type: string }} action
 * @param {any} outcome 動作的結果（形狀見各分支）
 * @param {ItemFacts} facts
 * @param {Limits} limits
 * @returns {AeolianItem|null}
 */
export function reduce(item, action, outcome, facts, limits) {
    const tokens = (item?.tokens ?? 0) + (outcome?.tokens ?? 0);
    switch (action.type) {
        case 'start': return newItem({ kind: outcome.kind, number: outcome.number, trigger: facts.trigger });
        case 'stop': return { ...item, phase: 'stopped', note: action.reason ?? null };
        case 'finish': return { ...item, phase: 'done', note: action.reason ?? null };
        case 'claim':
            if (!outcome.won) return { ...item, phase: 'skipped', note: outcome.reason ?? '别的维护者已经认领' };
            return { ...item, phase: item.kind === 'pr' ? 'screen' : 'intake', attempts: 0 };
        case 'reintake':
            // 等作者期間認領已經釋放（不佔 12 小時租約等一個不知道什麼時候回來的人）：重新認領再判斷
            return { ...item, phase: 'new', attempts: 0, seenAuthorAt: facts.lastAuthorAt };
        case 'intake': {
            if (!outcome.ok) return { ...failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null, outcome.fatal), tokens };
            if (item.intakeRounds + 1 > limits.maxIntakeRounds) return { ...item, tokens, phase: 'waiting', code: 'D810', note: `已经判断了 ${item.intakeRounds} 轮` };
            // 作者的話以 intake 實際讀到的最後一條為準：之後（包括代理在跑的時候）作者再說的，等作者時算新回覆
            const next = { ...item, tokens, attempts: 0, intakeRounds: item.intakeRounds + 1, verdict: outcome.verdict, seenAuthorAt: laterOf(item.seenAuthorAt, outcome.authorSeenAt) };
            return routeWork(next, outcome, limits);
        }
        case 'reply':
            if (!outcome.ok) return failed(item, limits, 'D810', outcome.error ?? null);
            return { ...item, attempts: 0, phase: afterReply(item.verdict, limits), code: null };
        case 'close':
            if (outcome.closed) return { ...item, attempts: 0, phase: 'done', code: null };
            if (outcome.error) return failed(item, limits, 'D810', outcome.error);
            return { ...item, phase: 'waiting', code: 'D852', note: (outcome.blockedBy ?? []).join('；') || null };
        case 'screen':
            if (!outcome.ok) return { ...failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null, outcome.fatal), tokens };
            if (!outcome.safe) return { ...item, tokens, attempts: 0, phase: 'waiting', code: 'D820', note: outcome.reason ?? '没判定为可以在本机运行' };
            return { ...item, tokens, attempts: 0, phase: 'review', head: outcome.head, risk: outcome.risk, round: 0, feedback: null, built: null };
        case 'review':
            if (!outcome.ok) return { ...failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null, outcome.fatal), tokens };
            if (outcome.injection) return { ...item, tokens, attempts: 0, phase: 'blocked', code: 'D805', note: 'PR 里有像是在对代理下指令的内容' };
            // 評審直接通過：Aeolian 沒改它，契約清掉（之前那一輪的評審意見不再算數）
            if (outcome.approve) return { ...item, tokens, attempts: 0, phase: 'ci', contract: null, risk: maxRisk(item.risk ?? 'R0', outcome.risk ?? 'R0') };
            // R4（專案規則、CI、依賴……）：評審意見已經貼出，不自動改別人的 PR
            if (riskRank(maxRisk(item.risk ?? 'R0', outcome.risk ?? 'R0')) >= riskRank('R4')) return { ...item, tokens, attempts: 0, phase: 'waiting', code: 'D853', risk: 'R4', note: `${tempoLabel('R4')}：评审意见已经贴出，不自动修改` };
            if (!outcome.canPush) return { ...item, tokens, attempts: 0, phase: 'waiting', code: 'D855', note: '评审意见已经贴出；PR 分支推不上去，等作者或维护者改' };
            return { ...item, tokens, attempts: 0, phase: 'build', round: 1, contract: outcome.contract, risk: maxRisk(item.risk ?? 'R0', outcome.risk ?? 'R0'), manual: [], report: null, feedback: outcome.feedback, built: null };
        case 'build':
            if (!outcome.ok) return { ...failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null, outcome.fatal), tokens };
            return { ...item, tokens, attempts: 0, phase: 'verify', report: outcome.report ?? null };
        case 'verify':
            if (!outcome.ok) return { ...failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null, outcome.fatal), tokens };
            if (outcome.pass) return { ...item, tokens, attempts: 0, phase: 'publish', built: outcome.head, feedback: null };
            if (outcome.escalate) return { ...item, tokens, attempts: 0, phase: 'waiting', code: 'D812', note: outcome.reason ?? '评审要维护者拿主意' };
            return { ...nextRound(item, limits, outcome.feedback ?? null, 'D811'), tokens };
        case 'publish':
            if (!outcome.ok) return failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null, outcome.fatal);
            return { ...item, attempts: 0, phase: 'ci', pr: outcome.pr, head: outcome.head, previousHead: outcome.previousHead ?? null };
        case 'cifail': {
            const feedback = `CI 没过：${(facts.pr?.failing ?? []).join('、') || '见 PR 的检查'}`;
            // 評審直接通過的 PR 沒有契約（Aeolian 沒改過它）：CI 紅了是作者的事，停下等作者或維護者
            if (!item.contract) return { ...item, attempts: 0, phase: 'waiting', code: 'D856', note: '评审通过了，但 CI 没过', feedback };
            return nextRound(item, limits, feedback, 'D856');
        }
        case 'hold':
            return { ...item, attempts: 0, phase: 'waiting', code: action.code ?? 'D854', note: action.reason ?? null };
        case 'merge':
            if (!outcome.ok) return failed(item, limits, outcome.code ?? 'D810', outcome.error ?? null);
            return { ...item, attempts: 0, phase: 'done', code: null, note: `PR #${item.pr} 已合并` };
        case 'rescreen':
            return { ...item, attempts: 0, phase: 'screen', round: 0, feedback: null, built: null, contract: null, previousHead: null };
        default:
            return item;
    }
}
