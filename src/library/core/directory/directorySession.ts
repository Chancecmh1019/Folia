import type {
    LibraryDirectoryRef,
    LibraryDirectorySession,
    LibraryDirectoryVisibilityMode,
} from './directory.contract';

// src/library/core/directory/directorySession.ts
// 目錄會話的純規則：目錄 key（會話按它分開）與會話的變換（篩選詞、按 id 的批選、隱藏檢視）。
// 狀態本身在 core/directory/useLibraryDirectorySessionStore；這裡不讀 store，store 與探針、單測共用這些變換。

/** 首頁目錄的會話 key：`home:local:folders`、`home:online:${providerId}:playlists`、`home:navidrome:${section}`。 */
export const directoryKey = (ref: LibraryDirectoryRef): string => {
    switch (ref.source) {
        case 'online': return `home:online:${ref.providerId}:${ref.section}`;
        case 'local': return `home:local:${ref.section}`;
        case 'navidrome': return `home:navidrome:${ref.section}`;
    }
    return 'home:unknown';
};

/** 沒有宣告自己是哪個目錄的首頁列表落在這裡（與隱藏項作用域的 default 同義）。 */
export const DEFAULT_DIRECTORY_SESSION_ID = 'home:default';

export const EMPTY_DIRECTORY_SESSION: LibraryDirectorySession = Object.freeze({
    query: '',
    selectedIds: Object.freeze([]) as readonly string[],
    visibilityMode: 'browse',
});

/** 會話裡有沒有要帶給另一套 suite 看的東西（篩選詞、選擇或管理隱藏檢視）。 */
export const hasDirectorySessionState = (session: LibraryDirectorySession): boolean => (
    session.query !== '' || session.selectedIds.length > 0 || session.visibilityMode !== 'browse'
);

/** 選中或取消一批條目；選中的追加在後（已選的保留原位置），取消的移除。沒變化時返回原會話。 */
export const setDirectorySelection = (
    session: LibraryDirectorySession,
    itemIds: readonly string[],
    selected: boolean,
): LibraryDirectorySession => {
    const current = new Set(session.selectedIds);
    if (selected) {
        const added = itemIds.filter((id, index) => !current.has(id) && itemIds.indexOf(id) === index);
        return added.length === 0 ? session : { ...session, selectedIds: [...session.selectedIds, ...added] };
    }
    const removing = new Set(itemIds);
    const next = session.selectedIds.filter(id => !removing.has(id));
    return next.length === session.selectedIds.length ? session : { ...session, selectedIds: next };
};

/** 切換一個條目的選中狀態。 */
export const toggleDirectorySelection = (
    session: LibraryDirectorySession,
    itemId: string,
): LibraryDirectorySession => setDirectorySelection(session, [itemId], !session.selectedIds.includes(itemId));

/** 用一組 id 替換整個選擇（去重，保持給出的順序）。 */
export const replaceDirectorySelection = (
    session: LibraryDirectorySession,
    itemIds: readonly string[],
): LibraryDirectorySession => {
    const next = [...new Set(itemIds)];
    const same = next.length === session.selectedIds.length && next.every((id, index) => session.selectedIds[index] === id);
    return same ? session : { ...session, selectedIds: next };
};

/**
 * 「管理隱藏」的開關：browse ↔ manage；從 manage-hidden-only 關掉也回到 browse
 * （與 GridMap 原先的「完成隱藏」一樣，順帶退出只看隱藏的）。
 */
export const toggleManageHiddenMode = (mode: LibraryDirectoryVisibilityMode): LibraryDirectoryVisibilityMode => (
    mode === 'browse' ? 'manage' : 'browse'
);

/** 管理隱藏裡「只看隱藏的 / 顯示全部」的開關；不在管理檢視時不變。 */
export const toggleHiddenOnlyMode = (mode: LibraryDirectoryVisibilityMode): LibraryDirectoryVisibilityMode => {
    if (mode === 'manage') return 'manage-hidden-only';
    if (mode === 'manage-hidden-only') return 'manage';
    return mode;
};
