import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/player/latticeChrome.geometry.ts
// latticeChrome.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * Lattice 裡展開海報底部那條播放控制，座標系是展開的卡片。
 *
 * 四個額外按鈕裡，兩端是上一首/下一首，中間兩個就是底欄那兩個可配置槽位 —— 這一章的全部重點
 * 在這裡，所以它們各自是一個錨點，而不是籠統的一塊「按鈕區」。
 */
export const LATTICE_CHROME_GEOMETRY = {
    card: { left: 0.06, right: 0.06, top: 0.05, bottom: 0.06 },
    /** 以下都相對 chrome。 */
    play: { left: 0.03, top: 0.12, width: 0.10, square: true },
    prev: { left: 0.20, top: 0.16, width: 0.085, square: true },
    slotPrimary: { left: 0.315, top: 0.16, width: 0.085, square: true },
    slotSecondary: { left: 0.43, top: 0.16, width: 0.085, square: true },
    next: { left: 0.545, top: 0.16, width: 0.085, square: true },
    time: { left: 0.67, top: 0.26, width: 0.16, height: 0.2 },
    openPlayer: { right: 0.03, top: 0.16, width: 0.085, square: true },
    progress: { left: 0.03, right: 0.03, bottom: 0.14, height: 0.12 },
    /** 卡片之外：海報滾出視口時自動出現的那條底欄。相對 page。 */
    bottomBar: { left: 0.22, right: 0.22, bottom: 0.03, height: 0.13 },
    chrome: { left: 0.04, right: 0.04, bottom: 0.06, height: 0.34 },
} satisfies Record<string, PonderRelativeRect>;
