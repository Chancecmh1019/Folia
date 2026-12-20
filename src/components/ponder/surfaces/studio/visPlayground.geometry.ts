import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/studio/visPlayground.geometry.ts
// 歌詞樣式視窗那張合成介面的尺寸，visPlayground.surface.tsx 和 lyricStyle.surface.tsx 都畫它。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/** 樣式架：一排七張，兩排。 */
export const VIS_STYLE_SHELF_COLUMNS = 7;
export const VIS_STYLE_SHELF_COUNT = 14;

/** 樣式架上第 index 張圖的位置，座標系是樣式架。圖下面那條名字不算在內。 */
export const visStyleTileRect = (index: number): PonderRelativeRect => ({
    left: (index % VIS_STYLE_SHELF_COLUMNS) / VIS_STYLE_SHELF_COLUMNS + 0.004,
    top: 0.16 + Math.floor(index / VIS_STYLE_SHELF_COLUMNS) * 0.44,
    width: 1 / VIS_STYLE_SHELF_COLUMNS - 0.016,
    height: 0.27,
});

/** 右欄一頁裡第 index 行的位置，座標系是右欄。五頁共用這九個槽位，各自往裡填自己的行。 */
export const visPanelRowRect = (index: number): PonderRelativeRect => ({
    left: 0.03,
    right: 0.02,
    top: 0.11 + index * 0.094,
    height: 0.062,
});

/**
 * 歌詞樣式視窗，座標系是整個視窗。
 *
 * 左邊一列：上面是即時預覽，下面是一架樣式圖；右邊一條窄設定欄，欄頂一行文字標籤。
 * 預覽上那三塊熱區是這一屏最藏的東西：它們平時完全透明、沒有描邊也沒有底色，
 * 指標壓上去才顯形。所以骨架裡它們必須是三塊獨立的區域，而不是預覽裡一塊籠統的高亮。
 */
export const VIS_PLAYGROUND_GEOMETRY = {
    header: { left: 0.02, right: 0.02, top: 0.012, height: 0.07 },
    preview: { left: 0.02, right: 0.357, top: 0.085, height: 0.575 },
    /** 以下三塊相對 preview：頂上一條是背景，中間一大塊是歌詞動畫，底下一條是字幕。 */
    hotspotBackground: { left: 0.02, right: 0.02, top: 0.035, height: 0.20 },
    hotspotVisualizer: { left: 0.10, right: 0.10, top: 0.28, height: 0.48 },
    hotspotSubtitle: { left: 0.02, right: 0.02, bottom: 0.053, height: 0.18 },
    /** 相對 preview：右上角那顆暫停，點一下預覽停在當前這一幀，再點繼續。 */
    pause: { right: 0.016, top: 0.027, width: 0.042, square: true },
    /** 預覽下面那一架樣式圖：歌詞樣式在這裡選。 */
    shelf: { left: 0.02, right: 0.357, top: 0.685, bottom: 0.03 },
    panel: { left: 0.672, right: 0.01, top: 0.085, bottom: 0.02 },
    /** 以下相對 panel。標籤是一行文字：歌詞動畫、背景、通用、字幕、全域性；右端是隻退當前這一頁的「預設」。 */
    tabs: { left: 0.03, right: 0.02, top: 0.012, height: 0.05 },
    tabAnimation: { left: 0.03, top: 0.012, width: 0.16, height: 0.05 },
    tabBackground: { left: 0.225, top: 0.012, width: 0.09, height: 0.05 },
    tabCommon: { left: 0.35, top: 0.012, width: 0.09, height: 0.05 },
    tabSubtitle: { left: 0.475, top: 0.012, width: 0.09, height: 0.05 },
    tabGlobal: { left: 0.6, top: 0.012, width: 0.09, height: 0.05 },
    panelReset: { right: 0.02, top: 0.012, width: 0.09, height: 0.05 },
    rows: { left: 0.03, right: 0.02, top: 0.095, bottom: 0.03 },
    rowOne: visPanelRowRect(0),
    rowTwo: visPanelRowRect(1),
    rowThree: visPanelRowRect(2),
    rowFour: visPanelRowRect(3),
    rowFive: visPanelRowRect(4),
    rowSix: visPanelRowRect(5),
    rowSeven: visPanelRowRect(6),
    rowEight: visPanelRowRect(7),
    rowNine: visPanelRowRect(8),
    /** 「背景」頁上那一格背景圖：佔前三行的位置。 */
    backgroundPictures: { left: 0.03, right: 0.02, top: 0.11, height: 0.25 },
} satisfies Record<string, PonderRelativeRect>;
