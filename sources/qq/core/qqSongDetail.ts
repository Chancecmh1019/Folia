import type { FoliumSourceSong } from '@folia/folium';
import { qqError } from './qqEnv';
import { normalizeQqSong } from './qqNormalize';
import { QQ_MUSICU_CALLS } from './qqMusicuCalls';
import { requestQq, requestQqMusicu, type QqMusicuAnswer, type QqMusicuRequest } from './qqTransport';

// sources/qq/core/qqSongDetail.ts
// `/getSongInfo` 單曲詳情：播放側的 getSongDetail、搜尋結果補 mid、歌單寫入補數字 id 都用它。
// 按數字 songid 的查詢和批次查詢不經後端，經 `requestQqMusicu`。

type MediaId = string | number;

export const getQqSongDetail = async (id: MediaId): Promise<FoliumSourceSong | null> => {
    const response = await requestQq<any>('song_info', { songmid: String(id) });
    const track = response?.response?.songinfo?.data?.track_info;
    if (!track || typeof track !== 'object') return null;
    const song = normalizeQqSong(track);
    return song.lyricIds?.qq ? song : null;
};

// QQ 的數字 songid：沒有前導 0 的正整數，不大於 int32（QQ 按 int32 讀 song_id，更大的回 500，
// 實測見 test/manual/qq_musicu_song_detail_probe.mjs 的 e 條）。
// songmid 是 14 位、以 0 開頭的字母數字串，不會被認成它。其餘的一律當 songmid。
const QQ_SONG_ID_MAX = 2_147_483_647;

/** 一個 id 是數字 songid 時交回那個數，否則 null（當 songmid）。只給本目錄和測試用。 */
export const qqSongIdOf = (id: MediaId): number | null => {
    const value = String(id).trim();
    if (!/^[1-9]\d*$/.test(value)) return null;
    const songId = Number(value);
    return songId <= QQ_SONG_ID_MAX ? songId : null;
};

// 一次 musicu 請求放幾首：實測 30 個子請求還行、31 個起整次 500000（test/manual/qq_musicu_song_detail_probe.mjs 的 h、i 條），
// 留 5 個餘量。25 讓 folium.omni 的 50 個鍵正好兩個請求。
export const QQ_SONG_DETAILS_PER_REQUEST = 25;

// songmid 的樣子：字母數字（如 0039MnYb0qxYhV）。別的串既不是 songid 也不是 songmid，QQ 只會答空殼；不去問它，直接當沒有：
// 網頁中轉按 shared/lyricProxyHosts.mjs 校驗每個子請求，一個不像 id 的值會讓同一組 25 首整次被拒。
const QQ_SONG_MID = /^[0-9A-Za-z]{1,64}$/;
const isAskableId = (id: MediaId): boolean => qqSongIdOf(id) !== null || QQ_SONG_MID.test(String(id).trim());

// 和後端 `/getSongInfo` 發的是同一個子請求，只是 song_id 是 JSON 數字：QQ 對字串的 song_id 回 404 空殼，
// 上游 3.3.3 正是把 songid 當字串交過去的。不是數字 songid 的按 song_mid 查。
const detailRequest = (id: MediaId): QqMusicuRequest => {
    const songId = qqSongIdOf(id);
    return {
        ...QQ_MUSICU_CALLS.songDetail,
        param: songId !== null ? { song_type: 0, song_id: songId } : { song_type: 0, song_mid: String(id).trim() },
    };
};

// 一個子請求的回答。code 0 是查到了，或答了沒有（mid 為空的空殼）；404 是 QQ 對查不到的 songmid、字串 song_id 的
// 回答，也是空殼。別的碼（含缺失）是拒絕：拋錯而不是答 null。後端路徑（getQqSongDetail）對非 0 碼一律讀成 null，
// 這裡更嚴，因為 null 是「QQ 沒有這首」，呼叫方會把它記下來。
const songOfAnswer = (id: MediaId, answer: QqMusicuAnswer | undefined): FoliumSourceSong | null => {
    const code = answer?.code;
    if (code !== 0 && code !== 404) {
        throw qqError(
            'invalid-response',
            `QQ musicu song detail was refused for ${String(id).trim()} (code ${code ?? 'missing'})`,
            { id: String(id).trim(), code },
        );
    }
    const track = (answer?.data as { track_info?: unknown } | null | undefined)?.track_info;
    if (!track || typeof track !== 'object') return null;
    const song = normalizeQqSong(track);
    return song.lyricIds?.qq ? song : null;
};

