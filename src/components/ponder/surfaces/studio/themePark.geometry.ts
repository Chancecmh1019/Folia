import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/studio/themePark.geometry.ts
// Theme Park 那張合成介面的尺寸，themePark.surface.tsx 畫它。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * Theme Park，座標系是整個視窗。和歌詞樣式視窗同一個外殼：標題欄、左邊即時預覽、右邊設定欄。
 */
export const THEME_PARK_GEOMETRY = {
    header: { left: 0.02, right: 0.02, top: 0.012, height: 0.07 },
    /** 以下四塊相對 header：標題後面緊跟著編輯目標那一對和一行提示，右端是重置和儲存。 */
    targetToggle: { left: 0.134, top: 0.2, width: 0.132, height: 0.6 },
    hint: { left: 0.277, top: 0.42, width: 0.14, height: 0.16 },
    reset: { right: 0.084, top: 0.2, width: 0.044, height: 0.6 },
    save: { right: 0, top: 0.2, width: 0.076, height: 0.6 },
    preview: { left: 0.02, right: 0.357, top: 0.085, bottom: 0.03 },
    /** 以下三塊相對 preview：左上角是主題的名字和描述，右上角暫停，底下一行是小卡片、進度條和按鈕。 */
    previewName: { left: 0.025, top: 0.03, width: 0.2, height: 0.06 },
    pause: { right: 0.016, top: 0.022, width: 0.042, square: true },
    previewFooter: { left: 0.025, right: 0.025, bottom: 0.03, height: 0.075 },
    panel: { left: 0.672, right: 0.01, top: 0.085, bottom: 0.02 },
    /** 以下相對 panel。標籤是一行文字：配色、資訊、內容、AI。 */
    tabs: { left: 0.03, right: 0.02, top: 0.012, height: 0.05 },
    tabColors: { left: 0.03, top: 0.012, width: 0.07, height: 0.05 },
    tabDetails: { left: 0.15, top: 0.012, width: 0.07, height: 0.05 },
    tabContent: { left: 0.27, top: 0.012, width: 0.07, height: 0.05 },
    tabAi: { left: 0.39, top: 0.012, width: 0.05, height: 0.05 },
    /** 「配色」頁：亮暗那一對，四種顏色的 2×2 格，下面一張卡是取色器。 */
    modeToggle: { left: 0.03, right: 0.02, top: 0.092, height: 0.045 },
    colorWells: { left: 0.03, right: 0.02, top: 0.155, height: 0.16 },
    picker: { left: 0.03, right: 0.02, top: 0.332, height: 0.535 },
    /** 取色器那張卡里的四塊，仍然相對 panel：色域、色相條、HEX、推薦色。 */
    pickerArea: { left: 0.06, right: 0.05, top: 0.395, height: 0.27 },
    hue: { left: 0.06, right: 0.05, top: 0.682, height: 0.014 },
    hex: { left: 0.06, right: 0.05, top: 0.716, height: 0.046 },
    recommended: { left: 0.06, right: 0.05, top: 0.782, height: 0.07 },
} satisfies Record<string, PonderRelativeRect>;
