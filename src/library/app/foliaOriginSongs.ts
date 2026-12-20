import type { SongResult } from '../../types';
import type { FoliaPlaylistOrigin, FoliaSaveCollectionInput } from '../../types/foliaPlaylist';
import type {
    NavidromeGridViewCollectionDescriptor,
    OnlineGridViewCollectionDescriptor,
} from '../core/collection/collection.contract';
import { ONLINE_COLLECTION_BACKGROUND_PAGE_SIZE } from '../core/collection/resource/onlineCollectionSync.service';
import { resolveNavidromeGridViewTracks } from '../core/collection/resource/navidromeCollectionTracks.service';
import { getNavidromeConfig } from '../../services/navidromeService';
import { omni } from '../../services/onlineMusic/omni';

// src/library/app/foliaOriginSongs.ts
// 轉存與「從原歌單更新」讀原歌單的那一段：把一張平臺歌單 / 專輯（線上音源的，或 Navidrome 的）的歌整張讀出來。
// 和開啟那張歌單的集合頁走同一條讀取路徑：線上的是 omni.getCollectionTracks 一頁頁讀（集合資源補頁用的同一個頁大小），
// Navidrome 的是 resolveNavidromeGridViewTracks。讀的過程報進度、可以取消；讀不到就拋錯（呼叫方什麼都不寫）。

/** 能轉存的集合：線上音源的歌單 / 專輯，Navidrome 的歌單 / 專輯。 */
export type FoliaSavableCollection = OnlineGridViewCollectionDescriptor | NavidromeGridViewCollectionDescriptor;

/** Navidrome 在出處裡的來源 id（它不是線上音源，沒有音源 id）。 */
export const FOLIA_ORIGIN_NAVIDROME = 'navidrome';

export type FoliaOriginReadProgress = { loaded: number; total?: number };

export type FoliaOriginReadOptions = {
    signal?: AbortSignal;
    onProgress?: (progress: FoliaOriginReadProgress) => void;
};

/** 原來源現在讀不了的原因；`read-failed` 帶著讀的時候丟擲來的錯。 */
export type FoliaOriginUnreadableReason = 'source-missing' | 'source-off' | 'navidrome-unconfigured' | 'read-failed';

export class FoliaOriginUnreadableError extends Error {
    readonly reason: FoliaOriginUnreadableReason;
    readonly cause?: unknown;

    constructor(reason: FoliaOriginUnreadableReason, cause?: unknown) {
        super(`The origin collection cannot be read (${reason})`);
        this.name = 'FoliaOriginUnreadableError';
        this.reason = reason;
        this.cause = cause;
    }
}

const throwIfAborted = (signal: AbortSignal | undefined): void => {
    if (signal?.aborted) throw new DOMException('Reading the origin collection was cancelled', 'AbortError');
};

export const isAbortError = (error: unknown): boolean => (
    error instanceof DOMException && error.name === 'AbortError'
);

/** 附帶資料要能存進資料庫：存不了（裡面有函式之類）的就不帶，重新整理時光憑 id 去讀。 */
const storableCollectionData = (data: unknown): unknown => {
    if (data === undefined || data === null) return undefined;
    try {
        return structuredClone(data);
    } catch {
        return undefined;
    }
};

/** 一張集合在出處裡怎麼記。 */
export const describeFoliaOrigin = (collection: FoliaSavableCollection): FoliaSaveCollectionInput['origin'] => {
    const collectionType = collection.type === 'album' ? 'album' as const : 'playlist' as const;
    if (collection.source === 'navidrome') {
        return { sourceId: FOLIA_ORIGIN_NAVIDROME, collectionId: collection.id, name: collection.name, collectionType };
    }
    const collectionData = storableCollectionData(collection.providerData);
    return {
        sourceId: collection.providerId,
        collectionId: String(collection.id),
        name: collection.name,
        collectionType,
        ...(collectionData !== undefined ? { collectionData } : {}),
    };
};

