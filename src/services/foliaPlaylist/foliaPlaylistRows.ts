import type { LocalSong, SongResult, UnifiedSong } from '../../types';
import type { FoliaPlaylist, FoliaPlaylistEntry, FoliaPlaylistOrigin } from '../../types/foliaPlaylist';
import { foliaLocalSongKey, getFoliaEntryLocalSongId } from '../../utils/foliaPlaylistEntries';
import { toStoredSongSnapshot } from '../../utils/songSnapshot';
import { buildDuplicateImportCanonicalSongIds, getDuplicateImportSongKey } from './localSongDuplicates';

// src/services/foliaPlaylist/foliaPlaylistRows.ts
// Folia 聚合歌單的形狀規則（純函式，不碰資料庫）：建 id、本地歌的條目、對著曲庫修條目要的索引，
// 以及舊結構（按條目存之前）讀回來時的檢查。現在的儲存在 FoliaPlaylistsDB（foliaPlaylistDatabase.ts）。
// 舊結構在 KineticPlayerDB 的 api_cache 表裡，只在把它搬進新庫時讀（foliaPlaylistStorage.ts），這一版不再寫：
// - `folia_playlists_meta`：{ version, order, localPlaylistsMigratedAt? }，歌單的先後與遷移標記；
// - `folia_playlist:<歌單 id>`：一張歌單一行（FoliaPlaylist，條目都在這一行裡）。

export const FOLIA_PLAYLISTS_META_KEY = 'folia_playlists_meta';
export const FOLIA_PLAYLIST_ROW_PREFIX = 'folia_playlist:';
export const FOLIA_PLAYLISTS_VERSION = 1;
/** 「我喜歡的音樂」存下來的名字；介面按 isFavorite 顯示翻譯過的名字，不顯示這個。 */
export const FAVORITE_PLAYLIST_NAME = 'Liked Songs';
export const UNNAMED_PLAYLIST_NAME = 'Untitled Playlist';

export type FoliaPlaylistsMeta = {
    version: number;
    /** 歌單 id，按顯示的先後。 */
    order: string[];
    /** 舊的本地歌單（`local_playlists`）並進來的時間；有它就不再遷。 */
    localPlaylistsMigratedAt?: number;
    /** 那次遷了幾張（排查用）。 */
    localPlaylistsMigratedCount?: number;
};

export const foliaPlaylistRowKey = (playlistId: string): string => `${FOLIA_PLAYLIST_ROW_PREFIX}${playlistId}`;

