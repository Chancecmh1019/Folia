import type { MediaId, OnlineProviderId, ProviderCollection, ProviderUser } from '../../types/onlineMusic';
import { getFromCache, removeFromCache, saveToCache } from '../db';
import { getProviderCacheKey } from './providerStorage';

// src/services/onlineMusic/providerAccountCache.ts

const SNAPSHOT_VERSION = 1;
const SNAPSHOT_CACHE_NAME = 'user_home_snapshot';

export type ProviderAccountSnapshot = {
    version: 1;
    savedAt: number;
    user: ProviderUser;
    collections: ProviderCollection[];
    likedSongIds: MediaId[];
};

const isUsableMediaId = (value: unknown): value is MediaId => (
    (typeof value === 'string' && value.length > 0) || (typeof value === 'number' && Number.isFinite(value))
);

export const getProviderAccountSnapshotCacheKey = (providerId: OnlineProviderId): string => (
    getProviderCacheKey(providerId, SNAPSHOT_CACHE_NAME)
);

export const loadProviderAccountSnapshot = async (
    providerId: OnlineProviderId,
): Promise<ProviderAccountSnapshot | null> => {
    const cached = await getFromCache<ProviderAccountSnapshot>(getProviderAccountSnapshotCacheKey(providerId));
    if (!cached || cached.version !== SNAPSHOT_VERSION || !cached.user) return null;
    if (!Array.isArray(cached.collections) || !Array.isArray(cached.likedSongIds)) return null;
    // 歌單內行號（KuGou fileid）只在本次會話有效，舊版本寫進來的一律不還原，由重新整理重建。
    const { likedSongFileIds: _sessionScopedRowIds, ...snapshot } = cached as ProviderAccountSnapshot & {
        likedSongFileIds?: unknown;
    };
    // 快取可能是上一版本、另一臺裝置或被改壞的檔案寫的。壞元素單獨剔除就夠了，
    // 為一個空字串丟掉整份快照會讓首頁白屏到重新整理結束。
    return { ...snapshot, likedSongIds: snapshot.likedSongIds.filter(isUsableMediaId) };
};

export const saveProviderAccountSnapshot = async (
    providerId: OnlineProviderId,
    snapshot: Omit<ProviderAccountSnapshot, 'version' | 'savedAt'>,
): Promise<ProviderAccountSnapshot> => {
    const value: ProviderAccountSnapshot = {
        version: SNAPSHOT_VERSION,
        savedAt: Date.now(),
        ...snapshot,
    };
    await saveToCache(getProviderAccountSnapshotCacheKey(providerId), value);
    return value;
};

export const clearProviderAccountSnapshot = async (providerId: OnlineProviderId): Promise<void> => {
    await removeFromCache(getProviderAccountSnapshotCacheKey(providerId));
};
