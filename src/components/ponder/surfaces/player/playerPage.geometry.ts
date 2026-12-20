import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/player/playerPage.geometry.ts
// playerPage.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 播放頁，座標系是 page。
 *
 * 真實的播放頁是整屏：視覺化和歌詞鋪滿，控制條浮在底部中間，側邊手柄貼右緣且和控制條同高。
 * 這裡照這個關係擺，位置才講得出「在哪」。
 */
export const PLAYER_PAGE_GEOMETRY = {
    lyrics: { left: 0.10, right: 0.34, top: 0.16, bottom: 0.30 },
    // 收窄到 60%，和真實那條一樣：再寬就會壓到右緣手柄背後那條滑軌上。
    bar: { left: 0.20, right: 0.20, bottom: 0.06, height: 0.14 },
    /** 側邊手柄貼右緣，底邊和控制條對齊。 */
    toggle: { right: 0.03, bottom: 0.065, width: 0.058, square: true },
    /**
     * 手柄背後向左伸出的滑軌，長度是手柄的兩倍、高度和手柄相同。
     * 高度必須按寬度推（aspect），不能寫 height：手柄是 square，高度跟著頁面寬度走，
     * 寫死 height 就跟著頁面高度走，寬高比一變手柄就縮到滑軌右下角去了。
     */
    track: { right: 0.03, bottom: 0.065, width: 0.116, aspect: 0.5 },
    /** 手柄上方展開的控制面板。 */
    panel: { right: 0.03, bottom: 0.225, width: 0.25, height: 0.60 },
    /**
     * 命令視窗：播放頁上有歌時控制條在，視窗從控制條原地往上長 —— 下沿和控制條齊平，
     * 正好蓋住它（真實的控制條這時會讓出來）。
     */
    palette: { left: 0.19, right: 0.19, bottom: 0.06, height: 0.5 },
} satisfies Record<string, PonderRelativeRect>;
