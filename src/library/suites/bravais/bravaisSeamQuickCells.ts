import { Loader2, RefreshCw, type LucideIcon } from 'lucide-react';

// src/library/suites/bravais/bravaisSeamQuickCells.ts
// 資訊條的動作格（2026-11-13 使用者選的方案 C「按優先順序自動補位」）：一排同樣大小的圖示格，固定格（收藏、列表、首頁的工具）
// 排在前面，剩下的格子按優先順序從「⋯」選單裡補，放不下的才留在「⋯」。刪除、摺疊這類不給優先順序的項永遠在「⋯」裡。
// 這裡只做純計算：格子數按寬度量（useBravaisSeamQuickSlots），哪幾項提出來、「⋯」還要不要畫由 planQuickCells 定。

/** 能提到格子裡的選單項：給了 priority（越小越先）的才提，沒給的只在「⋯」裡。 */
export type BravaisQuickCandidate = { id: string; priority?: number };

export type BravaisQuickPlan<T> = {
    /** 提到格子裡的項，按優先順序排。 */
    promoted: T[];
    /** 留在「⋯」裡的項，保持原來的順序。 */
    rest: T[];
    /** 還要不要畫「⋯」。 */
    more: boolean;
};

/** 按優先順序挑出最多 `count` 項提到格子裡，其餘（保持原順序）留在「⋯」。 */
export const pickQuickCells = <T extends BravaisQuickCandidate>(items: readonly T[], count: number): { promoted: T[]; rest: T[] } => {
    const promoted = items
        .map((item, index) => ({ item, index }))
        .filter(entry => entry.item.priority !== undefined)
        .sort((a, b) => (a.item.priority ?? 0) - (b.item.priority ?? 0) || a.index - b.index)
        .slice(0, Math.max(0, count))
        .map(entry => entry.item);
    const taken = new Set(promoted.map(item => item.id));
    return { promoted, rest: items.filter(item => !taken.has(item.id)) };
};

/**
 * 按格子數分配：`slots` 是這一排一共放得下幾格，`fixed` 是固定格佔掉的格數，`extraMenu` 是「⋯」裡另有不能提出來的東西
 * （摺疊資訊條、app 級入口）。「⋯」本身佔一格；提出來以後「⋯」裡什麼都不剩、也沒有別的東西時，那一格讓給選單項。
 * `slots` 為 null（還沒量到）時全部提出來，量到後再收。
 */
export const planQuickCells = <T extends BravaisQuickCandidate>(
    items: readonly T[],
    slots: number | null,
    fixed: number,
    extraMenu: boolean,
): BravaisQuickPlan<T> => {
    const promotable = items.filter(item => item.priority !== undefined).length;
    if (slots === null) {
        const all = pickQuickCells(items, promotable);
        return { ...all, more: all.rest.length > 0 || extraMenu };
    }
    const free = Math.max(0, slots - fixed);
    // 全部放得下、「⋯」裡也不剩別的：不畫「⋯」。
    if (!extraMenu && promotable === items.length && promotable <= free) {
        return { ...pickQuickCells(items, promotable), more: false };
    }
    const { promoted, rest } = pickQuickCells(items, free - 1);
    return { promoted, rest, more: rest.length > 0 || extraMenu };
};

/** 一排放得下幾格：容器寬、格寬、格間距（都按畫素）。 */
export const quickSlotsForWidth = (width: number, cell: number, gap: number): number => (
    cell > 0 ? Math.max(0, Math.floor((width + gap) / (cell + gap) + 1e-6)) : 0
);

/**
 * 能提到格子裡的項和它們的先後（使用者在方案 C 的預覽裡看過的順序）。集合頁：加入歌單 > 收進速記簿 > 改名 > 設定封面 >
 * 重新匯入 / 重新拉取 > 實體資訊 > 匯出 > 整理歌曲資訊（收藏、列表是固定格，不在這裡）；首頁：目錄 > 匯入資料夾 > 重新整理 >
 * 匯入歌單檔案。不在表裡的（刪除、管理隱藏、過濾當前頁、回到播放頁）只在「⋯」裡。
 */
const QUICK_ORDER: Readonly<Record<string, number>> = {
    'add-to-playlist': 0,
    'collect-scratchpad': 1,
    // 平臺歌單 / 專輯頁的「存成 Folia 歌單」跟在速記簿後面；轉存來的歌單的「從原歌單更新」同一個位置（兩者不會同時出現）。
    'save-to-folia': 1.5,
    'refresh-from-origin': 1.5,
    rename: 2,
    'set-cover': 3,
    'resync-folder': 4,
    'resync-all-folders': 4,
    reload: 4,
    'edit-entity': 5,
    'export-playlist': 6,
    'organize-song-info': 7,
    directory: 0,
    'home-import-folder': 1,
    'home-refresh-folders': 2,
    'refresh-navidrome': 2,
    'refresh-explore': 2,
    'home-import-playlist': 3,
    'home-folia-new-playlist': 1,
    'home-folia-reorder-playlists': 2,
    'home-folia-import-playlist': 3,
    'home-folia-open-scratchpad': 4,
};

/** 一項在動作格里的優先順序（不在表裡的返回 undefined：只在「⋯」裡）。 */
export const quickPriority = (id: string): number | undefined => QUICK_ORDER[id];

/** 海報（歌手 / 專輯）上動作格的樣式：海報自己的方塊按鈕，方成一格（BravaisSeamCollectionMenu 的 cellClassName）。 */
export const BRAVAIS_POSTER_QUICK_CELL = 'bravais-poster-button is-icon';

/**
 * 一格進行中時畫哪個圖示：重新整理的箭頭本身就是轉圈的樣子，照舊轉它；別的圖示（匯入資料夾、匯入歌單檔案……）轉起來不像在
 * 忙（使用者實測：資料夾在轉），換成轉圈的載入圖示。
 */
export const quickBusyIcon = <T,>(icon: T): T | LucideIcon => ((icon as unknown) === RefreshCw ? icon : Loader2);