/**
 * 按 id 批次查歌：播放側的 getSongDetails（omni.getSongDetails，folium.omni 的 resolveSongs 經它）。數字 songid 和 songmid
 * 都收，都直髮 musicu：後端沒有批次介面；宿主存著的舊歌的 id 是數字 songid，這裡的歌的 id 是 songmid，
 * 兩種口徑又是同一個 QQ 請求，不必為它另發後端請求。
 * QQ_SONG_DETAILS_PER_REQUEST 個一組，一組一次請求，一組接一組發、不併發，按入參順序交回。經 omni 時
 * （`songDetailsPerRequest`）一次只會收到一組，只發一個請求；切組只為沒有經 omni 的呼叫者。任何一組被拒、任何一個
 * 子請求被拒，整次 reject，不回一串 null。不去重（folium.omni 那一層已經按來源分組去重）。既不是 songid 也不像 songmid 的
 * id 不問，答 null（isAskableId）。
 */
export const getQqSongDetails = async (ids: MediaId[]): Promise<(FoliumSourceSong | null)[]> => {
    const songs: (FoliumSourceSong | null)[] = [];
    for (let start = 0; start < ids.length; start += QQ_SONG_DETAILS_PER_REQUEST) {
        const group = ids.slice(start, start + QQ_SONG_DETAILS_PER_REQUEST);
        const asked = group.map((id, index) => ({ id, key: `q${index}` })).filter(({ id }) => isAskableId(id));
        const answers = asked.length > 0
            ? await requestQqMusicu(Object.fromEntries(asked.map(({ id, key }) => [key, detailRequest(id)])))
            : {};
        group.forEach((id, index) => songs.push(isAskableId(id) ? songOfAnswer(id, answers[`q${index}`]) : null));
    }
    return songs;
};

/**
 * 按 id 查一首歌：播放側的 getSongDetail（omni.getSongDetail，歌詞匯出補後設資料會用）。收到的可能是播放鍵 songmid，
 * 也可能是舊版本存下的這首歌的 id，也就是數字 songid（qqNormalize.ts）。
 *
 * 數字 songid 直髮 musicu（getQqSongDetails 的一個鍵），不走後端：上游 3.3.3 的 `/getSongInfo` 把 songid 當字串
 * 交給 QQ，QQ 只認數字；serverless 的這條路由又是 songmid 必填。songmid 照舊走後端（getQqSongDetail），老呼叫者一點
 * 不變。所以單曲和批次對 songmid 的走法不同：批次 getQqSongDetails 裡的 songmid 經 musicu 的 song_mid。
 */
export const getQqSongDetailById = async (id: MediaId): Promise<FoliumSourceSong | null> => {
    if (qqSongIdOf(id) !== null) return (await getQqSongDetails([id]))[0];
    return getQqSongDetail(id);
};

const qqSongDetailRequests = new Map<string, Promise<FoliumSourceSong | null>>();

// 同一首歌的專輯與歌手會各觸發一次解析，兩次落到同一個 songmid 上，去重掉重複請求。
export const requestQqSongDetail = (songmid: string): Promise<FoliumSourceSong | null> => {
    const cached = qqSongDetailRequests.get(songmid);
    if (cached) return cached;

    const request = getQqSongDetail(songmid).finally(() => {
        if (qqSongDetailRequests.get(songmid) === request) qqSongDetailRequests.delete(songmid);
    });
    qqSongDetailRequests.set(songmid, request);
    return request;
};
