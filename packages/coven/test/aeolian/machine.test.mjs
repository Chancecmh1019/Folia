import { describe, expect, it } from 'vitest';
import { ACTIVE_PHASES, decide, newItem, reduce, WRITE_ACTIONS } from '../../src/aeolian/machine.mjs';

// packages/coven/test/aeolian/machine.test.mjs
// Aeolian 條目狀態機的有界窮舉：GitHub 上的事實（標籤加上、撤掉、換成非維護者加的，關掉、重開，作者回復）
// 和每個動作的所有結果任意交錯，核對 machine.mjs 檔案頭的承諾：
//   寫 GitHub 只在觸發有效、條目開著時；關閉只在同一次觸發裡回覆成功之後、結論可以關時；
//   重試有上限；外部不變時一定停在 idle；標籤撤掉後不再動作。

const LIMITS = { maxAttempts: 2, maxIntakeRounds: 2, answerCloseConfidence: 0.8, implement: false };
const ENV_EVENTS = 3;

const verdict = (kind, extra = {}) => ({ verdict: kind, confidence: 0.9, duplicateOf: null, risk: null, reply: 'r', summary: 's', injection: false, ...extra });
const VERDICTS = [
    verdict('answer'),
    verdict('answer', { confidence: 0.5 }),
    verdict('needs-info'),
    verdict('duplicate', { duplicateOf: 2 }),
    verdict('duplicate', { duplicateOf: 2, confidence: 0.5 }),
    verdict('actionable'),
    verdict('escalate'),
    verdict('answer', { injection: true }),
];

/** 每個動作可能的結果。 */
function outcomesOf(action, model) {
    switch (action.type) {
        case 'start': return [{ kind: 'issue', number: 1 }];
        case 'claim': return [{ won: true }, { won: false, reason: 'x' }];
        // intake 讀到的作者的話：就是當時 GitHub 上的
        case 'intake': return [{ ok: false, error: 'e' }, { ok: false, fatal: true, code: 'D813' }, ...VERDICTS.map(entry => ({ ok: true, verdict: entry, tokens: 1, authorSeenAt: model.facts.lastAuthorAt }))];
        case 'reply': return [{ ok: true, at: stamp(model.clock) }, { ok: false, error: 'e' }];
        case 'close': return [{ closed: true }, { closed: false, blockedBy: ['guard'] }, { closed: false, error: 'e' }];
        default: return [{}];
    }
}

const stamp = clock => String(clock).padStart(2, '0');
const closable = entry => entry && ['duplicate', 'answer'].includes(entry.verdict) && entry.confidence >= LIMITS.answerCloseConfidence;
const valid = facts => facts.trigger?.byMaintainer === true;

/** 外部事件：各種標籤變化、開關、作者回復。時間用兩位數字的字串，按字典序比較。 */
function envEvents(model) {
    const { facts, clock } = model;
    const at = stamp(clock + 1);
    const next = patch => ({ ...model, clock: clock + 1, budget: model.budget - 1, facts: { ...facts, ...patch } });
    return [
        next({ trigger: null }),
        next({ trigger: { at, by: 'maintainer', byMaintainer: true } }),
        next({ trigger: { at, by: 'stranger', byMaintainer: false } }),
        next({ open: !facts.open }),
        next({ lastAuthorAt: at }),
    ];
}

/** 系統的一步：decide 出動作，按每種結果 reduce。順帶記下“這一次觸發裡回覆成功過沒有”（幽靈變數）。 */
function systemSteps(model) {
    const action = decide(model.item, model.facts);
    if (action.type === 'idle') return { action, next: [] };
    return {
        action,
        next: outcomesOf(action, model).map(outcome => {
            const item = reduce(model.item, action, outcome, model.facts, LIMITS);
            const repliedNow = action.type === 'reply' && outcome.ok === true;
            const replied = action.type === 'start' ? false : model.replied || repliedNow;
            // 幽靈變數：這一次觸發裡交給 intake 看過的作者最後一條話
            const seenNow = action.type === 'intake' && outcome.ok ? outcome.authorSeenAt : undefined;
            const lastSeenAuthor = action.type === 'start' ? null : seenNow !== undefined && seenNow !== null && !(model.lastSeenAuthor && model.lastSeenAuthor > seenNow) ? seenNow : model.lastSeenAuthor;
            return { ...model, item, replied, lastSeenAuthor };
        }),
    };
}

