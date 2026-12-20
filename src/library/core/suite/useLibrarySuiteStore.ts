import { create } from 'zustand';
import type { LibrarySuiteId } from './suite.contract';
import { LIBRARY_SUITE_INITIAL_CHOICE } from './librarySuites';

// src/library/core/suite/useLibrarySuiteStore.ts
// 集合瀏覽用哪套 UI suite 展示（R3 之前是 useLibraryRendererStore 的 renderer）。
// B0 起是正式設定項（介面設定的「資料庫介面」與命令面板），選擇持久化到 localStorage（`library_suite`），
// 但只在使用者主動選擇時寫入：沒有記錄時用初始選擇（LIBRARY_SUITE_INITIAL_CHOICE）作初值，所以初始選擇改了，
// 沒選過的人會跟著走。不進外觀配置的匯入匯出（介面偏好，不是視覺調參）。
// 合法的 id 由 registry 決定（state 不 import registry）：這裡存的可能是當前建置裡沒有的 suite（初始選擇、舊版本的記錄），
// 渲染照常經 registry 回退；展示「當前 suite」的地方要用 registry 的 resolveActiveLibrarySuiteId 解析出實際生效的那套。
// 切換走 app/switchLibrarySuite，它會先校驗。

const LIBRARY_SUITE_STORAGE_KEY = 'library_suite';

const readStoredSuite = (): LibrarySuiteId | null => {
    if (typeof window === 'undefined') return null;
    try {
        const stored = localStorage.getItem(LIBRARY_SUITE_STORAGE_KEY);
        return stored ? stored : null;
    } catch {
        return null;
    }
};

const writeStoredSuite = (suite: LibrarySuiteId) => {
    try {
        localStorage.setItem(LIBRARY_SUITE_STORAGE_KEY, suite);
    } catch {
        // Keep the choice for this session when storage is unavailable.
    }
};

type LibrarySuiteState = {
    /** 選中的 suite（使用者的選擇或初始選擇），不一定可用；實際生效的經 registry 解析。 */
    suite: LibrarySuiteId;
    /** 使用者選擇：寫入儲存。只由 app/switchLibrarySuite（設定、命令面板、DEV 浮層）與探針呼叫。 */
    setSuite: (suite: LibrarySuiteId) => void;
    /** 從儲存重新讀一遍（儲存被別處改寫、或探針模擬重啟時用）；沒有記錄時回到初始選擇。 */
    hydrate: () => void;
};

export const useLibrarySuiteStore = create<LibrarySuiteState>(set => ({
    suite: readStoredSuite() ?? LIBRARY_SUITE_INITIAL_CHOICE,
    setSuite: (suite) => {
        writeStoredSuite(suite);
        set({ suite });
    },
    hydrate: () => set({ suite: readStoredSuite() ?? LIBRARY_SUITE_INITIAL_CHOICE }),
}));
