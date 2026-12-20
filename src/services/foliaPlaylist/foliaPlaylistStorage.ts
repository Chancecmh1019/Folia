import Dexie from 'dexie';
import type { FoliaPlaylist, FoliaPlaylistEntry, FoliaPlaylistSummary } from '../../types/foliaPlaylist';
import type { LocalSong } from '../../types';
import { getFoliaEntryLocalSongId } from '../../utils/foliaPlaylistEntries';
import { appDatabase } from '../appDatabase';
import { announceFoliaPlaylistsChange, listenFoliaPlaylistsBroadcast } from './foliaPlaylistBroadcast';
import {
    FOLIA_PLAYLISTS_STATE_KEY,
    foliaPlaylistsDatabase as db,
    type FoliaPlaylistEntryRow,
    type FoliaPlaylistRow,
    type FoliaPlaylistsStateRow,
} from './foliaPlaylistDatabase';
import { appendPositions, planReorder, renumberedPositions } from './foliaPlaylistPositions';
import {
    FAVORITE_PLAYLIST_NAME,
    FOLIA_PLAYLISTS_META_KEY,
    FOLIA_PLAYLIST_ROW_PREFIX,
    buildLocalEntry,
    buildLocalRepairIndex,
    createFoliaPlaylistId,
    parseFoliaPlaylistRow,
    parseFoliaPlaylistsMeta,
} from './foliaPlaylistRows';
import { LEGACY_LOCAL_PLAYLISTS_CACHE_KEY, convertLegacyLocalPlaylists } from './localPlaylistMigration';
import { getDuplicateImportSongKey } from './localSongDuplicates';

// src/services/foliaPlaylist/foliaPlaylistStorage.ts
// Folia 聚合歌單在 FoliaPlaylistsDB 裡的讀寫（表的形狀見 foliaPlaylistDatabase.ts）。上面一層的
// foliaPlaylistService.ts 是給介面用的操作；這裡是它們共用的幾樣：準備好儲存（把舊結構搬過來）、寫事務、
// 往一張歌單追加 / 移除 / 重排條目、摘要上的條目數與自動封面、對著曲庫修本地歌的條目。
//
// 併發：每個寫操作是這個庫上的一個讀寫事務（playlists + entries + meta），要看的現狀（歌單在不在、條目在不在、
// 最後一個位置號）都在事務裡讀。IndexedDB 讓同一批表上的讀寫事務一個接一個跑——同一個窗口裡連點、另一個視窗
// （遙控視窗等）同時在寫都一樣——所以兩個寫不會互相蓋掉，也不會拿到同一個位置號。事務裡只等這個庫的操作：
// 曲庫、音源那邊要讀的東西先在事務外面讀好（等別的庫或網路會讓事務提前提交）。

/** 這一版寫的儲存版本。meta.version 比它大：是更新的 Folia 寫的，這一版只讀不寫。 */
export const FOLIA_PLAYLISTS_STORAGE_VERSION = 1;
/** 自動封面只看歌單最前面這麼多條。 */
export const FOLIA_COVER_SCAN_ENTRIES = 500;
/** 摘要裡最多記這麼多首本地歌的 id（自動封面從它們裡挑）。 */
export const FOLIA_COVER_LOCAL_SONG_LIMIT = 200;

/** 歌單是更新版本的 Folia 寫的，這一版不敢改它。 */
export class FoliaPlaylistsNewerVersionError extends Error {
    constructor() {
        super('Folia playlists were written by a newer version; this version only reads them');
        this.name = 'FoliaPlaylistsNewerVersionError';
    }
}

/**
 * 一次寫改了什麼：哪些歌單的條目或摘要變了；歌單的增刪、先後變了（list）。
 * remote：是別的視窗寫的（經 foliaPlaylistBroadcast.ts 傳來，幾次寫可能併成了一次）。all：只知道有改動、
 * 不知道是哪幾張（話看不懂、點名太多），聽的人把每張都當成變了。本視窗的寫兩樣都沒有。
 */
export type FoliaPlaylistsChange = { playlistIds: readonly string[]; list: boolean; remote?: true; all?: true };

const listeners = new Set<(change: FoliaPlaylistsChange) => void>();

const notifyChanged = (change: FoliaPlaylistsChange) => {
    listeners.forEach(listener => {
        try {
            listener(change);
        } catch (error) {
            console.warn('[FoliaPlaylist] A change listener threw', error);
        }
    });
};

let listeningToOtherWindows = false;

