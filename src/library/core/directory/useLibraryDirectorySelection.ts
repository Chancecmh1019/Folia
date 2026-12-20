import { useCallback, useMemo } from 'react';
import { EMPTY_DIRECTORY_SESSION } from './directorySession';
import { useLibraryDirectorySessionStore } from './useLibraryDirectorySessionStore';

// src/library/core/directory/useLibraryDirectorySelection.ts
// 目錄的批選（按穩定條目 id）讀寫目錄會話。renderer 拿到的是 id 集合與幾個寫法；
// 批次範圍怎麼從選擇推出來見 useLibraryDirectoryScope / core/directory/directoryBatch。

export const useLibraryDirectorySelection = (sessionId: string) => {
    const ids = useLibraryDirectorySessionStore(state => (state.sessions[sessionId] ?? EMPTY_DIRECTORY_SESSION).selectedIds);
    const selectedIds = useMemo<ReadonlySet<string>>(() => new Set(ids), [ids]);
    const store = useLibraryDirectorySessionStore.getState;

    const setSelected = useCallback(
        (itemIds: readonly string[], selected: boolean) => store().setSelected(sessionId, itemIds, selected),
        [sessionId, store],
    );
    const toggleSelected = useCallback((itemId: string) => store().toggleSelected(sessionId, itemId), [sessionId, store]);
    const replaceSelection = useCallback(
        (itemIds: readonly string[]) => store().replaceSelection(sessionId, itemIds),
        [sessionId, store],
    );
    /** 清空選擇並回到瀏覽檢視（開啟 / 關閉批次面板時）。 */
    const resetSelection = useCallback(() => store().resetSelection(sessionId), [sessionId, store]);

    return { selectedIds, setSelected, toggleSelected, replaceSelection, resetSelection };
};
