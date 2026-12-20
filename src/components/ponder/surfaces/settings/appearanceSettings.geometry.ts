import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/settings/appearanceSettings.geometry.ts
// appearanceSettings.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 設定 · 主頁與歌單裡「主頁」那一組，座標系是那塊面板。
 *
 * 一張卡三行：頂部膠囊入口（右端五個帶勾的小塊）、歌單卡片樣式（右端兩張小圖，圖下面是名字，
 * 選中的那張描著邊）、記住主頁卡片位置（開關）。教程講的是中間那一行的兩張小圖。
 */
export const GRID3D_CARD_STYLE_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.14, height: 0.09 },
    card: { left: 0.03, right: 0.03, top: 0.13, bottom: 0.03 },
    tabsRow: { left: 0.06, right: 0.06, top: 0.15, height: 0.19 },
    styleRow: { left: 0.06, right: 0.06, top: 0.36, height: 0.40 },
    optionImage: { right: 0.22, top: 0.39, width: 0.145, height: 0.34 },
    optionCard: { right: 0.06, top: 0.39, width: 0.145, height: 0.34 },
    rememberRow: { left: 0.06, right: 0.06, top: 0.78, height: 0.17 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 設定 · 主頁與歌單裡「網格卡片」那一組，座標系是那塊面板。
 *
 * 標題那一行的右端是「恢復預設衰減」；卡頂上一條預覽（一排卡片，離中間越遠越小越淡），
 * 下面是全畫幅封面、卡片最小尺寸、卡片最小透明度三行。
 * 「正方形卡片」那一行只在「全畫幅封面」開啟之後才存在，所以它在骨架裡也要等一層
 * 結果層才出現 —— 一進場就擺著的話，字幕說「開了才有」就和畫面對不上。
 */
export const GRID_VIEW_CARD_GEOMETRY = {
    heading: { left: 0.04, top: 0.015, width: 0.14, height: 0.06 },
    reset: { right: 0.04, top: 0.02, width: 0.19, height: 0.05 },
    card: { left: 0.03, right: 0.03, top: 0.09, bottom: 0.02 },
    preview: { left: 0.05, right: 0.05, top: 0.115, height: 0.26 },
    fullBleed: { left: 0.06, right: 0.06, top: 0.40, height: 0.12 },
    square: { left: 0.10, right: 0.06, top: 0.54, height: 0.12 },
    minScale: { left: 0.06, right: 0.06, top: 0.68, height: 0.13 },
    minOpacity: { left: 0.06, right: 0.06, top: 0.83, height: 0.13 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 設定 · 播放頁裡「檢視」那一組，座標系是那塊面板。
 *
 * 第一行是「播放後進入的檢視」（兩張小圖）；下面邊緣暗角、海報聚焦疊色兩行開關。
 * 疊色是層層巢狀的：開了疊色才有縮排的「強制使用自定義顏色」和「疊色強度」，開了自定義顏色才有取色器。
 * 骨架照這個巢狀分兩層結果層畫，讀者才看得出為什麼自己那屏上沒有取色器。
 */
export const LATTICE_STYLE_GEOMETRY = {
    heading: { left: 0.04, top: 0.015, width: 0.14, height: 0.055 },
    card: { left: 0.03, right: 0.03, top: 0.085, bottom: 0.02 },
    entryView: { left: 0.06, right: 0.06, top: 0.10, height: 0.19 },
    vignette: { left: 0.06, right: 0.06, top: 0.31, height: 0.095 },
    tint: { left: 0.06, right: 0.06, top: 0.425, height: 0.095 },
    customColor: { left: 0.10, right: 0.06, top: 0.54, height: 0.095 },
    picker: { left: 0.10, right: 0.06, top: 0.655, height: 0.17 },
    intensity: { left: 0.10, right: 0.06, top: 0.855, height: 0.095 },
} satisfies Record<string, PonderRelativeRect>;
