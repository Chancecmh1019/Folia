import type { LocalSong } from '../../types';
import type { FoliaPlaylist, FoliaPlaylistEntry } from '../../types/foliaPlaylist';
import {
    FAVORITE_PLAYLIST_NAME,
    UNNAMED_PLAYLIST_NAME,
    buildLocalEntry,
    buildLocalRepairIndex,
    createFoliaPlaylistId,
    repairLocalEntries,
} from './foliaPlaylistRows';

// src/services/foliaPlaylist/localPlaylistMigration.ts
// 舊的本地歌單（api_cache 裡 `local_playlists` 一行，LocalPlaylist[]：{ id, name, songIds, createdAt, updatedAt, isFavorite? }）
// 變成 Folia 聚合歌單：一張變一張，id、名字、時間、isFavorite、歌的順序照搬，每個 songId 變成一條本地歌的條目。
// 這裡只做換算（純函式）；什麼時候遷、遷沒遷過，在 foliaPlaylistService 的事務裡。舊的那一行只讀不寫、不刪。

export const LEGACY_LOCAL_PLAYLISTS_CACHE_KEY = 'local_playlists';

type LegacyPlaylistSongRef = string | { id?: unknown } | null | undefined;
type LegacyLocalPlaylist = {
    id?: unknown;
    name?: unknown;
    songIds?: unknown;
    trackIds?: unknown;
    songs?: unknown;
    tracks?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
    isFavorite?: unknown;
};

const normalizeSongIdRef = (value: LegacyPlaylistSongRef): string | null => {
    if (typeof value === 'string') return value || null;
    if (value && typeof value === 'object' && typeof value.id === 'string') return value.id || null;
    return null;
};

// 更早的版本把歌存在 songs / tracks / trackIds 裡：依次找，用第一個非空的。
const resolveLegacySongIds = (playlist: LegacyLocalPlaylist): string[] => {
    for (const collection of [playlist.songIds, playlist.trackIds, playlist.songs, playlist.tracks]) {
        if (!Array.isArray(collection)) continue;
        const seen = new Set<string>();
        const songIds: string[] = [];
        (collection as LegacyPlaylistSongRef[]).forEach(ref => {
            const songId = normalizeSongIdRef(ref);
            if (!songId || seen.has(songId)) return;
            seen.add(songId);
            songIds.push(songId);
        });
        if (songIds.length > 0) return songIds;
    }
    return [];
};

export type LocalPlaylistMigrationResult = {
    playlists: FoliaPlaylist[];
    /** 曲庫裡已經沒有的 id（舊版本讀歌單時同樣會丟掉它們）。 */
    droppedSongCount: number;
    /** 不是物件的行，跳過了幾個。 */
    skippedPlaylistCount: number;
};

/**
 * 把舊的本地歌單換算成 Folia 歌單。和舊版本讀歌單時做的修補一樣：曲庫裡沒有的 id 丟掉，重複匯入的副本換成
 * canonical 那條並去重。只有第一張標了 isFavorite 的算「我喜歡的音樂」。一張歌單壞了只跳過它自己。
 */
export const convertLegacyLocalPlaylists = (
    legacy: unknown,
    localSongs: readonly LocalSong[],
    now: number = Date.now(),
): LocalPlaylistMigrationResult => {
    const result: LocalPlaylistMigrationResult = { playlists: [], droppedSongCount: 0, skippedPlaylistCount: 0 };
    if (!Array.isArray(legacy)) return result;

    const { validSongById, canonicalByDuplicateKey } = buildLocalRepairIndex(localSongs);
    const usedIds = new Set<string>();
    let hasFavorite = false;

    (legacy as unknown[]).forEach(item => {
        if (!item || typeof item !== 'object') {
            result.skippedPlaylistCount += 1;
            return;
        }
        const playlist = item as LegacyLocalPlaylist;
        const isFavorite = Boolean(playlist.isFavorite) && !hasFavorite;
        hasFavorite ||= isFavorite;
        const createdAt = typeof playlist.createdAt === 'number' ? playlist.createdAt : now;
        const updatedAt = typeof playlist.updatedAt === 'number' ? playlist.updatedAt : now;
        const songIds = resolveLegacySongIds(playlist);
        const entries: FoliaPlaylistEntry[] = [];
        songIds.forEach(songId => {
            const song = validSongById.get(songId);
            if (song) entries.push(buildLocalEntry(song, createdAt));
        });
        result.droppedSongCount += songIds.length - entries.length;

        let id = typeof playlist.id === 'string' && playlist.id ? playlist.id : createFoliaPlaylistId();
        while (usedIds.has(id)) id = createFoliaPlaylistId();
        usedIds.add(id);

        result.playlists.push({
            id,
            name: typeof playlist.name === 'string' && playlist.name
                ? playlist.name
                : (isFavorite ? FAVORITE_PLAYLIST_NAME : UNNAMED_PLAYLIST_NAME),
            createdAt,
            updatedAt,
            ...(isFavorite ? { isFavorite: true } : {}),
            entries: repairLocalEntries(entries, validSongById, canonicalByDuplicateKey).entries,
        });
    });

    return result;
};