/**
 * 歌單被改了就叫一聲：本視窗的寫操作提交之後，或者別的視窗說它寫了（change.remote）。返回取消訂閱的函式。
 * 聽的人只該去讀；別的視窗傳來的改動不會再往外傳。
 */
export const subscribeFoliaPlaylists = (listener: (change: FoliaPlaylistsChange) => void): (() => void) => {
    listeners.add(listener);
    if (!listeningToOtherWindows) {
        listeningToOtherWindows = true;
        // 只轉給本視窗的訂閱者（notifyChanged），不經 writeFoliaPlaylists，所以不會再發回頻道上。
        listenFoliaPlaylistsBroadcast(change => notifyChanged({
            playlistIds: change.playlistIds,
            list: change.list,
            remote: true,
            ...(change.all ? { all: true as const } : {}),
        }));
    }
    return () => {
        listeners.delete(listener);
    };
};

// ---- 行與對外形狀之間 ----

const rangeOf = (playlistId: string): [[string, unknown], [string, unknown]] => [[playlistId, Dexie.minKey], [playlistId, Dexie.maxKey]];

/** 一張歌單的條目行，按歌單裡的順序。 */
const entryRowsInOrder = (playlistId: string) => db.entries.where('[playlistId+pos]').between(...rangeOf(playlistId));

export const toEntryRow = (playlistId: string, entry: FoliaPlaylistEntry, pos: number): FoliaPlaylistEntryRow => {
    const localSongId = getFoliaEntryLocalSongId(entry);
    // 條目上原來帶著的這三個欄位不信（它們只屬於行）。
    const { playlistId: _playlistId, pos: _pos, localSongId: _localSongId, ...rest } = entry as FoliaPlaylistEntryRow;
    return { ...rest, playlistId, pos, ...(localSongId !== null ? { localSongId } : {}) };
};

export const fromEntryRow = (row: FoliaPlaylistEntryRow): FoliaPlaylistEntry => {
    const { playlistId: _playlistId, pos: _pos, localSongId: _localSongId, ...entry } = row;
    return entry;
};

export const toSummary = (row: FoliaPlaylistRow): FoliaPlaylistSummary => {
    const { rank: _rank, coverKey: _coverKey, ...summary } = row;
    return summary;
};

const byRank = (first: FoliaPlaylistRow, second: FoliaPlaylistRow): number => (
    first.rank - second.rank || first.createdAt - second.createdAt || first.id.localeCompare(second.id)
);

// ---- 準備好儲存：把舊結構搬過來 ----
// 舊結構是 KineticPlayerDB 的 api_cache 裡的行：`folia_playlists_meta`（先後與遷移標記）和一張歌單一行的
// `folia_playlist:<id>`（條目都在這一行裡）；更早的是 `local_playlists` 一行（本地歌單）。
// 搬的規則：
// - meta 行裡有 importedAt 就不再搬（搬完之後使用者刪掉的歌單不會被帶回來）；
// - 「一張歌單一行」的舊結構：先記一筆「開始搬了」（importStartedAt），然後一張歌單一個事務——事務裡先看標記
//   （另一個視窗可能已經搬完了）、再看這張在不在，在就跳過。所以搬到一半斷了（關視窗、崩了），下次從頭再來，
//   已經搬好的不會重複；全部搬完才寫 importedAt。一張一個事務是因為一張歌單可以有幾萬條，不想把全部歌單
//   壓在一個事務裡；
// - 更早的 local_playlists：都是本地歌的引用，很小，全部歌單連同 importedAt 在一個事務裡寫，要麼都搬了要麼都沒搬
//   （那裡面沒有 id 的歌單每次換算都會拿到新 id，分開搬的話斷了重來會重複）；
// - meta 行沒了、庫裡卻有歌單（不該發生）：當成搬過了，只把標記補上，不重新搬——重新搬會把使用者刪掉的歌單帶回來。
//   這個判斷和補標記在同一個事務裡做：另一個視窗正搬到一半時（它先寫了 importStartedAt，meta 行在），這邊不會
//   誤以為標記丟了而把「搬完了」寫上去、讓那個視窗停手；
// - 搬到一半斷了、又回到舊版本改了或刪了已經搬過的歌單，再升回來：接著搬的時候已經在的不動，所以那張保持斷之前的
//   樣子（刪掉的還在、改動看不到）。只有「中斷之後、搬完之前回舊版本」才會這樣，接受；
// - 舊的行只讀，搬完不刪、不改（舊行留著不影響這一版；清不清由以後的版本定）。
// 搬完之前不放行任何讀寫（ensureFoliaPlaylistStorage），介面看不到搬了一半的樣子。

