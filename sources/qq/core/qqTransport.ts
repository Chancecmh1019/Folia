import { withLoginRequestLimit } from '@folia/folium-source-kit';
import {
    isQqDesktop, isQqError, qqEnv, qqError, readQqStoredSession,
} from './qqEnv';
import type { QqMusicuCall } from './qqMusicuCalls';

// sources/qq/core/qqTransport.ts
// The requests to qq-music-api. The desktop app's backend runs in the main entry (main/index.ts): the main entry starts
// it the first time `status` is asked, and requests go straight to it at http://127.0.0.1:<port>. The web build sends
// them to VITE_QQ_API_BASE. musicu (QQ's own entry, for lyrics, the anonymous search and song details) is asked by the
// main entry on the desktop (`musicu`) and through the lyric proxy on the web.

export const QQ_OPERATIONS = [
    'login_qr_key', 'login_qr_create', 'login_qr_check', 'login_qr_cancel', 'login_status', 'logout',
    'login_channels', 'login_refresh',
    'user_detail', 'user_playlist', 'user_albums', 'user_liked_songs', 'user_playlist_detail',
    'user_guess_you_like', 'user_daily_songs', 'recommend_playlists',
    'user_personal_fm', 'user_daily_history_dates', 'user_daily_history', 'user_blacklist_add',
    'user_listening_rank', 'user_guess_you_like_modes', 'user_guess_you_like_tracks',
    'recommend_feed',
    'user_recommendation_preferences', 'user_recommendation_preferences_update',
    'user_playlist_tracks', 'user_playlist_subscribe', 'user_subscription_status',
    'user_song_like', 'user_album_subscribe',
    'user_vip', 'user_cloud', 'user_playlist_create',
    'recommend_new_songs', 'recommend_new_albums', 'recommend_toplists', 'recommend_toplist',
    'recommend_categories', 'recommend_category_playlists', 'recommend_radar',
    'radio_list', 'radio_tracks', 'song_similar', 'song_replacement',
    'music_play', 'song_list_detail', 'song_info',
    'album_info', 'artist_albums', 'artist_songs',
    'search',
] as const;

export type QqOperation = typeof QQ_OPERATIONS[number];
export type QqParams = Record<string, string | number | boolean | undefined>;

// 寫入路由只收 POST + JSON 正文；GET 會回 405。
const POST_OPERATIONS: ReadonlySet<QqOperation> = new Set<QqOperation>([
    'login_refresh',
    'user_playlist_tracks', 'user_playlist_subscribe', 'user_song_like', 'user_album_subscribe',
    'user_playlist_create', 'user_blacklist_add', 'user_recommendation_preferences_update',
]);

