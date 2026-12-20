import type { CollectionSyncPage } from './onlineCollectionSync.service';

// src/library/core/collection/resource/collectionTrackSnapshot.service.ts
// Preserve upstream pagination separately from the number of visible, deduplicated tracks.

// 8：補頁以前會被集合描述裡過期的曲目數提前截斷（只剩首頁 150 首），並把截斷的結果記成讀完了；
// 換版本讓這些快照一次作廢，開啟時重新讀。
export const COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION = 8;

export type CollectionTrackSnapshot<T> = {
    schemaVersion: number;
    snapshotTime: number;
    tracks: T[];
    nextOffset: number;
    hasMore: boolean;
    total?: number;
};

export const createCollectionTrackSnapshot = <T>(
    page: CollectionSyncPage<T>,
    snapshotTime: number,
): CollectionTrackSnapshot<T> => ({
    schemaVersion: COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION,
    snapshotTime,
    tracks: page.items,
    nextOffset: page.nextOffset,
    hasMore: page.hasMore,
    total: page.total,
});

// Old schemas inferred progress from the row count and cannot safely resume sparse pages.
export const readCollectionTrackSnapshot = <T>(
    cached: unknown,
    targetTime: number,
): CollectionTrackSnapshot<T> | null => {
    if (!cached || typeof cached !== 'object' || targetTime <= 0) return null;
    const snapshot = cached as CollectionTrackSnapshot<T>;
    if (snapshot.schemaVersion !== COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION || snapshot.snapshotTime !== targetTime
        || !Array.isArray(snapshot.tracks) || typeof snapshot.hasMore !== 'boolean'
        || !Number.isSafeInteger(snapshot.nextOffset) || snapshot.nextOffset < snapshot.tracks.length
        || (snapshot.hasMore && snapshot.nextOffset === 0)) return null;
    return snapshot;
};