let readOnly = false;
let ready: Promise<void> | null = null;

const coverOf = (entries: readonly FoliaPlaylistEntry[]): Pick<FoliaPlaylistRow, 'coverUrl' | 'coverKey' | 'coverLocalSongIds'> => {
    const localSongIds: string[] = [];
    let coverUrl: string | undefined;
    let coverKey: string | undefined;
    for (const entry of entries.slice(0, FOLIA_COVER_SCAN_ENTRIES)) {
        const localSongId = getFoliaEntryLocalSongId(entry);
        if (localSongId !== null) {
            if (localSongIds.length < FOLIA_COVER_LOCAL_SONG_LIMIT) localSongIds.push(localSongId);
        } else if (coverUrl === undefined) {
            const url = (entry.song as { album?: { coverUrl?: unknown } } | undefined)?.album?.coverUrl;
            if (typeof url === 'string' && url) {
                coverUrl = url;
                coverKey = entry.key;
            }
        }
    }
    return {
        ...(coverUrl !== undefined ? { coverUrl, coverKey } : {}),
        ...(localSongIds.length > 0 ? { coverLocalSongIds: localSongIds } : {}),
    };
};

/** 一張完整的歌單變成它的摘要行與條目行（搬舊結構、建帶著第一批歌的歌單時用）。 */
const rowsOfPlaylist = (playlist: FoliaPlaylist, rank: number): { row: FoliaPlaylistRow; entries: FoliaPlaylistEntryRow[] } => {
    const { entries, ...info } = playlist;
    // 舊行上要是帶著這幾個欄位（不該有），以這裡算的為準。
    const { coverUrl: _coverUrl, coverKey: _coverKey, coverLocalSongIds: _coverLocalSongIds, ...rest } = info as FoliaPlaylistRow;
    const positions = renumberedPositions(entries.length);
    return {
        row: { ...rest, rank, entryCount: entries.length, ...coverOf(entries) },
        entries: entries.map((entry, index) => toEntryRow(playlist.id, entry, positions[index])),
    };
};

// 搬一張（在呼叫方的事務裡）：同一個 id 的歌單已經在了就不動它。
const putImportedPlaylist = async (playlist: FoliaPlaylist, rank: number): Promise<void> => {
    if (await db.playlists.get(playlist.id)) return;
    const { row, entries } = rowsOfPlaylist(playlist, rank);
    await db.playlists.put(row);
    await db.entries.bulkPut(entries);
};

// 搬一張，自己一個事務：返回 false 表示標記已經在了（別的視窗搬完了），不用再搬後面的。
const importOnePlaylist = (playlist: FoliaPlaylist, rank: number): Promise<boolean> => (
    db.transaction('rw', db.playlists, db.entries, db.meta, async () => {
        const state = await db.meta.get(FOLIA_PLAYLISTS_STATE_KEY);
        if (state?.importedAt !== undefined) return false;
        await putImportedPlaylist(playlist, rank);
        return true;
    })
);

// 寫「搬完了」的標記（在呼叫方的事務裡；已經有了就不動）。
const putImportedMark = async (importedFrom: FoliaPlaylistsStateRow['importedFrom'], importedCount: number): Promise<void> => {
    const state = await db.meta.get(FOLIA_PLAYLISTS_STATE_KEY);
    if (state?.importedAt !== undefined) return;
    await db.meta.put({
        ...state,
        key: FOLIA_PLAYLISTS_STATE_KEY,
        version: FOLIA_PLAYLISTS_STORAGE_VERSION,
        importedAt: Date.now(),
        importedFrom,
        importedCount,
    });
};

