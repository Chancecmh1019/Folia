import type { LocalSong, SongResult } from '../../types';
import { readFoliaFileSong, writeFoliaFileSong, type FoliaFileSong } from '../../services/foliaPlaylist/foliaPlaylistFile';
import {
    SONG_NOTE_MAX_TEXT,
    normalizeCommentAt,
    normalizeCommentText,
    normalizeTagName,
    tagKeyOf,
    type SongNoteComment,
    type SongNoteRow,
    type SongNoteTag,
} from './songNotesModel';

// src/components/song-notes/songNotesFile.ts
// 「時刻」的檔案：自己的 JSON 格式（匯出、匯入，說明在 docs/song-notes-file.md），以及 setobox 的「音樂筆記」模組
// （folium-compound#177）的資料——它匯出的 JSON（format: "music-notes"，v1 / v2）和它 IndexedDB 裡的記錄。
// 全是純函式，不碰資料庫、不碰 DOM：讀出來的都先變成同一種「要匯入的東西」（SongNotesImport），認歌、補快照、寫庫在別處。
//
// 檔案是不可信的資料：歌照歌單檔案的白名單重新拼（readFoliaFileSong，憑據、內網地址都不收）；標籤、評論逐條規整、截到上限；
// 不成樣子的跳過並計數，不讓一條壞記錄擋住整個檔案。

export const SONG_NOTES_FILE_FORMAT = 'folia-song-notes';
export const SONG_NOTES_FILE_VERSION = 1;
export const SONG_NOTES_FILE_EXTENSION = '.folia-notes.json';
/** 讀入的上限：檔案大小與歌數。匯出超過它的不匯出（自己匯出的檔案一定讀得回來）。 */
export const SONG_NOTES_FILE_MAX_BYTES = 256 * 1024 * 1024;
export const SONG_NOTES_FILE_MAX_SONGS = 200_000;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const timestamp = (value: unknown): number => (
    typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 8.64e15 ? Math.floor(value) : 0
);

/** 要匯入的一條評論（還沒有 id 和 songKey，寫庫時再給）。 */
export type SongNotesImportComment = { text: string; at?: number; createdAt: number; editedAt?: number };
/** 要匯入的一首歌：`song` 是什麼由來源定（檔案裡的歌、模組的身份，認過之後是 SongResult）。標籤按打上的先後。 */
export type SongNotesImportSong<S> = {
    song: S;
    tags: Array<{ name: string; addedAt: number }>;
    comments: SongNotesImportComment[];
    updatedAt: number;
};
/** 讀出來、要匯入的全部：標籤按先後（新標籤按這個順序排在已有標籤之後），歌，以及讀的時候丟掉了幾條。 */
export type SongNotesImport<S> = {
    tags: Array<{ name: string; createdAt: number }>;
    songs: Array<SongNotesImportSong<S>>;
    /** 不成樣子、沒收的歌。 */
    invalidCount: number;
    /** 線上歌的 id 和它的來源說的不是同一首、沒收的（只有自己的檔案會有）。 */
    mismatchedIdCount: number;
};

/** newer-version：更新版本的 Folia 寫的；mod-newer-version：更新版本的模組寫的（這一版 Folia 還不認）。 */
export type SongNotesFileError = 'not-json' | 'unknown-format' | 'newer-version' | 'mod-newer-version' | 'damaged' | 'too-large';
export type SongNotesFileReading =
    | { kind: 'folia'; data: SongNotesImport<FoliaFileSong> }
    | { kind: 'music-notes'; data: SongNotesImport<MusicNotesSong> }
    | { kind: 'error'; error: SongNotesFileError };

// ---- 規整 ----

/** 一串標籤：規整寫法，按 key 去重，截到 limit 個。 */
const cleanTagRefs = (refs: ReadonlyArray<{ name: unknown; addedAt: unknown }>, fallbackAt: number): SongNotesImportSong<never>['tags'] => {
    const seen = new Set<string>();
    const tags: SongNotesImportSong<never>['tags'] = [];
    for (const ref of refs) {
        const name = typeof ref.name === 'string' ? normalizeTagName(ref.name) : null;
        if (!name) continue;
        const key = tagKeyOf(name);
        if (seen.has(key)) continue;
        seen.add(key);
        tags.push({ name, addedAt: timestamp(ref.addedAt) || fallbackAt });
    }
    return tags;
};

