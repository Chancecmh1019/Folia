import type { LocalSong, SongResult } from '../../types';
import type {
    FoliaPlayViaUnavailable,
    FoliaPlaylist,
    FoliaPlaylistAddResult,
    FoliaPlaylistEntry,
    FoliaPlaylistOrigin,
    FoliaPlaylistSummary,
    FoliaRefreshFromOriginResult,
    FoliaSaveCollectionInput,
    FoliaSaveCollectionResult,
} from '../../types/foliaPlaylist';
import { appendFoliaPlaylistEntries, foliaLocalSongKey } from '../../utils/foliaPlaylistEntries';
import {
    buildFoliaTransferEntries,
    FoliaNothingToSaveError,
    foliaOriginNeedsConfirmation,
    refreshFoliaPlaylistEntries,
    toFoliaCounterparts,
    type FoliaCounterparts,
} from '../../utils/foliaPlaylistTransfer';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { appDatabase } from '../appDatabase';
import type { FoliaPlaylistRow } from './foliaPlaylistDatabase';
import { buildLocalEntrySong, createFoliaPlaylistId } from './foliaPlaylistRows';
import {
    appendEntryRows,
    createPlaylistRows,
    deletePlaylistRows,
    ensureFoliaPlaylistStorage,
    fromEntryRow,
    putPlaylistRow,
    readEntryKeys,
    readEntryRow,
    readEntryRows,
    readExistingKeys,
    readLocalSongIdsLeavingPlaylists,
    readPlaylistRow,
    readPlaylistRows,
    removeEntryRows,
    reorderEntryRows,
    reorderPlaylistRows,
    repairLocalEntryRows,
    replaceEntryRows,
    toSummary,
    writeFoliaPlaylists,
    type FoliaWrite,
} from './foliaPlaylistStorage';
import { resolveCanonicalLocalSongId } from './localSongDuplicates';

// src/services/foliaPlaylist/foliaPlaylistService.ts
// Folia 聚合歌單的讀寫。存在 FoliaPlaylistsDB 裡，按條目存（foliaPlaylistDatabase.ts、foliaPlaylistStorage.ts）：
// 歌單一行摘要，條目一條一行。所以加一首歌、點一次紅心寫的是一行條目加一行摘要，和歌單多大無關；
// 介面常駐的是摘要（getFoliaPlaylistSummaries），條目在開啟歌單、整張播放、排序、匯出時才讀（getFoliaPlaylist）。
// 每個寫操作是一個讀寫事務，現狀在事務裡讀，所以併發的寫（連點紅心、兩個視窗）不會互相蓋掉。
// 第一次讀寫之前把舊結構搬過來，並保證有一張「我喜歡的音樂」（foliaPlaylistStorage.ts）。

export { FoliaPlaylistsNewerVersionError, resetFoliaPlaylistStorage, subscribeFoliaPlaylists, type FoliaPlaylistsChange } from './foliaPlaylistStorage';

// ---- 讀 ----

/**
 * 全部歌單的摘要，按顯示的先後（「我喜歡的音樂」一定有）。讀的時候順手把本地歌的條目對著曲庫修一遍
 * （要讀整張曲庫表）；repair: false 不修——歌單自己的寫引起的重讀用它，曲庫沒變就沒有要修的。
 */
export const getFoliaPlaylistSummaries = async (options: { repair?: boolean } = {}): Promise<FoliaPlaylistSummary[]> => {
    if (options.repair === false) await ensureFoliaPlaylistStorage();
    else await repairLocalEntryRows();
    return (await readPlaylistRows()).map(toSummary);
};

export const getFoliaPlaylistSummary = async (playlistId: string): Promise<FoliaPlaylistSummary | null> => {
    await ensureFoliaPlaylistStorage();
    const row = await readPlaylistRow(playlistId);
    return row ? toSummary(row) : null;
};

const withEntries = async (row: FoliaPlaylistRow): Promise<FoliaPlaylist> => {
    const { entryCount: _entryCount, coverUrl: _coverUrl, coverLocalSongIds: _coverLocalSongIds, ...info } = toSummary(row);
    return { ...info, entries: (await readEntryRows(row.id)).map(fromEntryRow) };
};

/** 一張歌單連同全部條目（開啟歌單、整張播放、排序、匯出時用；讀出來的不常駐）。 */
export const getFoliaPlaylist = async (playlistId: string): Promise<FoliaPlaylist | null> => {
    await ensureFoliaPlaylistStorage();
    const row = await readPlaylistRow(playlistId);
    return row ? withEntries(row) : null;
};

