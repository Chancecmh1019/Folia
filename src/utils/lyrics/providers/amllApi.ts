import type { AmllDbPlatform } from '../../../types';

// src/utils/lyrics/providers/amllApi.ts
// AMLL TTML DB 官方 API 客戶端：https://amll.dev/reference/http-api/overview
//
// 請求路徑：
// - 網頁版由瀏覽器直連（API 返回 CORS *）。不經 /api/lyric-proxy：經代理時所有使用者共用出口 IP，
//   容易撞上官方單 IP 平均 50 次/秒的限流。瀏覽器不允許改 UA，網頁版請求帶的是瀏覽器自己的 UA。
// - Electron 走主程序代理，帶上可識別的 UA（#515），方便上游區分官方建置和 fork。

const AMLL_API_BASE_URL = 'https://api.amll.dev';
const AMLL_API_TIMEOUT_MS = 5000;

const PLATFORM_QUERY_KEYS: Record<AmllDbPlatform, string> = {
    ncm: 'ncmMusicId',
    qq: 'qqMusicId',
};

// 官方 API 的歌曲條目。搜尋介面不返回 lyrics / format 欄位。
export interface AmllApiSongItem {
    id: number;
    filename: string;
    createdAt: number;
    musicNames: string[];
    artistNames: string[];
    albumNames: string[];
    ncmMusicIds: string[];
    qqMusicIds: string[];
    appleMusicIds: string[];
    spotifyIds: string[];
    isrcs: string[];
    authorIds: string[];
    authorUsernames: string[];
    lyrics?: string | null;
    format?: string | null;
}

export interface AmllApiSearchPage {
    items: AmllApiSongItem[];
    pagination: {
        page: number;
        pageSize: number;
        total: number;
        totalPages: number;
        hasMore: boolean;
    };
}

// 同一平臺傳多個 ID 時官方按交集匹配，所以一次只查一個 ID
export const buildAmllApiLyricsUrl = (platform: AmllDbPlatform, musicId: number | string): string => (
    `${AMLL_API_BASE_URL}/v1/lyrics/get?${new URLSearchParams({ [PLATFORM_QUERY_KEYS[platform]]: String(musicId) })}`
);

// q：按詞匹配曲名、歌手、專輯和歌詞正文，多個詞之間取交集，不分大小寫和順序。
// musicName / artistName：分別模糊包含曲名、歌手，引數之間取交集；不會匹配到歌詞正文。
export type AmllApiSearchParams = { q: string } | { musicName: string; artistName?: string };

export const buildAmllApiSearchUrl = (params: AmllApiSearchParams, pageSize: number): string => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value) {
            search.set(key, value);
        }
    }
    search.set('pageSize', String(pageSize));
    return `${AMLL_API_BASE_URL}/v1/lyrics/search?${search}`;
};

// 例：Folia/0.7.16-537fa57。單測等沒有建置常量的環境返回 null。
function getAmllApiUserAgent(): string | null {
    if (typeof __APP_VERSION__ === 'undefined') {
        return null;
    }
    const commit = typeof __BUILD_COMMIT__ === 'undefined' ? 'dev' : __BUILD_COMMIT__;
    return `Folia/${__APP_VERSION__}-${commit}`;
}

async function requestAmllApi(url: string): Promise<{ status: number; bodyText: string }> {
    const electronBridge = typeof window === 'undefined' ? undefined : window.electron;
    if (electronBridge?.fetchLyricProxy) {
        const userAgent = getAmllApiUserAgent();
        const response = await electronBridge.fetchLyricProxy(url, {
            method: 'GET',
            ...(userAgent ? { headers: { 'User-Agent': userAgent } } : {}),
        });
        return { status: response.status, bodyText: response.bodyText };
    }

    const response = await fetch(url, {
        credentials: 'omit',
        signal: AbortSignal.timeout(AMLL_API_TIMEOUT_MS),
    });
    return { status: response.status, bodyText: await response.text() };
}

// 返回 { status, data } 裡的 data。未收錄（404）、限流（429）和其他非 200 都返回 null，不重試；
// 網路錯誤、超時和響應體不是 JSON 時丟擲，由呼叫方記日誌。
export async function getAmllApiData<T>(url: string): Promise<T | null> {
    const { status, bodyText } = await requestAmllApi(url);
    if (status === 429) {
        console.warn('[AMLLDB] Rate limited by api.amll.dev');
    }
    if (status !== 200) {
        return null;
    }

    const body = JSON.parse(bodyText) as { status?: number; data?: T | null };
    return body.status === 200 && body.data ? body.data : null;
}
