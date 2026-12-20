import { create } from 'zustand';
import type { LibraryBrowseSession } from './session.contract';

// src/library/core/shared/useLibraryBrowseSessionStore.ts
// 集合的瀏覽會話：篩選詞和語義焦點（條目鍵）。跨 renderer 保留——從網格切到列表再切回來，
// 篩選和「看到哪首」都還在。佈局座標（網格的拖拽位置）不在這裡，由各 renderer 自己存。
//
// 只在記憶體裡：頁面重新整理本來就不會恢復開啟的集合（啟動時會替換掉歷史記錄）。會話按集合身份分開，
// 返回按鈕會清掉它（與原先清掉網格恢復記錄一致），Escape 與瀏覽器後退則保留。P4.5 起「返回按鈕 = 完成」由宿主
// 統一執行（library/app 的 GridViewOverlayHost：清會話 + 讓每套 suite 忘掉佈局記錄），不再寫在各 suite 的按鈕裡。
//
// 清掉之後，正在離開的那一層解除安裝時可能還想把焦點寫回（TUI 的解除安裝寫回）：每次清會話把這個鍵的「代」加一，
// 離開時的寫回帶著掛載時的代（getLibrarySessionGeneration），代變了就不寫，免得把剛清掉的會話又寫出來。

const MAX_SESSIONS = 32;

/** 每個會話鍵被清過幾次（「完成」一次加一）；只在記憶體裡，不進 store 狀態（不觸發訂閱者）。 */
const sessionGenerations = new Map<string, number>();

/** 這個會話鍵現在的代。離開時的寫回先比一比：掛載以來被清過（使用者點了返回按鈕），就不寫。 */
export const getLibrarySessionGeneration = (sessionKey: string): number => sessionGenerations.get(sessionKey) ?? 0;
const EMPTY_SESSION: LibraryBrowseSession = { query: '', focusedEntryKey: null };

type LibraryBrowseSessionState = {
    sessions: Record<string, LibraryBrowseSession>;
    /** 最近使用在後；超過上限時從前面丟。 */
    order: string[];
    setQuery: (sessionKey: string, query: string) => void;
    setFocusedEntry: (sessionKey: string, focusedEntryKey: string | null) => void;
    clearSession: (sessionKey: string) => void;
};

// 寫一條會話並把它挪到最近使用的位置；超出上限時丟掉最久沒用的。
const writeSession = (
    state: Pick<LibraryBrowseSessionState, 'sessions' | 'order'>,
    sessionKey: string,
    patch: Partial<LibraryBrowseSession>,
): Pick<LibraryBrowseSessionState, 'sessions' | 'order'> => {
    const sessions = { ...state.sessions, [sessionKey]: { ...(state.sessions[sessionKey] ?? EMPTY_SESSION), ...patch } };
    const order = [...state.order.filter(key => key !== sessionKey), sessionKey];
    while (order.length > MAX_SESSIONS) {
        const dropped = order.shift()!;
        delete sessions[dropped];
    }
    return { sessions, order };
};

export const useLibraryBrowseSessionStore = create<LibraryBrowseSessionState>((set, get) => ({
    sessions: {},
    order: [],
    setQuery: (sessionKey, query) => {
        if ((get().sessions[sessionKey]?.query ?? '') === query) return;
        set(state => writeSession(state, sessionKey, { query }));
    },
    setFocusedEntry: (sessionKey, focusedEntryKey) => {
        if ((get().sessions[sessionKey]?.focusedEntryKey ?? null) === focusedEntryKey) return;
        set(state => writeSession(state, sessionKey, { focusedEntryKey }));
    },
    clearSession: (sessionKey) => {
        // 沒有會話也要換代：正在離開的那一層可能馬上就要寫回焦點。
        sessionGenerations.set(sessionKey, getLibrarySessionGeneration(sessionKey) + 1);
        if (!get().sessions[sessionKey]) return;
        set(state => {
            const sessions = { ...state.sessions };
            delete sessions[sessionKey];
            return { sessions, order: state.order.filter(key => key !== sessionKey) };
        });
    },
}));

export const getLibraryBrowseSession = (sessionKey: string): LibraryBrowseSession => (
    useLibraryBrowseSessionStore.getState().sessions[sessionKey] ?? EMPTY_SESSION
);

// renderer 把「當前看到哪首」寫回會話的時機：網格只在點卡片、巢狀跳轉時持久化焦點，切 renderer
// 之前要額外問它一次。每個會話只認最後註冊的那個 renderer，舊例項解除安裝時不會登出新例項。
const sessionFlushers = new Map<string, () => void>();

/** 註冊「把焦點寫回會話」的回撥，返回登出函式。 */
export const registerLibrarySessionFlush = (sessionKey: string, flush: () => void): (() => void) => {
    sessionFlushers.set(sessionKey, flush);
    return () => {
        if (sessionFlushers.get(sessionKey) === flush) {
            sessionFlushers.delete(sessionKey);
        }
    };
};

export const flushLibrarySession = (sessionKey: string): void => {
    sessionFlushers.get(sessionKey)?.();
};
