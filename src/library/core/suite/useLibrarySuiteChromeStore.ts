import { create } from 'zustand';
import type { LibrarySuiteChromeHandle } from './suiteChrome.contract';

// src/library/core/suite/useLibrarySuiteChromeStore.ts
// 命令面板此刻能操作的 suite 外觀（B2）：哪套 suite 的外觀在前臺、它的外觀動作能不能做、怎麼做。
// 與 grid / directory / artist surface 同一個做法：只有正在互動的那一份註冊；註冊頂替之前的持有者，舊例項晚一步
// 解除安裝時不會登出已經接手的新例項（換 suite 時兩套元件的解除安裝與掛載順序不保證）。

type LibrarySuiteChromeState = {
    chrome: LibrarySuiteChromeHandle | null;
    /** 返回登出函式。註冊會頂替之前的持有者。 */
    registerChrome: (handle: LibrarySuiteChromeHandle) => () => void;
};

export const useLibrarySuiteChromeStore = create<LibrarySuiteChromeState>((set, get) => ({
    chrome: null,
    registerChrome: (handle) => {
        set({ chrome: handle });
        return () => {
            if (get().chrome === handle) {
                set({ chrome: null });
            }
        };
    },
}));

/** 註冊 suite 外觀（動作，不需要訂閱）。 */
export const registerLibrarySuiteChrome: LibrarySuiteChromeState['registerChrome'] = (handle) => (
    useLibrarySuiteChromeStore.getState().registerChrome(handle)
);
