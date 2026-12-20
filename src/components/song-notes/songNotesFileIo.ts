import type { LocalSong, SongResult } from '../../types';
import { getLocalSongs } from '../../services/db';
import { buildFoliaLocalMatchIndex, songOfFoliaFileSong, type FoliaFileSong } from '../../services/foliaPlaylist/foliaPlaylistFile';
import { downloadText, navidromeUrls } from '../../services/foliaPlaylist/foliaPlaylistFileIo';
import { buildLocalEntrySong } from '../../services/foliaPlaylist/foliaPlaylistRows';
import { omni } from '../../services/onlineMusic/omni';
import type { OmniRequestRunner } from '../../types/onlineMusic';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { formatLocalDateTimeStamp } from '../../utils/downloadFileName';
import {
    SONG_NOTES_FILE_EXTENSION,
    SONG_NOTES_FILE_MAX_BYTES,
    SONG_NOTES_FILE_MAX_SONGS,
    musicNotesImportOf,
    readSongNotesFileText,
    serializeSongNotesFile,
    type MusicNotesSong,
    type ResolvedSongNotesImport,
    type SongNotesFileError,
    type SongNotesFileExport,
    type SongNotesImport,
    type SongNotesImportSong,
} from './songNotesFile';
import { readMusicNotesModRecords } from './musicNotesModDatabase';
import { importSongNotes, listSongNoteKeys, readAllSongNotesForExport, type SongNoteResult, type SongNotesImportResult } from './songNotesService';

// src/components/song-notes/songNotesFileIo.ts
// 「時刻」的匯出、匯入接上儲存與介面：下載檔案、讀檔案、只讀地開啟「音樂筆記」模組的庫、在曲庫裡認本地歌、補線上歌的快照。
// 規則在 songNotesFile.ts（純函式），寫庫在 songNotesService.importSongNotes。設定 · 儲存與備份「備份與匯入」裡的幾行用它。
//
// 匯入分兩步：先讀、認歌（不碰網路，給確認框裡的數），確認之後才補快照、寫庫。

/** 匯出全部時刻並下載。讀不出庫回 null。 */
export const exportSongNotesFile = async (): Promise<SongNotesFileExport | 'too-large' | null> => {
    const data = await readAllSongNotesForExport();
    if (!data) return null;
    const exported = serializeSongNotesFile(data, data.rows.some(row => row.key.startsWith('local:')) ? await getLocalSongs() : []);
    // 讀不回來的檔案不匯出（讀入有上限）。
    if (exported.exportedCount > SONG_NOTES_FILE_MAX_SONGS || exported.content.length > SONG_NOTES_FILE_MAX_BYTES) return 'too-large';
    downloadText(exported.content, `folia-notes-${formatLocalDateTimeStamp()}${SONG_NOTES_FILE_EXTENSION}`, 'application/json;charset=utf-8');
    return exported;
};

/** 準備好、等確認的一次匯入。`fromMod`：線上歌只有身份和歌名，寫庫前要補快照。 */
export type PreparedSongNotesImport = ResolvedSongNotesImport & { fromMod: boolean };

const mergeDuplicates = (songs: ReadonlyArray<SongNotesImportSong<SongResult>>): SongNotesImportSong<SongResult>[] => {
    const byKey = new Map<string, SongNotesImportSong<SongResult>>();
    for (const item of songs) {
        const key = getPlaybackSongKey(item.song);
        const previous = byKey.get(key);
        if (!previous) {
            byKey.set(key, { ...item, tags: [...item.tags], comments: [...item.comments] });
            continue;
        }
        previous.tags.push(...item.tags);
        previous.comments.push(...item.comments);
        previous.updatedAt = Math.max(previous.updatedAt, item.updatedAt);
    }
    return [...byKey.values()];
};

const resolveFolia = (data: SongNotesImport<FoliaFileSong>, localSongs: readonly LocalSong[]): PreparedSongNotesImport => {
    const index = buildFoliaLocalMatchIndex(localSongs);
    const urls = navidromeUrls();
    const unmatchedTitles: string[] = [];
    let unmatched = 0;
    const songs = data.songs.flatMap((item) => {
        const song = songOfFoliaFileSong(item.song, index, urls);
        if (song) return [{ ...item, song }];
        unmatched += 1;
        if (unmatchedTitles.length < 5 && item.song.source === 'local') unmatchedTitles.push(item.song.title || item.song.local.fileName || '');
        return [];
    });
    return { ...data, songs: mergeDuplicates(songs), unmatched, unmatchedTitles, fromMod: false };
};

/** 模組的線上歌只有身份和名字：先拼一個最小的快照（播放時按來源再解析），寫庫前再試著補全。 */
const minimalOnlineSong = (song: Extract<MusicNotesSong, { kind: 'online' }>): SongResult => ({
    id: song.mediaId,
    name: song.title,
    artists: song.artist ? [{ id: 0, name: song.artist }] : [],
    album: { id: 0, name: song.album ?? '' },
    durationMs: 0,
    sourceRef: { kind: 'online', providerId: song.providerId, mediaId: song.mediaId },
});

