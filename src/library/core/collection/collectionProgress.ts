// src/library/core/collection/collectionProgress.ts
// 大歌單要分幾十頁補齊，只寫「載入中」使用者會以為歌丟了；拿得到總數就把「已載入 / 總數」寫出來。
// 返回已本地化的數字串，文案由各個 renderer 自己翻譯。

export type CollectionSyncCounts = { loaded: string; total: string };

/**
 * 拿得到有效總數時返回進度計數，否則返回 null（介面退回「載入中」）。已載入的超過總數（集合描述裡的曲目數過期了，
 * 補頁照樣讀下去）時總數已經不可信，也退回「載入中」，不寫「180 / 150」。
 */
export const resolveCollectionSyncCounts = (
    loadedCount: number,
    totalCount: number | undefined,
): CollectionSyncCounts | null => (
    typeof totalCount === 'number' && totalCount > 0 && loadedCount <= totalCount
        ? { loaded: loadedCount.toLocaleString(), total: totalCount.toLocaleString() }
        : null
);