const keyOf = model => JSON.stringify([model.item && { ...model.item, tokens: 0 }, model.facts, model.replied, model.budget, model.lastSeenAuthor]);

function explore() {
    const initial = { item: null, facts: { trigger: null, open: true, lastAuthorAt: null }, replied: false, lastSeenAuthor: null, budget: ENV_EVENTS, clock: 0 };
    const seen = new Set([keyOf(initial)]);
    const queue = [initial];
    const violations = [];
    const check = (condition, message, model) => {
        if (!condition && violations.length < 5) violations.push(`${message}：${keyOf(model)}`);
    };
    while (queue.length > 0) {
        const model = queue.shift();
        const { action, next } = systemSteps(model);
        if (WRITE_ACTIONS.has(action.type)) check(valid(model.facts) && model.facts.open, `${action.type} 在触发无效或条目关着时发出`, model);
        if (action.type === 'close') check(model.replied && closable(model.item.verdict), '没有回复过、或结论不能关就关闭', model);
        // 等作者時只有作者說了 intake 沒看過的話才再判（觸發之前的舊評論不算；代理在跑時作者補的算）
        const authorSaidMore = model.facts.lastAuthorAt !== null && (model.lastSeenAuthor === null || model.facts.lastAuthorAt > model.lastSeenAuthor);
        if (model.item?.phase === 'author-wait' && valid(model.facts) && model.facts.open && model.facts.trigger.at === model.item.trigger.at && authorSaidMore) {
            check(action.type === 'reintake', '作者说了 intake 没看过的话却不再判', model);
        }
        if (action.type === 'reintake') check(model.facts.lastAuthorAt !== null && (model.lastSeenAuthor === null || model.facts.lastAuthorAt > model.lastSeenAuthor), '作者没有新的话就再判', model);
        if (!valid(model.facts) && !(model.item && ACTIVE_PHASES.has(model.item.phase))) check(action.type === 'idle', '触发无效、条目没在进行中还在动作', model);
        for (const successor of next) {
            check(successor.item.attempts <= LIMITS.maxAttempts, '重试超过上限', successor);
            check(successor.item.intakeRounds <= LIMITS.maxIntakeRounds, '判断轮数超过上限', successor);
        }
        const successors = [...next, ...(model.budget > 0 ? envEvents(model) : [])];
        for (const successor of successors) {
            const key = keyOf(successor);
            if (seen.has(key)) continue;
            seen.add(key);
            queue.push(successor);
        }
    }
    return { states: seen, violations };
}

/** 外部不動時，系統自己走的步數有上限（沒有環）：從每個狀態起，任意結果序列都在 limit 步內停在 idle。 */
function longestSystemRun(model, limit, memo = new Map()) {
    const key = keyOf(model);
    if (memo.has(key)) return memo.get(key);
    if (limit === 0) return Number.POSITIVE_INFINITY;
    memo.set(key, Number.POSITIVE_INFINITY);
    const { next } = systemSteps(model);
    const longest = next.length === 0 ? 0 : 1 + Math.max(...next.map(successor => longestSystemRun(successor, limit - 1, memo)));
    memo.set(key, longest);
    return longest;
}