/**
 * 全部歌單連同全部條目。只給單測和排查用：介面不要叫它（它把所有條目一次讀進記憶體）——
 * 列表用 getFoliaPlaylistSummaries，一張歌單的內容用 getFoliaPlaylist。
 */
export const getFoliaPlaylists = async (): Promise<FoliaPlaylist[]> => {
    await repairLocalEntryRows();
    return Promise.all((await readPlaylistRows()).map(withEntries));
};

/** 一張歌單裡全部條目的 key（不讀條目本身）：紅心的點亮狀態、「已在歌單裡」要的只是它。 */
export const getFoliaPlaylistEntryKeys = async (playlistId: string): Promise<string[]> => {
    await ensureFoliaPlaylistStorage();
    return readEntryKeys(playlistId);
};

/** keys 裡哪些已經在這張歌單裡（走主鍵，不用讀整張）。 */
export const findFoliaPlaylistEntryKeys = async (playlistId: string, keys: readonly string[]): Promise<Set<string>> => {
    await ensureFoliaPlaylistStorage();
    return readExistingKeys(playlistId, keys);
};

// ---- 寫 ----

const favoriteRow = async (): Promise<FoliaPlaylistRow | undefined> => (await readPlaylistRows()).find(row => row.isFavorite);

const dedupeByKey = (entries: readonly FoliaPlaylistEntry[]): FoliaPlaylistEntry[] => {
    const seen = new Set<string>();
    return entries.filter(entry => (seen.has(entry.key) ? false : Boolean(seen.add(entry.key))));
};

const createWithEntries = (
    write: FoliaWrite,
    name: string,
    entries: readonly FoliaPlaylistEntry[],
    origin: FoliaPlaylistOrigin | undefined,
    now: number,
): Promise<FoliaPlaylistRow> => {
    // 新建的歌單不會一出生就「確認過出處」：confirmedAt 只有 confirmFoliaPlaylistOrigin 寫。
    const { confirmedAt: _confirmedAt, ...cleanOrigin } = origin ?? {};
    return createPlaylistRows(write, {
        id: createFoliaPlaylistId(),
        name,
        createdAt: now,
        updatedAt: now,
        ...(origin ? { origin: cleanOrigin as FoliaPlaylistOrigin } : {}),
        entries: dedupeByKey(entries),
    });
};

/** 建一張歌單，可以帶上第一批歌（任何來源，一批裡可以有多個來源）。名字是空的會拋錯。 */
export const createFoliaPlaylist = (
    name: string,
    songs: readonly SongResult[] = [],
    options: { origin?: FoliaPlaylistOrigin } = {},
): Promise<FoliaPlaylistSummary> => {
    const trimmedName = name.trim();
    if (!trimmedName) return Promise.reject(new Error('Playlist name is empty'));
    return writeFoliaPlaylists(async write => {
        const now = Date.now();
        return toSummary(await createWithEntries(write, trimmedName, appendFoliaPlaylistEntries([], songs, now).entries, options.origin, now));
    });
};

/**
 * 用現成的條目建一張歌單（從 JSON 檔案讀入時用：條目帶著原來的加入時間、換過來源的記號、跟著原歌單的標記）。
 * 條目由呼叫方校驗好；這裡只保證同一個 key 只留第一條。名字是空的會拋錯。
 * 帶出處的話，出處一定標成「檔案說的、還沒確認」（fromFile，沒有 confirmedAt），不管呼叫方給的是什麼樣。
 */
export const createFoliaPlaylistFromEntries = (
    name: string,
    entries: readonly FoliaPlaylistEntry[],
    options: { origin?: FoliaPlaylistOrigin } = {},
): Promise<FoliaPlaylistSummary> => {
    const trimmedName = name.trim();
    if (!trimmedName) return Promise.reject(new Error('Playlist name is empty'));
    const origin: FoliaPlaylistOrigin | undefined = options.origin ? { ...options.origin, fromFile: true } : undefined;
    return writeFoliaPlaylists(async write => toSummary(await createWithEntries(write, trimmedName, entries, origin, Date.now())));
};

