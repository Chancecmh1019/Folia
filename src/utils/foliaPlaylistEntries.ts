import type { SongResult } from '../types';
import type { FoliaPlaylist, FoliaPlaylistAddResult, FoliaPlaylistEntry } from '../types/foliaPlaylist';
import { getPlaybackSongKey, getPlaybackSourceRef, isStagePlaybackSong } from './appPlaybackGuards';
import { toStoredSongSnapshot } from './songSnapshot';

// src/utils/foliaPlaylistEntries.ts
// Folia 聚合歌單條目的純規則：加歌去重、移除、重排，以及從條目裡認出本地歌。儲存在 src/services/foliaPlaylist/。

const LOCAL_KEY_PREFIX = 'local:';

/** 本地歌在歌單裡的 key（和 getPlaybackSongKey 對本地歌給出的一樣）。 */
export const foliaLocalSongKey = (songId: string): string => `${LOCAL_KEY_PREFIX}${songId}`;

/** 條目是本地歌時給出它的 songId，否則 null。 */
export const getFoliaEntryLocalSongId = (entry: Pick<FoliaPlaylistEntry, 'key'>): string | null => (
    entry.key.startsWith(LOCAL_KEY_PREFIX) ? entry.key.slice(LOCAL_KEY_PREFIX.length) : null
);

/** 歌單裡的本地歌 id，按歌單裡的順序；別的來源的條目跳過。 */
export const getFoliaPlaylistLocalSongIds = (playlist: Pick<FoliaPlaylist, 'entries'>): string[] => (
    playlist.entries.flatMap(entry => getFoliaEntryLocalSongId(entry) ?? [])
);

/** 條目來自哪裡：線上歌是 `online:<音源 id>`，本地、Navidrome 各一種（和速記簿的分組鍵一樣）。 */
export const getFoliaEntrySourceKey = (entry: Pick<FoliaPlaylistEntry, 'song'>): string => {
    const source = getPlaybackSourceRef(entry.song);
    return source.kind === 'online' ? `online:${source.providerId}` : source.kind;
};

/** 把 songs 追加到 entries 後面：已在裡面的、舞臺歌不收。一批裡可以有多個來源。 */
export const appendFoliaPlaylistEntries = (
    entries: readonly FoliaPlaylistEntry[],
    songs: readonly SongResult[],
    now: number = Date.now(),
): { entries: FoliaPlaylistEntry[]; result: FoliaPlaylistAddResult } => {
    const keys = new Set(entries.map(entry => entry.key));
    const next = [...entries];
    const result: FoliaPlaylistAddResult = { added: 0, duplicates: 0, rejected: 0 };
    for (const song of songs) {
        if (isStagePlaybackSong(song)) {
            result.rejected += 1;
            continue;
        }
        const key = getPlaybackSongKey(song);
        if (keys.has(key)) {
            result.duplicates += 1;
            continue;
        }
        keys.add(key);
        next.push({ key, song: toStoredSongSnapshot(song), addedAt: now });
        result.added += 1;
    }
    return { entries: next, result };
};

export const removeFoliaPlaylistEntries = (
    entries: readonly FoliaPlaylistEntry[],
    keys: readonly string[],
): FoliaPlaylistEntry[] => {
    const drop = new Set(keys);
    return entries.filter(entry => !drop.has(entry.key));
};

/**
 * 重排：orderedKeys 必須是 expectedKeys 的一個排列，而且歌單現在的順序就是 expectedKeys（草稿沒過期）；
 * 否則返回 null。這樣排序不會加歌、丟歌或弄出重複。
 */
export const reorderFoliaPlaylistEntries = (
    entries: readonly FoliaPlaylistEntry[],
    orderedKeys: readonly string[],
    expectedKeys: readonly string[],
): FoliaPlaylistEntry[] | null => {
    if (entries.length !== expectedKeys.length || entries.some((entry, index) => entry.key !== expectedKeys[index])) {
        return null;
    }
    const byKey = new Map(entries.map(entry => [entry.key, entry]));
    if (orderedKeys.length !== entries.length || new Set(orderedKeys).size !== orderedKeys.length) return null;
    const next: FoliaPlaylistEntry[] = [];
    for (const key of orderedKeys) {
        const entry = byKey.get(key);
        if (!entry) return null;
        next.push(entry);
    }
    return next;
};
