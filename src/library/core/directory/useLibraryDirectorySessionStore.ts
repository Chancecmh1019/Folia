import { create } from 'zustand';
import type { LibraryDirectorySession, LibraryDirectoryVisibilityMode } from './directory.contract';
import {
    EMPTY_DIRECTORY_SESSION,
    replaceDirectorySelection,
    setDirectorySelection,
    toggleDirectorySelection,
} from './directorySession';

// src/library/core/directory/useLibraryDirectorySessionStore.ts
// 首頁目錄的瀏覽會話：篩選詞、按穩定 id 的批選、隱藏檢視（manage / manage-hidden-only）。原來是 GridMap 的
// 元件狀態；提到這裡後網格的 GridMap 與 TUI 的目錄列表讀寫同一份，換 suite 不丟。
//
// 會話按目錄 key 分開（core/directory/directorySession 的 directoryKey），只在記憶體裡。生命週期跟著「目錄被開啟 / 關閉」
// 這個語義動作，不跟某個 suite 的元件掛載：
// - openDirectory(key)：首頁上打開了這個目錄（網格開啟 GridMap；TUI 的目錄檢視一直開著，顯示哪個目錄就開啟哪個）。
//   已經是開啟著的那個目錄時什麼都不做（換 suite 時新 suite 接著用同一份會話）；開啟別的目錄會先關掉之前開啟的那個，
//   新目錄從空會話開始。
// - closeDirectory(key)：關掉目錄（網格關 GridMap——退場動畫結束之後才清，地圖還在淡出時篩選結果不能先跳回全部；
//   TUI 在列表裡按 Esc 關閉目錄；首頁整個離開時宿主關掉開啟著的那個）。關掉就丟掉整個會話：
//   「關閉 GridMap 即丟掉篩選」（P3.0 鎖定）在兩個 suite 裡是同一條規則。
// - 網格開啟 / 關閉批次面板時清掉選擇與隱藏檢視（resetSelection）是網格自己的規則，不屬於目錄的開關。

type LibraryDirectorySessionState = {
    sessions: Record<string, LibraryDirectorySession>;
    /** 首頁上此刻開啟著的目錄（沒有為 null）。同一時間只開一個。 */
    openDirectoryKey: string | null;
    /** 開啟一個目錄：已經開啟著時保留會話；否則關掉之前開啟的那個，從空會話開始。 */
    openDirectory: (sessionId: string) => void;
    /** 關掉一個目錄並丟掉它的會話（它是開啟著的那個時同時清掉 openDirectoryKey）。 */
    closeDirectory: (sessionId: string) => void;
    setQuery: (sessionId: string, query: string) => void;
    /** 選中或取消一批條目。 */
    setSelected: (sessionId: string, itemIds: readonly string[], selected: boolean) => void;
    toggleSelected: (sessionId: string, itemId: string) => void;
    /** 用一組 id 替換整個選擇（全選篩選結果用它）。 */
    replaceSelection: (sessionId: string, itemIds: readonly string[]) => void;
    setVisibilityMode: (sessionId: string, mode: LibraryDirectoryVisibilityMode) => void;
    /** 清空選擇並回到瀏覽檢視（開啟 / 關閉批次面板時）。篩選詞保留。 */
    resetSelection: (sessionId: string) => void;
    /** 丟掉整個會話（不改變哪個目錄開啟著）。 */
    clearSession: (sessionId: string) => void;
};

export const useLibraryDirectorySessionStore = create<LibraryDirectorySessionState>((set, get) => {
    // 變換沒改動會話（返回同一個物件）就不寫、不通知訂閱者。
    const update = (sessionId: string, change: (session: LibraryDirectorySession) => LibraryDirectorySession) => {
        const current = get().sessions[sessionId] ?? EMPTY_DIRECTORY_SESSION;
        const next = change(current);
        if (next === current) return;
        set(state => ({ sessions: { ...state.sessions, [sessionId]: next } }));
    };

    const dropSessions = (ids: readonly (string | null)[], openDirectoryKey: string | null) => set(state => {
        const sessions = { ...state.sessions };
        ids.forEach(id => {
            if (id !== null) delete sessions[id];
        });
        return { sessions, openDirectoryKey };
    });

    return {
        sessions: {},
        openDirectoryKey: null,
        openDirectory: (sessionId) => {
            const current = get().openDirectoryKey;
            if (current === sessionId) return;
            dropSessions([current, sessionId], sessionId);
        },
        closeDirectory: (sessionId) => {
            const current = get().openDirectoryKey;
            if (current !== sessionId && !get().sessions[sessionId]) return;
            dropSessions([sessionId], current === sessionId ? null : current);
        },
        setQuery: (sessionId, query) => update(sessionId, session => (
            session.query === query ? session : { ...session, query }
        )),
        setSelected: (sessionId, itemIds, selected) => update(sessionId, session => setDirectorySelection(session, itemIds, selected)),
        toggleSelected: (sessionId, itemId) => update(sessionId, session => toggleDirectorySelection(session, itemId)),
        replaceSelection: (sessionId, itemIds) => update(sessionId, session => replaceDirectorySelection(session, itemIds)),
        setVisibilityMode: (sessionId, mode) => update(sessionId, session => (
            session.visibilityMode === mode ? session : { ...session, visibilityMode: mode }
        )),
        resetSelection: (sessionId) => update(sessionId, session => (
            session.selectedIds.length === 0 && session.visibilityMode === 'browse'
                ? session
                : { ...session, selectedIds: [], visibilityMode: 'browse' }
        )),
        clearSession: (sessionId) => {
            if (!get().sessions[sessionId]) return;
            set(state => {
                const sessions = { ...state.sessions };
                delete sessions[sessionId];
                return { sessions };
            });
        },
    };
});

/** 關掉此刻開啟著的目錄（首頁整個離開時，宿主調）。 */
export const closeOpenLibraryDirectory = (): void => {
    const { openDirectoryKey, closeDirectory } = useLibraryDirectorySessionStore.getState();
    if (openDirectoryKey !== null) closeDirectory(openDirectoryKey);
};

/** 現讀一個目錄會話（沒有就是空會話）。 */
export const getLibraryDirectorySession = (sessionId: string): LibraryDirectorySession => (
    useLibraryDirectorySessionStore.getState().sessions[sessionId] ?? EMPTY_DIRECTORY_SESSION
);
