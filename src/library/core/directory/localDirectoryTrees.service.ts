import type { LocalSong } from '../../../types';
import type { LibraryDirectoryNode } from './directory.contract';
import type { LibraryLocalDirectoryTreesResource, LibraryLocalDirectoryTreesSnapshot } from '../home/homeModel.contract';

// src/library/core/directory/localDirectoryTrees.service.ts
// 本地資料夾樹（原 LocalGrid3DView 自己用 loadLocalLibraryDirectoryTrees 讀的元件狀態）：按匯入根的快照與曲庫建樹，
// 本地資料夾的批次面板與以後的 TUI 目錄樹都讀它。每次 load 領一個 generation，晚到的舊讀取丟掉（原先按完成順序覆蓋）；
// 讀失敗記警告、樹為空。讀取經注入的 loadTrees（預設裝配在 localDirectoryTreesDeps）。
// 資源由首頁宿主持有：顯示本地頁籤的 surface 用 ensure(曲庫)，同一份曲庫讀過就不再讀（換 suite 不重新讀），
// 曲庫換了新陣列就重讀；宿主在離開本地頁籤或首頁時 invalidate（與原先隨檢視解除安裝、回來重讀一致）。

export type LocalDirectoryTreesDeps = {
    loadTrees(songs?: LocalSong[]): Promise<LibraryDirectoryNode[]>;
};

export const createLocalDirectoryTrees = (deps: LocalDirectoryTreesDeps): LibraryLocalDirectoryTreesResource => {
    let snapshot: LibraryLocalDirectoryTreesSnapshot = { trees: [], loaded: false };
    let generation = 0;
    /** 最近一次按哪份曲庫發起讀取（ensure 據此判斷要不要再讀）；作廢後為 null。 */
    let requestedSongs: readonly LocalSong[] | null = null;
    let inFlight: Promise<void> = Promise.resolve();
    const listeners = new Set<() => void>();

    const commit = (next: LibraryLocalDirectoryTreesSnapshot) => {
        snapshot = next;
        listeners.forEach(listener => listener());
    };

    const resource: LibraryLocalDirectoryTreesResource = {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        load: (songs) => {
            // 不帶曲庫的讀取（服務自己讀曲庫）不改變「按哪份曲庫讀過」：曲庫沒變時之後的 ensure 仍不必再讀。
            if (songs) requestedSongs = songs;
            inFlight = load(songs);
            return inFlight;
        },
        ensure: songs => (requestedSongs === songs ? inFlight : resource.load(songs)),
        invalidate: () => {
            requestedSongs = null;
        },
    };

    /** 讀一次樹：領一個 generation，晚到的舊讀取丟掉。 */
    async function load(songs?: readonly LocalSong[]): Promise<void> {
        const ticket = ++generation;
        let trees: LibraryDirectoryNode[];
        try {
            trees = await deps.loadTrees(songs ? [...songs] : undefined);
        } catch (error) {
            console.warn('[LibraryHome] Failed to load directory snapshots:', error);
            trees = [];
        }
        if (ticket !== generation) return;
        commit({ trees, loaded: true });
    }

    return resource;
};