describe('aeolian item machine (bounded exhaustive model)', () => {
    const { states, violations } = explore();

    it('explores the whole bounded space', () => {
        // 走完了才算數：BFS 的佇列清空，狀態數有限（ENV_EVENTS 限住外部事件的次數）
        expect(states.size).toBeGreaterThan(1000);
    });

    it('keeps every promise in the file header', () => {
        expect(violations).toEqual([]);
    });

    it('always settles when nothing outside changes', () => {
        const memo = new Map();
        let worst = 0;
        for (const key of states) {
            const [item, facts, replied, , lastSeenAuthor] = JSON.parse(key);
            const steps = longestSystemRun({ item, facts, replied, lastSeenAuthor, budget: 0, clock: 99 }, 40, memo);
            worst = Math.max(worst, steps);
        }
        expect(worst).toBeLessThan(40);
    });
});

describe('aeolian item machine (examples)', () => {
    const maintainer = { at: '01', by: 'm', byMaintainer: true };
    const facts = { trigger: maintainer, open: true, lastAuthorAt: null };
    const run = (item, outcomes) => {
        let current = item;
        const actions = [];
        for (const outcome of outcomes) {
            const action = decide(current, facts);
            actions.push(action.type);
            current = reduce(current, action, outcome, facts, LIMITS);
        }
        return { item: current, actions };
    };

    it('answers and closes a confident user error', () => {
        const { item, actions } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: VERDICTS[0], tokens: 10 }, { ok: true }, { closed: true }]);
        expect(actions).toEqual(['start', 'claim', 'intake', 'reply', 'close']);
        expect(item.phase).toBe('done');
        expect(item.tokens).toBe(10);
    });

    it('replies but waits for a maintainer when the answer is not confident', () => {
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: VERDICTS[1] }, { ok: true }]);
        expect(item.phase).toBe('waiting');
        expect(decide(item, facts).type).toBe('idle');
    });

    it('parks actionable issues for a maintainer while implementation is off', () => {
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: VERDICTS.find(entry => entry.verdict === 'actionable') }]);
        expect(item).toMatchObject({ phase: 'waiting', code: 'D812' });
    });

    it('judges again only on author words intake has not read yet', () => {
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: VERDICTS[2], authorSeenAt: '03' }, { ok: true, at: '05' }]);
        expect(item).toMatchObject({ phase: 'author-wait', seenAuthorAt: '03' });
        // 觸發之前說過、intake 已經讀過的不算；代理在跑時（回覆之前）作者補的算
        expect(decide(item, { ...facts, lastAuthorAt: '03' }).type).toBe('idle');
        expect(decide(item, { ...facts, lastAuthorAt: '04' }).type).toBe('reintake');
    });

    it('closes duplicates only with enough confidence', () => {
        const unsure = VERDICTS.find(entry => entry.verdict === 'duplicate' && entry.confidence < LIMITS.answerCloseConfidence);
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: unsure }, { ok: true, at: '02' }]);
        expect(item.phase).toBe('waiting');
    });

    it('re-claims and re-judges after the author answers a needs-info reply', () => {
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: VERDICTS[2] }, { ok: true }]);
        expect(item.phase).toBe('author-wait');
        const answered = { ...facts, lastAuthorAt: '05' };
        expect(decide(item, answered).type).toBe('reintake');
        const again = reduce(item, { type: 'reintake' }, {}, answered, LIMITS);
        expect(again.phase).toBe('new');
        expect(decide(again, answered).type).toBe('claim');
    });

    it('starts over when a maintainer re-adds the label', () => {
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }, { ok: true, verdict: VERDICTS.find(entry => entry.verdict === 'escalate') }]);
        expect(item.phase).toBe('waiting');
        expect(decide(item, { ...facts, trigger: { at: '09', by: 'm', byMaintainer: true } }).type).toBe('start');
    });

    it('stops when the label is removed mid-flight', () => {
        const { item } = run(null, [{ kind: 'issue', number: 7 }, { won: true }]);
        const action = decide(item, { ...facts, trigger: null });
        expect(action.type).toBe('stop');
        expect(reduce(item, action, {}, facts, LIMITS).phase).toBe('stopped');
    });
});