/** 改名。「我喜歡的音樂」不能改、名字是空的不改、歌單不存在：都返回 null。 */
export const renameFoliaPlaylist = (playlistId: string, name: string): Promise<FoliaPlaylistSummary | null> => {
    const trimmedName = name.trim();
    return writeFoliaPlaylists(async write => {
        const row = await readPlaylistRow(playlistId);
        if (!row || row.isFavorite || !trimmedName) return null;
        const next = { ...row, name: trimmedName, updatedAt: Date.now() };
        await putPlaylistRow(write, next);
        return toSummary(next);
    });
};

export const canDeleteFoliaPlaylist = (playlist: Pick<FoliaPlaylistSummary, 'isFavorite'> | null | undefined): boolean => (
    Boolean(playlist && !playlist.isFavorite)
);

/** 刪一張歌單。「我喜歡的音樂」不能刪、歌單不存在：返回 false。 */
export const deleteFoliaPlaylist = (playlistId: string): Promise<boolean> => writeFoliaPlaylists(async write => {
    const row = await readPlaylistRow(playlistId);
    if (!row || !canDeleteFoliaPlaylist(row)) return false;
    await deletePlaylistRows(write, playlistId);
    return true;
});

/** 往歌單里加歌（任何來源，一批裡可以有多個來源）；同一個 key 已經在裡面的不重複加。歌單不存在時 playlist 是 null。 */
export const addSongsToFoliaPlaylist = (
    playlistId: string,
    songs: readonly SongResult[],
): Promise<{ playlist: FoliaPlaylistSummary | null; result: FoliaPlaylistAddResult }> => writeFoliaPlaylists(async write => {
    const row = await readPlaylistRow(playlistId);
    if (!row) return { playlist: null, result: { added: 0, duplicates: 0, rejected: 0 } };
    const now = Date.now();
    // 一批裡重複的、舞臺歌先在這裡篩掉；已經在歌單裡的由追加那一步對著庫篩。
    const batch = appendFoliaPlaylistEntries([], songs, now);
    const appended = await appendEntryRows(write, row, batch.entries, { now });
    return {
        playlist: toSummary(appended.row),
        result: { added: appended.added, duplicates: batch.result.duplicates + appended.duplicates, rejected: batch.result.rejected },
    };
});

/** 按 key 移除條目。歌單不存在、一條都不在裡面：null。 */
export const removeFoliaPlaylistEntries = (playlistId: string, keys: readonly string[]): Promise<FoliaPlaylistSummary | null> => (
    writeFoliaPlaylists(async write => {
        const row = await readPlaylistRow(playlistId);
        const next = row ? await removeEntryRows(write, row, keys) : null;
        return next ? toSummary(next) : null;
    })
);

/**
 * 重排一張歌單裡的歌：orderedKeys 是 expectedKeys 的一個排列，expectedKeys 是草稿開始時歌單的順序。
 * 歌單在這期間被改過（順序對不上）或不是排列：不寫，返回 null。
 */
export const reorderFoliaPlaylistEntries = (
    playlistId: string,
    orderedKeys: readonly string[],
    expectedKeys: readonly string[],
): Promise<FoliaPlaylistSummary | null> => writeFoliaPlaylists(async write => {
    const row = await readPlaylistRow(playlistId);
    const next = row ? await reorderEntryRows(write, row, orderedKeys, expectedKeys) : null;
    return next ? toSummary(next) : null;
});

/** 重排歌單本身的先後：orderedIds 必須是現有歌單 id 的一個排列，否則不寫，返回 false。 */
export const reorderFoliaPlaylists = (orderedIds: readonly string[]): Promise<boolean> => (
    writeFoliaPlaylists(write => reorderPlaylistRows(write, orderedIds))
);

// 「我喜歡的音樂」裡放進一首（song）或去掉一個 key，在呼叫方的事務裡。沒有變化時不寫。
const writeFavorite = async (write: FoliaWrite, song: SongResult | null, removeKey: string | null): Promise<FoliaPlaylistSummary | null> => {
    const favorite = await favoriteRow();
    if (!favorite) return null;
    if (song) {
        const now = Date.now();
        return toSummary((await appendEntryRows(write, favorite, appendFoliaPlaylistEntries([], [song], now).entries, { now })).row);
    }
    return toSummary((removeKey ? await removeEntryRows(write, favorite, [removeKey]) : null) ?? favorite);
};