/** 一條評論：字規整，時刻規整；兩樣都沒有的不要。 */
const cleanComment = (value: { text: unknown; at?: unknown; createdAt: unknown; editedAt?: unknown }, fallbackAt: number): SongNotesImportComment | null => {
    const text = typeof value.text === 'string' ? normalizeCommentText(value.text) : '';
    const at = typeof value.at === 'number' ? normalizeCommentAt(value.at) : undefined;
    if (!text && at === undefined) return null;
    const editedAt = timestamp(value.editedAt);
    return {
        text,
        ...(at !== undefined ? { at } : {}),
        createdAt: timestamp(value.createdAt) || fallbackAt,
        ...(editedAt ? { editedAt } : {}),
    };
};

/** 長於一條評論上限的正文切成幾條（模組的正文最長五萬字），不截掉。 */
export const splitLongText = (text: string): string[] => {
    const chars = Array.from(text);
    if (chars.length <= SONG_NOTE_MAX_TEXT) return [text];
    const parts: string[] = [];
    for (let start = 0; start < chars.length; start += SONG_NOTE_MAX_TEXT) parts.push(chars.slice(start, start + SONG_NOTE_MAX_TEXT).join(''));
    return parts;
};

const NOT_JSON = Symbol('not-json');
const parseJson = (content: string): unknown => {
    try {
        return JSON.parse(content.charCodeAt(0) === 0xfeff ? content.slice(1) : content) as unknown;
    } catch {
        return NOT_JSON;
    }
};

// ---- 自己的格式 ----

export type SongNotesFileExport = {
    content: string;
    /** 寫進檔案的歌。 */
    exportedCount: number;
    /** 沒寫進去的：曲庫裡找不到的本地歌（沒有能讓別處認回它的東西）、認不出來源的歌。 */
    skippedCount: number;
};

/**
 * 全部時刻寫成一個檔案。標籤按先後，各帶寫法；一首歌帶它的標籤（寫法與打上的時間）、全部評論（按寫的時間）與最近改動的時間。
 * 歌照歌單檔案的寫法（writeFoliaFileSong）：本地歌只寫認迴文件的線索，Navidrome 的不寫地址。
 */
export const serializeSongNotesFile = (
    data: { rows: readonly SongNoteRow[]; tags: readonly SongNoteTag[]; comments: readonly SongNoteComment[] },
    localSongs: readonly LocalSong[],
    now = Date.now(),
): SongNotesFileExport => {
    const localById = new Map(localSongs.map(song => [song.id, song]));
    const tagNames = new Map(data.tags.map(tag => [tag.key, tag.name]));
    const commentsBySong = new Map<string, SongNoteComment[]>();
    for (const comment of data.comments) {
        const list = commentsBySong.get(comment.songKey);
        if (list) list.push(comment);
        else commentsBySong.set(comment.songKey, [comment]);
    }
    let skippedCount = 0;
    const songs = data.rows.flatMap((row): Json[] => {
        const written = writeFoliaFileSong({ key: row.key, song: row.song }, localById);
        if (!written) {
            skippedCount += 1;
            return [];
        }
        const comments = [...(commentsBySong.get(row.key) ?? [])]
            .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
            .map(comment => ({
                text: comment.text,
                ...(comment.at !== undefined ? { at: comment.at } : {}),
                createdAt: comment.createdAt,
                ...(comment.editedAt ? { editedAt: comment.editedAt } : {}),
            }));
        const tags = row.tags.map(key => ({ name: tagNames.get(key) ?? key, addedAt: row.tagAddedAt[key] ?? row.updatedAt }));
        return [{ ...written, tags, comments, updatedAt: row.updatedAt }];
    });
    const file = {
        format: SONG_NOTES_FILE_FORMAT,
        version: SONG_NOTES_FILE_VERSION,
        exportedAt: now,
        tags: [...data.tags].sort((a, b) => a.order - b.order).map(tag => ({ name: tag.name, createdAt: tag.createdAt })),
        songs,
    };
    return { content: `${JSON.stringify(file, null, 1)}\n`, exportedCount: songs.length, skippedCount };
};

const parseFoliaNotes = (data: Json): SongNotesFileReading => {
    const version = data.version;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { kind: 'error', error: 'damaged' };
    if (version > SONG_NOTES_FILE_VERSION) return { kind: 'error', error: 'newer-version' };
    if (!Array.isArray(data.songs) || !Array.isArray(data.tags)) return { kind: 'error', error: 'damaged' };
    if (data.songs.length > SONG_NOTES_FILE_MAX_SONGS) return { kind: 'error', error: 'too-large' };
    const tags = cleanTagRefs(
        (data.tags as unknown[]).filter(isRecord).map(tag => ({ name: tag.name, addedAt: tag.createdAt })),
        0,
    ).map(tag => ({ name: tag.name, createdAt: tag.addedAt }));
    const songs: SongNotesImport<FoliaFileSong>['songs'] = [];
    let invalidCount = 0;
    let mismatchedIdCount = 0;
    for (const raw of data.songs as unknown[]) {
        const song = readFoliaFileSong(raw);
        if (song === 'mismatched-id') {
            mismatchedIdCount += 1;
            continue;
        }
        if (!song || !isRecord(raw)) {
            invalidCount += 1;
            continue;
        }
        const updatedAt = timestamp(raw.updatedAt);
        const tagRefs = Array.isArray(raw.tags) ? (raw.tags as unknown[]).filter(isRecord).map(tag => ({ name: tag.name, addedAt: tag.addedAt })) : [];
        const comments = Array.isArray(raw.comments)
            ? (raw.comments as unknown[]).filter(isRecord).flatMap(comment => cleanComment(comment as Parameters<typeof cleanComment>[0], updatedAt) ?? [])
            : [];
        songs.push({ song, tags: cleanTagRefs(tagRefs, updatedAt), comments, updatedAt });
    }
    return { kind: 'folia', data: { tags, songs, invalidCount, mismatchedIdCount } };
};

