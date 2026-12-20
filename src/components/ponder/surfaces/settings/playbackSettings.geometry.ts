import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/settings/playbackSettings.geometry.ts
// playbackSettings.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 播放與互動那幾組設定的幾何，座標系都是各自那塊面板。
 *
 * 分開量而不是共用一套：這幾組行數不同，套同一組座標會讓高亮框落在別的行上 ——
 * 而「指著說這一行」正是這些教程唯一在做的事。
 */
export const TRANSITION_SETTINGS_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.30, height: 0.07 },
    card: { left: 0.03, right: 0.03, top: 0.12, bottom: 0.02 },
    enable: { left: 0.06, right: 0.06, top: 0.16, height: 0.11 },
    /** 「過渡模式」那一行：左邊名字，右端先是一枚狀態徽章，再是兩段。 */
    modeLabel: { left: 0.06, top: 0.462, width: 0.18, height: 0.016 },
    badge: { left: 0.33, top: 0.435, width: 0.15, height: 0.07 },
    modeTrack: { right: 0.06, top: 0.41, width: 0.44, height: 0.12 },
    modeCrossfade: { right: 0.284, top: 0.42, width: 0.21, height: 0.10 },
    modeAutomix: { right: 0.066, top: 0.42, width: 0.21, height: 0.10 },
    detail: { left: 0.06, right: 0.06, top: 0.64, height: 0.14 },
    notice: { left: 0.06, right: 0.06, top: 0.82, height: 0.13 },
} satisfies Record<string, PonderRelativeRect>;

export const LIBRARY_WATCH_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.34, height: 0.08 },
    card: { left: 0.03, right: 0.03, top: 0.14, bottom: 0.02 },
    enable: { left: 0.06, right: 0.06, top: 0.19, height: 0.14 },
    roots: { left: 0.06, right: 0.06, top: 0.40, height: 0.32 },
    status: { left: 0.06, right: 0.35, top: 0.78, height: 0.08 },
    recheck: { right: 0.06, top: 0.76, width: 0.24, height: 0.12 },
} satisfies Record<string, PonderRelativeRect>;

/** 「加入佇列」的預設行為：一句說明加兩張並排的選項。 */
export const QUEUE_SETTINGS_GEOMETRY = {
    heading: { left: 0.04, top: 0.04, width: 0.30, height: 0.13 },
    card: { left: 0.03, right: 0.03, top: 0.25, bottom: 0.04 },
    /** 一行：左邊名字，右端兩段。 */
    copy: { left: 0.06, top: 0.59, width: 0.3, height: 0.03 },
    options: { right: 0.06, top: 0.455, width: 0.46, height: 0.30 },
    optionAppend: { right: 0.292, top: 0.485, width: 0.22, height: 0.24 },
    optionNext: { right: 0.068, top: 0.485, width: 0.22, height: 0.24 },
} satisfies Record<string, PonderRelativeRect>;

/** 歌詞來源那一組：自動擇優開關、本地/線上優先、以及全域性時間軸偏移。 */
export const LYRICS_SOURCE_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.28, height: 0.07 },
    card: { left: 0.03, right: 0.03, top: 0.12, bottom: 0.02 },
    autoBest: { left: 0.06, right: 0.06, top: 0.16, height: 0.13 },
    /** 「本地歌曲歌詞優先順序」那一行：左邊名字，右端兩段。 */
    priorityLabel: { left: 0.06, top: 0.492, width: 0.28, height: 0.016 },
    priority: { right: 0.06, top: 0.43, width: 0.40, height: 0.14 },
    priorityLocal: { right: 0.262, top: 0.445, width: 0.19, height: 0.11 },
    priorityOnline: { right: 0.068, top: 0.445, width: 0.19, height: 0.11 },
    globalOffset: { left: 0.06, right: 0.06, top: 0.70, height: 0.15 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 設定 · 快捷操作裡「海報牆」那一組：向左滑動開啟（兩段），海報牆上用 S 鍵開啟命令視窗（開關）。
 * 教程講的是第二行。
 */
export const GRID_HOTKEY_GEOMETRY = {
    heading: { left: 0.04, top: 0.04, width: 0.14, height: 0.12 },
    card: { left: 0.03, right: 0.03, top: 0.19, bottom: 0.05 },
    slideRow: { left: 0.06, right: 0.06, top: 0.22, height: 0.32 },
    toggle: { left: 0.06, right: 0.06, top: 0.58, height: 0.34 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 設定 · 播放控制 · 聲音與裝置裡 ReplayGain 那一行，座標系是那塊面板。
 *
 * 結果層畫的是控制面板來源頁上那一小塊同名控制元件：同一個值的另一處開關。兩處並排畫出來
 * 才看得出「改一處兩處都變」，分別畫在兩張圖上就又成了兩個設定。
 */
export const REPLAY_GAIN_GEOMETRY = {
    heading: { left: 0.04, top: 0.03, width: 0.32, height: 0.10 },
    card: { left: 0.03, right: 0.03, top: 0.22, bottom: 0.04 },
    /** 一行：左邊名字，右端關閉、單曲、專輯三段。 */
    copy: { left: 0.06, top: 0.585, width: 0.32, height: 0.03 },
    modes: { right: 0.06, top: 0.48, width: 0.46, height: 0.24 },
    modeOff: { right: 0.37, top: 0.51, width: 0.145, height: 0.18 },
    modeTrack: { right: 0.2175, top: 0.51, width: 0.145, height: 0.18 },
    modeAlbum: { right: 0.065, top: 0.51, width: 0.145, height: 0.18 },
    /** 以下屬於結果層：來源頁上那一小塊。標題行右端那串就是這首歌的 T/A 分貝。 */
    panelTab: { left: 0.18, right: 0.18, top: 0.22, height: 0.44 },
    /** 相對 panelTab。 */
    panelSummary: { right: 0.05, top: 0.12, width: 0.42, height: 0.16 },
    panelModes: { left: 0.05, right: 0.05, bottom: 0.14, height: 0.26 },
} satisfies Record<string, PonderRelativeRect>;