const importLegacyStructure = async (): Promise<void> => {
    const cache = appDatabase.api_cache;
    const metaRow = await cache.get(FOLIA_PLAYLISTS_META_KEY);
    const oldMeta = parseFoliaPlaylistsMeta(metaRow?.data);
    const rowKeys = await cache.where(':id').startsWith(FOLIA_PLAYLIST_ROW_PREFIX).primaryKeys();
    let importedFrom: FoliaPlaylistsStateRow['importedFrom'] = 'nothing';
    let importedCount = 0;

    if (rowKeys.length > 0 || typeof oldMeta.localPlaylistsMigratedAt === 'number') {
        // 已經是「一張歌單一行」的結構：一行一行讀（不把全部歌單一起讀進記憶體），按舊 meta 裡的先後排。
        importedFrom = 'folia-rows';
        await db.transaction('rw', db.playlists, db.entries, db.meta, async () => {
            const state = await db.meta.get(FOLIA_PLAYLISTS_STATE_KEY);
            if (state) return;
            await db.meta.put({ key: FOLIA_PLAYLISTS_STATE_KEY, version: FOLIA_PLAYLISTS_STORAGE_VERSION, importStartedAt: Date.now() });
        });
        const rankOf = new Map(oldMeta.order.map((id, index) => [id, index]));
        for (const rowKey of rowKeys) {
            const playlist = parseFoliaPlaylistRow((await cache.get(rowKey))?.data);
            if (!playlist) {
                // 讀不出來的行不搬也不動它，只說一聲，方便排查。
                console.warn('[FoliaPlaylist] Skipped an unreadable playlist row', rowKey);
                continue;
            }
            // 舊 meta 沒提到的行（不該有）排在後面，彼此按建的時間。
            if (!await importOnePlaylist(playlist, rankOf.get(playlist.id) ?? oldMeta.order.length)) return;
            importedCount += 1;
        }
    } else {
        // 更早的本地歌單（local_playlists 一行）：換算成歌單再搬。那一行只讀。
        const legacyRow = await cache.get(LEGACY_LOCAL_PLAYLISTS_CACHE_KEY);
        if (legacyRow) {
            const converted = convertLegacyLocalPlaylists(legacyRow.data, await appDatabase.local_music.toArray());
            const moved = await db.transaction('rw', db.playlists, db.entries, db.meta, async () => {
                const state = await db.meta.get(FOLIA_PLAYLISTS_STATE_KEY);
                if (state?.importedAt !== undefined) return false;
                for (const [index, playlist] of converted.playlists.entries()) await putImportedPlaylist(playlist, index);
                await putImportedMark('local-playlists', converted.playlists.length);
                return true;
            });
            if (moved) {
                console.info('[FoliaPlaylist] Local playlists migrated', {
                    found: Array.isArray(legacyRow.data) ? legacyRow.data.length : 0,
                    migrated: converted.playlists.length,
                    droppedSongs: converted.droppedSongCount,
                    skipped: converted.skippedPlaylistCount,
                });
            }
            return;
        }
    }

    await db.transaction('rw', db.playlists, db.entries, db.meta, async () => putImportedMark(importedFrom, importedCount));
    if (importedCount > 0) console.info('[FoliaPlaylist] Moved playlists into per-entry storage', { from: importedFrom, playlists: importedCount });
};

// 保證有一張「我喜歡的音樂」，排在最前。在事務裡看有沒有，兩個視窗同時啟動也只會建出一張。
const ensureFavorite = (): Promise<void> => db.transaction('rw', db.playlists, db.entries, db.meta, async () => {
    const rows = await db.playlists.toArray();
    if (rows.some(row => row.isFavorite)) return;
    const now = Date.now();
    await db.playlists.put({
        id: createFoliaPlaylistId(),
        name: FAVORITE_PLAYLIST_NAME,
        createdAt: now,
        updatedAt: now,
        isFavorite: true,
        rank: rows.reduce((least, row) => Math.min(least, row.rank), 0) - 1,
        entryCount: 0,
    });
});

const prepare = async (): Promise<void> => {
    const state = await db.meta.get(FOLIA_PLAYLISTS_STATE_KEY);
    readOnly = (state?.version ?? FOLIA_PLAYLISTS_STORAGE_VERSION) > FOLIA_PLAYLISTS_STORAGE_VERSION;
    // 更新的版本寫的：不搬、不建、不修，只讀。
    if (readOnly) return;
    if (state?.importedAt === undefined) {
        // 標記那一行沒了、歌單卻在（不該發生）：當成搬過了，只補標記。在事務裡重新看一遍再定——上面那次讀之後
        // 另一個視窗可能剛開始搬（meta 行有了 importStartedAt、第一張歌單也進來了），那不是「標記丟了」。
        const lostMark = await db.transaction('rw', db.playlists, db.entries, db.meta, async () => {
            if (await db.meta.get(FOLIA_PLAYLISTS_STATE_KEY)) return false;
            if (await db.playlists.count() === 0) return false;
            await putImportedMark('nothing', 0);
            return true;
        });
        if (!lostMark) await importLegacyStructure();
    }
    await ensureFavorite();
};

/** 儲存準備好（舊結構搬完、有「我喜歡的音樂」）之後才 resolve。每個讀寫操作都先等它；失敗了下次再試。 */
export const ensureFoliaPlaylistStorage = (): Promise<void> => {
    ready ??= prepare().catch((error: unknown) => {
        ready = null;
        throw error;
    });
    return ready;
};