const ENDPOINTS: Record<QqOperation, string> = {
    login_qr_key: '/login/qr/key',
    login_qr_create: '/login/qr/create',
    login_qr_check: '/login/qr/check',
    login_qr_cancel: '/login/qr/cancel',
    login_status: '/login/status',
    logout: '/logout',
    // 只有 3.0.0 之後的後端有這條路由，舊後端回 404，呼叫方要把它當成「沒有宣告」而不是錯誤。
    login_channels: '/login/channels',
    // 3.3.2 起的主動續期：Serverless 在快到期時換新 token。舊後端照例 404 → `unsupported`（qqSessionRefresh.ts）。
    login_refresh: '/login/refresh',
    user_detail: '/user/detail',
    user_playlist: '/user/playlist',
    user_albums: '/user/albums',
    user_liked_songs: '/user/liked-songs',
    // 帶憑據地讀登入使用者自己的歌單。匿名的 `song_list_detail` 讀不了不公開的歌單，這條可以。
    // 與 `login_channels` 同樣的處境：舊後端沒有這條路由，回 404，呼叫方要當成「沒有宣告」。
    user_playlist_detail: '/user/playlist-detail',
    // 以下是 3.2.0 / 3.3.0 新增的路由：推薦三條要登入（推薦歌單可匿名），寫入兩條只對本人的歌單生效。
    // 舊後端一律 404，transport 照例報成 `unsupported`，由呼叫方決定回落還是報錯。
    user_guess_you_like: '/user/guess-you-like',
    user_daily_songs: '/user/daily-songs',
    // 3.3.6 的私人 FM（`page` 1–100，後端不記批次位置）。舊後端回 404，呼叫方回落到猜您喜歡。
    user_personal_fm: '/user/personal-fm',
    // 3.3.6 的每日 30 首歷史：日期列表與某一天的歌，只讀本人。舊後端回 404。
    user_daily_history_dates: '/user/daily-songs/history/dates',
    user_daily_history: '/user/daily-songs/history',
    // 3.3.6 的歌曲不喜歡：只送 `songs` 時預設開放；寫一次、讀首屏確認，結果不明不重送。
    user_blacklist_add: '/user/blacklist/add',
    // 3.3.6 的本人聽歌排行（range=week|year）。舊後端回 404，沒有排行條目。
    user_listening_rank: '/user/listening-rank',
    // 3.3.6 的猜您喜歡聽歌模式目錄與按模式（pool）取一批，只讀，不寫賬號的模式設定。舊後端 404。
    user_guess_you_like_modes: '/user/guess-you-like/modes',
    user_guess_you_like_tracks: '/user/guess-you-like/tracks',
    // 3.3.6 的客戶端首頁 feed 第 1 頁（只有歌曲與歌單）。舊後端回 404，探索頁就不出這幾欄。
    recommend_feed: '/recommend/feed',
    // 3.3.6 的賬號音樂偏好（私人 FM 和每日 30 首共用一份）：讀，和只改指定項的寫入（寫一次、讀回核對，不重送）。
    user_recommendation_preferences: '/user/recommendation-preferences',
    user_recommendation_preferences_update: '/user/recommendation-preferences/update',
    recommend_playlists: '/recommend/playlists',
    user_playlist_tracks: '/user/playlist/tracks',
    user_playlist_subscribe: '/user/playlist/subscribe',
    user_subscription_status: '/user/subscription-status',
    // 3.3.1 的紅心與收藏專輯：寫一次、讀回確認後才回成功，結果不明回 502。
    user_song_like: '/user/song/like',
    user_album_subscribe: '/user/album/subscribe',
    // 3.3.3：會員等級、音樂雲盤、建自己的歌單，都要登入。
    user_vip: '/user/vip',
    user_cloud: '/user/cloud',
    user_playlist_create: '/user/playlist/create',
    // 3.3.3 探索頁用的路由。新歌、新碟、排行榜、歌單分類讀的是公開內容，刷歌模式沒登入也能讀；
    // 電臺和相似歌曲要登入。沒有資料回 422，舊後端沒有這些路由回 404。
    recommend_new_songs: '/recommend/new-songs',
    recommend_new_albums: '/recommend/new-albums',
    recommend_toplists: '/recommend/toplists',
    recommend_toplist: '/recommend/toplist',
    recommend_categories: '/recommend/categories',
    recommend_category_playlists: '/recommend/category-playlists',
    recommend_radar: '/recommend/radar',
    radio_list: '/radio/list',
    radio_tracks: '/radio/tracks',
    song_similar: '/song/similar',
    // 3.3.6 的替代歌曲（要會話）：原曲拿不到連結、命中地區、會員或下架規則時找一個能放的其他版本；只讀。舊後端 404。
    song_replacement: '/song/replacement',
    music_play: '/getMusicPlay',
    song_list_detail: '/getSongListDetail',
    song_info: '/getSongInfo',
    // 曲庫端點用領域語彙命名，與 provider 的 getAlbum* / getArtist* 一一對應，不沿用上游的 singer_* 路徑名。
    // 上游這三條路由雖然聲明瞭路徑引數，但 controller 只讀 ctx.query，所以一律走 query string。
    album_info: '/getAlbumInfo',
    artist_albums: '/getSingerAlbum',
    artist_songs: '/getSingerHotsong',
    // 3.3.1 的關鍵字搜尋：有會話就帶會話搜。匿名搜歌常被上游以 2001 拒絕（#473），帶會話的不受這個限額影響。
    // 拒絕回 502 `search.rejected`；舊後端沒有這條路由，照例 404 → `unsupported`。
    search: '/search',
};

// The requests a sign-in waits for. They get the sign-in's time limit.
const LOGIN_REQUESTS: ReadonlySet<QqOperation> = new Set(['login_qr_key', 'login_qr_create', 'login_qr_check']);
// The requests for a song's address and a collection's tracks. They get the limit below; no other
// backend request has one. The requests sent to musicu directly (`requestQqMusicu`) have a limit of
// their own, `QQ_MUSICU_REQUEST_LIMIT_MS`.
const ONLINE_REQUESTS: ReadonlySet<QqOperation> = new Set([
    'music_play', 'song_list_detail', 'user_playlist_detail', 'user_liked_songs', 'album_info',
    'user_cloud', 'recommend_toplist', 'radio_tracks',
]);
// Their limit, above the backend's own slowest answer. A signed-in play link is at worst four steps in a
// row (qq-music-api, services/auth/qrLogin.js): GetVkey, a 5 s CDN probe, GetCdnDispatch and a second
// 5 s probe, each call to QQ limited to 25 s (services/auth/httpClient.js): 60 s in all.
export const QQ_ONLINE_REQUEST_LIMIT_MS = 70_000;