// ---- 「音樂筆記」模組 ----

/** 模組裡一首歌的身份：線上歌是音源 id 加媒體 id（就是本體的 sourceRef.mediaId），本地歌是曲庫裡的 id。 */
export type MusicNotesSong =
    | { kind: 'online'; providerId: string; mediaId: string; title: string; artist: string; album?: string }
    | { kind: 'local'; songId: string; title: string; artist: string; album?: string };

/** 和歌單檔案同一條音源 id 的規則。 */
const SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const HAS_UNPRINTABLE = /[\p{Cc}‪-‮⁦-⁩]/u;
const text = (value: unknown, max: number): string | null => (typeof value === 'string' && value.length <= max ? value : null);

/** 模組的一首歌的身份；不認得的來源（舞臺、Navidrome 它本來就不收）回 null。 */
const musicNotesSongOf = (value: unknown): MusicNotesSong | null => {
    if (!isRecord(value)) return null;
    const source = text(value.source, 512);
    const id = text(value.id, 512)?.trim();
    const title = text(value.title, 2000)?.trim();
    if (!source || !id || HAS_UNPRINTABLE.test(id) || !title) return null;
    const artist = text(value.artist, 2000)?.trim() ?? '';
    const album = text(value.album, 2000)?.trim();
    const meta = { title, artist, ...(album ? { album } : {}) };
    if (source === 'local') return { kind: 'local', songId: id, ...meta };
    if (!source.startsWith('online:')) return null;
    const providerId = source.slice('online:'.length);
    return SOURCE_ID.test(providerId) ? { kind: 'online', providerId, mediaId: id, ...meta } : null;
};

/** 模組規整標籤 key 的寫法（trim 後轉小寫）：它的 tagOrder 用這個 key。 */
const modTagKey = (name: string): string => name.trim().toLowerCase();

/**
 * 模組的記錄（匯出的 JSON 裡的 notes，或者它庫裡 notes 表的行）變成要匯入的東西：
 * - 正文 → 一條普通評論（太長的切成幾條），寫的時間取模組的 updatedAt；
 * - 書籤 → 帶時刻的評論；
 * - 標籤照它的寫法，打上的時間取這首筆記的 createdAt；
 * - 標籤的先後：`tagOrder`（模組標籤 key 的列表）給了就照它，沒給（v1 的檔案）照模組舊版的規則：用得多的在前，一樣多按名字。
 */