// 紅心按一下：在不在是在事務裡按主鍵讀那一行，所以連按兩下一定是一進一齣。
const toggleFavorite = async (write: FoliaWrite, key: string, song: SongResult): Promise<boolean> => {
    const favorite = await favoriteRow();
    if (!favorite) return false;
    const liked = Boolean(await readEntryRow(favorite.id, key));
    await (liked ? writeFavorite(write, null, key) : writeFavorite(write, song, null));
    return !liked;
};

/** 把一首歌（任何來源）放進或移出「我喜歡的音樂」。本地歌用下面的 setLocalSongFavorite。 */
export const setFoliaSongFavorite = (song: SongResult, shouldFavorite: boolean): Promise<FoliaPlaylistSummary | null> => (
    writeFoliaPlaylists(write => (shouldFavorite ? writeFavorite(write, song, null) : writeFavorite(write, null, getPlaybackSongKey(song))))
);

/**
 * 紅心按一下：在「我喜歡的音樂」裡就移出，不在就放進，返回按完之後在不在。在不在是在事務裡讀的，
 * 所以連按兩下一定是一進一齣（介面上那份要等重讀，按它算會兩下都算成「放進」）。
 */
export const toggleFoliaSongFavorite = (song: SongResult): Promise<boolean> => (
    writeFoliaPlaylists(write => toggleFavorite(write, getPlaybackSongKey(song), song))
);

// ---- 轉存平臺歌單、從原歌單重新整理 ----
// 規則在 utils/foliaPlaylistTransfer.ts。問音源（「對應歌曲」）和讀原歌單都在事務外面做完，事務裡只把算好的
// 結果套到歌單此刻的條目上：等的那段時間裡使用者改了歌單（加歌、刪歌、重排），改動都還在。

/** 問目標音源「這些歌您有沒有對應的」；答案和 songs 一一對應。宿主的裝配是 services/onlineMusic/songCounterparts.ts。 */
export type FoliaCounterpartResolver = (
    targetSourceId: string,
    songs: readonly SongResult[],
) => Promise<{
    songs: readonly (SongResult | null)[];
    unavailable?: Exclude<FoliaPlayViaUnavailable, 'failed'>;
    /** 實際拿去問的歌數，和其中因為超時、拋錯而沒問成的。 */
    asked?: number;
    failed?: number;
}>;

export interface FoliaTransferDeps {
    resolveCounterparts: FoliaCounterpartResolver;
}

/** 使用者在讀原歌單、問音源的那段時間裡取消了：還沒動筆，什麼都不寫。 */
const throwIfTransferAborted = (signal: AbortSignal | undefined): void => {
    if (signal?.aborted) throw new DOMException('The transfer was cancelled', 'AbortError');
};

// 問不成（拋錯）不擋住轉存或重新整理：當成一首都沒有。
const askCounterparts = async (
    playVia: string | undefined,
    songs: readonly SongResult[],
    deps: FoliaTransferDeps,
): Promise<{ counterparts: FoliaCounterparts; unavailable?: FoliaPlayViaUnavailable; failed?: number }> => {
    if (!playVia || songs.length === 0) return { counterparts: new Map() };
    try {
        const answer = await deps.resolveCounterparts(playVia, songs);
        // 拿去問的全都沒問成（超時、拋錯）：和「問了、沒有對應的」不是一回事，說出來。
        const allFailed = (answer.asked ?? 0) > 0 && answer.failed === answer.asked;
        const unavailable: FoliaPlayViaUnavailable | undefined = answer.unavailable ?? (allFailed ? 'failed' : undefined);
        // 只問成一部分：沒問成的有幾首單獨記下（它們照原樣留著）。
        const failed = !unavailable && (answer.failed ?? 0) > 0 ? answer.failed : undefined;
        return { counterparts: toFoliaCounterparts(songs, answer.songs), ...(unavailable ? { unavailable } : {}), ...(failed ? { failed } : {}) };
    } catch (error) {
        console.warn(`[FoliaPlaylist] Asking "${playVia}" for counterparts failed`, error);
        return { counterparts: new Map(), unavailable: 'failed' };
    }
};

/**
 * 把一張平臺歌單轉存成 Folia 歌單。歌由呼叫方讀好傳進來，順序就是歌單裡的順序。
 * 選了「改由某個音源播放」（playVia）：逐首問那個音源有沒有對應的，有的換成它的歌並記下原來是哪首（originalKey），
 * 沒有的照原樣存。目標音源問不成（沒裝、停用、沒配好……）時歌單照樣建、全部照原樣存，原因在結果裡。
 * 傳進來的歌一首都放不進歌單（全是舞臺歌）時不建歌單，拋 FoliaNothingToSaveError。
 */
