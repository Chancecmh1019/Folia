import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/panel/lyricMatch.geometry.ts
// lyricMatch.surface.tsx 畫的那張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 匹配歌詞的視窗，座標系是視窗自身（按給本地檔案匹配時的 1024 × 622 量的）。
 *
 * 頂上是標題和正在匹配的那首歌；左邊六成從上到下是歌詞來源一排、搜尋一行、結果；右邊四成是
 * 選中那一條的封面和名字，下面是它的歌詞預覽；底邊右端取消和儲存。
 * 檔名那一行、封面下面的三個開關、歌詞來自哪裡那一行和底邊左端那顆按鈕，只有本地檔案才有。
 */
export const LYRIC_MATCH_GEOMETRY = {
    header: { left: 0, right: 0, top: 0, height: 0.164 },
    heading: { left: 0.024, top: 0.035, width: 0.26, height: 0.105 },
    close: { right: 0.032, top: 0.062, width: 0.02, square: true },
    sources: { left: 0.017, top: 0.186, width: 0.32, height: 0.062 },
    search: { left: 0.017, top: 0.277, width: 0.587, height: 0.074 },
    results: { left: 0.017, top: 0.376, width: 0.587, height: 0.453 },
    cover: { left: 0.745, top: 0.204, width: 0.125, square: true },
    switches: { left: 0.722, top: 0.424, width: 0.171, height: 0.036 },
    names: { left: 0.68, top: 0.48, width: 0.255, height: 0.115 },
    status: { left: 0.74, top: 0.607, width: 0.135, height: 0.036 },
    /** 封面和它下面的名字，合起來是「選中的這一條」。 */
    chosen: { left: 0.66, top: 0.19, width: 0.295, height: 0.415 },
    lyrics: { left: 0.6445, top: 0.666, width: 0.331, height: 0.18 },
    footer: { left: 0, right: 0, bottom: 0, height: 0.116 },
    noMatch: { left: 0.0244, bottom: 0.027, width: 0.137, height: 0.061 },
    cancel: { right: 0.1025, bottom: 0.027, width: 0.0664, height: 0.061 },
    save: { right: 0.0244, bottom: 0.027, width: 0.0664, height: 0.061 },
} satisfies Record<string, PonderRelativeRect>;

/** 結果一共畫幾條。 */
export const LYRIC_MATCH_ROW_COUNT = 4;

/** 第幾條結果（從 0 數），座標系是結果那一塊（LYRIC_MATCH_GEOMETRY.results）。一條高 66，隔 6。 */
export const lyricMatchRowRect = (index: number): PonderRelativeRect => (
    { left: 0, right: 0, top: index * 0.2553, height: 0.234 }
);
