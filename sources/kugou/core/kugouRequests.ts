// sources/kugou/core/kugouRequests.ts
// 不經 KuGouMusicApi 的兩個請求怎麼拼：匿名搜尋（酷狗安卓客戶端的簽名搜尋）和舊的手機版播放資訊介面。core 的兩條
// transport 和 main 入口都用它：桌面版由 main 入口拼好地址自己去問（api.net.fetch，沒有跨域，也不開一個任意地址的中轉），
// 網頁版經歌詞代理去問。純函式，md5 由呼叫方給（main 用 node:crypto，網頁版用 blueimp-md5）。

const ANONYMOUS_SEARCH_SALT = 'LnT6xpN3khm36zse0QzvmgTZ3waWdRSA';
const ANONYMOUS_SEARCH_URL = 'http://complexsearch.kugou.com/v2/search/song';
const LEGACY_PLAY_INFO_URL = 'https://m.kugou.com/app/i/getSongInfo.php';

/** A request to make: the address and the headers it goes with. */
export interface KugouPlainRequest {
    url: string;
    headers: Record<string, string>;
}

/** What main answers for one of these requests: KuGou's status and body text, or that it could not be asked. */
export type KugouPlainAnswer = { status: number; bodyText: string } | { unreachable: true; message: string };

// A keyword's length at most (UTF-16 units), as a search box's: the web relay's table (shared/lyricProxyHosts.mjs) refuses
// a longer one. An over-long keyword (a long title joined for a lyric search) is cut, not refused.
export const KUGOU_SEARCH_MAX_KEYWORD_LENGTH = 200;

// `keyword` cut to the length above, never between the two halves of a surrogate pair (the page's md5 cannot encode a
// lone half).
const cutKeyword = (keyword: string): string => {
    if (keyword.length <= KUGOU_SEARCH_MAX_KEYWORD_LENGTH) return keyword;
    const last = keyword.charCodeAt(KUGOU_SEARCH_MAX_KEYWORD_LENGTH - 1);
    const splitsPair = last >= 0xD800 && last <= 0xDBFF;
    return keyword.slice(0, KUGOU_SEARCH_MAX_KEYWORD_LENGTH - (splitsPair ? 1 : 0));
};

/** Reproduces KuGou's anonymous Android search signature used before account-backed provider search. */
export const buildKugouAnonymousSearch = (
    keyword: string,
    page: number,
    pagesize: number,
    md5: (text: string) => string,
    now: number = Date.now(),
): KugouPlainRequest => {
    const clientTimeSec = Math.floor(now / 1000);
    const mid = md5(String(now));
    const params: Record<string, string | number> = {
        sorttype: '0',
        keyword: cutKeyword(keyword),
        pagesize,
        page,
        userid: '0',
        appid: '3116',
        token: '',
        clienttime: clientTimeSec,
        iscorrection: '1',
        uuid: '-',
        mid,
        dfid: '-',
        clientver: '11070',
        platform: 'AndroidFilter',
    };
    const signatureSource = Object.keys(params)
        .sort()
        .map(key => `${key}=${params[key]}`)
        .join('');
    params.signature = md5(`${ANONYMOUS_SEARCH_SALT}${signatureSource}${ANONYMOUS_SEARCH_SALT}`);

    const targetUrl = new URL(ANONYMOUS_SEARCH_URL);
    Object.entries(params).forEach(([key, value]) => { targetUrl.searchParams.set(key, String(value)); });
    return {
        url: targetUrl.toString(),
        headers: {
            'User-Agent': 'Android14-1070-11070-201-0-SearchSong-wifi',
            'KG-Rec': '1',
            'KG-RC': '1',
            'KG-CLIENTTIMEMS': String(now),
            mid,
            'x-router': 'complexsearch.kugou.com',
        },
    };
};

/**
 * Legacy mobile play-info fallback used when the current /song/url endpoint refuses a hash. It calls KuGou's old
 * public mobile endpoint and works without KuGouMusicApi.
 */
export const buildKugouLegacyPlayInfo = (hash: string): KugouPlainRequest => {
    const targetUrl = new URL(LEGACY_PLAY_INFO_URL);
    targetUrl.searchParams.set('cmd', 'playInfo');
    targetUrl.searchParams.set('hash', hash);
    return {
        url: targetUrl.toString(),
        headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
        },
    };
};

/** A track hash as main takes it for the legacy endpoint: letters and digits only (main builds no other address). */
export const isKugouHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-zA-Z]{1,64}$/.test(value);