const resolveMod = (data: SongNotesImport<MusicNotesSong>, localSongs: readonly LocalSong[]): PreparedSongNotesImport => {
    const byId = new Map(localSongs.map(song => [song.id, song]));
    const unmatchedTitles: string[] = [];
    let unmatched = 0;
    const songs = data.songs.flatMap((item) => {
        if (item.song.kind === 'online') return [{ ...item, song: minimalOnlineSong(item.song) }];
        // 模組記本地歌用的就是曲庫裡的 id（sourceRef.mediaId 與 localRef.songId 是同一個），只在這臺裝置上認得。
        const local = byId.get(item.song.songId);
        if (local) return [{ ...item, song: buildLocalEntrySong(local) }];
        unmatched += 1;
        if (unmatchedTitles.length < 5) unmatchedTitles.push(item.song.title);
        return [];
    });
    return { ...data, songs: mergeDuplicates(songs), unmatched, unmatchedTitles, fromMod: true };
};

const localSongsFor = async (needed: boolean): Promise<LocalSong[]> => (needed ? getLocalSongs() : []);

export type SongNotesFileRead = { ok: true; prepared: PreparedSongNotesImport } | { ok: false; error: SongNotesFileError | 'unreadable' };

/** 讀一個檔案（自己的格式或模組匯出的 JSON），認好歌，等確認。不寫任何東西。 */
export const readSongNotesFile = async (file: File): Promise<SongNotesFileRead> => {
    if (file.size > SONG_NOTES_FILE_MAX_BYTES) return { ok: false, error: 'too-large' };
    try {
        const reading = readSongNotesFileText(await file.text());
        if (reading.kind === 'error') return { ok: false, error: reading.error };
        if (reading.kind === 'folia') {
            const localSongs = await localSongsFor(reading.data.songs.some(item => item.song.source === 'local'));
            return { ok: true, prepared: resolveFolia(reading.data, localSongs) };
        }
        const localSongs = await localSongsFor(reading.data.songs.some(item => item.song.kind === 'local'));
        return { ok: true, prepared: resolveMod(reading.data, localSongs) };
    } catch (error) {
        console.warn('[SongNotes] Could not read a notes file', error);
        return { ok: false, error: 'unreadable' };
    }
};

// ---- 模組的庫 ----

/** 讀模組的庫，認好歌，等確認。庫不在回 null。 */
export const readMusicNotesModDatabase = async (): Promise<PreparedSongNotesImport | null> => {
    const read = await readMusicNotesModRecords();
    if (!read) return null;
    const data = musicNotesImportOf(read.records, read.tagOrder);
    return resolveMod(data, await localSongsFor(data.songs.some(item => item.song.kind === 'local')));
};

// ---- 確認之後 ----

/** 補快照的時限：一次請求最多等這麼久，整次匯入一共最多花這麼久。過了時限沒問到的留著最小快照（播放時再解析）。 */
const DETAIL_REQUEST_TIMEOUT_MS = 15_000;
const DETAIL_TOTAL_BUDGET_MS = 60_000;

/** 給 omni 的請求加時限：單次超時，總時長用完以後的請求一律不發。 */
const boundedRunner = (deadline: number): OmniRequestRunner => async (work) => {
    const left = Math.min(DETAIL_REQUEST_TIMEOUT_MS, deadline - Date.now());
    if (left <= 0) throw new Error('song notes import: lookup budget used up');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            work(),
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('song notes import: lookup timed out')), left);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
};

/**
 * 模組的線上歌按音源分批補快照（omni.getSongDetails）。補回來的歌 key 對不上的不用（有的音源換了 id）；
 * 音源沒裝、請求失敗、超時的留著最小快照。`skip` 裡的歌（本體已經有了，留著自己的快照）不去問。
 */
const fillOnlineDetails = async (songs: SongNotesImportSong<SongResult>[], skip: ReadonlySet<string>): Promise<void> => {
    const run = boundedRunner(Date.now() + DETAIL_TOTAL_BUDGET_MS);
    const byProvider = new Map<string, SongNotesImportSong<SongResult>[]>();
    for (const item of songs) {
        const ref = item.song.sourceRef;
        if (ref?.kind !== 'online' || skip.has(getPlaybackSongKey(item.song))) continue;
        const list = byProvider.get(ref.providerId);
        if (list) list.push(item);
        else byProvider.set(ref.providerId, [item]);
    }
    for (const [providerId, items] of byProvider) {
        if (!omni.getProviderNaming(providerId)) continue;
        try {
            const details = await omni.getSongDetails(providerId, items.map(item => (item.song.sourceRef as { mediaId: string }).mediaId), { run });
            details.forEach((detail, index) => {
                const item = items[index];
                if (detail.status === 'found' && getPlaybackSongKey(detail.song) === getPlaybackSongKey(item.song)) item.song = detail.song;
            });
        } catch (error) {
            console.warn('[SongNotes] Could not look up songs from', providerId, error);
        }
    }
};

/** 確認之後：模組來的先補快照，再寫庫。 */
export const applySongNotesImport = async (prepared: PreparedSongNotesImport): Promise<SongNoteResult<SongNotesImportResult>> => {
    const songs = prepared.songs.map(item => ({ ...item }));
    if (prepared.fromMod) await fillOnlineDetails(songs, await listSongNoteKeys());
    return importSongNotes({ tags: prepared.tags, songs });
};
