import type { SongResult } from '../../../../types';
import type { MediaId } from '../../../../types/onlineMusic';
import type { OnlineGridViewCollectionDescriptor } from '../collection.contract';
import { isCloudDriveCollection } from '../collectionIdentity';
import { saveToCache } from '../../../../services/db';
import { getProviderCacheKey, getProviderCacheWithLegacyMigration } from '../../../../services/onlineMusic/providerStorage';
import {
    COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION,
    createCollectionTrackSnapshot,
    readCollectionTrackSnapshot,
} from './collectionTrackSnapshot.service';
import type { CollectionSyncPage } from './onlineCollectionSync.service';

// src/library/core/collection/resource/onlineCollectionCache.service.ts
// 線上集合曲目的本地快取：鍵怎麼拼、讀回來怎麼解析、什麼時候算有效。原先散在 GridView 裡。
//
// 鍵的字首 `playlist_tracks_` 不能動：歌詞匯出靠它找曲目名，快取分類與清理按它歸類，加入歌單
// 後也按這個鍵作廢。歌單的鍵保持原樣；其餘型別（專輯、每日推薦……）在 id 前加上型別，
// 否則同一個 provider 下專輯與歌單同 id 時會互相覆蓋。專輯沒有曲目更新時間，原本就從不命中
// 快取，換鍵不丟任何東西。

export const ONLINE_TRACKS_CACHE_SCHEMA_VERSION = COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION;

type OnlineTracksCacheIdentity = Pick<OnlineGridViewCollectionDescriptor, 'providerId' | 'type' | 'id'>;

export type OnlineTracksCacheEntry = {
    tracks: SongResult[];
    snapshotTime: number;
    schemaVersion: number;
    nextOffset?: number;
    hasMore?: boolean;
    total?: number;
};

type StoredOnlineTracks = Partial<OnlineTracksCacheEntry> | SongResult[];
export type OnlineTracksCacheProgress = Pick<CollectionSyncPage<SongResult>, 'nextOffset' | 'hasMore' | 'total'>;

/** 快取鍵的 provider 內部分（不含 provider 名稱空間）。 */
export const resolveOnlineTracksCacheSuffix = (
    collection: Pick<OnlineTracksCacheIdentity, 'type' | 'id'>,
    currentUserId?: MediaId | null,
): string => {
    if (isCloudDriveCollection(collection)) {
        return `playlist_tracks_cloud_${currentUserId ?? 'anonymous'}`;
    }
    return collection.type === 'playlist'
        ? `playlist_tracks_${collection.id}`
        : `playlist_tracks_${collection.type}_${collection.id}`;
};

export const resolveOnlineTracksCacheKey = (
    collection: OnlineTracksCacheIdentity,
    currentUserId?: MediaId | null,
): string => getProviderCacheKey(collection.providerId, resolveOnlineTracksCacheSuffix(collection, currentUserId));

/** 快取快照對應的集合版本：曲目更新時間，沒有就用集合更新時間；都沒有為 0（永不命中）。 */
export const resolveOnlineTracksTargetTime = (
    collection: Pick<OnlineGridViewCollectionDescriptor, 'tracksUpdatedAt' | 'updatedAt'>,
): number => collection.tracksUpdatedAt || collection.updatedAt || 0;

/** 解析儲存裡的值；舊版本直接存的陣列視為沒有快照時間。 */
export const parseCachedOnlineTracks = (stored: StoredOnlineTracks | null | undefined): OnlineTracksCacheEntry => {
    if (Array.isArray(stored)) {
        return { tracks: stored, snapshotTime: 0, schemaVersion: 0 };
    }
    if (stored && Array.isArray(stored.tracks)) {
        return { ...stored, tracks: stored.tracks, snapshotTime: stored.snapshotTime ?? 0, schemaVersion: stored.schemaVersion ?? 0 };
    }
    return { tracks: [], snapshotTime: 0, schemaVersion: 0 };
};

/** 只有快照時間與集合版本對得上、且結構版本是當前版本時，快取才能直接用。 */
export const isOnlineTracksCacheValid = (entry: OnlineTracksCacheEntry, targetTime: number): boolean => (
    readCollectionTrackSnapshot<SongResult>(entry, targetTime) !== null
);

export const readOnlineTracksCache = async (
    collection: OnlineTracksCacheIdentity,
    currentUserId?: MediaId | null,
): Promise<OnlineTracksCacheEntry> => {
    const suffix = resolveOnlineTracksCacheSuffix(collection, currentUserId);
    const stored = await getProviderCacheWithLegacyMigration<StoredOnlineTracks>(collection.providerId, suffix, [suffix]);
    return parseCachedOnlineTracks(stored);
};

/** 寫一份快照。`snapshotTime` 與集合版本不一致的寫入（例如本地刪歌后）會讓下次開啟重新拉取。 */
// 原始游標與 hasMore 必須隨頁儲存；可見行數可能已去重或過濾，不能用來推斷續傳位置。
export const writeOnlineTracksCache = (
    cacheKey: string,
    tracks: SongResult[],
    snapshotTime: number,
    progress: OnlineTracksCacheProgress = { nextOffset: tracks.length, hasMore: false },
): Promise<void> => (
    saveToCache(cacheKey, createCollectionTrackSnapshot({ ...progress, items: tracks }, snapshotTime))
);
