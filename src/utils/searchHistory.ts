// src/utils/searchHistory.ts
// 搜尋歷史這份列表本身的規則（純函式，不碰儲存）：最近的在前、同一個詞只留一條、超上限從尾部淘汰。
// 讀寫和記在什麼時候由 useSearchNavigationStore 負責：每次 submitSearch 都記，所以首頁、命令面板、搜尋頁的搜尋都進來。

/** 最多留幾條；再記一條就把最舊的擠掉。 */
export const SEARCH_HISTORY_LIMIT = 12;
/** 比這長的詞照樣搜，但不記：多半是貼上進來的一段話，留在歷史裡只會把別的擠掉。 */
export const SEARCH_HISTORY_MAX_QUERY_LENGTH = 100;

/** 去掉首尾空白、把中間連著的空白併成一個：「周杰倫  晴天」和「周杰倫 晴天」是同一個詞。 */
export const normalizeSearchHistoryQuery = (query: string): string => query.trim().replace(/\s+/g, ' ');

/** 大小寫不同算同一個詞（搜尋本身也不區分），留下的是最後輸入的那一版。 */
const sameQuery = (a: string, b: string) => normalizeSearchHistoryQuery(a).toLowerCase() === normalizeSearchHistoryQuery(b).toLowerCase();

/** 記一條：提到最前，舊的同一個詞刪掉，超上限從尾部淘汰。空的、太長的不記，原樣返回。 */
export const withSearchHistoryQuery = (history: readonly string[], query: string): string[] => {
    const normalized = normalizeSearchHistoryQuery(query);
    if (!normalized || normalized.length > SEARCH_HISTORY_MAX_QUERY_LENGTH) {
        return [...history];
    }
    return [normalized, ...history.filter(item => !sameQuery(item, normalized))].slice(0, SEARCH_HISTORY_LIMIT);
};

/** 刪一條（同一個詞的任何大小寫寫法都算）。 */
export const withoutSearchHistoryQuery = (history: readonly string[], query: string): string[] => {
    const normalized = normalizeSearchHistoryQuery(query);
    return history.filter(item => !sameQuery(item, normalized));
};

/**
 * 把儲存裡讀出來的東西整理成一份能用的歷史：不是字串的、空的、太長的丟掉，重複的只留最前面那條，再按上限截斷。
 * 儲存可能被別的版本寫過，也可能被手改過，所以讀的時候和寫的時候守同一套規則。
 */
export const sanitizeSearchHistory = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    const history: string[] = [];
    for (const item of value) {
        if (typeof item !== 'string') continue;
        const normalized = normalizeSearchHistoryQuery(item);
        if (!normalized || normalized.length > SEARCH_HISTORY_MAX_QUERY_LENGTH) continue;
        if (history.some(existing => sameQuery(existing, normalized))) continue;
        history.push(normalized);
        if (history.length >= SEARCH_HISTORY_LIMIT) break;
    }
    return history;
};
