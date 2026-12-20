import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/settings/settingsSections.geometry.ts
// settingsSections.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 設定 · 外觀最上面那一組「歌詞動畫」，座標系是那塊面板。
 *
 * 這一組沒有小標題，卡里只有一行：左邊名字和一句說明，右端寫著現在用的樣式和一個箭頭。
 * 點這一行開啟歌詞樣式視窗。
 */
export const LYRICS_ANIMATION_SETTINGS_GEOMETRY = {
    entry: { left: 0.04, right: 0.04, top: 0.26, height: 0.48 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 設定 · 外觀裡「主題」和「歌曲主題」兩組，座標系是那塊面板。
 *
 * 「主題」一張卡三行：明暗模式（淺色、深色、跟隨系統三段）、配色主題預設（內建、自定義兩段）、
 * 開啟 Theme Park。「歌曲主題」一張卡四行：主題自動切換，它管著的自動生成（縮排一級），
 * 主題生成來源（AI 推斷、封面取色兩段），優先使用自定義主題。
 */
export const THEME_SETTINGS_GEOMETRY = {
    headingTheme: { left: 0.04, top: 0.025, width: 0.10, height: 0.02 },
    cardTheme: { left: 0.03, right: 0.03, top: 0.07, height: 0.36 },
    brightness: { left: 0.06, right: 0.06, top: 0.08, height: 0.11 },
    presetRow: { left: 0.06, right: 0.06, top: 0.195, height: 0.11 },
    /** 「配色主題預設」右端那兩段，各自一個錨點。 */
    presetTrack: { right: 0.06, top: 0.212, width: 0.32, height: 0.076 },
    presetDefault: { right: 0.196, top: 0.218, width: 0.18, height: 0.064 },
    presetCustom: { right: 0.064, top: 0.218, width: 0.128, height: 0.064 },
    themePark: { left: 0.06, right: 0.06, top: 0.31, height: 0.11 },
    headingSong: { left: 0.04, top: 0.485, width: 0.14, height: 0.02 },
    cardSong: { left: 0.03, right: 0.03, top: 0.53, bottom: 0.02 },
    autoSwitch: { left: 0.06, right: 0.06, top: 0.54, height: 0.105 },
    autoGenerate: { left: 0.10, right: 0.06, top: 0.65, height: 0.105 },
    source: { left: 0.06, right: 0.06, top: 0.76, height: 0.105 },
    preferCustom: { left: 0.06, right: 0.06, top: 0.87, height: 0.105 },
} satisfies Record<string, PonderRelativeRect>;
