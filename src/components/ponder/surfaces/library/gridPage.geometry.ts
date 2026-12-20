import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/library/gridPage.geometry.ts
// gridPage.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/** Grid3D 軌道上的五張卡，座標系是 page。中間那張同時是 `focusedCard` 錨點。 */
export const GRID_CARDS: readonly PonderRelativeRect[] = [
    { left: 0.0785, top: 0.3725, width: 0.155, height: 0.30 },
    { left: 0.2455, top: 0.3725, width: 0.155, height: 0.30 },
    { left: 0.4125, top: 0.355, width: 0.175, height: 0.335 },
    { left: 0.5995, top: 0.3725, width: 0.155, height: 0.30 },
    { left: 0.7665, top: 0.3725, width: 0.155, height: 0.30 },
];

export const GRID_FOCUSED_CARD = 2;

const gridTabs = { left: 0.344, top: 0.069, width: 0.322, height: 0.062 };

export const GRID_GEOMETRY = {
    help: { left: 0.04, top: 0.05, width: 0.22, height: 0.10 },
    tabs: gridTabs,
    /** 切換後亮起來的那一格，跟著 tabs 走，不另寫一組座標。 */
    activeTab: {
        left: gridTabs.left + gridTabs.width * 0.26,
        top: gridTabs.top + gridTabs.height * 0.13,
        width: gridTabs.width * 0.21,
        height: gridTabs.height * 0.74,
    },
    search: { left: 0.748, top: 0.072, width: 0.212, height: 0.056 },
    map: { left: 0.42, top: 0.195, width: 0.16, height: 0.054 },
    sourceActions: { left: 0.79, top: 0.195, width: 0.17, height: 0.054 },
    shelf: { left: 0, right: 0, top: 0.357, height: 0.331 },
    focusedCard: GRID_CARDS[GRID_FOCUSED_CARD],
    focusedCopy: { left: 0.29, top: 0.715, width: 0.42, height: 0.105 },
    /** 有歌時控制條在底部，命令視窗從那裡原地往上長，輸入行在底。 */
    command: { left: 0.18, right: 0.18, bottom: 0.06, height: 0.58 },
} satisfies Record<string, PonderRelativeRect>;

/** 換源之後軌道上擺的那批卡。 */
export const TAB_SWITCH_CARDS: readonly PonderRelativeRect[] = [
    { left: 0.175, top: 0.375, width: 0.145, height: 0.29 },
    { left: 0.345, top: 0.375, width: 0.145, height: 0.29 },
    { left: 0.515, top: 0.375, width: 0.145, height: 0.29 },
    { left: 0.685, top: 0.375, width: 0.145, height: 0.29 },
];