/**
 * 給一個請求加上 `limitMs` 的時限（宿主 failure/onlineRequestLimit.ts 的同一個做法）。`run` 拿到的 signal 交給 fetch：
 * 到點時請求被中止，以 network 的錯失敗。在時限內有了結果的，成功和失敗都原樣交出去。
 */
const withOnlineRequestLimit = <T>(run: (signal: AbortSignal) => Promise<T>, limitMs: number): Promise<T> => {
    const controller = new AbortController();
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(qqError('network', `The request was not answered in ${limitMs / 1000} s`, { timedOut: true }));
            controller.abort();
        }, limitMs);
        new Promise<T>(settle => settle(run(controller.signal))).then(resolve, reject).finally(() => clearTimeout(timer));
    });
};

/** The request ran into its limit (withOnlineRequestLimit): the next quality would wait as long, on the same network. */
export const isQqTimeout = (error: unknown): boolean => (
    isQqError(error, 'network') && (error.cause as { timedOut?: unknown } | undefined)?.timedOut === true
);

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// qq-music-api translates the native QR states into the Netease codes; 803 is the only one carrying a session.
const QR_CONFIRMED_CODE = 803;

const getWebApiBase = (): string => (qqEnv().web?.apiBase ?? '').trim().replace(/\/$/, '');

/** What the main entry answers to `status`: the embedded backend, started the first time it is asked. */
export interface QqBackendStatus {
    status: 'starting' | 'running' | 'error' | 'unavailable' | 'stopped' | (string & {});
    port: number | null;
    error: string | null;
    updatedAt?: number;
    /** The encrypted sign-in store could not be read at this start, and no sign-in of this run replaced it. */
    sessionStoreUnreadable?: boolean;
}

/** The main entry's backend status; null where it cannot be asked. */
export const readQqBackendStatus = async (): Promise<QqBackendStatus | null> => {
    try {
        return await qqEnv().call<QqBackendStatus | null>('status');
    } catch (error) {
        console.warn('[QQ] status:failed', error);
        return null;
    }
};

// What a request fails with where the desktop app's embedded backend has no port: the sentence
// starts with it, and goes on with the status the main process gives (`describeEmbeddedStatus`).
// The sign-in dialog tells this failure apart by it (qqLoginFailure.ts).
export const QQ_API_NOT_RUNNING = 'Embedded QQMusicApi is not running';

// What a request fails with where the web build has no backend address configured.
export const QQ_API_BASE_MISSING = 'VITE_QQ_API_BASE is not configured';

let electronApiBase: string | null = null;

export const resetQqTransportRuntimeCache = (): void => {
    electronApiBase = null;
    storeReadable = false;
    lastStoreUnreadable = false;
    sessionCheck = null;
};

/** The embedded backend moved (restarted on another port): the next request asks the main entry again. */
export const forgetQqBackendPort = (): void => {
    electronApiBase = null;
};

// 內嵌後端沒在監聽時，把主程序報的狀態與故障原因帶進錯誤：時間線裡直接能看到它為什麼沒起來。
const describeEmbeddedStatus = (status: QqBackendStatus | null): string => (
    status ? ` (status ${status.status}${status.error ? `: ${status.error}` : ''})` : ''
);

// 主程序這次啟動沒能讀出加密的登入儲存庫（main/qqAuthSessionRepository.cjs：這次沒有系統加密），這次執行裡也還沒有
// 新登入替掉它：內嵌後端裡沒有一個會話是這次執行之前的。網頁版沒有這個儲存庫；狀態問不到時也當作讀出來了，和以前一樣。
// 讀得出（或被替掉）以後整次執行都不會再變回去，所以只記下「讀得出」；讀不出時每次現問，這次執行裡的新登入一到，下一個
// 請求就照常帶上它（頁面重新載入以後也是）。lastStoreUnreadable 是最近一次問到的答案，給要同步判斷的地方用（hasUsableQqSession）。
let storeReadable = false;
let lastStoreUnreadable = false;
const isQqSessionStoreUnreadable = async (): Promise<boolean> => {
    if (storeReadable) return false;
    if (!isQqDesktop()) {
        storeReadable = true;
        return false;
    }
    const status = await readQqBackendStatus();
    if (!status) return false;
    const unreadable = Boolean(status.sessionStoreUnreadable);
    if (status.status === 'running' && !unreadable) storeReadable = true;
    lastStoreUnreadable = unreadable;
    return unreadable;
};

