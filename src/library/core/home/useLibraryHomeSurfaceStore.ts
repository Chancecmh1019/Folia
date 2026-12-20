import { create } from 'zustand';
import type { LibraryHomeListHandle, LibraryHomeTabsHandle } from './homeModel.contract';

// src/library/core/home/useLibraryHomeSurfaceStore.ts
// 首頁此刻掛著的頁籤條與列表（任何 suite 的首頁都註冊，見 core/home/useLibraryHomeSurfaceRegistration）。
// 讀的人（行為探針，以後的命令面板）只經控制程式碼拿首頁模型的狀態、調首頁動作，不讀元件樹。
// 與目錄 surface（useLibraryDirectorySurfaceStore）同一個做法：註冊頂替之前的持有者，舊例項晚一步登出時
// 不會登出已經接手的新例項。

type LibraryHomeSurfaceState = {
    tabs: LibraryHomeTabsHandle | null;
    list: LibraryHomeListHandle | null;
    /** 返回登出函式。 */
    registerTabs: (handle: LibraryHomeTabsHandle) => () => void;
    registerList: (handle: LibraryHomeListHandle) => () => void;
};

export const useLibraryHomeSurfaceStore = create<LibraryHomeSurfaceState>((set, get) => ({
    tabs: null,
    list: null,
    registerTabs: (handle) => {
        set({ tabs: handle });
        return () => {
            if (get().tabs === handle) set({ tabs: null });
        };
    },
    registerList: (handle) => {
        set({ list: handle });
        return () => {
            if (get().list === handle) set({ list: null });
        };
    },
}));