/**
 * 把歌單的儲存整個清掉（「清除全部資料」；單測之間）。之後第一次讀寫會重新準備。
 * keepData：資料留著，只忘掉「已經準備好了」——下一次讀寫像剛開啟應用那樣重新準備（單測裡模擬重開）。
 */
export const resetFoliaPlaylistStorage = async (options: { keepData?: boolean } = {}): Promise<void> => {
    ready = null;
    readOnly = false;
    if (options.keepData) return;
    await db.delete();
    await db.open();
};

// ---- 寫事務 ----

export type FoliaWrite = {
    /** 條目或摘要變了的歌單。 */
    touched: Set<string>;
    /** 歌單的增刪、先後變了。 */
    list: boolean;
};

/** 一個寫操作：一個讀寫事務。事務提交之後才叫聽的人（本視窗的，和經頻道告訴別的視窗的；他們馬上去讀，讀到的就是寫完的樣子）。 */
export const writeFoliaPlaylists = async <T>(operation: (write: FoliaWrite) => Promise<T>): Promise<T> => {
    await ensureFoliaPlaylistStorage();
    if (readOnly) throw new FoliaPlaylistsNewerVersionError();
    const write: FoliaWrite = { touched: new Set(), list: false };
    // 作用域函式必須本身是 async 函式：Dexie 只在這種時候才跟著原生 await 把事務帶下去。寫成返回 promise 的普通函式，
    // operation 裡隔了兩層 async 的讀寫就落到事務外面去了（不再一個接一個，也不再一起成敗）。
    const value = await db.transaction('rw', db.playlists, db.entries, db.meta, async () => operation(write));
    if (write.touched.size > 0 || write.list) {
        const change = { playlistIds: [...write.touched], list: write.list };
        notifyChanged(change);
        // 別的視窗：只說哪幾張變了，它們自己去讀。
        announceFoliaPlaylistsChange(change);
    }
    return value;
};

export const isFoliaPlaylistStorageReadOnly = (): boolean => readOnly;

/** 摘要行寫回去（updatedAt 由呼叫方定）。 */
export const putPlaylistRow = async (write: FoliaWrite, row: FoliaPlaylistRow): Promise<void> => {
    await db.playlists.put(row);
    write.touched.add(row.id);
};

/** 自動封面要的東西重新找一遍：讀歌單最前面的一段。 */
export const withFreshCover = async (row: FoliaPlaylistRow): Promise<FoliaPlaylistRow> => {
    const head = await entryRowsInOrder(row.id).limit(FOLIA_COVER_SCAN_ENTRIES).toArray();
    const { coverUrl: _coverUrl, coverKey: _coverKey, coverLocalSongIds: _coverLocalSongIds, ...rest } = row;
    return { ...rest, ...coverOf(head) };
};

// ---- 讀 ----

export const readPlaylistRows = async (): Promise<FoliaPlaylistRow[]> => (await db.playlists.toArray()).sort(byRank);

export const readPlaylistRow = (playlistId: string): Promise<FoliaPlaylistRow | undefined> => db.playlists.get(playlistId);

export const readEntryRows = (playlistId: string): Promise<FoliaPlaylistEntryRow[]> => entryRowsInOrder(playlistId).toArray();

/** 一張歌單裡全部條目的 key（不讀條目本身；不保證順序）。 */
export const readEntryKeys = async (playlistId: string): Promise<string[]> => (
    (await db.entries.where('[playlistId+key]').between(...rangeOf(playlistId)).primaryKeys()).map(([, key]) => key)
);

export const readEntryRow = (playlistId: string, key: string): Promise<FoliaPlaylistEntryRow | undefined> => db.entries.get([playlistId, key]);

// 一次問這麼多個 key 以內：一個一個按主鍵查；再多就把這張歌單的 key 全讀出來對（一次 getAllKeys，比幾千次查詢快）。
const EXISTING_KEYS_LOOKUP_LIMIT = 32;

/** keys 裡哪些已經在這張歌單裡（走主鍵，不讀條目本身）。 */
export const readExistingKeys = async (playlistId: string, keys: readonly string[]): Promise<Set<string>> => {
    if (keys.length === 0) return new Set();
    if (keys.length > EXISTING_KEYS_LOOKUP_LIMIT) {
        const asked = new Set(keys);
        return new Set((await readEntryKeys(playlistId)).filter(key => asked.has(key)));
    }
    const found = await db.entries.where('[playlistId+key]').anyOf(keys.map(key => [playlistId, key])).primaryKeys();
    return new Set(found.map(([, key]) => key));
};

