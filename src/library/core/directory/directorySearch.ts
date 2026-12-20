import type { LibraryDirectoryItem } from './directory.contract';

// src/library/core/directory/directorySearch.ts
// 目錄的基礎篩選語義（原 GridMap 的 gridMapSearch），與具體 UI 無關：GridMap 與以後的 TUI 目錄用同一套。

export type DirectorySearchableItem = Pick<LibraryDirectoryItem, 'name' | 'path' | 'description' | 'summary'>;

/** 按空白拆詞，每個詞都要出現在名稱、路徑、描述或摘要裡（不區分大小寫）；空 query 全部通過。 */
export const matchesDirectorySearch = (
    item: DirectorySearchableItem,
    query: string,
): boolean => {
    const terms = query
        .trim()
        .toLocaleLowerCase()
        .split(/\s+/)
        .filter(Boolean);
    if (terms.length === 0) return true;

    const searchableText = [item.name, item.path, item.description, item.summary]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
    return terms.every(term => searchableText.includes(term));
};
