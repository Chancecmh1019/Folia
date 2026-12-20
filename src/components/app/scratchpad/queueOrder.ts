// src/components/app/scratchpad/queueOrder.ts
// 速記簿「播放佇列」展開檢視的純函式：把選中的幾張卡整塊挪到新位置（畫布上拖動鬆手），以及把沒提交的草稿接到換了物件的新佇列上。
// 不 import React，單測直接測。

/**
 * 把 indices 那幾項（保持它們原來的先後）整塊挪走，插到其餘各項之間第 targetIndex 個位置（0 是最前面，
 * 其餘項數是最後面；畫布鬆手時的落點就是這樣數的）。順序沒變時返回 items 本身。
 */
export const moveBlockToIndex = <T>(items: readonly T[], indices: readonly number[], targetIndex: number): T[] => {
    const picked = [...new Set(indices)]
        .filter(index => Number.isInteger(index) && index >= 0 && index < items.length)
        .sort((one, other) => one - other);
    if (picked.length === 0) return items as T[];
    const pickedSet = new Set(picked);
    const remaining = items.filter((_, index) => !pickedSet.has(index));
    const insertAt = Math.min(remaining.length, Math.max(0, Math.round(targetIndex)));
    const next = [...remaining.slice(0, insertAt), ...picked.map(index => items[index]), ...remaining.slice(insertAt)];
    return next.some((item, index) => item !== items[index]) ? next : items as T[];
};

/**
 * 把草稿接到一份新的佇列上：next 與草稿出發時的 base 按播放鍵是同一串（只是有的條目換了新物件——每次開播都會把
 * 正在播的那首換成新物件）時，草稿裡的條目換成 next 裡對應位置的物件；順序真的變了（入隊、移除、換歌單）時 null。
 */
export const rebaseOrder = <T>(
    base: readonly T[],
    order: readonly T[],
    next: readonly T[],
    keyOf: (item: T) => string,
): T[] | null => {
    if (base === next) return order as T[];
    if (base.length !== next.length || order.length !== base.length) return null;
    if (!base.every((item, index) => keyOf(item) === keyOf(next[index]))) return null;
    const swap = new Map<T, T>();
    base.forEach((item, index) => swap.set(item, next[index]));
    const rebased: T[] = [];
    for (const item of order) {
        const replacement = swap.get(item);
        if (replacement === undefined) return null;
        rebased.push(replacement);
    }
    return rebased;
};
