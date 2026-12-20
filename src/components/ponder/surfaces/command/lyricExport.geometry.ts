import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/command/lyricExport.geometry.ts
// lyricExport.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 命令面板裡「匯出歌詞快取」那一頁，座標系是命令視窗。
 *
 * 頂上是輸入行，下面一段說明，然後按「導哪些 → 導成什麼 → 檔案怎麼命名」排成三節，
 * 每節一個小標題；前兩節是並排兩張可多選的卡，LRC 的附帶項縮在格式那一節右下。
 * 開始按鈕不在滾動區裡，釘在視窗底邊那條操作欄上。
 */
export const LYRIC_EXPORT_GEOMETRY = {
    input: { left: 0.04, right: 0.04, top: 0.03, height: 0.10 },
    /** 滾動區：三節內容所在的那一整塊。 */
    card: { left: 0.10, right: 0.10, top: 0.16, bottom: 0.13 },
    copy: { left: 0.12, right: 0.12, top: 0.17, height: 0.05 },
    scope: { left: 0.12, right: 0.12, top: 0.25, height: 0.18 },
    formats: { left: 0.12, right: 0.12, top: 0.46, height: 0.25 },
    names: { left: 0.12, right: 0.12, top: 0.74, height: 0.11 },
    /** 底邊操作欄：左邊進度文字，右邊開始 / 取消。 */
    run: { left: 0, right: 0, bottom: 0, height: 0.10 },
} satisfies Record<string, PonderRelativeRect>;
