import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/player/playerBar.geometry.ts
// playerBar.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 底部控制條，座標系是 bar 本身。
 *
 * 這條在真實介面裡會隨懸停展開/收起、還會被縮放，量當下的 DOM 得到的經常是一根收起來的
 * 進度條，甚至什麼都量不到。所以教程裡畫的是一條完整尺寸的合成膠囊，幾何固定在這裡。
 */
export const PLAYER_BAR_GEOMETRY = {
    play: { left: 0.035, top: 0.24, width: 0.065, square: true },
    title: { left: 0.14, top: 0.13, width: 0.58, height: 0.30 },
    progress: { left: 0.14, top: 0.56, width: 0.58, height: 0.28 },
    slots: { left: 0.856, top: 0.30, right: 0.04, height: 0.40 },
    primarySlot: { left: 0.856, top: 0.30, width: 0.046, square: true },
    secondarySlot: { left: 0.914, top: 0.30, width: 0.046, square: true },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 膠囊上方那一排快捷操作，座標系是這一排自己。
 *
 * 六個操作等分在左邊，最右那顆是開啟命令視窗，前面隔一條細線 —— 和真實那排的順序一樣。
 * 教程要讓游標點的正是這一顆，所以它單獨記一條。
 */
export const CAPSULE_QUICK_ACTIONS_GEOMETRY = {
    actions: { left: 0.04, top: 0.14, width: 0.76, height: 0.72 },
    /** 開啟命令視窗那顆前面的細分隔線。 */
    divider: { left: 0.825, top: 0.25, width: 0.004, height: 0.5 },
    paletteButton: { left: 0.855, top: 0.14, width: 0.105, height: 0.72 },
} satisfies Record<string, PonderRelativeRect>;
