import { useCallback, useMemo } from 'react';
import type { LibraryDirectoryItem, LibraryHiddenScope } from '../directory/directory.contract';
import { isHideableDirectoryItem } from '../directory/directoryVisibility';
import { useHiddenCollectionsStore } from './useHiddenCollectionsStore';

// src/library/core/collection/useHiddenCollections.ts
// 目錄 renderer 讀寫某個作用域的隱藏項：訂閱的是這個作用域的陣列（別的作用域變了不重渲染），
// 切換前先按 isHideableDirectoryItem 把關（專輯、歌手、資料夾的切換請求直接忽略）。

export const useHiddenCollections = (scope: LibraryHiddenScope) => {
    const ids = useHiddenCollectionsStore(state => state.hiddenByScope[scope]);
    const hiddenIds = useMemo<ReadonlySet<string>>(() => new Set(ids ?? []), [ids]);
    const toggleHidden = useCallback((item: Pick<LibraryDirectoryItem, 'id' | 'type' | 'hideable'>) => {
        if (!isHideableDirectoryItem(item)) return;
        useHiddenCollectionsStore.getState().toggleHidden(scope, String(item.id));
    }, [scope]);
    return { hiddenIds, toggleHidden };
};
