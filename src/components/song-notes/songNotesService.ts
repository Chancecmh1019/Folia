import type { SongResult } from '../../types';
import { getPlaybackSongKey, isStagePlaybackSong } from '../../utils/appPlaybackGuards';
import { toStoredSongSnapshot } from '../../utils/songSnapshot';
import { announceSongNotesChange } from './songNotesBroadcast';
import { songNotesDatabase, type SongNotesDatabase } from './songNotesDatabase';
import {
    SONG_NOTE_MAX_COMMENTS,
    SONG_NOTE_MAX_TAGS,
    isKeepableComment,
    newCommentId,
    normalizeCommentAt,
    normalizeCommentText,
    normalizeTagName,
    summarizeComments,
    tagKeyOf,
    type SongNoteComment,
    type SongNoteRow,
    type SongNoteTag,
} from './songNotesModel';

// src/components/song-notes/songNotesService.ts
// 讀寫歌曲評論（FoliaSongNotesDB）。每個寫操作一個讀寫事務：改評論或標籤，再按這首歌現在的評論重算摘要（幾條、幾條掛著時刻、
// 最新一條），標籤和評論都刪光了就刪掉這一行。事務提交之後告訴本視窗的訂閱者（useSongNotesStore）和別的視窗（songNotesBroadcast）。
// 寫不進去（庫打不開、配額滿）返回 failed，由介面報錯；這裡只記日誌，不彈提示。

/** conflict：改名改成了另一個已有的標籤（介面問過要不要合併，再帶 merge 重來）。 */
export type SongNoteWriteError = 'stage' | 'tooManyComments' | 'tooManyTags' | 'empty' | 'notFound' | 'conflict' | 'failed';
export type SongNoteResult<T> = { ok: true; value: T } | { ok: false; error: SongNoteWriteError };

/** 一首歌的評論：這一行（沒寫過就是 null）和它的全部評論（按寫的時間）。 */
export type SongNoteDetail = { row: SongNoteRow | null; comments: SongNoteComment[] };

type Listener = (songKeys: readonly string[] | 'all') => void;
const listeners = new Set<Listener>();