// ---- 實現和 PR 評審這兩條路 ----
// 外部事件多了 PR 上的：CI 變成跑著、綠、紅，PR 被合、被關，頭被別人推了新提交，按路徑算的風險變了。
// 幽靈變數：approvedHead（這次觸發裡 evaluator 判過或 reviewer 認可的提交）、trusted（screen 過的頭和自己推上去的提交）。

const BUILD_LIMITS = { ...LIMITS, implement: true, maxBuildRounds: 2, autoMergeMaxRisk: 'R2' };
const BUILD_ENV_EVENTS = 3;
const RISK_RANK = ['R0', 'R1', 'R2', 'R3', 'R4'];
const ACTIONABLE = verdict('actionable', { risk: 'R1' });

function buildOutcomes(action, model) {
    const { item, facts } = model;
    switch (action.type) {
        case 'start': return [{ kind: model.kind, number: 1 }];
        case 'claim': return [{ won: true }, { won: false }];
        // worker 一次給出結論、契約和第一輪實現
        case 'intake': return [
            { ok: false, error: 'e' },
            { ok: true, verdict: verdict('escalate'), tokens: 1, authorSeenAt: null },
            ...['R1', 'R3', 'R4'].map(risk => ({ ok: true, verdict: ACTIONABLE, contract: { c: 1 }, risk, head: risk === 'R4' ? null : 'L1', report: null, tokens: 1, authorSeenAt: null })),
        ];
        case 'screen': return [{ ok: false, error: 'e' }, { ok: true, safe: false, reason: 'x' }, { ok: true, safe: true, head: facts.pr.head, risk: 'R1' }];
        case 'review': return [
            { ok: false, error: 'e' },
            { ok: true, approve: true, risk: 'R1' },
            { ok: true, approve: false, canPush: true, contract: { c: 1 }, feedback: 'f', risk: 'R1' },
            { ok: true, approve: false, canPush: false },
            { ok: true, approve: true, injection: true, risk: 'R1' },
        ];
        case 'build': return [{ ok: false, error: 'e' }, { ok: true }];
        case 'verify': return [{ ok: false, error: 'e' }, { ok: true, pass: true, head: `L${item.round}` }, { ok: true, pass: false, feedback: 'f' }, { ok: true, pass: false, escalate: true }];
        case 'publish': return [{ ok: false, error: 'e' }, { ok: true, pr: item.pr ?? 9, head: item.built }];
        case 'merge': return [{ ok: false, error: 'e' }, { ok: true }];
        default: return [{}];
    }
}

/** 動作對 GitHub 的影響（守護程序動作後會重新讀到的）：推了提交，PR 的頭就是它，CI 重新跑。 */
function githubAfter(action, outcome, model) {
    if (action.type === 'publish' && outcome.ok) return { ...model.facts, pr: { state: 'open', head: outcome.head, ci: 'pending', risk: model.facts.pr?.risk ?? 'R1' } };
    if (action.type === 'merge' && outcome.ok) return { ...model.facts, open: model.kind === 'issue' ? model.facts.open : false, pr: { ...model.facts.pr, state: 'merged' } };
    return model.facts;
}

function buildEnvEvents(model) {
    const { facts, clock } = model;
    const at = stamp(clock + 1);
    const next = patch => ({ ...model, clock: clock + 1, budget: model.budget - 1, facts: { ...facts, ...patch } });
    const events = [next({ trigger: null }), next({ trigger: { at, by: 'maintainer', byMaintainer: true } }), next({ open: !facts.open })];
    if (facts.pr) {
        const pr = patch => next({ pr: { ...facts.pr, ...patch }, ...(model.kind === 'pr' && patch.state ? { open: patch.state === 'open' } : {}) });
        events.push(pr({ ci: 'success' }), pr({ ci: 'failure', failing: ['test'] }), pr({ ci: 'pending' }));
        events.push(pr({ head: `X${clock + 1}`, ci: 'pending' }), pr({ risk: facts.pr.risk === 'R1' ? 'R3' : 'R1' }));
        events.push(pr({ state: 'merged' }), pr({ state: 'closed' }));
    }
    return events;
}