export const saveCollectionAsFoliaPlaylist = async (
    input: FoliaSaveCollectionInput,
    deps: FoliaTransferDeps,
): Promise<{ playlist: FoliaPlaylistSummary; result: FoliaSaveCollectionResult }> => {
    const trimmedName = input.name.trim();
    if (!trimmedName) throw new Error('Playlist name is empty');
    if (!input.origin.sourceId || !input.origin.collectionId) throw new Error('Playlist origin is incomplete');
    const playVia = input.playVia && input.playVia !== input.origin.sourceId ? input.playVia : undefined;
    const { counterparts, unavailable, failed } = await askCounterparts(playVia, input.songs, deps);
    throwIfTransferAborted(input.signal);
    // 一首都收不進：不建一張空歌單。
    const savable = buildFoliaTransferEntries(input.songs, counterparts);
    if (input.songs.length > 0 && savable.entries.length === 0) throw new FoliaNothingToSaveError(savable.counts.rejected);
    return writeFoliaPlaylists(async write => {
        const now = Date.now();
        const { entries, counts } = buildFoliaTransferEntries(input.songs, counterparts, now);
        // 出處照欄位重新拼：自己轉存來的歌單不帶 fromFile / confirmedAt，「從原歌單更新」不用問。
        const origin: FoliaPlaylistOrigin = {
            sourceId: input.origin.sourceId,
            collectionId: input.origin.collectionId,
            name: input.origin.name,
            savedAt: now,
            ...(playVia ? { playVia } : {}),
            ...(input.origin.collectionType ? { collectionType: input.origin.collectionType } : {}),
            ...(input.origin.collectionData !== undefined ? { collectionData: input.origin.collectionData } : {}),
        };
        const row = await createWithEntries(write, trimmedName, entries, origin, now);
        // 沒問成的首數按傳進來的條數算，同一首歌出現幾次就算幾次；落成的條目是去重後的，不讓它比「沒換的」還多。
        const playViaFailed = Math.min(failed ?? 0, counts.notSwapped);
        return { playlist: toSummary(row), result: { ...counts, ...(unavailable ? { playViaUnavailable: unavailable } : {}), ...(playViaFailed > 0 ? { playViaFailed } : {}) } };
    });
};

/** 歌單的出處是讀入的檔案說的，使用者還沒確認過：不去讀那張歌單。 */
export class FoliaOriginUnconfirmedError extends Error {
    constructor() {
        super('The origin of this playlist came from a file and has not been confirmed');
        this.name = 'FoliaOriginUnconfirmedError';
    }
}

/**
 * 使用者確認了「可以向這個音源讀這張歌單」：記在歌單的出處上（confirmedAt），以後「從原歌單更新」不再問。
 * shown 是確認時介面上寫給使用者看的那個出處：歌單上的出處已經不是它了（歌單被換了、刪了）就不記，返回 false。
 * 本來就不用確認的（自己轉存來的、確認過的）什麼都不寫，返回 true。
 */
export const confirmFoliaPlaylistOrigin = (
    playlistId: string,
    shown: Pick<FoliaPlaylistOrigin, 'sourceId' | 'collectionId'>,
): Promise<boolean> => writeFoliaPlaylists(async write => {
    const row = await readPlaylistRow(playlistId);
    if (!row?.origin || row.origin.sourceId !== shown.sourceId || row.origin.collectionId !== shown.collectionId) return false;
    if (!foliaOriginNeedsConfirmation(row.origin)) return true;
    const now = Date.now();
    await putPlaylistRow(write, { ...row, origin: { ...row.origin, confirmedAt: now }, updatedAt: now });
    console.info('[FoliaPlaylist] The user confirmed an origin that came from a file', { playlistId, sourceId: row.origin.sourceId });
    return true;
});

/**
 * 從原歌單重新整理一張轉存來的歌單。原歌單現在的歌由 fetchOriginSongs 去讀（呼叫方給，讀不到就拋錯，什麼都不寫）。
 * 新來的歌按上次選的目標音源（origin.playVia）換；options.playVia 給了就改用它並記下來（null：從此不換）。
 * 歌單不存在、不是轉存來的：null。出處是讀入的檔案說的而使用者還沒確認過（confirmFoliaPlaylistOrigin）：
 * 拋 FoliaOriginUnconfirmedError，不去讀、不寫。使用者自己加的條目和原歌單裡已經沒有的歌都留著（規則見 utils/foliaPlaylistTransfer.ts）。
 * 規則是對著全部條目算的，所以這一步在事務裡把這張歌單的條目讀全；寫回去的只是變了的行。
 */
