import { useMemo } from 'react';
import type { LibraryDirectoryBatchScope, LibraryDirectoryItem, LibraryDirectoryVisibilityMode } from './directory.contract';
import { resolveDirectoryBatchContext, resolveDirectoryBatchScope } from './directoryBatch';

// src/library/core/directory/useLibraryDirectoryScope.ts
// 目錄此刻顯示哪些條目、批次範圍是哪些：可見（去隱藏）→ 篩選 → 選中（純規則在 core/directory/directoryBatch）。
// query 由呼叫方給（網格傳 useDeferredValue 之後的篩選詞，鍵入時不卡渲染）。

const NO_SELECTION: ReadonlySet<string> = new Set();

export const useLibraryDirectoryScope = <TItem extends LibraryDirectoryItem>({
    items,
    hiddenIds,
    visibilityMode,
    query,
    selectedIds,
}: {
    items: readonly TItem[];
    hiddenIds: ReadonlySet<string>;
    visibilityMode: LibraryDirectoryVisibilityMode;
    query: string;
    selectedIds: ReadonlySet<string>;
}): LibraryDirectoryBatchScope<TItem> => {
    // 分兩段記憶：選擇變了只重算範圍，displayItems 的身份不變（下游的卡片列表不重建）。
    const { visibleItems, displayItems } = useMemo(
        () => resolveDirectoryBatchScope({ items, hiddenIds, visibilityMode, query, selectedIds: NO_SELECTION }),
        [hiddenIds, items, query, visibilityMode],
    );
    const context = useMemo(
        () => resolveDirectoryBatchContext(displayItems, selectedIds),
        [displayItems, selectedIds],
    );
    return useMemo(() => ({ visibleItems, displayItems, context }), [context, displayItems, visibleItems]);
};