const buildKey = model => JSON.stringify([model.item && { ...model.item, tokens: 0 }, model.facts, model.budget, model.approvedHead, model.trusted]);

function exploreBuild(kind) {
    const pr = kind === 'pr' ? { state: 'open', head: 'H0', ci: 'pending', risk: 'R1' } : null;
    const initial = { kind, item: null, facts: { trigger: { at: '00', by: 'm', byMaintainer: true }, open: true, lastAuthorAt: null, pr }, approvedHead: null, trusted: [], budget: BUILD_ENV_EVENTS, clock: 0 };
    const seen = new Set([buildKey(initial)]);
    const queue = [initial];
    const violations = [];
    const check = (condition, message, model) => {
        if (!condition && violations.length < 5) violations.push(`${message}：${buildKey(model)}`);
    };
    while (queue.length > 0) {
        const model = queue.shift();
        const { item, facts } = model;
        const action = decide(item, facts, BUILD_LIMITS);
        if (WRITE_ACTIONS.has(action.type)) check(valid(facts) && facts.open, `${action.type} 在触发无效或条目关着时发出`, model);
        if (action.type === 'merge') {
            const risk = [item.risk, facts.pr.risk].reduce((top, entry) => (RISK_RANK.indexOf(entry) > RISK_RANK.indexOf(top) ? entry : top), 'R0');
            check(facts.pr.ci === 'success', 'CI 没绿就合并', model);
            check(facts.pr.head === model.approvedHead, '合并的不是评审通过的提交', model);
            check(RISK_RANK.indexOf(risk) <= RISK_RANK.indexOf(BUILD_LIMITS.autoMergeMaxRisk), '风险超过上限还自动合并', model);
        }
        if (action.type === 'build') check(item.risk !== 'R4', 'R4 也去实现了', model);
        // PR 評審：在本機跑 PR 程式碼（review、build、verify）之前，PR 的頭必須是 screen 過的或自己推的
        if (kind === 'pr' && ['review', 'build', 'verify'].includes(action.type)) check(model.trusted.includes(facts.pr.head) && facts.pr.head === item.head, '在没 screen 过的提交上跑代码', model);
        const next = action.type === 'idle' ? [] : buildOutcomes(action, model).map(outcome => {
            const after = reduce(item, action, outcome, facts, BUILD_LIMITS);
            let { approvedHead, trusted } = model;
            if (action.type === 'start') {
                approvedHead = null;
                trusted = [];
            }
            if (action.type === 'screen' && outcome.ok && outcome.safe) trusted = [...trusted, outcome.head];
            if (action.type === 'verify' && outcome.ok && outcome.pass) approvedHead = outcome.head;
            if (action.type === 'review' && outcome.ok && outcome.approve) approvedHead = item.head;
            if (action.type === 'publish' && outcome.ok) trusted = [...trusted, outcome.head];
            return { ...model, item: after, facts: githubAfter(action, outcome, model), approvedHead, trusted };
        });
        for (const successor of next) {
            check(successor.item.attempts <= BUILD_LIMITS.maxAttempts, '重试超过上限', successor);
            check(successor.item.round <= BUILD_LIMITS.maxBuildRounds, '实现轮数超过上限', successor);
        }
        for (const successor of [...next, ...(model.budget > 0 ? buildEnvEvents(model) : [])]) {
            const key = buildKey(successor);
            if (seen.has(key)) continue;
            seen.add(key);
            queue.push(successor);
        }
    }
    return { states: seen, violations };
}

