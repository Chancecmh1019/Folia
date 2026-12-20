import type { ProviderPage } from '../../types/onlineMusic';

// src/services/onlineMusic/alignedPages.ts
// 把一次 { limit, offset } 的讀取拆成固定大小、按大小對齊的小頁逐頁讀（omni 讀歌手全部歌曲時用）。

/**
 * 每一小頁的大小。集合資源先讀 { limit: 150, offset: 0 } 再按 { limit: 1000, offset: 150 } 往後補，兩者都是它的倍數，
 * 所以每一小頁的 offset 都落在它的整數倍上：按頁碼翻頁的平臺（page = floor(offset / limit) + 1）讀到的正是這一段，
 * 不會把第一頁重讀一遍；按 offset 翻頁、一次只肯回幾百條的平臺也不會因為請求太大而少給。
 */
export const ALIGNED_PAGE_SIZE = 50;

/**
 * 歌手「全部歌曲」最多讀多少首（與歌手頁專輯分頁的 offset 上限同一個數）：古典作曲家、「群星」這類歌手動輒幾萬首，
 * 一路補到底要幾百個序列請求、整份列表還要裝進記憶體。到這裡就當讀完了，總數也按它截。
 */
export const ARTIST_SONGS_CAP = 10000;

type ReadPage<T> = (limit: number, offset: number) => Promise<ProviderPage<T>>;

/**
 * 讀 [offset, offset + limit) 這一段：每次向 read 要 ALIGNED_PAGE_SIZE 條，讀夠這一段、平臺說沒有了、或者讀到空頁時停。
 * - 平臺說還有時游標按整頁前進（不照它少給的條數走）：按頁碼翻頁的平臺少給了一頁，照條數走會落回同一頁、把它重讀一遍；
 *   按整頁走不會重複，代價是單頁上限比頁大小還小的平臺會跳過每頁的零頭。平臺說沒有了時停在它給的最後一條之後。
 * - 回給呼叫方的 hasMore 取最後一頁的；total 取最後一頁給的，但比已經讀到的位置還小、平臺又說還有時不可信（有的平臺
 *   不給總數時拿本頁條數充數），這時不回 total。
 * - 不截斷最後一頁：limit 不是頁大小的倍數時可能多回不到一頁的條目，換來下一次讀取的 offset 仍然對齊。
 * - limit 不超過一頁時原樣讀一次，與不拆頁時一樣。
 */
export const readAlignedPages = async <T>(
    read: ReadPage<T>,
    page: { limit: number; offset: number },
    pageSize = ALIGNED_PAGE_SIZE,
): Promise<ProviderPage<T>> => {
    const start = Math.max(0, Math.floor(page.offset));
    const limit = Math.max(1, Math.floor(page.limit));
    if (limit <= pageSize) return read(limit, start);

    const end = start + limit;
    const items: T[] = [];
    let cursor = start;
    let hasMore = true;
    let total: number | undefined;
    while (hasMore && cursor < end) {
        const chunk = await read(pageSize, cursor);
        items.push(...chunk.items);
        if (chunk.total !== undefined) total = chunk.total;
        hasMore = chunk.hasMore;
        // 空頁：再讀也是原地打轉，停在這裡。
        if (chunk.items.length === 0) break;
        cursor = hasMore ? cursor + pageSize : cursor + chunk.items.length;
    }
    if (total !== undefined && hasMore && total <= cursor) total = undefined;
    return { items, ...(total !== undefined ? { total } : {}), hasMore, nextOffset: cursor };
};