export const refreshFoliaPlaylistFromOrigin = async (
    playlistId: string,
    fetchOriginSongs: (origin: FoliaPlaylistOrigin) => Promise<readonly SongResult[]>,
    deps: FoliaTransferDeps,
    options: { playVia?: string | null; signal?: AbortSignal } = {},
): Promise<{ playlist: FoliaPlaylistSummary; result: FoliaRefreshFromOriginResult } | null> => {
    const before = await getFoliaPlaylistSummary(playlistId);
    const origin = before?.origin;
    if (!before || !origin) return null;
    // 檔案說的出處：沒確認之前不向那個音源發任何請求。
    if (foliaOriginNeedsConfirmation(origin)) throw new FoliaOriginUnconfirmedError();
    const originSongs = await fetchOriginSongs(origin);
    const chosen = options.playVia === undefined ? origin.playVia : options.playVia ?? undefined;
    const playVia = chosen && chosen !== origin.sourceId ? chosen : undefined;
    if (originSongs.length === 0) {
        return { playlist: before, result: { added: 0, swapped: 0, detached: 0, duplicates: 0, rejected: 0, originEmpty: true } };
    }
    const { counterparts, unavailable, failed } = await askCounterparts(playVia, originSongs, deps);
    throwIfTransferAborted(options.signal);

    return writeFoliaPlaylists(async write => {
        const row = await readPlaylistRow(playlistId);
        // 等的時候歌單被刪了，或被換成了別的來源（不該發生）：不動它。
        if (!row?.origin || row.origin.sourceId !== origin.sourceId || row.origin.collectionId !== origin.collectionId) return null;
        // 出處在這期間變回了沒確認的樣子（不該發生）：不寫。
        if (foliaOriginNeedsConfirmation(row.origin)) return null;
        const now = Date.now();
        const rows = await readEntryRows(playlistId);
        const entries = rows.map(fromEntryRow);
        const refreshed = refreshFoliaPlaylistEntries(entries, originSongs, counterparts, now);
        const { playVia: _playVia, ...originRest } = row.origin;
        const next = await replaceEntryRows(write, row, rows, entries, refreshed.entries, {
            origin: { ...originRest, refreshedAt: now, ...(playVia ? { playVia } : {}) },
            updatedAt: now,
        });
        return { playlist: toSummary(next), result: { ...refreshed.counts, ...(unavailable ? { playViaUnavailable: unavailable } : {}), ...(failed ? { playViaFailed: failed } : {}) } };
    });
};

// ---- 本地曲庫這一側 ----
// 曲庫在另一個庫裡（KineticPlayerDB），和歌單不在一個事務裡：先讀曲庫，再開歌單的事務。兩步之間曲庫要是刪了
// 這首歌，寫進去的那一條會在下一次讀歌單列表時被修掉（repairLocalEntryRows）。

/** 用曲庫裡的記錄建一張歌單（M3U 匯入、從曲庫頁批次建、把全是本地歌的佇列存成歌單）。 */
export const createFoliaPlaylistFromLocalSongs = (name: string, songs: readonly LocalSong[] = []): Promise<FoliaPlaylistSummary> => (
    createFoliaPlaylist(name, songs.map(buildLocalEntrySong))
);

export const addLocalSongsToFoliaPlaylist = (playlistId: string, songs: readonly LocalSong[]) => (
    addSongsToFoliaPlaylist(playlistId, songs.map(buildLocalEntrySong))
);

// 重複匯入組裡 canonical 的那條（歌單裡留的是它）。
const canonicalLocalSongOf = async (song: LocalSong): Promise<LocalSong> => {
    const localSongs = await appDatabase.local_music.toArray();
    const canonicalSongId = resolveCanonicalLocalSongId(song.id, localSongs);
    return localSongs.find(candidate => candidate.id === canonicalSongId) ?? song;
};