/** 外部不動時一定停下：任意結果序列都在 limit 步內停在 idle。 */
function longestBuildRun(model, limit, memo) {
    const key = buildKey(model);
    if (memo.has(key)) return memo.get(key);
    if (limit === 0) return Number.POSITIVE_INFINITY;
    memo.set(key, Number.POSITIVE_INFINITY);
    const action = decide(model.item, model.facts, BUILD_LIMITS);
    const next = action.type === 'idle' ? [] : buildOutcomes(action, model).map(outcome => ({ ...model, item: reduce(model.item, action, outcome, model.facts, BUILD_LIMITS), facts: githubAfter(action, outcome, model) }));
    const longest = next.length === 0 ? 0 : 1 + Math.max(...next.map(successor => longestBuildRun(successor, limit - 1, memo)));
    memo.set(key, longest);
    return longest;
}

for (const kind of ['issue', 'pr']) {
    describe(`aeolian ${kind === 'issue' ? 'issue → PR' : 'PR review'} path (bounded exhaustive model)`, () => {
        const { states, violations } = exploreBuild(kind);

        it('explores the whole bounded space', () => {
            expect(states.size).toBeGreaterThan(500);
        });

        it('merges only what was reviewed, under the risk cap, on green CI', () => {
            expect(violations).toEqual([]);
        });

        it('always settles when nothing outside changes', () => {
            const memo = new Map();
            let worst = 0;
            for (const key of states) {
                const [item, facts, , approvedHead, trusted] = JSON.parse(key);
                worst = Math.max(worst, longestBuildRun({ kind, item, facts, approvedHead, trusted, budget: 0, clock: 99 }, 60, memo));
            }
            expect(worst).toBeLessThan(60);
        });
    });
}