/** 出處 → 能拿去讀的集合描述（重新整理時原歌單的頁面不一定開著）。 */
export const collectionOfFoliaOrigin = (origin: FoliaPlaylistOrigin): FoliaSavableCollection => {
    const type = origin.collectionType === 'album' ? 'album' : 'playlist';
    if (origin.sourceId === FOLIA_ORIGIN_NAVIDROME) {
        return { source: 'navidrome', type, id: origin.collectionId, name: origin.name };
    }
    return {
        source: 'online',
        providerId: origin.sourceId,
        type,
        id: origin.collectionId,
        name: origin.name,
        ...(origin.collectionData !== undefined ? { providerData: origin.collectionData as OnlineGridViewCollectionDescriptor['providerData'] } : {}),
    };
};

/** 原來源此刻在不在（不在的話不去讀，直接說原因）。 */
export const resolveFoliaOriginSourceState = (sourceId: string): Exclude<FoliaOriginUnreadableReason, 'read-failed'> | null => {
    if (sourceId === FOLIA_ORIGIN_NAVIDROME) return getNavidromeConfig() ? null : 'navidrome-unconfigured';
    if (omni.getProviderNaming(sourceId) === null) return 'source-missing';
    return omni.isSourceSwitchedOn(sourceId) ? null : 'source-off';
};

// 一張歌單不會有這麼多頁；音源的 hasMore 一直為真時不讓它讀個沒完。
const MAX_PAGES = 200;

const readOnlineCollectionSongs = async (
    collection: OnlineGridViewCollectionDescriptor,
    { signal, onProgress }: FoliaOriginReadOptions,
): Promise<SongResult[]> => {
    const songs: SongResult[] = [];
    let offset = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
        throwIfAborted(signal);
        const answer = await omni.getCollectionTracks(collection, { limit: ONLINE_COLLECTION_BACKGROUND_PAGE_SIZE, offset });
        throwIfAborted(signal);
        songs.push(...answer.items);
        onProgress?.({ loaded: songs.length, ...(typeof answer.total === 'number' ? { total: answer.total } : {}) });
        if (!answer.hasMore) return songs;
        // 音源說還有，這一頁卻沒往前走（空頁，或 nextOffset 沒動）：沒讀全，不能當成讀完了
        // （重新整理會把沒讀到的歌算成「已不在原歌單裡」）。
        if (answer.items.length === 0 || answer.nextOffset <= offset) {
            throw new Error('The source stopped answering before the end of the collection');
        }
        offset = answer.nextOffset;
    }
    throw new Error('The collection has more pages than can be read');
};

/**
 * 把一張集合的歌整張讀出來，按集合裡的順序。來源不在、讀失敗都拋 FoliaOriginUnreadableError；取消拋 AbortError。
 * 讀回來是空的不算錯（呼叫方按「空歌單」處理）；音源說還有卻讀不下去的算讀失敗。
 */
export const readFoliaOriginSongs = async (
    collection: FoliaSavableCollection,
    options: FoliaOriginReadOptions = {},
): Promise<SongResult[]> => {
    const sourceId = collection.source === 'navidrome' ? FOLIA_ORIGIN_NAVIDROME : collection.providerId;
    const gone = resolveFoliaOriginSourceState(sourceId);
    if (gone) throw new FoliaOriginUnreadableError(gone);
    try {
        if (collection.source === 'navidrome') {
            throwIfAborted(options.signal);
            const { tracks, failed } = await resolveNavidromeGridViewTracks(collection);
            throwIfAborted(options.signal);
            if (failed) throw new Error('Navidrome did not answer for this collection');
            options.onProgress?.({ loaded: tracks.length, total: tracks.length });
            return tracks;
        }
        return await readOnlineCollectionSongs(collection, options);
    } catch (error) {
        if (isAbortError(error)) throw error;
        throw new FoliaOriginUnreadableError('read-failed', error);
    }
};
