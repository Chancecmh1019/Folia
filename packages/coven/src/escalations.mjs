// packages/coven/src/escalations.mjs
// 升級（D8xx）：planner 不能自己定的條目，帶著問題和選項交給維護者（HD4）。
// 每條升級匯入時編號 e1、e2……，之後不刪：維護者的決定記在 decision 裡，條目分進任務、被釋放、被新的升級取代時
// resolution 記下怎麼了結的。執行記錄裡保留全部升級和決定（Op. 1：升級在匯入任務時被刪掉，記錄裡看不出任務曾經停過）。
//
//   decision：{ at, by, outcome, note }，outcome 是 DECISIONS 里的一种
//   movedTo：{ <條目>: <新升級的編號> }，planner 後來把這條升級裡的部分條目又升級了一次
//   resolution：{ at, how: 'tasks' | 'superseded' | 'released' | 'finished', tasks?, supersededBy? }

/** 維護者對一條升級的決定。replan 之後條目回到 claimed，下一次 coven prompt planner 會帶著這條決定重新規劃。 */
export const DECISIONS = {
    replan: '做成任务：让 planner 按维护者的决定重新出契约',
    release: '不做：释放这些条目的认领',
    hold: '先放着：条目保持 blocked',
};

export const openEscalations = state => (state.escalations ?? []).filter(entry => !entry.resolution);

/** 一條沒了結的升級裡，還沒分進任務、也沒被新的升級接走的條目。 */
export const openItemsOf = (state, entry) => entry.items.filter(item => !state.items[item]?.task && !entry.movedTo?.[item]);

/** 還在升級裡的條目（等決定、先放著，或者等重新規劃）。 */
export const escalatedItems = state => new Set(openEscalations(state).flatMap(entry => openItemsOf(state, entry)));

/** 還在等維護者的條目：升級了、維護者還沒決定或者決定先放著。這些不交給 planner，也不能直接分進任務。 */
export const waitingItems = state => new Map(openEscalations(state)
    .filter(entry => entry.decision?.outcome !== 'replan')
    .flatMap(entry => openItemsOf(state, entry).map(item => [item, entry.id])));

function nextEscalationId(state) {
    const used = (state.escalations ?? []).map(entry => Number(/^e(\d+)$/.exec(entry.id ?? '')?.[1] ?? 0));
    return `e${Math.max(0, ...used) + 1}`;
}

/**
 * planner 輸出匯入之後（任務已經登記）：新的升級編號登記，它們點到的、還在舊升級裡的條目記成被新升級接走（movedTo），
 * 舊升級裡剩下的條目和維護者的決定照樣留著。然後舊升級裡沒有剩下條目的（都分進了任務，或者都被接走），記下怎麼了結的。
 * @returns {string[]} 新登記的升級編號
 */
export function recordEscalations(state, escalations, now) {
    const ids = [];
    for (const escalation of escalations) {
        const id = nextEscalationId(state);
        for (const entry of openEscalations(state)) {
            for (const item of openItemsOf(state, entry).filter(candidate => escalation.items.includes(candidate))) entry.movedTo = { ...entry.movedTo, [item]: id };
        }
        state.escalations.push({
            id, items: escalation.items, code: escalation.code, question: escalation.question ?? null,
            options: escalation.options ?? [], lean: escalation.lean ?? null, at: now, decision: null, resolution: null,
        });
        ids.push(id);
    }
    for (const entry of openEscalations(state)) {
        if (openItemsOf(state, entry).length > 0) continue;
        const tasks = [...new Set(entry.items.map(item => state.items[item]?.task).filter(Boolean))];
        const supersededBy = [...new Set(Object.values(entry.movedTo ?? {}))];
        entry.resolution = { at: now, how: tasks.length > 0 ? 'tasks' : 'superseded', ...(tasks.length > 0 ? { tasks } : {}), ...(supersededBy.length > 0 ? { supersededBy } : {}) };
    }
    return ids;
}

/** 收尾時還沒了結的升級：認領已經由 finish 釋放，記成收尾時了結，執行記錄裡看得出它沒等到結果。 */
export function closeOpenEscalations(state, now) {
    for (const entry of openEscalations(state)) entry.resolution = { at: now, how: 'finished' };
}

/**
 * 維護者對一條升級的決定能不能記。認領評論由呼叫方先改（replan 把 blocked 改回 claimed，release 改成 released），
 * 改成了再 applyDecision：中途寫 GitHub 出錯時什麼都沒記，原樣重跑就行。
 * @returns {string[]}
 */
export function decisionProblems(state, { id, outcome, by, note }) {
    const entry = (state.escalations ?? []).find(candidate => candidate.id === id);
    if (!entry) return [`没有升级 ${id}（有：${(state.escalations ?? []).map(candidate => candidate.id).join('、') || '无'}）`];
    const problems = [];
    if (entry.resolution) problems.push(`升级 ${id} 已经了结（${resolutionLabel(entry)}）`);
    if (!Object.hasOwn(DECISIONS, outcome ?? '')) problems.push(`--decision 只能是 ${Object.keys(DECISIONS).join('、')}`);
    if (!by) problems.push('写明是哪位维护者的决定：--by <账号>（只能写维护者在对话里明确说过的）');
    if (!note?.trim()) problems.push('--note 写维护者选了什么、补充了什么要求：replan 时 planner 会按它重新出契约');
    return problems;
}

/** 記下決定；release 同時了結這條升級。 */
export function applyDecision(state, { id, outcome, by, note, now }) {
    const entry = state.escalations.find(candidate => candidate.id === id);
    entry.decision = { at: now, by, outcome, note };
    if (outcome === 'release') entry.resolution = { at: now, how: 'released' };
    return entry;
}

/** 給人看的一行：升級的結果。 */
export function resolutionLabel(entry) {
    const resolution = entry.resolution;
    if (!resolution) return entry.decision ? `等${entry.decision.outcome === 'hold' ? '维护者再看' : '重新规划'}` : '等维护者决定';
    if (resolution.how === 'released') return '不做，已释放';
    if (resolution.how === 'finished') return '收尾时还没了结，认领已释放';
    const parts = [];
    if (resolution.tasks?.length) parts.push(`分进了 ${resolution.tasks.join('、')}`);
    if (resolution.supersededBy?.length) parts.push(`由 ${resolution.supersededBy.join('、')} 接着升级`);
    return parts.join('；') || resolution.how;
}