// ---- 改一張歌單的條目（都在呼叫方的寫事務裡） ----

/**
 * 把條目追加到歌單最後：已經在裡面的（同一個 key）不加。寫的只是新加的那幾行和摘要那一行。
 * `isNew`：歌單是這個事務裡剛建的，裡面一定沒有，不用查。entries 裡的 key 由呼叫方保證兩兩不同。
 */
export const appendEntryRows = async (
    write: FoliaWrite,
    row: FoliaPlaylistRow,
    entries: readonly FoliaPlaylistEntry[],
    options: { isNew?: boolean; now?: number } = {},
): Promise<{ row: FoliaPlaylistRow; added: number; duplicates: number }> => {
    const existing = options.isNew ? new Set<string>() : await readExistingKeys(row.id, entries.map(entry => entry.key));
    const fresh = entries.filter(entry => !existing.has(entry.key));
    if (fresh.length === 0) return { row, added: 0, duplicates: entries.length };
    const last = options.isNew ? undefined : await entryRowsInOrder(row.id).last();
    const positions = appendPositions(last?.pos ?? null, fresh.length);
    await db.entries.bulkAdd(fresh.map((entry, index) => toEntryRow(row.id, entry, positions[index])));

    // 新加的落在「最前面一段」裡時，自動封面要的東西跟著補（不用回頭讀）。
    const coverLocalSongIds = [...(row.coverLocalSongIds ?? [])];
    let { coverUrl, coverKey } = row;
    fresh.slice(0, Math.max(0, FOLIA_COVER_SCAN_ENTRIES - row.entryCount)).forEach(entry => {
        const picked = coverOf([entry]);
        if (picked.coverLocalSongIds && coverLocalSongIds.length < FOLIA_COVER_LOCAL_SONG_LIMIT) coverLocalSongIds.push(...picked.coverLocalSongIds);
        if (coverUrl === undefined && picked.coverUrl !== undefined) ({ coverUrl, coverKey } = picked);
    });
    const next: FoliaPlaylistRow = {
        ...row,
        entryCount: row.entryCount + fresh.length,
        updatedAt: options.now ?? Date.now(),
        ...(coverUrl !== undefined ? { coverUrl, coverKey } : {}),
        ...(coverLocalSongIds.length > 0 ? { coverLocalSongIds } : {}),
    };
    await putPlaylistRow(write, next);
    return { row: next, added: fresh.length, duplicates: entries.length - fresh.length };
};

/** 按 key 移除條目：刪的只是那幾行，再寫摘要那一行。一條都不在裡面時返回 null（什麼都沒寫）。 */
export const removeEntryRows = async (write: FoliaWrite, row: FoliaPlaylistRow, keys: readonly string[]): Promise<FoliaPlaylistRow | null> => {
    const existing = await readExistingKeys(row.id, [...new Set(keys)]);
    if (existing.size === 0) return null;
    await db.entries.bulkDelete([...existing].map((key): [string, string] => [row.id, key]));
    const counted: FoliaPlaylistRow = { ...row, entryCount: Math.max(0, row.entryCount - existing.size), updatedAt: Date.now() };
    // 移走的可能是自動封面用著的那幾條：歌單不大（整張都在「最前面一段」裡）或者正好移走了它們，就重找。
    const coverLocalKeys = new Set((row.coverLocalSongIds ?? []).map(songId => `local:${songId}`));
    const touchesCover = row.entryCount <= FOLIA_COVER_SCAN_ENTRIES
        || [...existing].some(key => key === row.coverKey || coverLocalKeys.has(key));
    const next = touchesCover ? await withFreshCover(counted) : counted;
    await putPlaylistRow(write, next);
    return next;
};

/**
 * 重排：orderedKeys 必須是 expectedKeys 的一個排列，而且歌單現在的順序就是 expectedKeys（草稿沒過期）；否則不寫，
 * 返回 null。只重寫挪了地方的條目（換位置號）；空隙不夠時整張重新編號（見 foliaPlaylistPositions.ts）。
 * 核對順序要每一條現在的位置號，所以這一步把這張歌單的條目讀一遍（一次 getAll；位置號在索引的鍵裡，但一次把
 * 索引的鍵全讀出來瀏覽器沒有現成的辦法，只能一條一條走游標，比讀整行還慢）。讀出來的只在這個事務裡用。
 */
