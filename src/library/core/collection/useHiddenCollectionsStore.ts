import { create } from 'zustand';
import type { LibraryHiddenCollections, LibraryHiddenScope } from '../directory/directory.contract';
import { parseHiddenCollections, setHiddenCollection, toggleHiddenCollection } from '../directory/directoryVisibility';

// src/library/core/collection/useHiddenCollectionsStore.ts
// 首頁目錄的隱藏項（產品語義見 core/directory/directoryVisibility 的檔案頭）。原來是 DesktopGrid3DSurface 的元件狀態，
// 每次掛載讀一遍 localStorage；提到 store 後網格滑條、GridMap 和以後的 TUI 目錄讀同一份。
// localStorage 鍵與格式原樣保留（`Record<scope, id[]>`），已有的隱藏不會丟。
// 這裡不判斷條目能不能隱藏——呼叫方先用 isHideableDirectoryItem 把關（store 只認作用域與 id）。

const HIDDEN_COLLECTIONS_STORAGE_KEY = 'hidden_grid_playlists';

const readStoredHiddenCollections = (): LibraryHiddenCollections => {
    if (typeof window === 'undefined') return {};
    try {
        const stored = localStorage.getItem(HIDDEN_COLLECTIONS_STORAGE_KEY);
        return parseHiddenCollections(stored ? JSON.parse(stored) : {});
    } catch {
        return {};
    }
};

const writeStoredHiddenCollections = (table: LibraryHiddenCollections) => {
    try {
        localStorage.setItem(HIDDEN_COLLECTIONS_STORAGE_KEY, JSON.stringify(table));
    } catch {
        // Keep the visibility change for this session when storage is unavailable.
    }
};

type HiddenCollectionsState = {
    /** 作用域 → 隱藏的條目 id；與儲存裡的格式相同。 */
    hiddenByScope: LibraryHiddenCollections;
    toggleHidden: (scope: LibraryHiddenScope, id: string) => void;
    setHidden: (scope: LibraryHiddenScope, id: string, hidden: boolean) => void;
    /** 從儲存重新讀一遍（儲存被別處改寫、或探針模擬重啟時用）。 */
    hydrate: () => void;
};

export const useHiddenCollectionsStore = create<HiddenCollectionsState>((set, get) => {
    // 狀態沒變就不寫儲存、不通知訂閱者。
    const commit = (next: LibraryHiddenCollections) => {
        if (next === get().hiddenByScope) return;
        writeStoredHiddenCollections(next);
        set({ hiddenByScope: next });
    };

    return {
        hiddenByScope: readStoredHiddenCollections(),
        toggleHidden: (scope, id) => commit(toggleHiddenCollection(get().hiddenByScope, scope, id)),
        setHidden: (scope, id, hidden) => commit(setHiddenCollection(get().hiddenByScope, scope, id, hidden)),
        hydrate: () => set({ hiddenByScope: readStoredHiddenCollections() }),
    };
});
