import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/player/latticePage.geometry.ts
// latticePage.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/** 無限牆上的海報，座標系是 wall。焦點那張同時是 `poster` 錨點，不另外寫一份。 */
export const LATTICE_POSTERS: readonly PonderRelativeRect[] = [
    { left: 0.04, top: 0.08, width: 0.20, height: 0.24 },
    { left: 0.26, top: 0.04, width: 0.17, height: 0.29 },
    { left: 0.45, top: 0.10, width: 0.24, height: 0.22 },
    { left: 0.72, top: 0.04, width: 0.20, height: 0.27 },
    { left: 0.02, top: 0.38, width: 0.17, height: 0.25 },
    { left: 0.22, top: 0.37, width: 0.25, height: 0.28 },
    { left: 0.50, top: 0.36, width: 0.18, height: 0.23 },
    { left: 0.71, top: 0.34, width: 0.25, height: 0.30 },
    { left: 0.07, top: 0.68, width: 0.22, height: 0.25 },
    { left: 0.32, top: 0.70, width: 0.17, height: 0.22 },
    { left: 0.52, top: 0.64, width: 0.24, height: 0.27 },
    { left: 0.79, top: 0.70, width: 0.17, height: 0.21 },
];

/** 教程裡被聚焦、被展開的那張海報的序號。 */
export const LATTICE_FOCUSED_POSTER = 5;

/**
 * 「拖動平移相機」那一步把牆挪走多少，單位是 wall 自身的比例。
 *
 * 平移之後的聚焦層必須沿用同一個位移：兩層牆只在焦點描邊上有差別時，交叉淡入看不出破綻；
 * 位移不一致的話，淡入淡出那半秒螢幕上就是兩面錯開的牆。
 */
export const LATTICE_PAN = { x: -0.068, y: 0.036 };

const latticePannedPoster = (poster: PonderRelativeRect): PonderRelativeRect => ({
    ...poster,
    left: (poster.left ?? 0) + LATTICE_PAN.x,
    top: (poster.top ?? 0) + LATTICE_PAN.y,
});

export const LATTICE_GEOMETRY = {
    /** 相對 page。 */
    wall: { left: 0.06, right: 0.06, top: 0.07, bottom: 0.10 },
    /** 相對 wall。 */
    poster: LATTICE_POSTERS[LATTICE_FOCUSED_POSTER],
    /** 相對 wall：相機平移之後那張焦點海報落在哪。 */
    pannedPoster: latticePannedPoster(LATTICE_POSTERS[LATTICE_FOCUSED_POSTER]),
    back: { left: 0.03, top: 0.04, width: 0.06, square: true },
    tools: { right: 0.04, bottom: 0.05, width: 0.07, square: true },
    expanded: { left: 0.20, right: 0.20, top: 0.13, bottom: 0.14 },
    /** 相對 expanded：展開海報底部那條播放控制。 */
    chrome: { left: 0.06, right: 0.06, bottom: 0.06, height: 0.26 },
    /** 開在定位按鈕和工具按鈕這一列的上方；兩行：佇列命令、燈光。 */
    toolsPanel: { right: 0.04, bottom: 0.39, width: 0.38, height: 0.22 },
    /** 有歌時控制條在底部，命令視窗從那裡原地往上長，輸入行在底。 */
    command: { left: 0.18, right: 0.18, bottom: 0.06, height: 0.66 },
} satisfies Record<string, PonderRelativeRect>;