export const reorderEntryRows = async (
    write: FoliaWrite,
    row: FoliaPlaylistRow,
    orderedKeys: readonly string[],
    expectedKeys: readonly string[],
): Promise<FoliaPlaylistRow | null> => {
    if (orderedKeys.length !== expectedKeys.length) return null;
    const rows = await entryRowsInOrder(row.id).toArray();
    if (rows.length !== expectedKeys.length || rows.some((entry, index) => entry.key !== expectedKeys[index])) return null;
    const known = new Set(expectedKeys);
    if (new Set(orderedKeys).size !== orderedKeys.length || orderedKeys.some(key => !known.has(key))) return null;
    const plan = planReorder(rows.map(entry => ({ key: entry.key, position: entry.pos })), orderedKeys);
    if (plan.positions.size > 0) {
        await db.entries.bulkPut(rows.flatMap((entry) => {
            const pos = plan.positions.get(entry.key);
            return pos === undefined ? [] : [{ ...entry, pos }];
        }));
    }
    const next = await withFreshCover({ ...row, updatedAt: Date.now() });
    await putPlaylistRow(write, next);
    return next;
};

/**
 * 把一張歌單的條目換成 after（「從原歌單更新」用：規則是純函式，對著全部條目算）。before 是事務裡讀到的現在的行，
 * after 的前 before.length 條和 before 一一對應（同一個位置上可能換了一條），後面的是新加的。只寫變了的行。
 */
export const replaceEntryRows = async (
    write: FoliaWrite,
    row: FoliaPlaylistRow,
    before: readonly FoliaPlaylistEntryRow[],
    beforeEntries: readonly FoliaPlaylistEntry[],
    after: readonly FoliaPlaylistEntry[],
    patch: Partial<FoliaPlaylistRow>,
): Promise<FoliaPlaylistRow> => {
    const drop: Array<[string, string]> = [];
    const put: FoliaPlaylistEntryRow[] = [];
    before.forEach((old, index) => {
        const entry = after[index];
        if (entry === beforeEntries[index]) return;
        if (entry.key !== old.key) drop.push([row.id, old.key]);
        put.push(toEntryRow(row.id, entry, old.pos));
    });
    const appended = after.slice(before.length);
    const positions = appendPositions(before.length > 0 ? before[before.length - 1].pos : null, appended.length);
    appended.forEach((entry, index) => put.push(toEntryRow(row.id, entry, positions[index])));
    // 先刪後寫：同一批裡兩條互相換了 key 時不會撞上。
    await db.entries.bulkDelete(drop);
    await db.entries.bulkPut(put);
    const next = await withFreshCover({ ...row, ...patch, entryCount: after.length });
    await putPlaylistRow(write, next);
    return next;
};

/** 建一張歌單（連同第一批條目）。排在最後。 */
export const createPlaylistRows = async (write: FoliaWrite, playlist: FoliaPlaylist): Promise<FoliaPlaylistRow> => {
    const rows = await db.playlists.toArray();
    const { row, entries } = rowsOfPlaylist(playlist, rows.reduce((most, each) => Math.max(most, each.rank), -1) + 1);
    await db.playlists.put(row);
    await db.entries.bulkAdd(entries);
    write.touched.add(row.id);
    write.list = true;
    return row;
};

export const deletePlaylistRows = async (write: FoliaWrite, playlistId: string): Promise<void> => {
    await db.entries.where('[playlistId+key]').between(...rangeOf(playlistId)).delete();
    await db.playlists.delete(playlistId);
    write.touched.add(playlistId);
    write.list = true;
};

/** 歌單之間的先後：orderedIds 必須是現有歌單 id 的一個排列，否則不寫，返回 false。只寫先後變了的行。 */
export const reorderPlaylistRows = async (write: FoliaWrite, orderedIds: readonly string[]): Promise<boolean> => {
    const rows = await db.playlists.toArray();
    const byId = new Map(rows.map(row => [row.id, row]));
    if (orderedIds.length !== byId.size || new Set(orderedIds).size !== orderedIds.length || orderedIds.some(id => !byId.has(id))) return false;
    const changed = orderedIds.flatMap((id, index) => {
        const row = byId.get(id) as FoliaPlaylistRow;
        return row.rank === index ? [] : [{ ...row, rank: index }];
    });
    await db.playlists.bulkPut(changed);
    write.list = true;
    return true;
};

// ---- 對著曲庫修本地歌的條目 ----

/**
 * 修條目時一首本地歌該換成哪一條：曲庫裡沒有了（含剛刪掉的 removedSongIds）是 null，條目刪掉；重複匯入的副本
 * 換成組裡的 canonical；其餘是它自己。repairLocalEntryRows 和移出前的計數（readLocalSongIdsLeavingPlaylists）
 * 共用這一個判斷。
 */
