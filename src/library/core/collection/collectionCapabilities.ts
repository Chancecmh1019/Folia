import type { CollectionLoadStatus, CollectionResourceKind } from '../shared/resource.contract';
import type { LibraryCapability } from '../shared/capability.contract';

// src/library/core/collection/collectionCapabilities.ts
// 集合動作的可用性：按鈕、命令面板和任何 renderer 都問這裡，同一個來源下給出同一個答案。

const UNSUPPORTED: LibraryCapability = { supported: false, enabled: false, pending: false, reason: 'unsupported' };

const isLoadingStatus = (status: CollectionLoadStatus) => status === 'idle' || status === 'loading';

/**
 * 跳過快取重新拉取：只有能分頁的線上集合有這個動作。每日推薦自帶重新整理，私人 FM 不分頁，
 * 本地與 Navidrome 的曲目不來自線上快取。載入中時可見但不可用。
 */
export const resolveReloadCapability = (input: {
    kind: CollectionResourceKind;
    status: CollectionLoadStatus;
    collectionType?: string;
}): LibraryCapability => {
    if (input.kind !== 'online' || input.collectionType === 'daily_recommendations' || input.collectionType === 'radio') {
        return UNSUPPORTED;
    }
    const pending = isLoadingStatus(input.status);
    return pending
        ? { supported: true, enabled: false, pending: true, reason: 'loading' }
        : { supported: true, enabled: true, pending: false };
};

/** 播放 / 入隊當前範圍：範圍裡有歌才可用；空的時候說明是還在載入還是確實沒有。 */
export const resolveScopeCapability = (input: {
    scopeCount: number;
    status: CollectionLoadStatus;
}): LibraryCapability => {
    if (input.scopeCount > 0) return { supported: true, enabled: true, pending: false };
    const pending = isLoadingStatus(input.status);
    return { supported: true, enabled: false, pending, reason: pending ? 'loading' : 'empty' };
};
