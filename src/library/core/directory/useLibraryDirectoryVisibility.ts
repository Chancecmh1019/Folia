import { useCallback } from 'react';
import type { LibraryDirectoryVisibilityMode } from './directory.contract';
import { EMPTY_DIRECTORY_SESSION, toggleHiddenOnlyMode, toggleManageHiddenMode } from './directorySession';
import { getLibraryDirectorySession, useLibraryDirectorySessionStore } from './useLibraryDirectorySessionStore';

// src/library/core/directory/useLibraryDirectoryVisibility.ts
// 目錄的隱藏檢視（browse / manage / manage-hidden-only）讀寫目錄會話。「管理隱藏」在網格里是 GridMap 側面板的
// 隱藏編輯模式；命令面板的「管理隱藏」與面板按鈕走同一個切換。

export const useLibraryDirectoryVisibility = (sessionId: string) => {
    const visibilityMode = useLibraryDirectorySessionStore(
        state => (state.sessions[sessionId] ?? EMPTY_DIRECTORY_SESSION).visibilityMode,
    );
    const setVisibilityMode = useCallback(
        (mode: LibraryDirectoryVisibilityMode) => useLibraryDirectorySessionStore.getState().setVisibilityMode(sessionId, mode),
        [sessionId],
    );
    const toggleManageHidden = useCallback(
        () => setVisibilityMode(toggleManageHiddenMode(getLibraryDirectorySession(sessionId).visibilityMode)),
        [sessionId, setVisibilityMode],
    );
    const toggleHiddenOnly = useCallback(
        () => setVisibilityMode(toggleHiddenOnlyMode(getLibraryDirectorySession(sessionId).visibilityMode)),
        [sessionId, setVisibilityMode],
    );

    return { visibilityMode, setVisibilityMode, toggleManageHidden, toggleHiddenOnly };
};