const buildLocalCanonicalResolver = (localSongs: readonly LocalSong[], removedSongIds: readonly string[]) => {
    const { validSongById, canonicalByDuplicateKey } = buildLocalRepairIndex(localSongs, removedSongIds);
    const canonicalIdOf = (songId: string): string | null => {
        const song = validSongById.get(songId);
        if (!song) return null;
        const duplicateKey = getDuplicateImportSongKey(song);
        const canonicalId = duplicateKey ? canonicalByDuplicateKey.get(duplicateKey) || songId : songId;
        return validSongById.has(canonicalId) ? canonicalId : songId;
    };
    return { validSongById, canonicalIdOf };
};

/**
 * 曲庫移出 removedSongIds 之後，修條目時哪些歌的條目會被刪掉（而不是換成留下的那一條）：只讀 localSongId 索引的
 * 主鍵，判斷和 repairLocalEntryRows 是同一個。
 */
export const readLocalSongIdsLeavingPlaylists = async (removedSongIds: readonly string[]): Promise<Set<string>> => {
    if (removedSongIds.length === 0) return new Set();
    const found = await db.entries.where('localSongId').anyOf([...removedSongIds]).primaryKeys();
    const referenced = new Set(found.flatMap(([, key]) => getFoliaEntryLocalSongId({ key }) ?? []));
    if (referenced.size === 0) return referenced;
    const { canonicalIdOf } = buildLocalCanonicalResolver(await appDatabase.local_music.toArray(), removedSongIds);
    return new Set([...referenced].filter(songId => canonicalIdOf(songId) === null));
};

/**
 * 曲庫裡已經沒有的本地歌，它的條目刪掉；重複匯入的副本換成 canonical 那一條（歌單裡已經有 canonical 的，留排在前面
 * 的那個位置）。先只讀索引裡的鍵看有沒有要修的（歌單裡引用了哪些本地歌），沒有就什麼都不寫；要修的時候只讀寫
 * 那幾行。removedSongIds：曲庫剛刪掉的歌（曲庫那邊的刪除可能還沒落盤）。
 */
export const repairLocalEntryRows = async (removedSongIds: readonly string[] = []): Promise<void> => {
    await ensureFoliaPlaylistStorage();
    if (readOnly) return;
    // 歌單裡引用了哪些本地歌：讀 localSongId 索引指到的主鍵（一次 getAllKeys，只有本地歌的行在這個索引裡），
    // 本地歌的條目 key 裡就是歌的 id。不讀條目本身。
    const localKeys = await db.entries.orderBy('localSongId').primaryKeys();
    if (localKeys.length === 0) return;
    const referenced = [...new Set(localKeys.flatMap(([, key]) => getFoliaEntryLocalSongId({ key }) ?? []))];
    const { validSongById, canonicalIdOf } = buildLocalCanonicalResolver(await appDatabase.local_music.toArray(), removedSongIds);
    const stale = referenced.filter(songId => canonicalIdOf(songId) !== songId);
    if (stale.length === 0) return;

    await writeFoliaPlaylists(async write => {
        const rows = (await db.entries.where('localSongId').anyOf(stale).toArray()).sort((first, second) => first.pos - second.pos);
        const removedByPlaylist = new Map<string, number>();
        for (const row of rows) {
            const canonicalId = canonicalIdOf(row.localSongId as string);
            const canonicalSong = canonicalId === null ? undefined : validSongById.get(canonicalId);
            await db.entries.delete([row.playlistId, row.key]);
            let removed = 1;
            if (canonicalSong) {
                const replacement = buildLocalEntry(canonicalSong, row.addedAt);
                const existing = await db.entries.get([row.playlistId, replacement.key]);
                // 歌單裡已經有 canonical 的那條：留排在前面的那個位置。
                if (!existing || existing.pos > row.pos) {
                    await db.entries.put(toEntryRow(row.playlistId, existing ? fromEntryRow(existing) : replacement, row.pos));
                    removed = existing ? 1 : 0;
                }
            }
            removedByPlaylist.set(row.playlistId, (removedByPlaylist.get(row.playlistId) ?? 0) + removed);
        }
        for (const [playlistId, removed] of removedByPlaylist) {
            const row = await db.playlists.get(playlistId);
            if (!row) continue;
            await putPlaylistRow(write, await withFreshCover({ ...row, entryCount: Math.max(0, row.entryCount - removed) }));
        }
    });
};