/** 本地歌的紅心：進或出「我喜歡的音樂」。先換算成重複匯入組裡 canonical 的那條。 */
export const setLocalSongFavorite = async (song: LocalSong, shouldFavorite: boolean): Promise<FoliaPlaylistSummary | null> => {
    const canonicalSong = await canonicalLocalSongOf(song);
    return writeFoliaPlaylists(write => (
        shouldFavorite
            ? writeFavorite(write, buildLocalEntrySong(canonicalSong), null)
            : writeFavorite(write, null, foliaLocalSongKey(canonicalSong.id))
    ));
};

// ---- 介面這一側：歌是介面上拿到的（播放用的形狀），一批裡可以混著各個來源 ----

/**
 * 介面上拿到的歌 → 歌單裡存的那份：本地歌換成曲庫記錄的快照（重複匯入的換成 canonical 那條，歌單裡留的是它），
 * 別的來源原樣。曲庫裡已經找不到的本地歌不收，計進 missing。
 */
const prepareSongsForFoliaPlaylist = async (songs: readonly SongResult[]): Promise<{ prepared: SongResult[]; missing: number }> => {
    const localIdOf = (song: SongResult) => (song as SongResult & { localRef?: { songId?: string } }).localRef?.songId;
    if (!songs.some(localIdOf)) return { prepared: [...songs], missing: 0 };
    const localSongs = await appDatabase.local_music.toArray();
    const byId = new Map(localSongs.map(song => [song.id, song]));
    const prepared: SongResult[] = [];
    let missing = 0;
    for (const song of songs) {
        const localId = localIdOf(song);
        if (!localId) {
            prepared.push(song);
            continue;
        }
        const record = byId.get(resolveCanonicalLocalSongId(localId, localSongs)) ?? byId.get(localId);
        if (record) prepared.push(buildLocalEntrySong(record));
        else missing += 1;
    }
    return { prepared, missing };
};

/** 收藏框、速記簿、佇列往一張歌單里加歌：任何來源，返回加了幾首、幾首已在裡面、幾首沒收。 */
export const addPickedSongsToFoliaPlaylist = async (
    playlistId: string,
    songs: readonly SongResult[],
): Promise<{ playlist: FoliaPlaylistSummary | null; result: FoliaPlaylistAddResult }> => {
    const { prepared, missing } = await prepareSongsForFoliaPlaylist(songs);
    const { playlist, result } = await addSongsToFoliaPlaylist(playlistId, prepared);
    return { playlist, result: { ...result, rejected: result.rejected + missing } };
};

/** 用介面上拿到的歌新建一張歌單（收藏框的「新建歌單」、把佇列存成歌單）。一首都收不進時不建，拋錯。 */
export const createFoliaPlaylistFromPickedSongs = async (
    name: string,
    songs: readonly SongResult[],
): Promise<{ playlist: FoliaPlaylistSummary; result: FoliaPlaylistAddResult }> => {
    const { prepared, missing } = await prepareSongsForFoliaPlaylist(songs);
    const counted = appendFoliaPlaylistEntries([], prepared).result;
    if (songs.length > 0 && counted.added === 0) throw new Error('None of the songs can go into a playlist');
    const playlist = await createFoliaPlaylist(name, prepared);
    return { playlist, result: { ...counted, added: playlist.entryCount, rejected: counted.rejected + missing } };
};

/** 本地歌的紅心按一下（見 toggleFoliaSongFavorite）：按 canonical 的那條算在不在，返回按完之後在不在。 */
export const toggleLocalSongFavorite = async (song: LocalSong): Promise<boolean> => {
    const canonicalSong = await canonicalLocalSongOf(song);
    return writeFoliaPlaylists(write => toggleFavorite(write, foliaLocalSongKey(canonicalSong.id), buildLocalEntrySong(canonicalSong)));
};

/**
 * 曲庫移出這些本地歌之後，有幾首會從歌單裡刪掉（在幾張裡都只算一首）：移出前告訴使用者。和真正移出時修歌單條目
 * （repairLocalEntryRows）用同一個判斷。
 */
export const countLocalSongsLeavingFoliaPlaylists = async (songIds: readonly string[]): Promise<number> => {
    if (songIds.length === 0) return 0;
    await ensureFoliaPlaylistStorage();
    return (await readLocalSongIdsLeavingPlaylists(songIds)).size;
};

/** 本地曲庫刪了歌：每張歌單裡那一行直接刪掉。 */
export const removeDeletedLocalSongsFromFoliaPlaylists = async (songIds: readonly string[]): Promise<void> => {
    if (songIds.length === 0) return;
    await repairLocalEntryRows(songIds);
};