const resolveApiBase = async (): Promise<string> => {
    if (isQqDesktop()) {
        if (electronApiBase) return electronApiBase;
        // 第一次問的時候 main 入口才把後端拉起來（啟用與只用於匹配都一樣），等它監聽上再答。
        const status = await readQqBackendStatus();
        if (!status?.port) {
            throw qqError('unavailable', `${QQ_API_NOT_RUNNING}${describeEmbeddedStatus(status)}`);
        }
        electronApiBase = `http://127.0.0.1:${status.port}`;
        return electronApiBase;
    }

    const base = getWebApiBase();
    if (!base) {
        // 網頁版沒配後端地址：這裡用不了 QQ 音樂，再試也一樣（qqFailure.ts 說它是「沒有配置」）。
        throw qqError('unavailable', QQ_API_BASE_MISSING);
    }
    return base;
};

// The stored value is the backend's opaque `qqmusic_session=<token>` string, never a QQ credential.
const getWebSessionCookie = (): string => readQqStoredSession();

const SESSION_COOKIE_NAME = 'qqmusic_session';
const SESSION_HEADER_NAME = 'X-QQ-Session';

// 後端兩個入口的語義不同，不能互換：header 收的是裸 token，`?cookie=` 收的是整串 cookie。
const tokenFromCookieString = (cookie: string): string => {
    for (const entry of cookie.split(';')) {
        const separator = entry.indexOf('=');
        if (separator <= 0) continue;
        if (entry.slice(0, separator).trim() === SESSION_COOKIE_NAME) return entry.slice(separator + 1).trim();
    }
    return '';
};

// 同源部署（`/api/qq`、`/qq`）改走 header：sealed token 是密文本身，query 是它唯一會被 CDN 與
// edge access log 完整記下來的地方 —— 那是 sealed 相對不透明 token 唯一真正新增的洩漏面。
// 外部 URL 與 Electron 維持 `?cookie=`：跨源發自定義頭會觸發 preflight，而後端是
// `Access-Control-Allow-Origin: *`，按規範不允許搭配 credentials。
const isSameOriginBase = (base: string): boolean => base.startsWith('/');

export const hasQqSession = (): boolean => Boolean(getWebSessionCookie());

/**
 * 存著的 session 是不是停用的那個：主程序這次啟動沒讀出加密的登入儲存庫、這次執行裡也還沒有新登入（isQqSessionStoreUnreadable），
 * 存著的就只能是之前一次執行的，後端不可能認得，帶上它每個要登入的請求（連播放）都回 401。所以這次不帶它（requestQq），按遊客播放；
 * 它照舊存著，等能讀出儲存庫的那次啟動，讀賬號時報「查不到」而不是「沒登入」（qqProvider 的 getLoginStatus）。這次執行裡掃碼登入過，
 * 儲存庫裡讀不出的那份就被替掉了：之後存著的 session 照常帶，到期了也照常清掉。
 */
export const isQqSessionParked = async (): Promise<boolean> => hasQqSession() && await isQqSessionStoreUnreadable();

/**
 * 有 session，而且這次請求會帶上它：只有登入才有的欄目、推薦、收藏狀態、試聽按它分開走，停用的 session（isQqSessionParked）照遊客走。
 * 要同步回答，用的是最近一次問到的儲存庫狀態；還沒問過時當作能帶。讀賬號、退出登入、續期仍看 hasQqSession。
 */
export const hasUsableQqSession = (): boolean => hasQqSession() && !lastStoreUnreadable;

export const clearQqSession = (): void => {
    qqEnv().pageStore('qq').set('cookie', null);
};

// 後端的退避時長（qq-music-api 在 429 的響應體裡給 retryAfterMs，同時帶 Retry-After 頭，單位是秒）。
// 只收非負安全整數，讀不出就不給，呼叫方按普通失敗處理。
const readRetryAfterMs = (body: unknown, response: Response): number | undefined => {
    const fromBody = body && typeof body === 'object' ? (body as { retryAfterMs?: unknown }).retryAfterMs : undefined;
    if (typeof fromBody === 'number' && Number.isSafeInteger(fromBody) && fromBody >= 0) return fromBody;
    const raw = response.headers?.get?.('Retry-After')?.trim();
    if (!raw || !/^\d+$/.test(raw)) return undefined;
    const seconds = Number(raw);
    return Number.isSafeInteger(seconds * 1000) ? seconds * 1000 : undefined;
};

const readJsonBody = async (response: Response): Promise<any> => {
    try {
        return await response.json();
    } catch {
        return undefined;
    }
};

