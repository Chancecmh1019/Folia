import type { FoliumSourceCollection, FoliumSourcePage, FoliumSourceSong } from '@folia/folium';
import { isQqError, qqError } from './qqEnv';
import { searchQQSongs } from './qqLyricProvider';
import { normalizeQqCollection, normalizeQqSong } from './qqNormalize';
import { getQqRemoteApiBase, hasUsableQqSession, requestQq } from './qqTransport';

// sources/qq/core/qqSearch.ts
//
// QQ 的線上搜歌。匿名搜歌常被上游以 2001 拒絕，而且一旦被標記，低頻請求也會週期性被拒（#473）；
// 2026-10-16 掃碼對照實測：同一時段帶會話的搜尋一次都沒有被拒，只換裝置指紋、不帶憑據則和匿名一樣。
// 所以有會話時走後端 `/search`（帶會話搜），沒有會話、或後端這條路用不了時退回匿名直連。
// 2026-10-17 對照（#695）：匿名直連當時每次都是 2001，原因是請求裡的 search_type 0 已被上游棄用，
// 改成 7 後匿名也能搜到；會話路徑不受影響，路由照舊。
// 歌詞匹配（lyrics@1.crossSource）由宿主經 search@1 搜，也走這裡：有會話帶會話，沒有時匿名。

/** 後端 `/search` 一頁最多 20 條；匿名路徑也用同一頁長，兩條路徑之間切換時頁碼才對得上。 */
const QQ_SEARCH_MAX_PAGE_SIZE = 20;
/** 上游精簡版搜尋最多收 60 個字，後端超長回 400。 */
const QQ_SEARCH_MAX_KEYWORD_LENGTH = 60;

// 會話搜尋空、匿名有結果時，後續頁仍會走會話；記住這次回退的關鍵詞，避免第 2 頁又回到空清單。
// 首頁會話重新有結果時再忘掉它；上限只防長期執行累積。
const ANONYMOUS_FALLBACK_KEYWORD_LIMIT = 100;
const anonymousSearchFallbackKeywords = new Set<string>();

const rememberAnonymousSearchFallback = (keyword: string): void => {
    anonymousSearchFallbackKeywords.delete(keyword);
    anonymousSearchFallbackKeywords.add(keyword);
    while (anonymousSearchFallbackKeywords.size > ANONYMOUS_FALLBACK_KEYWORD_LIMIT) {
        const oldest = anonymousSearchFallbackKeywords.values().next().value;
        if (oldest === undefined) break;
        anonymousSearchFallbackKeywords.delete(oldest);
    }
};

const forgetAnonymousSearchFallback = (keyword: string): void => {
    anonymousSearchFallbackKeywords.delete(keyword);
};

/** 測試與重置執行時快取用：忘掉所有回退過匿名的關鍵詞。 */
export const resetQqSearchFallbackMemory = (): void => {
    anonymousSearchFallbackKeywords.clear();
};

const SEARCH_REJECTED_KEY = 'search.rejected';

const isSearchRejected = (error: unknown): boolean => (
    isQqError(error)
    && (error.cause as { errorKey?: unknown } | undefined)?.errorKey === SEARCH_REJECTED_KEY
);

const readUpstreamCode = (error: unknown): number | undefined => {
    const match = /code (-?\d+)/.exec(error instanceof Error ? error.message : String(error));
    return match ? Number(match[1]) : undefined;
};

const searchWithBackend = async (keyword: string, page: number, pageSize: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const body = await requestQq<{ items?: unknown; more?: unknown; total?: unknown }>('search', {
        keyword, type: 'song', page, limit: pageSize,
    });
    if (!Array.isArray(body?.items)) {
        throw qqError('invalid-response', 'QQMusicApi search returned no items', body);
    }
    // 後端原樣交出上游條目，帶著專輯與歌手的 mid，直接正規化。
    const items = body.items.map(normalizeQqSong);
    const total = Number(body.total);
    return {
        items,
        ...(Number.isSafeInteger(total) && total >= 0 ? { total } : {}),
        hasMore: body.more === true,
        nextOffset: page * pageSize,
    };
};

const searchAnonymously = async (keyword: string, page: number, pageSize: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    let results;
    try {
        results = await searchQQSongs(keyword, page, pageSize);
    } catch (error) {
        // 被拒不能當成「搜不到」：丟擲去，搜尋頁才顯示錯誤與重試。上游的碼和丟擲的錯留在 cause 上。
        const upstreamCode = readUpstreamCode(error);
        throw qqError(
            'network',
            `QQ anonymous search failed: ${error instanceof Error ? error.message : String(error)}`,
            { error, ...(upstreamCode === undefined ? {} : { upstreamCode }) },
        );
    }
    const items = results;
    return { items, hasMore: items.length === pageSize, nextOffset: page * pageSize };
};

/**
 * 按 offset 翻頁搜歌。有會話先走後端；後端被上游拒絕（`search.rejected`）就直接報錯，
 * 其他失敗（舊後端 404、會話失效 401、後端沒起來）退回匿名直連。
 * 第一頁回退過匿名的關鍵詞，後續頁也直接走匿名。
 */
