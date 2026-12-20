import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/library/localLibrary.geometry.ts
// localLibrary.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 本地 Grid3D 頂欄：居中的是頂部檢視膠囊的第二層（「全部」、分隔線、分類），右側是匯入維護操作。
 * 分類裡當前的「資料夾」帶文字、較寬，其餘兩個（專輯、藝術家）只有圖示。歌單不在本地組裡（在首頁的 Folia 組）。
 */
export const LOCAL_GRID_CONTROLS_GEOMETRY = {
    capsule: { left: 0.14, top: 0.18, width: 0.42, height: 0.32 },
    map: { left: 0.15, top: 0.2, width: 0.1, height: 0.28 },
    tabs: { left: 0.275, top: 0.18, width: 0.285, height: 0.32 },
    folders: { left: 0.28, top: 0.2, width: 0.12, height: 0.28 },
    imports: { left: 0.6, top: 0.18, width: 0.15, height: 0.32 },
    refresh: { left: 0.77, top: 0.18, width: 0.09, height: 0.32 },
} satisfies Record<string, PonderRelativeRect>;

/** GridView 線上集合資訊面板底部的通用與來源專屬動作。 */
export const ONLINE_COLLECTION_ACTIONS_GEOMETRY = {
    playAll: { left: 0.08, right: 0.08, top: 0.08, height: 0.13 },
    addQueue: { left: 0.08, right: 0.08, top: 0.25, height: 0.13 },
    addPlaylist: { left: 0.08, right: 0.08, top: 0.42, height: 0.13 },
    providerAction: { left: 0.08, right: 0.08, top: 0.59, height: 0.13 },
    destructiveAction: { left: 0.08, right: 0.08, top: 0.76, height: 0.13 },
} satisfies Record<string, PonderRelativeRect>;

/** 本地 GridMap 頁面與標題展開的批次選擇/目錄樹面板。 */
export const LOCAL_GRID_MAP_GEOMETRY = {
    back: { left: 0.03, top: 0.04, width: 0.06, square: true },
    title: { left: 0.34, top: 0.04, width: 0.32, height: 0.10 },
    cards: { left: 0.08, right: 0.08, top: 0.18, bottom: 0.08 },
    panel: { left: 0.03, top: 0.11, width: 0.21, bottom: 0.07 },
    tree: { left: 0.043, top: 0.25, width: 0.185, height: 0.44 },
    row: { left: 0.052, top: 0.34, width: 0.166, height: 0.065 },
    checkbox: { left: 0.069, top: 0.352, width: 0.019, square: true },
    expand: { left: 0.051, top: 0.352, width: 0.015, square: true },
    rootActions: { left: 0.196, top: 0.352, width: 0.022, height: 0.026 },
    actions: { left: 0.043, top: 0.87, width: 0.185, height: 0.05 },
} satisfies Record<string, PonderRelativeRect>;
