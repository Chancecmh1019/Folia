import type { LibraryDirectoryItem } from './directory.contract';

// src/library/core/directory/directoryItems.ts
// 首頁卡片 → 目錄條目，以及目錄條目上「路徑」那一格寫什麼。網格的 GridMap 與 TUI 的目錄列表共用這兩條規則，
// 兩套 UI 對同一個條目顯示同一段文字：
// - 資料夾卡的描述是它的名稱（路徑）——虛擬的「全部歌曲」也一樣；path 只給真實資料夾（契約：虛擬條目沒有路徑）。
// - 路徑的位置：真實資料夾是路徑，虛擬資料夾（「全部歌曲」）放它的名稱（P3.1 之前一直這樣顯示，P3.1 保留
//   isVirtual 後丟過一次，網格的 gridMapCardText 與這裡同一條規則）。

type HomeCardLike = {
    id: string | number;
    name: string;
    type?: string;
    coverUrl?: string;
    description?: string;
    summary?: string;
    trackCount?: number;
    trackIds?: string[];
    isVirtual?: boolean;
};

/** 首頁卡片在目錄裡的樣子（GridMap 的條目、TUI 的一行）。 */
export const homeCardToDirectoryItem = (card: HomeCardLike): LibraryDirectoryItem => {
    const isFolder = card.type === 'folder';
    return {
        id: card.id,
        name: card.name,
        coverUrl: card.coverUrl,
        description: isFolder ? card.name : card.description,
        summary: card.summary,
        trackCount: card.trackCount,
        type: card.type,
        path: isFolder && !card.isVirtual ? card.name : undefined,
        trackIds: card.trackIds,
        isVirtual: card.isVirtual,
    };
};

/** 資料夾條目佔「路徑」位置的文字：真實資料夾是路徑，虛擬資料夾是名稱；不是資料夾為空串。 */
export const resolveDirectoryFolderLabel = (
    item: Pick<LibraryDirectoryItem, 'type' | 'path' | 'name' | 'isVirtual'>,
): string => {
    if (item.type !== 'folder') return '';
    return item.path || (item.isVirtual ? item.name : '');
};
