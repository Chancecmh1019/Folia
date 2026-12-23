import type { FoliumSourceCollection, FoliumSourceFmCatalog, FoliumSourceRecommendations, FoliumSourceSong } from '@folia/folium';
import { personalFmModes } from '@folia/folium-source-kit';
import { isQqError, qqError, qqTextKey } from './qqEnv';
import { normalizeQqCollection, normalizeQqSong } from './qqNormalize';
import { getQqRecommendationPreferences, saveQqRecommendationPreferences } from './qqPreferences';
import { hasUsableQqSession, requestQq, type QqOperation } from './qqTransport';
import { getQqGuessYouLikeBatch, getQqGuessYouLikeCard, getQqGuessYouLikeCatalog, QQ_GUESS_YOU_LIKE_STATION, type QqFmRequest } from './qqGuessYouLike';

// sources/qq/core/qqRecommendations.ts
// QQ 音樂的推薦：私人 FM、每日 30 首與它的歷史、推薦歌單，以及歌曲不喜歡。猜您喜歡與推薦歌單是 qq-music-api 3.2.0 加的，每日 30 首是 3.3.0，私人 FM、歷史日推與不喜歡是 3.3.6，
// 出錯時用狀態碼加固定的 errorKey 說明原因：422 是「上游成功但沒有資料」，不是網路錯誤；舊後端沒有這些路由，回 404。

// 422（resource.not-found）是確實沒有資料；404 是這個後端還沒有這條路由。兩者都當成空結果，不算失敗。
const isEmptyAnswer = (error: unknown): boolean => isQqError(error) && (
    error.code === 'unsupported'
    || (error.code === 'network' && error.httpStatus === 422)
);

const songsOf = (response: any): FoliumSourceSong[] => (Array.isArray(response?.songs) ? response.songs : [])
    .map(normalizeQqSong)
    .filter((song: FoliumSourceSong) => Boolean(song.lyricIds?.qq));

/** 讀一條回 `{ songs }` 的推薦路由。這幾條都要登入：沒有會話、或會話這次停用（不帶）時不發請求，免得白收一個 401。 */
const loadRecommendedSongs = async (operation: QqOperation): Promise<FoliumSourceSong[]> => {
    if (!hasUsableQqSession()) return [];
    try {
        return songsOf(await requestQq<any>(operation));
    } catch (error) {
        if (isEmptyAnswer(error)) return [];
        throw error;
    }
};

/** 私人 FM 後端認的頁碼上限（qq-music-api 3.3.6 的 `/user/personal-fm`，page 1–100）。 */
const PERSONAL_FM_LAST_PAGE = 100;
// 下一批要第幾頁：官方客戶端每續一批頁碼加一（3.3.6 起後端照收），同一頁再要常拿到差不多的歌。拿到一批才往前推，
// 失敗的那頁下次再要；到上限回到第 1 頁。分不清這一批是進了佇列還是只給首頁電臺卡當封面：封面多吃一頁只是跳過一批，
// 不影響續歌。換賬號、登出時回到第 1 頁（resetQqPersonalFmPage）。
let personalFmPage = 1;
// 重設的次數：重設之前就在路上的那一批（上一個賬號的）回來時，不推頁碼，也不交出去。
let personalFmGeneration = 0;

/** 換賬號、登出、重新建立音源時：私人 FM 從第 1 頁重新要。 */
export const resetQqPersonalFmPage = (): void => {
    personalFmGeneration += 1;
    personalFmPage = 1;
};

/** 私人 FM 的一批，按頁碼往下要。舊後端沒有這條路由（404）時照舊讀猜您喜歡。 */
const loadPersonalFmBatch = async (): Promise<FoliumSourceSong[]> => {
    if (!hasUsableQqSession()) return [];
    const page = personalFmPage;
    const generation = personalFmGeneration;
    try {
        const songs = songsOf(await requestQq<any>('user_personal_fm', { page }));
        if (generation !== personalFmGeneration) return [];
        if (songs.length > 0 && personalFmPage === page) personalFmPage = page >= PERSONAL_FM_LAST_PAGE ? 1 : page + 1;
        return songs;
    } catch (error) {
        if (generation !== personalFmGeneration) return [];
        if (isQqError(error, 'unsupported')) return loadRecommendedSongs('user_guess_you_like');
        if (isEmptyAnswer(error)) return [];
        throw error;
    }
};

/**
 * 私人 FM 一批（每批幾首）；帶著猜您喜歡電臺（station）時是那個電臺按所選模式的一批。私人 FM 沒有模式，
 * 不看 mode。批內去重；跨批的重複交給續歌的地方按佇列去掉（utils/fmQueue）。
 * 失敗只記日誌、回空：FM 續歌和首頁電臺卡都按「這次沒有歌」處理，不讓一次上游拒絕（22006）拖垮整頁。
 */
const getPersonalFm = async (options?: QqFmRequest): Promise<FoliumSourceSong[]> => {
    try {
        const batch = options?.station === QQ_GUESS_YOU_LIKE_STATION
            ? await getQqGuessYouLikeBatch(options)
            : await loadPersonalFmBatch();
        return batch.filter((song, index) => batch.findIndex(other => other.id === song.id) === index);
    } catch (error) {
        console.warn('[QQProvider] personal-fm:failed', error);
        return [];
    }
};

// 後端沒有 refresh 引數，同一天拿到的是同一批，所以忽略「換一批」。
const getDailySongs = (): Promise<FoliumSourceSong[]> => loadRecommendedSongs('user_daily_songs');