describe('aeolian build rounds', () => {
    const LIMITS_2 = { maxAttempts: 2, maxIntakeRounds: 3, answerCloseConfidence: 0.8, implement: true, maxBuildRounds: 2, autoMergeMaxRisk: 'R2' };
    const facts = { trigger: { at: 't1', by: 'm', byMaintainer: true }, open: true, lastAuthorAt: null, pr: null };
    const at = (phase, round) => ({ ...newItem({ kind: 'issue', number: 1, trigger: facts.trigger }), phase, round, risk: 'R1', contract: { c: 1 } });

    it('starts another round while rounds remain', () => {
        expect(reduce(at('verify', 1), { type: 'verify' }, { ok: true, pass: false, feedback: 'f' }, facts, LIMITS_2)).toMatchObject({ phase: 'build', round: 2, feedback: 'f' });
    });

    it('waits for a maintainer once the last round fails', () => {
        expect(reduce(at('verify', 2), { type: 'verify' }, { ok: true, pass: false, feedback: 'f' }, facts, LIMITS_2)).toMatchObject({ phase: 'waiting', code: 'D811', round: 2 });
        expect(reduce(at('ci', 2), { type: 'cifail' }, {}, { ...facts, pr: { state: 'open', head: 'h', ci: 'failure', risk: 'R0', failing: ['unit'] } }, LIMITS_2))
            .toMatchObject({ phase: 'waiting', code: 'D856' });
    });

    it('waits instead of building when an approved PR fails CI', () => {
        const approved = { ...newItem({ kind: 'pr', number: 2, trigger: facts.trigger }), phase: 'ci', head: 'h', risk: 'R1' };
        expect(reduce(approved, { type: 'cifail' }, {}, { ...facts, pr: { state: 'open', head: 'h', ci: 'failure', risk: 'R0', failing: ['test'] } }, LIMITS_2))
            .toMatchObject({ phase: 'waiting', code: 'D856', feedback: 'CI 没过：test' });
    });

    it('does not rescreen its own verified commit', () => {
        const publishing = { ...newItem({ kind: 'pr', number: 2, trigger: facts.trigger }), phase: 'publish', head: 'h', built: 'c1', risk: 'R1', contract: { c: 1 } };
        expect(decide(publishing, { ...facts, pr: { state: 'open', head: 'c1', ci: 'pending', risk: 'R0' } }, LIMITS_2).type).toBe('publish');
        expect(decide(publishing, { ...facts, pr: { state: 'open', head: 'x', ci: 'pending', risk: 'R0' } }, LIMITS_2).type).toBe('rescreen');
    });

    it('waits for GitHub to catch up with its own push', () => {
        const pushed = { ...newItem({ kind: 'issue', number: 1, trigger: facts.trigger }), phase: 'ci', pr: 9, head: 'c2', previousHead: 'c1', built: 'c2', risk: 'R1', contract: { c: 1 } };
        expect(decide(pushed, { ...facts, pr: { state: 'open', head: 'c1', ci: 'success', risk: 'R0' } }, LIMITS_2)).toMatchObject({ type: 'idle', reason: 'head-sync' });
        expect(decide(pushed, { ...facts, pr: { state: 'open', head: 'c2', ci: 'success', risk: 'R0' } }, LIMITS_2).type).toBe('merge');
        expect(decide(pushed, { ...facts, pr: { state: 'open', head: 'x', ci: 'success', risk: 'R0' } }, LIMITS_2)).toMatchObject({ type: 'hold', code: 'D854' });
    });

    it('ends when the maintainer merges its PR while it is still fixing CI', () => {
        const fixing = { ...newItem({ kind: 'issue', number: 1, trigger: facts.trigger }), phase: 'build', round: 2, pr: 9, head: 'c1', risk: 'R1', contract: { c: 1 } };
        expect(decide(fixing, { ...facts, pr: { state: 'merged', head: 'c1', ci: 'failure', risk: 'R0' } }, LIMITS_2).type).toBe('finish');
        expect(decide(fixing, { ...facts, pr: { state: 'closed', head: 'c1', ci: 'failure', risk: 'R0' } }, LIMITS_2).type).toBe('stop');
    });

    it('does not rewrite a PR when the review finds R4 changes, and forgets old findings on approval', () => {
        const reviewing = { ...newItem({ kind: 'pr', number: 2, trigger: facts.trigger }), phase: 'review', head: 'h', risk: 'R1', contract: { old: true } };
        const prFacts = { ...facts, pr: { state: 'open', head: 'h', ci: 'pending', risk: 'R0' } };
        expect(reduce(reviewing, { type: 'review' }, { ok: true, approve: false, canPush: true, contract: { c: 1 }, risk: 'R4', feedback: 'f' }, prFacts, LIMITS_2)).toMatchObject({ phase: 'waiting', code: 'D853' });
        expect(reduce(reviewing, { type: 'review' }, { ok: true, approve: true, risk: 'R1' }, prFacts, LIMITS_2)).toMatchObject({ phase: 'ci', contract: null });
        expect(reduce({ ...reviewing, phase: 'ci' }, { type: 'rescreen' }, {}, prFacts, LIMITS_2)).toMatchObject({ phase: 'screen', contract: null });
    });

    it('parks R4 plans and questions for a maintainer, and sends built work to verify', () => {
        const intake = { ...at('intake', 0), intakeRounds: 0 };
        expect(reduce(intake, { type: 'intake' }, { ok: true, verdict: ACTIONABLE, contract: { c: 1 }, risk: 'R4' }, facts, LIMITS_2)).toMatchObject({ phase: 'waiting', code: 'D853', risk: 'R4' });
        expect(reduce(intake, { type: 'intake' }, { ok: true, verdict: verdict('escalate') }, facts, LIMITS_2)).toMatchObject({ phase: 'waiting', code: 'D812' });
        const report = { summary: '改了', notDone: [] };
        expect(reduce(intake, { type: 'intake' }, { ok: true, verdict: ACTIONABLE, contract: { c: 1 }, risk: 'R1', manual: ['c3'], head: 'L1', report }, facts, LIMITS_2))
            .toMatchObject({ phase: 'verify', round: 1, risk: 'R1', manual: ['c3'], report });
    });

    it('starts a legacy plan phase over from the worker', () => {
        expect(decide(at('plan', 0), facts, LIMITS_2)).toEqual({ type: 'intake' });
    });
});