// 後端失敗正文的原文：多數路由寫在 `message`，播放等路由的 500 只給 `{ error }`（observability.js），兩處都認。
// 3.2.0 起的新路由另帶固定的 `errorKey`（如 `playlist.already-applied`）與可選的上游數字碼，`message` 只是通用英文，
// 所以把這兩樣一起寫進原文，診斷裡才看得出是哪一類失敗。
export const readBackendMessage = (failure: any): string => {
    let text = '';
    for (const candidate of [failure?.message, failure?.error]) {
        if (typeof candidate === 'string' && candidate.trim()) {
            text = candidate.trim();
            break;
        }
    }
    const errorKey = typeof failure?.errorKey === 'string' ? failure.errorKey.trim() : '';
    const upstreamCode = Number.isSafeInteger(failure?.upstreamCode) ? ` upstream ${failure.upstreamCode}` : '';
    if (!errorKey) return text;
    return `${errorKey}${upstreamCode}${text ? `: ${text}` : ''}`;
};

// qq-music-api 的 QqProtocolError 模板（dist/src/services/auth/qrLogin.js 的 callMusicu）：musicu 已經應答（HTTP 2xx），
// 只是帶了非零的全域性碼或 req_0 碼，後端的 handleControllerError 一律把它包成 500 `{ error }`。
const QQ_PROTOCOL_REFUSAL = /\bfailed \(HTTP 2\d\d, global=(-?\d+), code=(-?\d+|unknown)\)/;

// 從 500 正文裡認出「上游有應答、只是業務拒絕」，返回上游碼：req_0 的碼優先，缺失時退回全域性碼，
// 兩者都沒有（應答裡沒有 req_0）記作 'missing'。認不出就返回 undefined，按普通 5xx 處理。
export const readUpstreamRefusalCode = (backendText: string): number | string | undefined => {
    const match = QQ_PROTOCOL_REFUSAL.exec(backendText);
    if (!match) return undefined;
    const [, globalCode, requestCode] = match;
    if (requestCode !== 'unknown' && Number(requestCode) !== 0) return Number(requestCode);
    if (Number(globalCode) !== 0) return Number(globalCode);
    return 'missing';
};

// 曲庫三條路由被上游拒收時仍然回 HTTP 200，狀態碼藏在響應體裡，而且層級還不一樣：
// `/getAlbumInfo` 直接是 `response.code`（引數型別錯時是 1101 `para error!`），
// 兩條歌手路由的 `response.code` 恆為 0，真正的狀態在 `response.singer.code`（400 / 104400）。
// 不看這兩層就會把「被拒收」當成「這個專輯沒有曲目」，UI 只剩一片空白，線上很難定位。
// 登入與播放路由用的是另一套碼值（如 `login_status` 回 200），故不納入此檢查。
const CATALOG_STATUS_NODES: Partial<Record<QqOperation, string[][]>> = {
    album_info: [['response']],
    // 歌單詳情的上游是匿名 CGI：歌單不存在、不公開或引數不被接受時它照樣回 HTTP 200，
    // 差別只在這個 `code` 上。不登記的話拒絕會一路變成空歌單，UI 只剩「暫無內容」。
    song_list_detail: [['response']],
    artist_songs: [['response'], ['response', 'singer']],
    artist_albums: [['response'], ['response', 'singer']],
};

const readNode = (body: any, path: string[]): any => (
    path.reduce((node, key) => (node === null || node === undefined ? node : node[key]), body)
);

const assertUpstreamAccepted = (operation: QqOperation, body: any): void => {
    for (const path of CATALOG_STATUS_NODES[operation] ?? []) {
        const node = readNode(body, path);
        const code = Number(node?.code);
        if (!Number.isFinite(code) || code === 0) continue;

        const subcode = Number(node?.subcode);
        const message = typeof node?.message === 'string' ? node.message.trim() : '';
        throw qqError('invalid-response', `QQMusicApi ${operation} was rejected upstream at ${path.join('.')} (code ${code}`
            + `${Number.isFinite(subcode) && subcode !== code ? `, subcode ${subcode}` : ''})`
            + `${message ? `: ${message}` : ''}`,
        node,
        );
    }
};

const persistConfirmedSession = (operation: QqOperation, body: any): void => {
    if (operation !== 'login_qr_check' || Number(body?.code) !== QR_CONFIRMED_CODE) return;
    const cookie = body?.cookie;
    if (typeof cookie === 'string' && cookie) qqEnv().pageStore('qq').set('cookie', cookie);
};

/** 網頁版配置的遠端 API 地址（自檢與診斷報告用）；桌面版走內嵌後端，返回 null。 */
export const getQqRemoteApiBase = (): string | null => (isQqDesktop() ? null : getWebApiBase() || null);

export const getQqTransportAvailability = () => {
    if (isQqDesktop()) return { configured: true } as const;
    return getWebApiBase()
        ? { configured: true } as const
        : { configured: false, reason: 'not-configured' as const };
};