export const createFoliaPlaylistId = (): string => `folia_playlist_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object';

/** 讀回來的 meta：壞的當空（沒遷過、沒有順序），歌單的行還在，不會因此丟。 */
export const parseFoliaPlaylistsMeta = (data: unknown): FoliaPlaylistsMeta => {
    if (!isRecord(data)) return { version: FOLIA_PLAYLISTS_VERSION, order: [] };
    return {
        version: typeof data.version === 'number' ? data.version : FOLIA_PLAYLISTS_VERSION,
        order: Array.isArray(data.order) ? data.order.filter((id): id is string => typeof id === 'string') : [],
        ...(typeof data.localPlaylistsMigratedAt === 'number' ? { localPlaylistsMigratedAt: data.localPlaylistsMigratedAt } : {}),
        ...(typeof data.localPlaylistsMigratedCount === 'number' ? { localPlaylistsMigratedCount: data.localPlaylistsMigratedCount } : {}),
    };
};

const parseOrigin = (data: unknown): FoliaPlaylistOrigin | undefined => {
    if (!isRecord(data) || typeof data.sourceId !== 'string' || typeof data.collectionId !== 'string') return undefined;
    // 這個版本不認識的欄位原樣留著（和歌單、條目一樣）。
    const { playVia: _playVia, refreshedAt: _refreshedAt, ...rest } = data;
    return {
        ...rest,
        sourceId: data.sourceId,
        collectionId: data.collectionId,
        name: typeof data.name === 'string' ? data.name : '',
        savedAt: typeof data.savedAt === 'number' ? data.savedAt : 0,
        ...(typeof data.playVia === 'string' && data.playVia ? { playVia: data.playVia } : {}),
        ...(typeof data.refreshedAt === 'number' ? { refreshedAt: data.refreshedAt } : {}),
    };
};

/**
 * 讀回來的一行：沒有 id 的不是歌單（null）；條目至少要有 key 與 song，同一個 key 只留第一條。
 * 歌單和條目上這個版本不認識的欄位原樣留著（以後的版本加了欄位、使用者又退回這一版時，寫回去不會把它們抹掉）。
 */
export const parseFoliaPlaylistRow = (data: unknown): FoliaPlaylist | null => {
    if (!isRecord(data) || typeof data.id !== 'string' || !data.id) return null;
    const seen = new Set<string>();
    const entries: FoliaPlaylistEntry[] = [];
    (Array.isArray(data.entries) ? data.entries : []).forEach((entry: unknown) => {
        if (!isRecord(entry) || typeof entry.key !== 'string' || !entry.key || !isRecord(entry.song) || seen.has(entry.key)) return;
        seen.add(entry.key);
        const { originalKey: _originalKey, fromOrigin: _fromOrigin, ...entryRest } = entry;
        entries.push({
            ...entryRest,
            key: entry.key,
            song: entry.song as unknown as SongResult,
            addedAt: typeof entry.addedAt === 'number' ? entry.addedAt : 0,
            ...(typeof entry.originalKey === 'string' ? { originalKey: entry.originalKey } : {}),
            ...(entry.fromOrigin === true ? { fromOrigin: true } : {}),
        });
    });
    const origin = parseOrigin(data.origin);
    const isFavorite = data.isFavorite === true;
    const { isFavorite: _isFavorite, origin: _origin, entries: _entries, ...rest } = data;
    return {
        ...rest,
        id: data.id,
        name: typeof data.name === 'string' && data.name ? data.name : (isFavorite ? FAVORITE_PLAYLIST_NAME : UNNAMED_PLAYLIST_NAME),
        createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
        ...(isFavorite ? { isFavorite: true } : {}),
        ...(origin ? { origin } : {}),
        entries,
    };
};

/** 按 meta 裡的先後排；meta 沒提到的行（不該有，防著）按建的時間排在後面。 */
export const orderFoliaPlaylists = (playlists: FoliaPlaylist[], order: readonly string[]): FoliaPlaylist[] => {
    const rank = new Map(order.map((id, index) => [id, index]));
    return [...playlists].sort((a, b) => {
        const rankA = rank.get(a.id);
        const rankB = rank.get(b.id);
        if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
        if (rankA !== undefined) return -1;
        if (rankB !== undefined) return 1;
        return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
    });
};

// The names kept are the file's own: shown, the entry reads the library's record (its assignment) anyway, and the
// stored online match is no fallback for them (which of its values are shown is the field plan's call).
const buildLocalEntrySongFromMetadata = (localSong: LocalSong): SongResult => {
    const artistNames = localSong.importedMetadata.artistNames;
    const albumName = localSong.importedMetadata.albumName ?? '';
    const song: UnifiedSong = {
        id: localSong.id,
        name: localSong.title || localSong.fileName || '',
        artists: artistNames.filter(Boolean).map(name => ({ id: 0, name })),
        album: { id: 0, name: albumName },
        durationMs: typeof localSong.duration === 'number' ? localSong.duration : 0,
        isLocal: true,
        localRef: { songId: localSong.id },
        sourceRef: { kind: 'local', mediaId: localSong.id },
    };
    return toStoredSongSnapshot(song);
};

/**
 * 本地曲庫的一條記錄在歌單裡的樣子：只有引用和名字（沒有封面、沒有檔案），顯示時以曲庫裡的記錄為準。
 * 這是本地歌沒經過播放模型（UnifiedSong）就進歌單時用的：遷移、M3U 匯入、從曲庫頁直接建歌單。
 */
export const buildLocalEntrySong = (localSong: LocalSong): SongResult => {
    try {
        return buildLocalEntrySongFromMetadata(localSong);
    } catch (error) {
        // 曲庫裡的記錄缺了該有的欄位（不該發生）：只留引用和名字，不讓一條壞記錄擋住遷移或紅心。
        console.warn('[FoliaPlaylist] A local song record is malformed; keeping the reference only', localSong.id, error);
        const song: UnifiedSong = {
            id: localSong.id,
            name: localSong.title || localSong.fileName || '',
            artists: [],
            album: { id: 0, name: '' },
            durationMs: 0,
            isLocal: true,
            localRef: { songId: localSong.id },
            sourceRef: { kind: 'local', mediaId: localSong.id },
        };
        return toStoredSongSnapshot(song);
    }
};

export const buildLocalEntry = (localSong: LocalSong, addedAt: number): FoliaPlaylistEntry => ({
    key: foliaLocalSongKey(localSong.id),
    song: buildLocalEntrySong(localSong),
    addedAt,
});

/**
 * 修本地歌的條目：曲庫裡已經沒有的那一行刪掉；重複匯入的副本換成 canonical 那一條，換完重複的只留第一條。
 * 別的來源的條目原樣不動。沒有變化時返回原陣列。
 */
export const repairLocalEntries = (
    entries: readonly FoliaPlaylistEntry[],
    validSongById: ReadonlyMap<string, LocalSong>,
    canonicalByDuplicateKey: ReadonlyMap<string, string>,
): { entries: FoliaPlaylistEntry[]; changed: boolean } => {
    const seen = new Set<string>();
    const repaired: FoliaPlaylistEntry[] = [];

    entries.forEach(entry => {
        const songId = getFoliaEntryLocalSongId(entry);
        let next = entry;
        if (songId !== null) {
            const song = validSongById.get(songId);
            if (!song) return;
            const duplicateKey = getDuplicateImportSongKey(song);
            const canonicalSongId = duplicateKey ? canonicalByDuplicateKey.get(duplicateKey) || songId : songId;
            const canonicalSong = canonicalSongId === songId ? song : validSongById.get(canonicalSongId);
            if (canonicalSong && canonicalSong !== song) next = buildLocalEntry(canonicalSong, entry.addedAt);
        }
        if (seen.has(next.key)) return;
        seen.add(next.key);
        repaired.push(next);
    });

    const changed = repaired.length !== entries.length || repaired.some((entry, index) => entry !== entries[index]);
    return changed ? { entries: repaired, changed } : { entries: entries as FoliaPlaylistEntry[], changed };
};

export const buildLocalRepairIndex = (localSongs: readonly LocalSong[], removedSongIds: readonly string[] = []) => {
    const validSongById = new Map(localSongs.map(song => [song.id, song]));
    removedSongIds.forEach(id => validSongById.delete(id));
    return { validSongById, canonicalByDuplicateKey: buildDuplicateImportCanonicalSongIds(validSongById.values()) };
};
