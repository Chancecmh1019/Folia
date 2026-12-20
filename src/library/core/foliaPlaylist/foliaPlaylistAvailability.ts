import { getPlaybackSourceRef } from '../../../utils/appPlaybackGuards';
import type { FoliaEntryAvailability, FoliaEntryAvailabilityDeps, FoliaPlaylistEntry } from './foliaPlaylist.contract';

// src/library/core/foliaPlaylist/foliaPlaylistAvailability.ts
// Folia 聚合歌單的一條條目，它的來源現在還在不在（純規則）：歌單頁據此把行畫成不可用，整張播放時據此跳過。

export const resolveFoliaEntryAvailability = (
    entry: Pick<FoliaPlaylistEntry, 'song'>,
    deps: FoliaEntryAvailabilityDeps,
): FoliaEntryAvailability => {
    const source = getPlaybackSourceRef(entry.song);
    if (source.kind === 'local') {
        return deps.hasLocalSong(source.mediaId) ? { state: 'available' } : { state: 'local-missing' };
    }
    if (source.kind === 'navidrome') {
        return deps.isNavidromeConfigured() ? { state: 'available' } : { state: 'navidrome-unconfigured' };
    }
    if (source.kind === 'online') {
        const sourceId = source.providerId;
        // 先看開關：被關掉的音源模組不會載入，也就不會註冊。
        if (!deps.isSourceSwitchedOn(sourceId)) return { state: 'source-off', sourceId };
        if (!deps.isSourceRegistered(sourceId)) return { state: 'source-missing', sourceId };
    }
    return { state: 'available' };
};

/** 能去播的那些條目，順序不變（整張播放時用）。 */
export const filterPlayableFoliaEntries = <T extends Pick<FoliaPlaylistEntry, 'song'>>(
    entries: readonly T[],
    deps: FoliaEntryAvailabilityDeps,
): T[] => entries.filter(entry => resolveFoliaEntryAvailability(entry, deps).state === 'available');