/** 本視窗的改動（寫事務提交之後）和別的視窗傳來的改動都經這裡交給訂閱者。 */
export const subscribeSongNotes = (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

export const emitSongNotesChange = (songKeys: readonly string[] | 'all'): void => {
    for (const listener of listeners) listener(songKeys);
};

const changed = (songKeys: readonly string[] | 'all') => {
    emitSongNotesChange(songKeys);
    announceSongNotesChange(songKeys);
};

const fail = <T>(error: SongNoteWriteError): SongNoteResult<T> => ({ ok: false, error });

/** 按這首歌現在的評論重算這一行；標籤、評論都沒了就刪掉它。song 給了就順手換上最新的快照。 */
const refreshRow = async (db: SongNotesDatabase, key: string, now: number, row: SongNoteRow | undefined, song?: SongResult): Promise<void> => {
    const comments = await db.comments.where('songKey').equals(key).toArray();
    const tags = row?.tags ?? [];
    if (comments.length === 0 && tags.length === 0) {
        if (row) await db.songs.delete(key);
        return;
    }
    const base = row ?? (song ? { key, song: toStoredSongSnapshot(song), tags: [], tagAddedAt: {} } : null);
    if (!base) return;
    await db.songs.put({
        ...base,
        ...(song ? { song: toStoredSongSnapshot(song) } : {}),
        ...summarizeComments(comments),
        updatedAt: now,
    });
};

const runWrite = async <T>(
    label: string,
    work: (db: SongNotesDatabase) => Promise<SongNoteResult<T>>,
    keys: () => readonly string[] | 'all',
): Promise<SongNoteResult<T>> => {
    const db = songNotesDatabase();
    try {
        const result = await db.transaction('rw', db.songs, db.comments, db.tags, () => work(db));
        if (result.ok) changed(keys());
        return result;
    } catch (error) {
        console.warn(`[SongNotes] ${label} failed`, error);
        return fail('failed');
    }
};

/** 讀一首歌的評論。庫打不開時當沒寫過（介面照樣能顯示、能寫；寫的時候再報錯）。 */
export const getSongNote = async (key: string): Promise<SongNoteDetail> => {
    try {
        const db = songNotesDatabase();
        const [row, comments] = await Promise.all([db.songs.get(key), db.comments.where('songKey').equals(key).sortBy('createdAt')]);
        return { row: row ?? null, comments };
    } catch (error) {
        console.warn('[SongNotes] read failed', error);
        return { row: null, comments: [] };
    }
};

/** 最近評論過（寫評論、打標籤）的歌，新的在前。 */
export const listRecentSongNotes = async (limit: number): Promise<SongNoteRow[]> => {
    try {
        return await songNotesDatabase().songs.orderBy('updatedAt').reverse().limit(limit).toArray();
    } catch (error) {
        console.warn('[SongNotes] list failed', error);
        return [];
    }
};

/** 一共有幾首歌寫過評論或打過標籤（資訊條上的計數）。 */
export const countSongNotes = async (): Promise<number> => {
    try {
        return await songNotesDatabase().songs.count();
    } catch {
        return 0;
    }
};

/** 全部寫過評論或打過標籤的歌的 key（只讀主鍵）。 */
export const listSongNoteKeys = async (): Promise<Set<string>> => {
    try {
        return new Set(await songNotesDatabase().songs.toCollection().primaryKeys());
    } catch (error) {
        console.warn('[SongNotes] key list failed', error);
        return new Set();
    }
};

/** 全部標籤，按先後。 */
export const listSongNoteTags = async (): Promise<SongNoteTag[]> => {
    try {
        return await songNotesDatabase().tags.orderBy('order').toArray();
    } catch (error) {
        console.warn('[SongNotes] tag list failed', error);
        return [];
    }
};

/** 寫一條評論。text 可以是空的，只要掛著時刻（圖釘按 Esc：只留一道刻痕）。 */
export const addSongComment = (song: SongResult, input: { text: string; at?: number | null }, now = Date.now()): Promise<SongNoteResult<SongNoteComment>> => {
    if (isStagePlaybackSong(song)) return Promise.resolve(fail('stage'));
    const key = getPlaybackSongKey(song);
    const text = normalizeCommentText(input.text);
    const at = normalizeCommentAt(input.at);
    if (!isKeepableComment(text, at)) return Promise.resolve(fail('empty'));
    return runWrite('add comment', async db => {
        const row = await db.songs.get(key);
        if ((row?.commentCount ?? 0) >= SONG_NOTE_MAX_COMMENTS) return fail('tooManyComments');
        const comment: SongNoteComment = { id: newCommentId(now), songKey: key, text, ...(at !== undefined ? { at } : {}), createdAt: now };
        await db.comments.add(comment);
        await refreshRow(db, key, now, row, song);
        return { ok: true, value: comment };
    }, () => [key]);
};

/** 改一條評論的字。改成空的：掛著時刻的留一道空的刻痕，沒掛的就刪掉（返回 null）。 */
export const editSongComment = async (id: string, rawText: string, now = Date.now()): Promise<SongNoteResult<SongNoteComment | null>> => {
    let key = '';
    return runWrite('edit comment', async db => {
        const comment = await db.comments.get(id);
        if (!comment) return fail('notFound');
        key = comment.songKey;
        const text = normalizeCommentText(rawText);
        if (text === comment.text) return { ok: true, value: comment };
        if (!isKeepableComment(text, comment.at)) {
            await db.comments.delete(id);
            await refreshRow(db, key, now, await db.songs.get(key));
            return { ok: true, value: null };
        }
        const next: SongNoteComment = { ...comment, text, editedAt: now };
        await db.comments.put(next);
        await refreshRow(db, key, now, await db.songs.get(key));
        return { ok: true, value: next };
    }, () => [key]);
};

export const deleteSongComment = async (id: string, now = Date.now()): Promise<SongNoteResult<void>> => {
    let key = '';
    return runWrite('delete comment', async db => {
        const comment = await db.comments.get(id);
        if (!comment) return fail('notFound');
        key = comment.songKey;
        await db.comments.delete(id);
        await refreshRow(db, key, now, await db.songs.get(key));
        return { ok: true, value: undefined };
    }, () => [key]);
};

/** 給一首歌打一個標籤（已經有了就什麼都不做）。標籤第一次出現時記下它的寫法，排在所有標籤的最後。 */
export const addSongTag = (song: SongResult, rawName: string, now = Date.now()): Promise<SongNoteResult<SongNoteTag>> => {
    if (isStagePlaybackSong(song)) return Promise.resolve(fail('stage'));
    const name = normalizeTagName(rawName);
    if (!name) return Promise.resolve(fail('empty'));
    const key = getPlaybackSongKey(song);
    const tagKey = tagKeyOf(name);
    return runWrite('add tag', async db => {
        const row = await db.songs.get(key);
        let tag = await db.tags.get(tagKey);
        if (row?.tags.includes(tagKey) && tag) return { ok: true, value: tag };
        if ((row?.tags.length ?? 0) >= SONG_NOTE_MAX_TAGS) return fail('tooManyTags');
        if (!tag) {
            const last = await db.tags.orderBy('order').last();
            tag = { key: tagKey, name, order: (last?.order ?? 0) + 1, createdAt: now };
            await db.tags.put(tag);
        }
        const base: SongNoteRow = row ?? {
            key, song: toStoredSongSnapshot(song), tags: [], tagAddedAt: {}, commentCount: 0, timedCount: 0, updatedAt: now,
        };
        const tagged: SongNoteRow = row?.tags.includes(tagKey)
            ? base
            : { ...base, tags: [...base.tags, tagKey], tagAddedAt: { ...base.tagAddedAt, [tagKey]: now } };
        await db.songs.put(tagged);
        await refreshRow(db, key, now, tagged, song);
        return { ok: true, value: tag };
    }, () => [key]);
};

/** 從一首歌上去掉一個標籤；沒有別的歌用這個標籤了，就把它從標籤表裡也刪掉。 */
export const removeSongTag = async (songKey: string, tagKey: string, now = Date.now()): Promise<SongNoteResult<void>> => (
    runWrite('remove tag', async db => {
        const row = await db.songs.get(songKey);
        if (!row || !row.tags.includes(tagKey)) return { ok: true, value: undefined };
        const { [tagKey]: _removed, ...tagAddedAt } = row.tagAddedAt;
        const next: SongNoteRow = { ...row, tags: row.tags.filter(key => key !== tagKey), tagAddedAt };
        await db.songs.put(next);
        await refreshRow(db, songKey, now, next);
        if (await db.songs.where('tags').equals(tagKey).count() === 0) await db.tags.delete(tagKey);
        return { ok: true, value: undefined };
    }, () => [songKey])
);

/** 每個標籤下幾首（走 tags 的 multiEntry 索引，只讀 key，不讀歌的快照）。命令 #標籤 用。 */
export const countSongNoteTags = async (): Promise<Map<string, number>> => {
    const counts = new Map<string, number>();
    try {
        const keys = await songNotesDatabase().songs.orderBy('tags').keys();
        for (const key of keys) if (typeof key === 'string') counts.set(key, (counts.get(key) ?? 0) + 1);
    } catch (error) {
        console.warn('[SongNotes] tag count failed', error);
    }
    return counts;
};

/** 全部寫過評論或打過標籤的歌（新的在前）：「時刻」展開整頁按標籤分組、首頁的標籤頁籤、另外三頁卡片上的標籤小條都從它來。 */
export const listAllSongNotes = async (): Promise<SongNoteRow[]> => {
    try {
        return await songNotesDatabase().songs.orderBy('updatedAt').reverse().toArray();
    } catch (error) {
        console.warn('[SongNotes] list all failed', error);
        return [];
    }
};

/**
 * 搜：歌名、歌手、專輯、標籤的寫法、評論的字裡有這段話的歌（不分大小寫）。返回這些歌的 key。
 * 評論表整張掃一遍（一首最多 1000 條，庫裡通常幾千條）：只在展開整頁的搜尋框裡用，打字停下來才搜。
 */
export const searchSongNoteKeys = async (query: string): Promise<Set<string>> => {
    // 標籤處處寫成「#標籤」：搜「#rock」也找得到 rock。
    const needle = query.trim().replace(/^[#＃]+/u, '').trim().toLocaleLowerCase();
    const found = new Set<string>();
    if (!needle) return found;
    try {
        const db = songNotesDatabase();
        const [rows, tags] = await Promise.all([db.songs.toArray(), db.tags.toArray()]);
        const tagHits = new Set(tags.filter(tag => tag.name.toLocaleLowerCase().includes(needle)).map(tag => tag.key));
        for (const row of rows) {
            const song = row.song;
            const text = [song.name, ...song.artists.map(artist => artist.name), song.album.name].join('\n').toLocaleLowerCase();
            if (text.includes(needle) || row.tags.some(key => tagHits.has(key) || key.includes(needle))) found.add(row.key);
        }
        await db.comments.each(comment => {
            if (!found.has(comment.songKey) && comment.text.toLocaleLowerCase().includes(needle)) found.add(comment.songKey);
        });
    } catch (error) {
        console.warn('[SongNotes] search failed', error);
    }
    return found;
};

/** 把一批歌上的 fromKey 換成 intoKey（合併）；intoKey 已經在的只去掉 fromKey，打上的時間取早的那個。 */
const replaceTagOnSongs = async (db: SongNotesDatabase, fromKey: string, intoKey: string): Promise<void> => {
    const rows = await db.songs.where('tags').equals(fromKey).toArray();
    for (const row of rows) {
        const { [fromKey]: fromAt, ...rest } = row.tagAddedAt;
        const has = row.tags.includes(intoKey);
        const tags = has ? row.tags.filter(key => key !== fromKey) : row.tags.map(key => (key === fromKey ? intoKey : key));
        const times = [has ? rest[intoKey] : undefined, fromAt].filter((at): at is number => typeof at === 'number');
        await db.songs.put({ ...row, tags, tagAddedAt: times.length > 0 ? { ...rest, [intoKey]: Math.min(...times) } : rest });
    }
};

/**
 * 給一個標籤改名。只改大小寫、空白（規整後 key 不變）就只換寫法；新名字是另一個已有的標籤時，不帶 merge 返回 conflict
 * （介面問「合併到那個標籤？」），帶 merge 就把這個標籤並進那個（歌上換過去，這個標籤刪掉，那個的先後不變）。
 * 改成一個新名字：換 key，先後不變。不動歌的 updatedAt（改標籤不算新評論）。
 */
export const renameSongNoteTag = async (tagKey: string, rawName: string, options: { merge?: boolean } = {}): Promise<SongNoteResult<SongNoteTag>> => {
    const name = normalizeTagName(rawName);
    if (!name) return fail('empty');
    const nextKey = tagKeyOf(name);
    return runWrite('rename tag', async db => {
        const tag = await db.tags.get(tagKey);
        if (!tag) return fail('notFound');
        if (nextKey === tagKey) {
            const renamed = { ...tag, name };
            await db.tags.put(renamed);
            return { ok: true, value: renamed };
        }
        const existing = await db.tags.get(nextKey);
        if (existing && !options.merge) return fail('conflict');
        await replaceTagOnSongs(db, tagKey, nextKey);
        await db.tags.delete(tagKey);
        if (existing) return { ok: true, value: existing };
        const moved = { ...tag, key: nextKey, name };
        await db.tags.put(moved);
        return { ok: true, value: moved };
    }, () => 'all');
};

/** 刪掉一個標籤：從所有歌上去掉；標籤和評論都沒了的歌，這一行也刪掉。評論不動。 */
export const deleteSongNoteTag = async (tagKey: string): Promise<SongNoteResult<void>> => runWrite('delete tag', async db => {
    const rows = await db.songs.where('tags').equals(tagKey).toArray();
    for (const row of rows) {
        const { [tagKey]: _removed, ...tagAddedAt } = row.tagAddedAt;
        const tags = row.tags.filter(key => key !== tagKey);
        if (tags.length === 0 && row.commentCount === 0) await db.songs.delete(row.key);
        else await db.songs.put({ ...row, tags, tagAddedAt });
    }
    await db.tags.delete(tagKey);
    return { ok: true, value: undefined };
}, () => 'all');

/** 把一個標籤往前（-1）或往後（1）挪一位：和挨著的那個換先後。已經在頭上、尾上時什麼都不做。 */
export const moveSongNoteTag = async (tagKey: string, step: -1 | 1): Promise<SongNoteResult<void>> => runWrite('move tag', async db => {
    const tags = await db.tags.orderBy('order').toArray();
    const index = tags.findIndex(tag => tag.key === tagKey);
    if (index < 0) return fail('notFound');
    const target = index + step;
    if (target < 0 || target >= tags.length) return { ok: true, value: undefined };
    // 先後重新編成 1、2、3…（以前刪過標籤留下的空號一起補上），再對調這兩個。
    const order = [...tags];
    [order[index], order[target]] = [order[target], order[index]];
    await db.tags.bulkPut(order.map((tag, position) => ({ ...tag, order: position + 1 })));
    return { ok: true, value: undefined };
}, () => 'all');

/**
 * 給一批歌打同一個標籤（速記簿多選的「打標籤」）。外部播放器的歌、標籤已經滿了的歌跳過，算進 skipped；
 * 已經有這個標籤的不算跳過，也不重打。
 */
export const tagSongs = (
    songs: readonly SongResult[],
    rawName: string,
    now = Date.now(),
): Promise<SongNoteResult<{ tag: SongNoteTag | null; tagged: number; skipped: number }>> => {
    const name = normalizeTagName(rawName);
    if (!name) return Promise.resolve(fail('empty'));
    const tagKey = tagKeyOf(name);
    const keys: string[] = [];
    return runWrite('tag songs', async db => {
        let tag = await db.tags.get(tagKey);
        let tagged = 0;
        let skipped = 0;
        const seen = new Set<string>();
        for (const song of songs) {
            if (isStagePlaybackSong(song)) {
                skipped += 1;
                continue;
            }
            const key = getPlaybackSongKey(song);
            if (seen.has(key)) continue;
            seen.add(key);
            const row = await db.songs.get(key);
            if (row?.tags.includes(tagKey)) continue;
            if ((row?.tags.length ?? 0) >= SONG_NOTE_MAX_TAGS) {
                skipped += 1;
                continue;
            }
            if (!tag) {
                const last = await db.tags.orderBy('order').last();
                tag = { key: tagKey, name, order: (last?.order ?? 0) + 1, createdAt: now };
                await db.tags.put(tag);
            }
            const base: SongNoteRow = row ?? {
                key, song: toStoredSongSnapshot(song), tags: [], tagAddedAt: {}, commentCount: 0, timedCount: 0, updatedAt: now,
            };
            await db.songs.put({ ...base, tags: [...base.tags, tagKey], tagAddedAt: { ...base.tagAddedAt, [tagKey]: now }, updatedAt: now });
            keys.push(key);
            tagged += 1;
        }
        return { ok: true, value: { tag: tag ?? null, tagged, skipped } };
    }, () => keys);
};

/** 從一批歌上去掉同一個標籤（速記簿多選、「時刻」整頁的「移出這個標籤」）。沒有歌再用它時標籤也刪掉。返回去掉了幾首。 */
export const untagSongs = async (songKeys: readonly string[], tagKey: string, now = Date.now()): Promise<SongNoteResult<number>> => {
    const keys: string[] = [];
    return runWrite('untag songs', async db => {
        for (const songKey of new Set(songKeys)) {
            const row = await db.songs.get(songKey);
            if (!row || !row.tags.includes(tagKey)) continue;
            const { [tagKey]: _removed, ...tagAddedAt } = row.tagAddedAt;
            const next: SongNoteRow = { ...row, tags: row.tags.filter(key => key !== tagKey), tagAddedAt };
            await db.songs.put(next);
            await refreshRow(db, songKey, now, next);
            keys.push(songKey);
        }
        if (keys.length > 0 && await db.songs.where('tags').equals(tagKey).count() === 0) await db.tags.delete(tagKey);
        return { ok: true, value: keys.length };
    }, () => keys);
};

/** 匯出用：全部歌、標籤、評論。讀不出來回 null（介面報錯，不匯出一個空檔案）。 */
export const readAllSongNotesForExport = async (): Promise<{ rows: SongNoteRow[]; tags: SongNoteTag[]; comments: SongNoteComment[] } | null> => {
    try {
        const db = songNotesDatabase();
        return await db.transaction('r', db.songs, db.comments, db.tags, async () => {
            const [rows, tags, comments] = await Promise.all([
                db.songs.orderBy('updatedAt').reverse().toArray(),
                db.tags.orderBy('order').toArray(),
                db.comments.toArray(),
            ]);
            return { rows, tags, comments };
        });
    } catch (error) {
        console.warn('[SongNotes] export read failed', error);
        return null;
    }
};

/** 一次匯入的結果。songsAdded：新出現的歌；songsMerged：原來就有、這次添了東西的歌。 */
export type SongNotesImportResult = {
    songsAdded: number;
    songsMerged: number;
    commentsAdded: number;
    tagsAdded: number;
    /** 已經有了、沒重複新增的評論（同一首歌、同樣的字和時刻）。 */
    commentsDuplicate: number;
    /** 一首歌的評論、標籤到了上限，沒添進去的條數。 */
    overLimit: number;
};

const commentIdentity = (text: string, at: number | undefined) => `${text}\u0001${at ?? ''}`;

/**
 * 匯入（自己的檔案、模組的資料都走這裡）：只新增缺少的，已有的不改——
 * - 標籤：沒有的按匯入的先後排在已有標籤之後，寫法照匯入的；已有的寫法、先後不動；
 * - 歌：沒有的新建一行（快照用匯入的）；已有的留著自己的快照，只添標籤與評論；
 * - 評論：同一首歌裡字和時刻都一樣的算已經有了，不重複新增；
 * - 上限照常：一首歌 32 個標籤、1000 條評論，多出來的不添，計數報給介面。
 * 外部播放器的歌不匯入。最近改動的時間取兩邊和這次添進來的最晚的那個。整個一個事務：寫不進去就什麼都不變。
 */
export const importSongNotes = (
    data: { tags: ReadonlyArray<{ name: string; createdAt: number }>; songs: ReadonlyArray<SongNotesImportSongInput> },
    now = Date.now(),
): Promise<SongNoteResult<SongNotesImportResult>> => runWrite('import', async db => {
    const result: SongNotesImportResult = { songsAdded: 0, songsMerged: 0, commentsAdded: 0, tagsAdded: 0, commentsDuplicate: 0, overLimit: 0 };
    // 檔案說的時間不晚於現在：寫著將來時間的歌會一直排在「最近」最前，之後正常寫的評論也壓不下它。沒寫（0）的當現在。
    const past = (at: number | undefined): number => (at && at > 0 ? Math.min(at, now) : now);
    let nextOrder = ((await db.tags.orderBy('order').last())?.order ?? 0) + 1;
    const knownTags = new Set(await db.tags.toCollection().primaryKeys());
    const addedTags: string[] = [];
    // 新標籤要寫的那一行；已有的回 null。只在真要寫的時候 await 庫（事務裡等別的 promise，Dexie 會當事務已經結束）。
    const newTag = (name: string, createdAt: number): SongNoteTag | null => {
        const key = tagKeyOf(name);
        if (knownTags.has(key)) return null;
        knownTags.add(key);
        addedTags.push(key);
        const tag = { key, name, order: nextOrder, createdAt: createdAt || now };
        nextOrder += 1;
        return tag;
    };
    for (const tag of data.tags) {
        const name = normalizeTagName(tag.name);
        const added = name ? newTag(name, past(tag.createdAt)) : null;
        if (added) await db.tags.put(added);
    }

    for (const item of data.songs) {
        if (isStagePlaybackSong(item.song)) continue;
        const key = getPlaybackSongKey(item.song);
        const row = await db.songs.get(key);
        const tags = [...(row?.tags ?? [])];
        const tagAddedAt = { ...(row?.tagAddedAt ?? {}) };
        let changedSong = false;
        // 這次添進來的最晚的時間：「最近評論過」按 updatedAt 排，檔案裡 updatedAt 寫早了也不讓新添的評論沉底。
        let latestAdded = 0;
        for (const ref of item.tags) {
            const name = normalizeTagName(ref.name);
            if (!name) continue;
            const added = newTag(name, past(ref.addedAt));
            if (added) await db.tags.put(added);
            const tagKey = tagKeyOf(name);
            if (tags.includes(tagKey)) continue;
            if (tags.length >= SONG_NOTE_MAX_TAGS) {
                result.overLimit += 1;
                continue;
            }
            tags.push(tagKey);
            tagAddedAt[tagKey] = past(ref.addedAt);
            latestAdded = Math.max(latestAdded, tagAddedAt[tagKey]);
            changedSong = true;
        }
        const comments = await db.comments.where('songKey').equals(key).toArray();
        const seen = new Set(comments.map(comment => commentIdentity(comment.text, comment.at)));
        for (const input of item.comments) {
            const text = normalizeCommentText(input.text);
            const at = normalizeCommentAt(input.at);
            if (!isKeepableComment(text, at)) continue;
            const identity = commentIdentity(text, at);
            if (seen.has(identity)) {
                result.commentsDuplicate += 1;
                continue;
            }
            if (comments.length >= SONG_NOTE_MAX_COMMENTS) {
                result.overLimit += 1;
                continue;
            }
            seen.add(identity);
            const createdAt = past(input.createdAt);
            const comment: SongNoteComment = {
                id: newCommentId(createdAt),
                songKey: key,
                text,
                ...(at !== undefined ? { at } : {}),
                createdAt,
                ...(input.editedAt ? { editedAt: Math.max(createdAt, past(input.editedAt)) } : {}),
            };
            await db.comments.add(comment);
            comments.push(comment);
            result.commentsAdded += 1;
            latestAdded = Math.max(latestAdded, createdAt);
            changedSong = true;
        }
        if (!changedSong) continue;
        if (row) result.songsMerged += 1;
        else result.songsAdded += 1;
        await db.songs.put({
            key,
            song: row?.song ?? toStoredSongSnapshot(item.song),
            tags,
            tagAddedAt,
            ...summarizeComments(comments),
            updatedAt: Math.max(row?.updatedAt ?? 0, past(item.updatedAt), latestAdded),
        });
    }
    // 只有到了上限的歌用的新標籤，最後沒落到任何一首歌上：不留一個空標籤。
    for (const key of addedTags) {
        if (await db.songs.where('tags').equals(key).count() === 0) await db.tags.delete(key);
        else result.tagsAdded += 1;
    }
    return { ok: true, value: result };
}, () => 'all');

/** 要匯入的一首歌（已經認成了 SongResult）。和 songNotesFile 的 SongNotesImportSong<SongResult> 同形，這裡不引它免得成環。 */
export type SongNotesImportSongInput = {
    song: SongResult;
    tags: ReadonlyArray<{ name: string; addedAt: number }>;
    comments: ReadonlyArray<{ text: string; at?: number; createdAt: number; editedAt?: number }>;
    updatedAt: number;
};
