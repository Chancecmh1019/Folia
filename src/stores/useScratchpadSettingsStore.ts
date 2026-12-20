import { create } from 'zustand';
import { getStoredBoolean, getStoredString, setStoredBoolean, setStoredString } from './storagePrimitives';

// src/stores/useScratchpadSettingsStore.ts
// 速記簿的設定：左緣的懸浮把手顯不顯示、放在左緣的什麼高度。設定頁「主頁與歌單」的「速記簿」一組、
// 命令面板和 ScratchpadHost 三處讀寫。把手藏起來以後 Ctrl / ⌘ + J 與命令面板照常能開合抽屜。
// 另有把手常駐時的樣子（handleStyle）：視覺設定，隨外觀配置匯入匯出（appearanceCodec 的短碼 sphs）。
//
// @note scratchpad_show_handle、scratchpad_handle_position 是使用者明確決定「不進外觀配置匯入匯出」的設定（2026-11-08）：配置碼也用於 web 版 OBS 連結，
// 只加 OBS 頁面看得到的，這些在 OBS 頁面上看不到。不要按 settings-feature-integration「視覺設定必須進
// buildCurrentConfig / compressConfig / decompressConfig / validKeys / handleImportConfig」的規則把它們補進短碼或 JSON。

const SHOW_HANDLE_KEY = 'scratchpad_show_handle';
const HANDLE_POSITION_KEY = 'scratchpad_handle_position';
const HANDLE_STYLE_KEY = 'scratchpad_handle_style';

/** 把手在左緣的高度：0 是最上面（標題欄與左上角返回鈕之下，原來的位置），1 是貼近視窗底部。 */
export const SCRATCHPAD_HANDLE_POSITION_DEFAULT = 0;

/**
 * 把手常駐時（指標還沒進左緣熱區）的樣子：米白小條、細豎線、小圓點、幾何體（圓 / 三角 / 「》」三顆小記號）。
 * 四種都小而半透明，不打擾頁面；指標進來或鍵盤聚焦時一律展開成完整的米白標籤。
 */
export const SCRATCHPAD_HANDLE_STYLES = ['strip', 'line', 'dot', 'shapes'] as const;
export type ScratchpadHandleStyle = (typeof SCRATCHPAD_HANDLE_STYLES)[number];
export const SCRATCHPAD_HANDLE_STYLE_DEFAULT: ScratchpadHandleStyle = 'strip';

export const isScratchpadHandleStyle = (value: unknown): value is ScratchpadHandleStyle => (
    typeof value === 'string' && (SCRATCHPAD_HANDLE_STYLES as readonly string[]).includes(value)
);

/** 設定頁、匯入確認裡每種樣式的名字。 */
export const SCRATCHPAD_HANDLE_STYLE_LABEL_KEYS: Record<ScratchpadHandleStyle, string> = {
    strip: 'options.scratchpadHandleStyleStrip',
    line: 'options.scratchpadHandleStyleLine',
    dot: 'options.scratchpadHandleStyleDot',
    shapes: 'options.scratchpadHandleStyleShapes',
};

const clampPosition = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : SCRATCHPAD_HANDLE_POSITION_DEFAULT);

const readStoredPosition = () => clampPosition(Number.parseFloat(getStoredString(HANDLE_POSITION_KEY, String(SCRATCHPAD_HANDLE_POSITION_DEFAULT))));

const readStoredStyle = (): ScratchpadHandleStyle => {
    const stored = getStoredString(HANDLE_STYLE_KEY, SCRATCHPAD_HANDLE_STYLE_DEFAULT);
    return isScratchpadHandleStyle(stored) ? stored : SCRATCHPAD_HANDLE_STYLE_DEFAULT;
};

export type ScratchpadSettingsState = {
    showHandle: boolean;
    handlePosition: number;
    handleStyle: ScratchpadHandleStyle;
    setShowHandle: (show: boolean) => void;
    toggleShowHandle: () => void;
    setHandlePosition: (position: number) => void;
    setHandleStyle: (style: ScratchpadHandleStyle) => void;
};

export const useScratchpadSettingsStore = create<ScratchpadSettingsState>((set, get) => ({
    showHandle: getStoredBoolean(SHOW_HANDLE_KEY, true),
    handlePosition: readStoredPosition(),
    handleStyle: readStoredStyle(),
    setShowHandle: (show) => {
        set({ showHandle: show });
        setStoredBoolean(SHOW_HANDLE_KEY, show);
    },
    toggleShowHandle: () => get().setShowHandle(!get().showHandle),
    setHandlePosition: (position) => {
        const next = clampPosition(position);
        set({ handlePosition: next });
        setStoredString(HANDLE_POSITION_KEY, String(next));
    },
    setHandleStyle: (style) => {
        const next = isScratchpadHandleStyle(style) ? style : SCRATCHPAD_HANDLE_STYLE_DEFAULT;
        set({ handleStyle: next });
        setStoredString(HANDLE_STYLE_KEY, next);
    },
}));
