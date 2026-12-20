import type { FoliumSourceCollection, FoliumSourcePage, FoliumSourceSong, FoliumSourceUser } from '@folia/folium';
import { isQqError, qqText } from './qqEnv';
import { normalizeQqCollection, normalizeQqSong } from './qqNormalize';
import { requestQq } from './qqTransport';

// sources/qq/core/qqLists.ts
// QQ 音樂里不是歌單、卻當成集合開啟的幾樣：排行榜、電臺（探索頁的卡片）和音樂雲盤（qq-music-api 3.3.3）。
// 卡片在 data 裡記下自己是哪一種（`list`），getPlaylistTracks 按它改走這裡。

export type QqListKind = 'toplist' | 'radio';

// 一個榜一次最多讀 100 首（後端的上限）。
const TOPLIST_PAGE_MAX = 100;
// 雲盤一次最多讀 1000 首（後端的上限）。
const CLOUD_PAGE_MAX = 1000;

// 422 是「上游成功但沒有資料」：這一頁是空的，不是失敗。
const isEmptyAnswer = (error: unknown): boolean => (
    isQqError(error, 'network') && error.httpStatus === 422
);

const emptyPage = (offset: number): FoliumSourcePage<FoliumSourceSong> => ({ items: [], hasMore: false, nextOffset: offset });

/** 這個集合是不是排行榜或電臺；是的話回它是哪一種。 */
export const qqListKindOf = (collection?: FoliumSourceCollection): QqListKind | null => {
    const kind = collection?.data?.list;
    return kind === 'toplist' || kind === 'radio' ? kind : null;
};

/** `/recommend/toplists` 裡的一個榜，做成能開啟的集合。id 帶字首，免得和同號的歌單撞在一起。 */
export const qqToplistCollection = (raw: any): FoliumSourceCollection | null => {
    const id = Number(raw?.id);
    const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
    if (!Number.isSafeInteger(id) || id <= 0 || !title) return null;
    const period = typeof raw?.period === 'string' && raw.period ? raw.period : undefined;
    return normalizeQqCollection({
        id: `toplist-${id}`,
        title,
        picurl: raw?.cover,
        songnum: raw?.total,
        listennum: raw?.listenNum,
        desc: raw?.intro,
        data: { list: 'toplist', listId: id, ...(period ? { period } : {}) },
    });
};

/** `/radio/list` 裡的一個電臺，做成能開啟的集合。 */
export const qqRadioCollection = (raw: any): FoliumSourceCollection | null => {
    const id = Number(raw?.id);
    const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
    if (!Number.isSafeInteger(id) || id <= 0 || !title) return null;
    return normalizeQqCollection({
        id: `radio-${id}`,
        title,
        picurl: raw?.picurl,
        listennum: raw?.listenNum,
        data: { list: 'radio', listId: id },
    });
};

const songsOf = (response: any): FoliumSourceSong[] => (
    (Array.isArray(response?.songs) ? response.songs : [])
        .map(normalizeQqSong)
        .filter((song: FoliumSourceSong) => Boolean(song.lyricIds?.qq))
);

/** 一個榜（這一期，或卡片記下的那一期）的一頁歌。 */
const getToplistTracks = async (collection: FoliumSourceCollection, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const period = collection.data?.period;
    try {
        const response = await requestQq<any>('recommend_toplist', {
            id: Number(collection.data?.listId),
            ...(typeof period === 'string' && period ? { period } : {}),
            offset,
            limit: Math.min(TOPLIST_PAGE_MAX, Math.max(1, limit)),
        });
        const items = songsOf(response);
        const total = Number(response?.total);
        // 後端按它給過的條數翻頁：下一頁從這一頁給了幾條算起，不從濾掉沒有 mid 的歌后剩幾條算。
        const given = Array.isArray(response?.songs) ? response.songs.length : 0;
        return {
            items,
            ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
            hasMore: response?.more === true && given > 0,
            nextOffset: offset + given,
        };
    } catch (error) {
        if (isEmptyAnswer(error)) return emptyPage(offset);
        throw error;
    }
};

/** 電臺每次開啟現給一批（約 9 首），沒有下一頁。 */
const getRadioTracks = async (collection: FoliumSourceCollection, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    if (offset > 0) return emptyPage(offset);
    try {
        const items = songsOf(await requestQq<any>('radio_tracks', { id: Number(collection.data?.listId) }));
        return { items, total: items.length, hasMore: false, nextOffset: items.length };
    } catch (error) {
        if (isEmptyAnswer(error)) return emptyPage(offset);
        throw error;
    }
};

/** 排行榜或電臺的一頁歌；別的集合不歸這裡管。 */
export const getQqListTracks = (collection: FoliumSourceCollection, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => (
    qqListKindOf(collection) === 'radio'
        ? getRadioTracks(collection, Math.max(0, offset))
        : getToplistTracks(collection, limit, Math.max(0, offset))
);

// 雲盤裡對得上曲庫的歌（`playable`）照 songmid 播；自己上傳、沒對上曲庫的檔案只有資料、放不了，不列出來。
const playableCloudSongs = (data: unknown): FoliumSourceSong[] => (
    (Array.isArray(data) ? data : [])
        .filter((entry: any) => entry?.playable === true && entry.song && typeof entry.song === 'object')
        .map((entry: any) => normalizeQqSong(entry.song))
        .filter(song => Boolean(song.lyricIds?.qq))
);

const CLOUD_COLLECTION_ID = 'cloud';

/** 音樂雲盤在歌單裡的那一項；雲盤是空的就不出。 */
export const getQqCloudCollection = async (user?: FoliumSourceUser): Promise<FoliumSourceCollection | null> => {
    const response = await requestQq<any>('user_cloud', { offset: 0, limit: 1 });
    const count = Number(response?.count);
    if (!Number.isFinite(count) || count <= 0) return null;
    const first = playableCloudSongs(response?.data)[0];
    const coverUrl = first?.album?.coverUrl || user?.avatarUrl;
    // 條目按應用的語言命名：名字是雲盤，描述寫這個平臺自己的網盤（微雲音樂網盤）。
    return {
        id: CLOUD_COLLECTION_ID,
        name: qqText('cloud.name'),
        description: qqText('cloud.description'),
        type: 'cloud',
        ...(coverUrl ? { coverUrl } : {}),
        // 後端的 count 連放不了的檔案一起算，列表裡只有放得了的。
        trackCount: count,
        isOwned: true,
    };
};

/** 雲盤的一頁歌。offset 是雲盤裡的位置：放不了的檔案也佔位置，所以一頁可能比要的少。 */
export const getQqCloudTracks = async (limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const safeOffset = Math.max(0, offset);
    const response = await requestQq<any>('user_cloud', {
        offset: safeOffset,
        limit: Math.min(CLOUD_PAGE_MAX, Math.max(1, limit)),
    });
    const listed = Array.isArray(response?.data) ? response.data.length : 0;
    const total = Number(response?.count);
    return {
        items: playableCloudSongs(response?.data),
        ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
        hasMore: response?.hasMore === true && listed > 0,
        nextOffset: safeOffset + listed,
    };
};
