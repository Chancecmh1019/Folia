import { create } from 'zustand';
import { getStoredBoolean, getStoredString, setStoredBoolean, setStoredString } from './storagePrimitives';

// src/stores/useLatticeSettingsStore.ts
// Persistent queue-collage preferences. Deliberately separate from useLatticeControlsStore: that
// store only publishes runtime state of the currently mounted wall.
//
// @note lattice_vignette、lattice_auto_focus_on_song_change、lattice_lights_on、lattice_poster_tint_*（4 個）、wall_tools_queue_island_open 是使用者明確決定「不進外觀配置匯入匯出」的設定（2026-11-08）：配置碼也用於 web 版 OBS 連結，
// 只加 OBS 頁面看得到的，這些在 OBS 頁面上看不到。不要按 settings-feature-integration「視覺設定必須進
// buildCurrentConfig / compressConfig / decompressConfig / validKeys / handleImportConfig」的規則把它們補進短碼或 JSON。
// @note lattice_wall_form、lattice_radio_hide_upcoming 同上（2026-11-15）：Lattice 的牆面形態（海報牆 / 電臺牆）與電臺牆的問號卡，
// OBS 頁面上看不到這面牆，按同一個決定不進外觀配置匯入匯出。

const LATTICE_VIGNETTE_KEY = 'lattice_vignette';
const LATTICE_AUTO_FOCUS_ON_SONG_CHANGE_KEY = 'lattice_auto_focus_on_song_change';
const LATTICE_LIGHTS_ON_KEY = 'lattice_lights_on';
const LATTICE_POSTER_TINT_ENABLED_KEY = 'lattice_poster_tint_enabled';
const LATTICE_POSTER_TINT_USE_CUSTOM_COLOR_KEY = 'lattice_poster_tint_use_custom_color';
const LATTICE_POSTER_TINT_COLOR_KEY = 'lattice_poster_tint_color';
const LATTICE_POSTER_TINT_INTENSITY_KEY = 'lattice_poster_tint_intensity';
const LATTICE_BADGE_CURRENT_ONLY_KEY = 'lattice_badge_current_only';
const WALL_TOOLS_QUEUE_ISLAND_OPEN_KEY = 'wall_tools_queue_island_open';
const LATTICE_WALL_FORM_KEY = 'lattice_wall_form';
const LATTICE_RADIO_HIDE_UPCOMING_KEY = 'lattice_radio_hide_upcoming';

/** Lattice 畫播放佇列的形態：海報牆（PosterWall），或一圈卡牌的電臺牆（radio/RadioWall）。私人 FM 下總是電臺牆。 */
export type LatticeWallForm = 'poster' | 'radio';

const readWallForm = (): LatticeWallForm => (getStoredString(LATTICE_WALL_FORM_KEY, 'poster') === 'radio' ? 'radio' : 'poster');
const DEFAULT_POSTER_TINT_COLOR = '#161419';

const clampPosterTintIntensity = (value: number) => Math.max(0, Math.min(1, value));
const normalizePosterTintColor = (value: string) => (
    /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : DEFAULT_POSTER_TINT_COLOR
);

const getStoredPosterTintIntensity = () => {
    const stored = Number(getStoredString(LATTICE_POSTER_TINT_INTENSITY_KEY, '0.5'));
    return Number.isFinite(stored) ? clampPosterTintIntensity(stored) : 0.5;
};

export type LatticeSettingsState = {
    latticeVignette: boolean;
    autoFocusOnSongChange: boolean;
    latticeLightsOn: boolean;
    latticePosterTintEnabled: boolean;
    latticePosterTintUseCustomColor: boolean;
    latticePosterTintColor: string;
    latticePosterTintIntensity: number;
    /**
     * 封面牆上只給正在播放的那首留序號角標（#930）：佇列拼貼（Lattice）與 bravais 牆面上其他歌曲卡片的純數字序號不畫，
     * 歌單 / 資料夾等卡片的型別標籤照舊。預設關（保持原樣）。放在這個 store 裡，兩面牆讀同一份。
     */
    latticeBadgeCurrentOnly: boolean;
    /**
     * 牆面工具面板（bravais 與 Lattice 共用）上方的佇列浮島上次是否展開著：下次打開面板時照舊。
     * 這是面板的開合狀態，不是設定——不進外觀匯入匯出，也不註冊命令面板（完整的佇列編輯已經有 Ctrl+P 的佇列命令）。
     * 放在這個 store 裡，bravais ↔ Lattice 交接時兩面牆讀同一份。
     */
    wallToolsQueueIslandOpen: boolean;
    /** 普通佇列用哪種牆（私人 FM 下不看它，總是電臺牆）。預設海報牆。 */
    latticeWallForm: LatticeWallForm;
    /**
     * 普通佇列的電臺牆上，接下來的歌也背面朝上（隔著稜紋玻璃的模糊封面、曲名打碼），輪到時才翻開。預設關：普通佇列
     * 接下來放什麼是知道的，直接顯示封面。私人 FM 下不看它，接下來的歌總是背面朝上。
     */
    latticeRadioHideUpcoming: boolean;
    handleSetLatticeWallForm: (form: LatticeWallForm) => void;
    handleToggleLatticeRadioHideUpcoming: (enabled: boolean) => void;
    handleToggleLatticeVignette: (enabled: boolean) => void;
    handleToggleAutoFocusOnSongChange: (enabled: boolean) => void;
    handleToggleLatticeLights: (enabled: boolean) => void;
    handleToggleLatticePosterTint: (enabled: boolean) => void;
    handleToggleLatticePosterTintCustomColor: (enabled: boolean) => void;
    handleSetLatticePosterTintColor: (color: string) => void;
    handleSetLatticePosterTintIntensity: (intensity: number) => void;
    handleToggleLatticeBadgeCurrentOnly: (enabled: boolean) => void;
    setWallToolsQueueIslandOpen: (open: boolean) => void;
};