export const searchQqSongs = async (query: string, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const keyword = query.trim().slice(0, QQ_SEARCH_MAX_KEYWORD_LENGTH);
    if (!keyword) return { items: [], hasMore: false, nextOffset: offset };

    const pageSize = Math.max(1, Math.min(limit, QQ_SEARCH_MAX_PAGE_SIZE));
    const page = Math.floor(Math.max(0, offset) / pageSize) + 1;

    const hasSession = hasUsableQqSession();
    // A configured Web gateway exposes the guest catalog without a login.
    // Do not retry a refusal, throttle or valid empty result through another route.
    if (!hasSession && getQqRemoteApiBase()) return searchWithBackend(keyword, page, pageSize);
    if (hasSession) {
        // 首頁已確認會拿到空清單時，後續頁直接走匿名，別讓列表又斷在 20 條。
        if (offset > 0 && anonymousSearchFallbackKeywords.has(keyword)) {
            return searchAnonymously(keyword, page, pageSize);
        }
        let sessionPage: FoliumSourcePage<FoliumSourceSong>;
        try {
            sessionPage = await searchWithBackend(keyword, page, pageSize);
        } catch (error) {
            if (isSearchRejected(error)) throw error;
            console.warn('[QQProvider] session search unavailable, falling back to anonymous search', error);
            rememberAnonymousSearchFallback(keyword);
            return searchAnonymously(keyword, page, pageSize);
        }
        // 會話路徑固定送 search_type 0；上游對部分賬號會回 200 + 空清單（匿名路徑的 7 正常）。
        // 只有第一頁又空又沒有下一頁時才重試匿名，別把上游的拒絕顯示成「沒有結果」。
        if (sessionPage.items.length > 0 || sessionPage.hasMore) {
            if (offset === 0) forgetAnonymousSearchFallback(keyword);
            return sessionPage;
        }
        if (offset > 0) return sessionPage;
        console.warn('[QQProvider] session search returned no items, retrying anonymously');
        rememberAnonymousSearchFallback(keyword);
        // 匿名也失敗時照樣丟擲，不交會話的空頁：那一頁可能只是上游對這個賬號回的空清單，說不準是真沒有。
        // 空頁在宿主那邊是「確實沒有」（docs/folium/sources.md 第 3 節）。
        return searchAnonymously(keyword, page, pageSize);
    }
    return searchAnonymously(keyword, page, pageSize);
};

// 後端 `/search` 搜專輯（type album）與歌單（type playlist）的條目，換成 normalizeQqCollection 認的欄位名。
// 2026-10-31 不帶會話實測兩種都有結果：專輯給 albummid / name / pic / publish_date，歌手只有一個名字（singer）；
// song_num 一律是 0，不當曲目數。歌單給 dissid / dissname / logo / songnum / listennum / nickname / uin，
// 條目自帶的數字 `type` 不是集合種類，不交下去；description 是「99首 某某 4.2億次播放」這樣拼出來的一句，不是簡介。
const searchedQqAlbum = (raw: any): FoliumSourceCollection => normalizeQqCollection({
    albummid: raw?.albummid,
    name: raw?.name,
    pic: raw?.pic,
    publishDate: raw?.publish_date,
    singerName: raw?.singer,
}, 'album');

const searchedQqPlaylist = (raw: any): FoliumSourceCollection => normalizeQqCollection({
    dissid: raw?.dissid,
    dissname: raw?.dissname,
    picUrl: raw?.logo,
    songnum: raw?.songnum,
    listennum: raw?.listennum,
    ...(raw?.nickname ? { creator: { nick: raw.nickname, uin: raw?.uin } } : {}),
}, 'playlist');

/** 按 offset 翻頁搜專輯或歌單，只走後端 `/search`：有會話帶會話，沒有時後端用匿名身份。 */
export const searchQqCollections = async (
    kind: 'album' | 'playlist',
    query: string,
    limit: number,
    offset: number,
): Promise<FoliumSourcePage<FoliumSourceCollection>> => {
    const keyword = query.trim().slice(0, QQ_SEARCH_MAX_KEYWORD_LENGTH);
    if (!keyword) return { items: [], hasMore: false, nextOffset: offset };

    const pageSize = Math.max(1, Math.min(limit, QQ_SEARCH_MAX_PAGE_SIZE));
    const page = Math.floor(Math.max(0, offset) / pageSize) + 1;
    const body = await requestQq<{ items?: unknown; more?: unknown; total?: unknown }>('search', {
        keyword, type: kind, page, limit: pageSize,
    });
    if (!Array.isArray(body?.items)) {
        throw qqError('invalid-response', `QQMusicApi ${kind} search returned no items`, body);
    }
    const items = body.items
        .map(kind === 'album' ? searchedQqAlbum : searchedQqPlaylist)
        .filter(collection => collection.id !== '');
    const total = Number(body.total);
    return {
        items,
        ...(Number.isSafeInteger(total) && total >= 0 ? { total } : {}),
        hasMore: body.more === true && body.items.length > 0,
        nextOffset: page * pageSize,
    };
};