export const musicNotesImportOf = (records: readonly unknown[], tagOrder: readonly string[] | null): SongNotesImport<MusicNotesSong> => {
    const songs: SongNotesImport<MusicNotesSong>['songs'] = [];
    const tagInfo = new Map<string, { name: string; createdAt: number; count: number }>();
    let invalidCount = 0;
    for (const raw of records) {
        const song = isRecord(raw) ? musicNotesSongOf(raw.song) : null;
        if (!song || !isRecord(raw)) {
            invalidCount += 1;
            continue;
        }
        const createdAt = timestamp(raw.createdAt);
        const updatedAt = timestamp(raw.updatedAt) || createdAt;
        const names = Array.isArray(raw.tags) ? (raw.tags as unknown[]).filter((tag): tag is string => typeof tag === 'string') : [];
        const tags = cleanTagRefs(names.map(name => ({ name, addedAt: createdAt })), updatedAt);
        for (const name of names) {
            const key = modTagKey(name);
            if (!key) continue;
            const info = tagInfo.get(key);
            if (info) {
                info.count += 1;
                // 沒寫時間（0）的不算：取寫了的裡最早的。
                if (createdAt > 0) info.createdAt = info.createdAt > 0 ? Math.min(info.createdAt, createdAt) : createdAt;
            } else {
                tagInfo.set(key, { name: name.trim(), createdAt, count: 1 });
            }
        }
        const comments: SongNotesImportComment[] = [];
        // 同一個時間寫進來的幾條，按這裡的先後各差一毫秒，「按寫的時間」排時順序不亂。
        let step = 0;
        const note = typeof raw.note === 'string' ? raw.note : '';
        for (const part of note.trim() ? splitLongText(note.trim()) : []) {
            const comment = cleanComment({ text: part, createdAt: updatedAt + step }, updatedAt);
            step += 1;
            if (comment) comments.push(comment);
        }
        const bookmarks = Array.isArray(raw.bookmarks) ? (raw.bookmarks as unknown[]).filter(isRecord) : [];
        for (const bookmark of bookmarks) {
            const comment = cleanComment({ text: bookmark.text, at: bookmark.positionSeconds, createdAt: updatedAt + step }, updatedAt);
            step += 1;
            if (comment && comment.at !== undefined) comments.push(comment);
        }
        songs.push({ song, tags, comments, updatedAt });
    }
    const entries = [...tagInfo.entries()].map(([key, info]) => ({ key, ...info }));
    const byKey = new Map(entries.map(entry => [entry.key, entry]));
    const ordered = tagOrder
        ? [...tagOrder.flatMap(key => byKey.get(key) ?? []), ...entries.filter(entry => !tagOrder.includes(entry.key))]
        : [...entries].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const tags = cleanTagRefs(ordered.map(entry => ({ name: entry.name, addedAt: entry.createdAt })), 0)
        .map(tag => ({ name: tag.name, createdAt: tag.addedAt }));
    return { tags, songs, invalidCount, mismatchedIdCount: 0 };
};

/**
 * 模組匯出的 JSON。v2 的 tagOrder 是一串下標：指向按記錄先後第一次出現的標籤 key（模組的寫法），不是 key 本身。
 * 下標不對的當沒給（照 v1 的規則排）。
 */
const parseMusicNotes = (data: Json): SongNotesFileReading => {
    if (data.version !== 1 && data.version !== 2) {
        return { kind: 'error', error: typeof data.version === 'number' && data.version > 2 ? 'mod-newer-version' : 'damaged' };
    }
    if (!Array.isArray(data.notes)) return { kind: 'error', error: 'damaged' };
    if (data.notes.length > SONG_NOTES_FILE_MAX_SONGS) return { kind: 'error', error: 'too-large' };
    const notes = data.notes as unknown[];
    let tagOrder: string[] | null = null;
    if (data.version === 2 && Array.isArray(data.tagOrder)) {
        const firstSeen: string[] = [];
        const seen = new Set<string>();
        for (const note of notes) {
            const tags = isRecord(note) && Array.isArray(note.tags) ? note.tags : [];
            for (const tag of tags) {
                const key = typeof tag === 'string' ? modTagKey(tag) : '';
                if (key && !seen.has(key)) {
                    seen.add(key);
                    firstSeen.push(key);
                }
            }
        }
        const order = (data.tagOrder as unknown[]).map(index => (
            typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < firstSeen.length ? firstSeen[index] : null
        ));
        if (order.every((key): key is string => key !== null)) tagOrder = order;
    }
    return { kind: 'music-notes', data: musicNotesImportOf(notes, tagOrder) };
};

/** 認一個檔案：自己的格式，或者模組匯出的 JSON。只讀，不寫任何東西。 */
export const readSongNotesFileText = (content: string): SongNotesFileReading => {
    if (content.length > SONG_NOTES_FILE_MAX_BYTES) return { kind: 'error', error: 'too-large' };
    const data = parseJson(content);
    if (data === NOT_JSON) return { kind: 'error', error: 'not-json' };
    if (!isRecord(data)) return { kind: 'error', error: 'unknown-format' };
    if (data.format === SONG_NOTES_FILE_FORMAT) return parseFoliaNotes(data);
    if (data.format === 'music-notes') return parseMusicNotes(data);
    return { kind: 'error', error: 'unknown-format' };
};

/** 一次匯入一共多少：歌、評論、標籤（預覽的確認框裡寫）。標籤只算會匯入的歌用到的（沒有歌用的標籤匯入後不留）。 */
export const countSongNotesImport = (data: SongNotesImport<unknown>): { songs: number; comments: number; tags: number } => ({
    songs: data.songs.length,
    comments: data.songs.reduce((sum, song) => sum + song.comments.length, 0),
    tags: new Set(data.songs.flatMap(song => song.tags.map(tag => tagKeyOf(tag.name)))).size,
});

export type ResolvedSongNotesImport = SongNotesImport<SongResult> & {
    /** 認不回來的本地歌（不匯入），和前幾首的名字。 */
    unmatched: number;
    unmatchedTitles: string[];
};