/** 每日 30 首有歷史的日期（`YYYY-MM-DD`），照後端的順序；可能不連續，不在這裡補日子。 */
const getHistoryDates = async (): Promise<string[]> => {
    if (!hasUsableQqSession()) return [];
    try {
        const response = await requestQq<any>('user_daily_history_dates');
        const dates: unknown[] = Array.isArray(response?.dates) ? response.dates : [];
        return dates.filter((date): date is string => typeof date === 'string' && date !== '');
    } catch (error) {
        if (isEmptyAnswer(error)) return [];
        throw error;
    }
};

// 某一天的每日 30 首；後端給幾首就是幾首，不補到 30。
const getHistorySongs = async (entry: { id: string } | string): Promise<FoliumSourceSong[]> => {
    if (!hasUsableQqSession()) return [];
    try {
        return songsOf(await requestQq<any>('user_daily_history', { date: typeof entry === 'string' ? entry : entry.id }));
    } catch (error) {
        if (isEmptyAnswer(error)) return [];
        throw error;
    }
};

/** 上游已經收下這次寫入（accepted）：讀回失敗時它帶在非 2xx 的錯誤體裡。 */
const writeAccepted = (body: any): boolean => body?.writeAttempted === true && body?.accepted === true;

/**
 * 不喜歡這首歌：拉進賬號的歌曲黑名單。手機上私人 FM、各個電臺和每日 30 首的「不喜歡」都是這一下，
 * 不帶電臺或歌單的上下文。後端只認數字 songid。上游收下寫入（accepted）就算成功：它只讀黑名單首屏核對，
 * 首屏沒看到（verified false）或核對那一讀失敗，都不說明沒寫進去；這時報失敗只會讓人再點一次、再寫一次。
 * 只記日誌裡核對了沒有。上游沒收下才報錯，都不重送。QQ 不給替換的歌，所以回 removed。
 */
const dislikeSong = async (id: string): Promise<{ removed: true }> => {
    const songId = String(id ?? '').trim();
    if (!/^[1-9]\d*$/.test(songId)) {
        throw qqError('invalid-response', 'QQ song has no numeric song id for a dislike');
    }
    try {
        const response = await requestQq<any>('user_blacklist_add', {}, { songs: [songId] });
        if (response?.verified !== true && response?.accepted !== true) {
            throw qqError('invalid-response', 'QQMusicApi user_blacklist_add returned no acknowledgement', response);
        }
        console.info('[QQProvider] dislike:accepted', { verified: response?.verified === true });
        // QQ 沒有替換曲：回 removed，日推檢視據此把這一行去掉。
        return { removed: true };
    } catch (error) {
        if (isQqError(error) && writeAccepted(error.cause)) {
            console.warn('[QQProvider] dislike:accepted, read-back failed', error);
            return { removed: true };
        }
        console.warn('[QQProvider] dislike:failed', error);
        throw error;
    }
};

// `/recommend/playlists` 的 limit 預設 25、最多 60；有會話就帶憑證讀，沒有就匿名讀。
const RECOMMEND_PLAYLISTS_MAX = 60;

const getRecommendedPlaylists = async (limit: number): Promise<FoliumSourceCollection[]> => {
    const safeLimit = Math.min(RECOMMEND_PLAYLISTS_MAX, Math.max(1, Math.floor(limit) || 1));
    try {
        const response = await requestQq<any>('recommend_playlists', { limit: safeLimit });
        const playlists = Array.isArray(response?.playlists) ? response.playlists : [];
        return playlists
            .map((item: unknown) => normalizeQqCollection(item))
            .filter((collection: FoliumSourceCollection) => collection.id !== '' && Boolean(collection.name))
            .slice(0, safeLimit);
    } catch (error) {
        // 首頁三塊推薦一起取，推薦歌單失敗不該連 FM 和日推一起拖下去。
        if (!isEmptyAnswer(error)) console.warn('[QQProvider] recommended-playlists:failed', error);
        return [];
    }
};

/** 電臺頁：猜您喜歡電臺的卡片排在推薦歌單前面；它讀不到不影響推薦歌單。 */
const getRecommendedCollections = async (limit: number): Promise<FoliumSourceCollection[]> => {
    const [card, playlists] = await Promise.all([
        getQqGuessYouLikeCard().catch(error => {
            console.warn('[QQProvider] guess-you-like-card:failed', error);
            return null;
        }),
        getRecommendedPlaylists(limit),
    ]);
    return card ? [card, ...playlists].slice(0, Math.max(1, Math.floor(limit) || 1)) : playlists;
};

/**
 * 猜您喜歡電臺的模式目錄。私人 FM 沒有模式（不宣告 personalFmModes）：只有預設一種（遷之前交宿主的整份預設目錄，
 * 宿主在沒有宣告模式的平臺上不拿它給人選）；別的電臺 id 不認。
 */
const getPersonalFmCatalog = async (station?: string): Promise<FoliumSourceFmCatalog> => {
    if (station === QQ_GUESS_YOU_LIKE_STATION) return getQqGuessYouLikeCatalog();
    if (!station) return { modes: personalFmModes(['DEFAULT'], id => qqTextKey(`fm.mode.${id}`)), scenes: [], categories: [] };
    throw qqError('unsupported', 'QQ has no such station');
};

export const qqRecommendations: FoliumSourceRecommendations = {
    getPersonalFm,
    getPersonalFmCatalog,
    getDailySongs,
    getRecommendedCollections,
    getHistoryDates,
    getHistorySongs,
    dislikeSong,
    // 賬號的音樂偏好同時影響私人 FM 和每日 30 首，所以三處都開入口。
    preferenceEntries: ['explore', 'personal-fm', 'daily'],
    getRecommendationPreferences: getQqRecommendationPreferences,
    saveRecommendationPreferences: saveQqRecommendationPreferences,
};
