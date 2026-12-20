import type { FoliumSourceCollection, FoliumSourcePage, FoliumSourceSong, FoliumSourceUser } from '@folia/folium';
import { isQqError, qqError, qqText } from './qqEnv';
import { normalizeQqSong } from './qqNormalize';
import { requestQq } from './qqTransport';

// sources/qq/core/qqListeningRank.ts
// QQ 的聽歌排行（qq-music-api 3.3.6 的 /user/listening-rank，只讀本人）。共用的「最近一週」讀 QQ 的周榜：
// 從週一算起，這一週沒過完就只到今天；共用的「所有時間」QQ 沒有，先拿年榜頂上，名字和說明都寫明是年榜，
// 不冒充真正的歷史總排行。名字用 QQ 自己的詞條（模組的 listeningRank.*），不動其他平臺的「最近一週／所有時間」。
// 舊後端沒有這條路由，就沒有排行條目。

type ListeningRankRange = 'week' | 'all';

const LISTENING_RANK_RANGES: readonly ListeningRankRange[] = ['week', 'all'];
const QQ_RANGE: Record<ListeningRankRange, 'week' | 'year'> = { week: 'week', all: 'year' };

/** QQ 給的播放次數，記在排行這一行上（row.listenCount）；別的值不動這首歌。 */
const withListenCount = (song: FoliumSourceSong, count: unknown): FoliumSourceSong => {
    const value = Number(count);
    return count !== null && count !== undefined && count !== '' && Number.isFinite(value) && value >= 0
        ? { ...song, row: { ...song.row, listenCount: Math.floor(value) } }
        : song;
};

/** 一個時段的排行，按 QQ 給的先後，每首帶上播放次數。 */
const readQqListeningRank = async (range: ListeningRankRange): Promise<FoliumSourceSong[]> => {
    const answer = await requestQq<{ items?: unknown }>('user_listening_rank', { range: QQ_RANGE[range] });
    if (!Array.isArray(answer?.items)) {
        throw qqError('invalid-response', 'QQMusicApi user_listening_rank answered without items');
    }
    return answer.items.flatMap((item: any) => (item && typeof item === 'object' && item.track
        ? [withListenCount(normalizeQqSong(item.track), item.listenCount)]
        : []));
};

/**
 * 一個時段的條目。id 裡有這個賬號：一個賬號的排行不會當成另一個的給人看、存下來。名字按應用的語言，
 * 和歌單排在一起。
 */
const listeningRankCollection = (user: FoliumSourceUser, range: ListeningRankRange, songs: readonly FoliumSourceSong[]): FoliumSourceCollection => {
    const coverUrl = songs.find(song => song.album?.coverUrl)?.album?.coverUrl || user.avatarUrl;
    return {
        id: `listening-rank-${range}-${user.id}`,
        type: 'listening_rank',
        listeningRank: range,
        name: qqText(range === 'week' ? 'listeningRank.week' : 'listeningRank.year'),
        description: qqText(range === 'week' ? 'listeningRank.weekDescription' : 'listeningRank.yearDescription'),
        ...(coverUrl ? { coverUrl } : {}),
        trackCount: songs.length,
        isOwned: false,
        creator: user,
    };
};

/** 兩個時段各一個條目；沒聽過歌的時段沒有條目，後端沒有這條路由時一個都沒有。 */
export const getQqListeningRankCollections = async (user: FoliumSourceUser): Promise<FoliumSourceCollection[]> => {
    let ranked: { range: ListeningRankRange; songs: FoliumSourceSong[] }[];
    try {
        ranked = await Promise.all(LISTENING_RANK_RANGES.map(async range => ({ range, songs: await readQqListeningRank(range) })));
    } catch (error) {
        if (isQqError(error, 'unsupported')) return [];
        throw error;
    }
    console.info(`[QQ] Listening rank: ${ranked.map(({ range, songs }) => `${range} ${songs.length}`).join(', ')}`);
    return ranked
        .filter(({ songs }) => songs.length > 0)
        .map(({ range, songs }) => listeningRankCollection(user, range, songs));
};

/** 排行是整份讀回來的，一頁就是其中一段。 */
export const getQqListeningRankTracks = async (range: ListeningRankRange, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const songs = await readQqListeningRank(range);
    const items = songs.slice(offset, offset + limit);
    return { items, total: songs.length, hasMore: offset + items.length < songs.length, nextOffset: offset + items.length };
};