const endpointFor = (operation: QqOperation, params: QqParams): { path: string; query: QqParams } => {
    const query = { ...params };
    const takeRequiredPathParam = (name: string): string => {
        const value = query[name];
        delete query[name];
        const pathValue = value === undefined ? '' : String(value).trim();
        if (!pathValue) {
            throw qqError('invalid-response', `QQMusicApi ${operation} requires ${name}`,
            );
        }
        return encodeURIComponent(pathValue);
    };

    if (operation === 'music_play') {
        return { path: `${ENDPOINTS[operation]}/${takeRequiredPathParam('songmid')}`, query };
    }
    if (operation === 'song_list_detail') {
        return { path: `${ENDPOINTS[operation]}/${takeRequiredPathParam('disstid')}`, query };
    }
    if (operation === 'song_info') {
        const songmid = takeRequiredPathParam('songmid');
        const songid = query.songid;
        delete query.songid;
        return {
            path: `${ENDPOINTS[operation]}/${songmid}${songid === undefined ? '' : `/${encodeURIComponent(String(songid))}`}`,
            query,
        };
    }
    return { path: ENDPOINTS[operation], query };
};

// The session a request carried is dropped; one that was stored since stays.
const dropSessionSent = (sent: string): void => {
    if (getWebSessionCookie() === sent) clearQqSession();
};

// 一個不是 login_status 的請求帶著 session 回了 401：問一次 login_status。後端不再認出這個使用者、存著的又還是吃了 401 的
// 那個 session，就清掉它，之後的請求按遊客走（免費的歌照常能播）；還認得就留著，問不到也留著。同一時間只問一次。
let sessionCheck: Promise<void> | null = null;
const checkSessionAfterRefusal = (sent: string): void => {
    if (sessionCheck || getWebSessionCookie() !== sent) return;
    sessionCheck = requestQq<any>('login_status').then(
        body => !body?.data?.profile,
        error => isQqError(error, 'auth-required'),
    ).then(ended => {
        console.info(`[QQ] A request was refused with 401; login_status ${ended ? 'no longer names the account, the session goes' : 'did not say the sign-in ended, the session stays'}`);
        if (ended) dropSessionSent(sent);
    }).finally(() => {
        sessionCheck = null;
    });
};

