import { useCallback, useMemo } from 'react';
import type { LibraryQueryPort } from './session.contract';
import { getLibraryBrowseSession, useLibraryBrowseSessionStore } from './useLibraryBrowseSessionStore';

// src/library/core/shared/useLibrarySessionQuery.ts
// renderer 的篩選詞讀寫會話，而不是自己的元件狀態：換 renderer 時篩選還在。鍵入仍交給命令面板：
// renderer 把這裡給出的 LibraryQueryPort 連同自己的 anchor 交給 useGridCommandFilter 註冊（anchor 是 DOM，
// 只屬於 renderer，core 不碰）；掛載時會話裡已有篩選就把篩選框帶出來，也在那裡（reopenIfFiltered）。

export const useLibrarySessionQuery = (sessionKey: string) => {
    const query = useLibraryBrowseSessionStore(state => state.sessions[sessionKey]?.query ?? '');
    const setQuery = useCallback(
        (next: string) => useLibraryBrowseSessionStore.getState().setQuery(sessionKey, next),
        [sessionKey],
    );
    // 埠每次現讀會話，命令面板拿到的總是最新的篩選詞（不經過某一次渲染的閉包）。
    const port = useMemo<LibraryQueryPort>(() => ({
        getQuery: () => getLibraryBrowseSession(sessionKey).query,
        setQuery,
    }), [sessionKey, setQuery]);

    return { query, setQuery, port };
};
