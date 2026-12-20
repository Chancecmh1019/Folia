// src/services/foliaPlaylist/foliaPlaylistPositions.ts
// 條目在歌單裡的位置號（純函式）。位置號是留著空隙的整數：新加的條目排在最後，號是「最大的號 + 步長」；
// 重排時只給挪了地方的條目換號——沒挪的那些（新順序裡原來的先後沒變的最長的一串）號不動，挪了的在兩邊
// 沒挪的條目的號之間取整數。兩個號之間的空隙裝不下要放進去的條目時，整張歌單重新編號（每條都要重寫一次）。

/** 相鄰兩條的號差這麼多：兩條之間能再插進 1023 條而不用整張重編。 */
export const FOLIA_POSITION_STEP = 1024;

/** 追加 count 條時它們的號：接在 lastPosition 後面（歌單是空的傳 null）。 */
export const appendPositions = (lastPosition: number | null, count: number): number[] => {
    const base = lastPosition ?? 0;
    return Array.from({ length: count }, (_, index) => base + (index + 1) * FOLIA_POSITION_STEP);
};

/** 整張重新編號：第 n 條（從 0 數）是 (n + 1) × 步長。 */
export const renumberedPositions = (count: number): number[] => appendPositions(null, count);

// 最長遞增子序列裡的下標（values 兩兩不同）。O(n log n)。
const longestIncreasingRun = (values: readonly number[]): Set<number> => {
    const tails: number[] = [];
    const before = new Array<number>(values.length).fill(-1);
    values.forEach((value, index) => {
        let low = 0;
        let high = tails.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (values[tails[middle]] < value) low = middle + 1;
            else high = middle;
        }
        if (low > 0) before[index] = tails[low - 1];
        tails[low] = index;
    });
    const kept = new Set<number>();
    for (let index = tails.length > 0 ? tails[tails.length - 1] : -1; index !== -1; index = before[index]) kept.add(index);
    return kept;
};

export type FoliaReorderPlan =
    /** 只有這些 key 要換號。 */
    | { kind: 'move'; positions: Map<string, number> }
    /** 空隙不夠：每條都換號，按新的順序。 */
    | { kind: 'renumber'; positions: Map<string, number> };

/**
 * 重排要改哪些條目的號。current 是歌單現在的條目（按位置號從小到大），orderedKeys 是它們的 key 的一個排列。
 * 呼叫方保證是排列；順序沒變時返回一個空的 move。
 */
export const planReorder = (current: ReadonlyArray<{ key: string; position: number }>, orderedKeys: readonly string[]): FoliaReorderPlan => {
    const indexByKey = new Map(current.map((item, index) => [item.key, index]));
    const oldIndexes = orderedKeys.map(key => indexByKey.get(key) as number);
    const kept = longestIncreasingRun(oldIndexes);
    const positions = new Map<string, number>();
    const renumber = (): FoliaReorderPlan => {
        const fresh = renumberedPositions(orderedKeys.length);
        return { kind: 'renumber', positions: new Map(orderedKeys.map((key, index) => [key, fresh[index]])) };
    };

    let at = 0;
    // 上一條沒挪的條目的號；最前面那一段之前沒有。
    let lower: number | null = null;
    while (at < orderedKeys.length) {
        if (kept.has(at)) {
            lower = current[oldIndexes[at]].position;
            at += 1;
            continue;
        }
        let end = at;
        while (end < orderedKeys.length && !kept.has(end)) end += 1;
        const count = end - at;
        const upper = end < orderedKeys.length ? current[oldIndexes[end]].position : null;
        for (let index = 0; index < count; index += 1) {
            let position: number;
            if (lower !== null && upper !== null) {
                // 夾在兩條沒挪的中間：空隙裡均勻地取整數，裝不下就整張重編。
                if (upper - lower - 1 < count) return renumber();
                position = lower + Math.floor(((upper - lower) * (index + 1)) / (count + 1));
            } else if (upper !== null) {
                position = upper - (count - index) * FOLIA_POSITION_STEP;
            } else {
                position = (lower ?? 0) + (index + 1) * FOLIA_POSITION_STEP;
            }
            if (!Number.isSafeInteger(position)) return renumber();
            positions.set(orderedKeys[at + index], position);
        }
        at = end;
    }
    return { kind: 'move', positions };
};