// Routes one provider request through the embedded Electron server or the configured Web base URL.
// It carries the session as the page keeps it when the request is made, before the first wait.
// 寫入路由（POST_OPERATIONS）的引數放在 JSON 正文 `payload` 裡；會話照舊走 header 或 `?cookie=`，後端兩條路由都認。
export const requestQq = async <T = unknown>(
    operation: QqOperation,
    params: QqParams = {},
    payload?: Record<string, unknown>,
): Promise<T> => {
    const isPost = POST_OPERATIONS.has(operation);
    if (isPost !== (payload !== undefined)) {
        throw qqError('invalid-response', `QQMusicApi ${operation} ${isPost ? 'requires' : 'does not take'} a request body`,
        );
    }
    const stored = getWebSessionCookie();
    const base = await resolveApiBase();
    // The session parked for this run is not sent (isQqSessionParked). The status is read once the backend has a port.
    const cookie = stored && await isQqSessionStoreUnreadable() ? '' : stored;

    const endpoint = endpointFor(operation, params);
    const query = new URLSearchParams();
    Object.entries(endpoint.query).forEach(([key, value]) => {
        if (value !== undefined) query.set(key, String(value));
    });
    const headers: Record<string, string> = {};
    if (cookie) {
        if (isSameOriginBase(base)) {
            const token = tokenFromCookieString(cookie);
            // 同源請求不允許把未知格式的 session 放回 URL；清掉無效值，交給後端按未登入處理。
            if (token) headers[SESSION_HEADER_NAME] = token;
            else dropSessionSent(cookie);
        } else {
            query.set('cookie', cookie);
        }
    }
    query.set('timestamp', String(Date.now()));

    // Same-origin serverless calls must retain deployment-protection cookies; external qq-music-api instances
    // answer with `Access-Control-Allow-Origin: *`, so those requests still omit browser credentials.
    const credentials: RequestCredentials = isSameOriginBase(base) ? 'same-origin' : 'omit';
    const init: RequestInit = isPost
        ? { method: 'POST', credentials, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
        : { credentials, headers };
    // The answer and its body, read together: the time limit covers both.
    const send = async (signal?: AbortSignal) => {
        const answer = await fetch(`${base}${endpoint.path}?${query}`, { ...init, ...(signal ? { signal } : {}) });
        return { response: answer, body: await readJsonBody(answer) };
    };
    const { response, body } = await (LOGIN_REQUESTS.has(operation) ? withLoginRequestLimit(send)
        : ONLINE_REQUESTS.has(operation) ? withOnlineRequestLimit(send, QQ_ONLINE_REQUEST_LIMIT_MS) : send());
    if (!response.ok) {
        // A missing, expired, rejected, or non-persisted backend session is surfaced uniformly as 401.
        // The session does not go at once: any route answers 401 when QQ refuses that one call (upstream 1000 / 104401 /
        // 104400), which does not by itself say the sign-in ran out. login_status is asked once and decides
        // (checkSessionAfterRefusal); at an account read login_status itself decides (accountRead, signInRanOut).
        if (response.status === 401) {
            if (operation !== 'login_status' && cookie) checkSessionAfterRefusal(cookie);
            throw qqError('auth-required', 'QQMusicApi login required', body, response.status);
        }
        // 舊後端缺路由會回 404；舊版 Serverless 則迴帶固定文案的 501。其他 501 仍是配置錯誤。
        const missingServerlessRoute = response.status === 501 && typeof body?.message === 'string' && (
            body.message.endsWith(' is not implemented by the serverless runtime.')
            || body.message.endsWith(' is not implemented by the serverless runtime. See /login/channels for what this deployment serves.')
        );
        if (response.status === 404 || missingServerlessRoute) {
            throw qqError('unsupported', `QQMusicApi has no ${operation} route`,
                body,
                response.status,
            );
        }
        // The status is in the sentence, the backend's answer in the cause (qqFailure.ts reads both), and the wait a
        // 429 asks for on the error.
        throw qqError('network', `QQMusicApi request failed: ${response.status}`, body, response.status, readRetryAfterMs(body, response));
    }

    if (body === undefined) {
        throw qqError('invalid-response', `QQMusicApi returned an unreadable ${operation} body`);
    }
    assertUpstreamAccepted(operation, body);
    persistConfirmedSession(operation, body);
    return body as T;
};

/** One request inside a musicu call: a module and its method this source makes (qqMusicuCalls.ts), and the parameters. */
export type QqMusicuRequest = QqMusicuCall & { param: Record<string, unknown> };

/** What musicu answered for one request of the call: its own code, and its data. */
export interface QqMusicuAnswer {
    code: number | undefined;
    data: unknown;
}

// QQ 自己的 musicu 入口。QQ 歌詞與匿名搜歌也發到這裡（qqLyricProvider.ts）。
export const QQ_MUSICU_URL = 'https://u.y.qq.com/cgi-bin/musicu.fcg';

// 和上游 qq-music-api 的 getSongInfo 發的 comm 相同。
const QQ_MUSICU_COMM = { ct: 24, cv: 0 };

// 時限：實測一次 0.3–3.1 s；比 folium.omni 閘門每次的 30 s 短，到點是我們自己的 network（OnlineRequestTimeout），請求被中止。
export const QQ_MUSICU_REQUEST_LIMIT_MS = 20_000;

// 網頁中轉（api-ts/lyric-proxy.ts、worker/lyric-proxy.ts）自己的回答帶 X-Folia-Relay（refused：不在放行表裡；failed：
// 沒連上、超時、回答太大），它的狀態說的不是 QQ。還沒更新的舊中轉不帶這個頭，自己連不上時回 500 / 502，照舊當中轉的。
const RELAY_OUTCOME_HEADER = 'X-Folia-Relay';
const isLyricProxyOwnFailureStatus = (status: number): boolean => status === 500 || status === 502;

// 一個子請求的碼：有數就是那個數，缺失、空值或讀不成數就是 undefined（不能讓 null 被讀成 0）。
const readMusicuCode = (value: unknown): number | undefined => {
    if (typeof value !== 'number' && typeof value !== 'string') return undefined;
    if (typeof value === 'string' && !value.trim()) return undefined;
    const code = Number(value);
    return Number.isFinite(code) ? code : undefined;
};

const readRetryAfterHeader = (raw: string | null | undefined): number | undefined => {
    const value = raw?.trim();
    if (!value || !/^\d+$/.test(value)) return undefined;
    const seconds = Number(value);
    return Number.isSafeInteger(seconds * 1000) ? seconds * 1000 : undefined;
};

/**
 * 把一份 musicu 正文（`comm` 加各子請求）發出去：桌面版交給 main 入口（`musicu`），網頁版經歌詞代理。子請求只能是
 * qqMusicuCalls.ts 登記過的（QqMusicuRequest），網頁中轉的放行表按那份登記寫。答 QQ 的狀態與正文（只有 2xx 讀正文）；
 * 連不上、到點沒有回答時拋 network 的錯。`direct`：狀態是 QQ 自己的（不是網頁中轉的）。`relay`：網頁中轉自己答的
 * （refused / failed，見 RELAY_OUTCOME_HEADER），這時 `text` 是它說的原因。
 */
export const sendQqMusicuPayload = async (
    comm: Readonly<Record<string, unknown>>,
    requests: Readonly<Record<string, QqMusicuRequest>>,
    limitMs: number,
): Promise<{ status: number; text: string; retryAfter?: string | null; direct: boolean; relay?: string | null }> => {
    const payload = { comm, ...requests };
    const env = qqEnv();
    if (!env.web) {
        let reply: QqMusicuReply;
        try {
            reply = await env.call<QqMusicuReply>('musicu', payload, limitMs);
        } catch (error) {
            throw qqError('network', `QQ musicu unreachable: ${errorMessage(error)}`, error);
        }
        if ('unreachable' in reply) throw qqError('network', `QQ musicu unreachable: ${reply.message}`);
        return { ...reply, direct: true };
    }
    const url = env.web.relayUrl(QQ_MUSICU_URL);
    const init: RequestInit = {
        method: 'POST',
        // 網頁版要帶上同源的 cookie：用於同源的站點存取控制。
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    };
    try {
        return await withOnlineRequestLimit(async (signal) => {
            const response = await fetch(url, { ...init, signal });
            const relay = response.headers.get(RELAY_OUTCOME_HEADER);
            return {
                status: response.status,
                text: response.ok || relay ? await response.text() : '',
                retryAfter: response.headers?.get?.('Retry-After') ?? null,
                direct: false,
                relay,
            };
        }, limitMs);
    } catch (error) {
        // 到點沒有回答：那本身就是 network 的錯，原樣交出去。
        if (isQqError(error)) throw error;
        throw qqError('network', `QQ musicu unreachable: ${errorMessage(error)}`, error);
    }
};

/** What the main entry answers to `musicu`: QQ's status and body (the body only of a 2xx), or that it was not reached. */
export type QqMusicuReply =
    | { status: number; text: string; retryAfter?: string | null }
    | { unreachable: true; message: string };

/**
 * 直接向 QQ 的 musicu 發一次匿名請求（不經 qq-music-api 後端）：`requests` 的每個 key 是一個子請求，一次交給 musicu。
 * 桌面版交給 main 入口發（`musicu`：只發這一個地址，不帶會話），網頁版經前端同源的 `/api/lyric-proxy`；
 * 不看內嵌後端的埠和 VITE_QQ_API_BASE，兩者都沒有時也能發。不帶會話：這裡只讀公開資料，也不隨登入狀態變。
 * 返回每個 key 的 { code, data }；整次被拒（全域性 code ≠ 0）、讀不出、連不上時拋 qqError。
 */
export const requestQqMusicu = async (
    requests: Readonly<Record<string, QqMusicuRequest>>,
): Promise<Record<string, QqMusicuAnswer>> => {
    const answer = await sendQqMusicuPayload(QQ_MUSICU_COMM, requests, QQ_MUSICU_REQUEST_LIMIT_MS);
    const { status, text, direct, relay } = answer;
    if (relay || status < 200 || status > 299) {
        // 直連時狀態就是 QQ 的；經網頁中轉時，中轉自己的回答（X-Folia-Relay，舊中轉的 500 / 502）不帶狀態，其餘是
        // QQ 的狀態由中轉轉來（沒有中轉的靜態站點回的 404 / 405 也在這裡：是 network，不是 unsupported）。
        // Retry-After 由中轉轉來；讀不到時 429 也照樣算限流（看 httpStatus）。
        const ownAnswer = !direct && (Boolean(relay) || isLyricProxyOwnFailureStatus(status));
        const httpStatus = ownAnswer ? undefined : status;
        const said = relay ? ` (relay ${relay}: ${text.slice(0, 200)})` : '';
        throw qqError('network', `QQ musicu request failed: ${status}${said}`, undefined, httpStatus, readRetryAfterHeader(answer.retryAfter));
    }

    let body: any;
    try {
        body = JSON.parse(text);
    } catch (error) {
        // 例如只託管靜態檔案的站點把 POST 回成 index.html。
        throw qqError('invalid-response', 'QQ musicu returned an unreadable body', error);
    }
    if (!body || typeof body !== 'object') {
        throw qqError('invalid-response', 'QQ musicu returned an unreadable body', body);
    }
    const code = readMusicuCode(body.code);
    if (code !== 0) {
        // 實測一次超過 30 個子請求時整次 500000，各子請求也都是 500000、沒有 data。
        throw qqError('invalid-response', `QQ musicu refused the request (code ${code ?? 'missing'})`, { code });
    }

    const answers: Record<string, QqMusicuAnswer> = {};
    for (const key of Object.keys(requests)) {
        const node = body[key];
        answers[key] = { code: readMusicuCode(node?.code), data: node?.data };
    }
    return answers;
};
