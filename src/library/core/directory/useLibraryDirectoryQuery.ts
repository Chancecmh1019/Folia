import { useCallback, useMemo } from 'react';
import type { LibraryQueryPort } from '../shared/session.contract';
import { getLibraryDirectorySession, useLibraryDirectorySessionStore } from './useLibraryDirectorySessionStore';

// src/library/core/directory/useLibraryDirectoryQuery.ts
// 目錄的篩選詞讀寫目錄會話（不是元件狀態）。鍵入仍交給命令面板：renderer 把這裡的埠連同自己的 anchor
// 交給 useGridCommandFilter 註冊（與集合的 useLibrarySessionQuery 同一個做法）。

export const useLibraryDirectoryQuery = (sessionId: string) => {
    const query = useLibraryDirectorySessionStore(state => state.sessions[sessionId]?.query ?? '');
    const setQuery = useCallback(
        (next: string) => useLibraryDirectorySessionStore.getState().setQuery(sessionId, next),
        [sessionId],
    );
    // 埠每次現讀會話，命令面板拿到的總是最新的篩選詞。
    const port = useMemo<LibraryQueryPort>(() => ({
        getQuery: () => getLibraryDirectorySession(sessionId).query,
        setQuery,
    }), [sessionId, setQuery]);

    return { query, setQuery, port };
};
