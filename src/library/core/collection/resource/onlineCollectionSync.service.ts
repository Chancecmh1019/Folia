import { appendUniqueByKey } from '../collectionPaging';

// src/library/core/collection/resource/onlineCollectionSync.service.ts
// Background paging for large online collections (GridView fills the rest after the first page).
// (Moved from components/folia-grid: the paging loop is collection IO, not grid presentation.)
//
// 進度按上游的原始 offset 推進，而不是按去重後的條數：上游歌單裡可能有重複條目，
// 拿去重後的長度去比 total 永遠到不了終點，只能白跑請求直到撞上安全上限。
// 單頁失敗先按退避重試，還失敗才把中斷點交回呼叫方，由介面決定怎麼展示和續傳。
// 什麼時候停：上游這一頁說沒有了，或者讀到了上游自己答出的總數（upstreamTotal，首頁回答裡帶的）。傳進來的
// total 多半是集合描述裡記的曲目數，可能早已過期（曲目頁不帶總數的平臺，歌單記著 150 首、實際 200 首時，按它
// 停就只剩第一頁），不拿它提前結束；它只用來兜底：讀過了它，翻來的一頁又沒有新條目，說明上游在原地打轉，這時才停。

export type CollectionSyncPage<T> = {
    items: T[];
    total?: number;
    hasMore: boolean;
    nextOffset: number;
};

export type CollectionSyncResult<T> =
    /**
     * `whole`: the last page read said the list ends there. A sync also completes when pages stop
     * advancing or bring nothing new; the list may then go on past what was read.
     */
    | { status: 'complete'; items: T[]; offset: number; whole: boolean }
    | { status: 'failed'; items: T[]; offset: number; error: unknown }
    | { status: 'cancelled'; items: T[]; offset: number };

export type CollectionSyncOptions<T> = {
    initialItems: T[];
    /** Raw upstream offset to continue from; duplicates make it differ from `initialItems.length`. */
    startOffset: number;
    /** The collection's count as recorded (the descriptor's or detail's), possibly stale: only bounds a read going in circles. */
    total?: number;
    /** The count the provider's own answer gave (the first page's total): reading up to it ends the read. */
    upstreamTotal?: number;
    fetchPage: (offset: number) => Promise<CollectionSyncPage<T>>;
    getKey: (item: T) => string;
    /** Checked after every await; a newer sync or an unmount makes the old one stop quietly. */
    isCancelled: () => boolean;
    onPage: (items: T[], offset: number, hasMore: boolean) => void;
    wait?: (ms: number) => Promise<void>;
    retryDelaysMs?: readonly number[];
    shouldRetry?: (error: unknown) => boolean;
};

/** 開啟時先取的那一頁；夠首屏鋪滿，又不至於讓大歌單的首次請求太慢。 */
export const ONLINE_COLLECTION_FIRST_PAGE_SIZE = 150;
/** 後臺補頁每次取的條數。 */
export const ONLINE_COLLECTION_BACKGROUND_PAGE_SIZE = 1000;

export const COLLECTION_SYNC_PAGE_INTERVAL_MS = 100;
export const COLLECTION_SYNC_RETRY_DELAYS_MS = [500, 1500, 4000] as const;
// 最後的兜底：上游一直說還有、每頁又都有新條目時，翻到這麼多頁為止。
const MAX_PAGES = 1000;

const defaultWait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

class SyncCancelled extends Error {}

// Fetches one page, retrying with backoff; throws the last error once retries run out.
const fetchPageWithRetry = async <T>(
    offset: number,
    options: CollectionSyncOptions<T>,
    wait: (ms: number) => Promise<void>,
): Promise<CollectionSyncPage<T>> => {
    const retryDelays = options.retryDelaysMs ?? COLLECTION_SYNC_RETRY_DELAYS_MS;
    for (let attempt = 0; ; attempt++) {
        try {
            return await options.fetchPage(offset);
        } catch (error) {
            if (options.isCancelled()) throw new SyncCancelled();
            if (attempt >= retryDelays.length || options.shouldRetry?.(error) === false) throw error;
            console.warn(`Collection sync page at offset ${offset} failed, retrying (${attempt + 1}/${retryDelays.length})`, error);
            await wait(retryDelays[attempt]);
            if (options.isCancelled()) throw new SyncCancelled();
        }
    }
};

// Pages through the rest of a collection until the provider says it ends, the upstream offset reaches
// the provider's own total, or the pages run dry or go in circles.
export const syncRemainingCollectionPages = async <T>(
    options: CollectionSyncOptions<T>,
): Promise<CollectionSyncResult<T>> => {
    const wait = options.wait ?? defaultWait;
    const { total } = options;
    const upstreamTotal = typeof options.upstreamTotal === 'number' && Number.isFinite(options.upstreamTotal) && options.upstreamTotal > 0
        ? options.upstreamTotal
        : undefined;
    let items = options.initialItems;
    let offset = options.startOffset;
    let whole = false;

    // 補頁只在上一頁說了「還有」時才開始（首頁、快取裡記著 hasMore、續傳）；之後每頁說沒有了就停（見迴圈末尾）。
    // 這裡只按上游答出的總數先停（恰好整頁時不再多發一次越界請求）；集合描述裡記的 total 不算：offset 已經到了
    // 舊的總數，上游卻還說有，就再讀一頁。
    for (let pageIndex = 0; pageIndex < MAX_PAGES; pageIndex++) {
        if (upstreamTotal !== undefined && offset >= upstreamTotal) break;
        await wait(COLLECTION_SYNC_PAGE_INTERVAL_MS);
        if (options.isCancelled()) return { status: 'cancelled', items, offset };

        let page: CollectionSyncPage<T>;
        try {
            page = await fetchPageWithRetry(offset, options, wait);
        } catch (error) {
            if (error instanceof SyncCancelled || options.isCancelled()) {
                return { status: 'cancelled', items, offset };
            }
            return { status: 'failed', items, offset, error };
        }
        if (options.isCancelled()) return { status: 'cancelled', items, offset };
        whole = !page.hasMore;
        if (page.items.length === 0) break;

        const previousLength = items.length;
        const previousOffset = offset;
        items = appendUniqueByKey(items, page.items, options.getKey);
        offset = Math.max(offset, page.nextOffset);
        options.onPage(items, offset, page.hasMore);

        if (!page.hasMore || offset <= previousOffset) break;
        // 一整頁都是舊條目，通常說明上游忽略了 offset，繼續翻只會原地打轉。總數之內的一頁可能恰好全是重複的
        // 條目，照讀；沒有總數或已經讀過總數時就停。
        if ((total === undefined || offset >= total) && items.length === previousLength) break;
    }

    return { status: 'complete', items, offset, whole };
};