export const useLatticeSettingsStore = create<LatticeSettingsState>(set => ({
    latticeVignette: getStoredBoolean(LATTICE_VIGNETTE_KEY, true),
    autoFocusOnSongChange: getStoredBoolean(LATTICE_AUTO_FOCUS_ON_SONG_CHANGE_KEY, true),
    latticeLightsOn: getStoredBoolean(LATTICE_LIGHTS_ON_KEY, true),
    latticePosterTintEnabled: getStoredBoolean(LATTICE_POSTER_TINT_ENABLED_KEY, true),
    latticePosterTintUseCustomColor: getStoredBoolean(LATTICE_POSTER_TINT_USE_CUSTOM_COLOR_KEY, false),
    latticePosterTintColor: normalizePosterTintColor(getStoredString(LATTICE_POSTER_TINT_COLOR_KEY, DEFAULT_POSTER_TINT_COLOR)),
    latticePosterTintIntensity: getStoredPosterTintIntensity(),
    latticeBadgeCurrentOnly: getStoredBoolean(LATTICE_BADGE_CURRENT_ONLY_KEY, false),
    wallToolsQueueIslandOpen: getStoredBoolean(WALL_TOOLS_QUEUE_ISLAND_OPEN_KEY, false),
    latticeWallForm: readWallForm(),
    latticeRadioHideUpcoming: getStoredBoolean(LATTICE_RADIO_HIDE_UPCOMING_KEY, false),
    handleSetLatticeWallForm: (form) => {
        set({ latticeWallForm: form });
        setStoredString(LATTICE_WALL_FORM_KEY, form);
    },
    handleToggleLatticeRadioHideUpcoming: (enabled) => {
        set({ latticeRadioHideUpcoming: enabled });
        setStoredBoolean(LATTICE_RADIO_HIDE_UPCOMING_KEY, enabled);
    },
    handleToggleLatticeVignette: (enabled) => {
        set({ latticeVignette: enabled });
        setStoredBoolean(LATTICE_VIGNETTE_KEY, enabled);
    },
    handleToggleAutoFocusOnSongChange: (enabled) => {
        set({ autoFocusOnSongChange: enabled });
        setStoredBoolean(LATTICE_AUTO_FOCUS_ON_SONG_CHANGE_KEY, enabled);
    },
    handleToggleLatticeLights: (enabled) => {
        set({ latticeLightsOn: enabled });
        setStoredBoolean(LATTICE_LIGHTS_ON_KEY, enabled);
    },
    handleToggleLatticePosterTint: (enabled) => {
        set({ latticePosterTintEnabled: enabled });
        setStoredBoolean(LATTICE_POSTER_TINT_ENABLED_KEY, enabled);
    },
    handleToggleLatticePosterTintCustomColor: (enabled) => {
        set({ latticePosterTintUseCustomColor: enabled });
        setStoredBoolean(LATTICE_POSTER_TINT_USE_CUSTOM_COLOR_KEY, enabled);
    },
    handleSetLatticePosterTintColor: (color) => {
        const normalized = normalizePosterTintColor(color);
        set({ latticePosterTintColor: normalized });
        if (typeof window !== 'undefined') localStorage.setItem(LATTICE_POSTER_TINT_COLOR_KEY, normalized);
    },
    handleSetLatticePosterTintIntensity: (intensity) => {
        const normalized = clampPosterTintIntensity(intensity);
        set({ latticePosterTintIntensity: normalized });
        if (typeof window !== 'undefined') localStorage.setItem(LATTICE_POSTER_TINT_INTENSITY_KEY, String(normalized));
    },
    handleToggleLatticeBadgeCurrentOnly: (enabled) => {
        set({ latticeBadgeCurrentOnly: enabled });
        setStoredBoolean(LATTICE_BADGE_CURRENT_ONLY_KEY, enabled);
    },
    setWallToolsQueueIslandOpen: (open) => {
        set({ wallToolsQueueIslandOpen: open });
        setStoredBoolean(WALL_TOOLS_QUEUE_ISLAND_OPEN_KEY, open);
    },
}));
