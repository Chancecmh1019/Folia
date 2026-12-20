import { create } from 'zustand';
import type { LibraryDirectorySurfaceHandle } from './directory.contract';

// src/library/core/directory/useLibraryDirectorySurfaceStore.ts
// 命令面板此刻能操作的首頁目錄（網格里是開啟著的 GridMap）。與集合的 grid surface（stores/useGridSurfaceStore）
// 分開：目錄的動作是批選與隱藏，集合的是排序、面板和維護，兩套命令各自判斷，互不摻和。
// 只有正在互動的那個目錄註冊；舊例項晚一步解除安裝時不會登出已經接手的新例項。

type LibraryDirectorySurfaceState = {
    directorySurface: LibraryDirectorySurfaceHandle | null;
    /** 返回登出函式。註冊會頂替之前的持有者。 */
    registerDirectorySurface: (handle: LibraryDirectorySurfaceHandle) => () => void;
};

export const useLibraryDirectorySurfaceStore = create<LibraryDirectorySurfaceState>((set, get) => ({
    directorySurface: null,
    registerDirectorySurface: (handle) => {
        set({ directorySurface: handle });
        return () => {
            if (get().directorySurface === handle) {
                set({ directorySurface: null });
            }
        };
    },
}));

/** 註冊目錄 surface（動作，不需要訂閱）。 */
export const registerLibraryDirectorySurface: LibraryDirectorySurfaceState['registerDirectorySurface'] = (handle) => (
    useLibraryDirectorySurfaceStore.getState().registerDirectorySurface(handle)
);
