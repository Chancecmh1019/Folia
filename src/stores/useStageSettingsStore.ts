// src/stores/useStageSettingsStore.ts
// Stage / OBS / PlayerCap outputs: which external surfaces are enabled, how PlayerCap is
// addressed, and the now-playing pill's presentation.
//
// Split out of useSettingsUiStore.
//
// @note enable_now_playing_stage、enable_playercap_stage、playercap_*（4 個）、obs_keep_main_window_animation、web_obs_theme_mode（主題方式另有連結引數 obsTheme） 是使用者明確決定「不進外觀配置匯入匯出」的設定（2026-11-08）：配置碼也用於 web 版 OBS 連結，
// 只加 OBS 頁面看得到的，這些在 OBS 頁面上看不到。不要按 settings-feature-integration「視覺設定必須進
// buildCurrentConfig / compressConfig / decompressConfig / validKeys / handleImportConfig」的規則把它們補進短碼或 JSON。

import { create } from 'zustand';
import { getStoredBoolean, getStoredString, setStoredBoolean, setStoredString } from './storagePrimitives';
import { normalizeNowPlayingCardPosition, type NowPlayingCardPosition } from '../utils/nowPlayingCardPosition';
import { setStatusMessage } from './useStatusMessageStore';
import i18n from '../i18n/config';

export type StageTrackPillMode = 'auto' | 'always' | 'never';

// OBS overlay theme mode for the copied web OBS URL (default 'builtin' — per-song follow):
//   'static'  – bake the current theme into cfg (the original behavior; frozen in OBS).
//   'builtin' – bake no theme; the overlay derives a per-song builtin palette from the cover.
//   'ai'      – like 'builtin', plus the overlay regenerates an AI theme per song (opt-in).
const readStoredWebObsThemeMode = (): 'static' | 'builtin' | 'ai' => {
    if (typeof window === 'undefined') return 'builtin';
    const value = localStorage.getItem('web_obs_theme_mode') || 'builtin';
    return value === 'static' || value === 'ai' ? value : 'builtin';
};

const readStoredStageTrackPillMode = (): StageTrackPillMode => {
    if (typeof window === 'undefined') {
        return 'auto';
    }

    const saved = localStorage.getItem('stage_track_pill_mode');
    return saved === 'always' || saved === 'never' ? saved : 'auto';
};

const readStoredStageTrackPillTimeoutSec = (): number => {
    if (typeof window === 'undefined') {
        return 10;
    }

    const saved = Number(localStorage.getItem('stage_track_pill_timeout_sec'));
    return Number.isFinite(saved) && saved >= 3 && saved <= 60 ? Math.round(saved) : 10;
};

const STAGE_TRACK_PILL_POSITION_KEY = 'stage_track_pill_position';
const STAGE_TRACK_PILL_IN_OBS_KEY = 'stage_track_pill_in_obs';

const readStoredCardPosition = () => {
    try { return normalizeNowPlayingCardPosition(JSON.parse(getStoredString(STAGE_TRACK_PILL_POSITION_KEY, 'null'))); }
    catch { return null; }
};

export type StageSettingsState = {
    enableNowPlayingStage: boolean;
    // PlayerCap lyrics source (third stage source) config. enablePlayerCapStage is Web-only (Electron uses stageStatus.source).
    enablePlayerCapStage: boolean;
    playerCapHost: string;
    playerCapPlayer: string;
    playerCapTimeBasis: 'timestamp' | 'play_time';
    playerCapSticky: boolean;
    // Theme mode baked into the copied web OBS URL (static burn-in vs per-song dynamic; see readStoredWebObsThemeMode).
    webObsThemeMode: 'static' | 'builtin' | 'ai';
    /** 歌詞頁左下角曲目卡片顯示模式：auto=顯示一段時間後隱藏，always=常駐，never=不顯示 */
    stageTrackPillMode: StageTrackPillMode;
    /** auto 模式下的顯示時長（秒），3-60 */
    stageTrackPillTimeoutSec: number;
    stageTrackPillOnHome: boolean;
    /** 卡片是否也畫進 OBS 瀏覽器源（本地源與網頁版連結都算），按上面的模式、時長和位置；預設關 */
    stageTrackPillInObs: boolean;
    /** null keeps the original bottom-bar alignment; otherwise coordinates are relative to the available viewport. */
    stageTrackPillPosition: NowPlayingCardPosition | null;
    handleSetStageTrackPillPosition: (position: NowPlayingCardPosition | null) => void;
    /** OBS 瀏覽器源有客戶端連線時，主視窗是否繼續渲染重動畫（預設 false = 主視窗切到 still） */
    obsKeepMainWindowAnimation: boolean;
    // Web stage-source tri-state mutually-exclusive selection: null disables, else one of 'now-playing' or 'playercap'. Electron uses stageStatus.source.
    setWebStageSource: (source: 'now-playing' | 'playercap' | null) => void;
    setPlayerCapHost: (host: string) => void;
    setPlayerCapPlayer: (player: string) => void;
    setPlayerCapTimeBasis: (basis: 'timestamp' | 'play_time') => void;
    setPlayerCapSticky: (sticky: boolean) => void;
    setWebObsThemeMode: (mode: 'static' | 'builtin' | 'ai') => void;
    handleSetStageTrackPillMode: (mode: StageTrackPillMode) => void;
    handleSetStageTrackPillTimeoutSec: (sec: number) => void;
    handleToggleStageTrackPillOnHome: (enable: boolean) => void;
    handleToggleStageTrackPillInObs: (enable: boolean) => void;
    handleToggleObsKeepMainWindowAnimation: (enable: boolean) => void;
};

export const useStageSettingsStore = create<StageSettingsState>((set, get) => ({
    enableNowPlayingStage: getStoredBoolean('enable_now_playing_stage', false),
    enablePlayerCapStage: getStoredBoolean('enable_playercap_stage', false),
    playerCapHost: getStoredString('playercap_host', 'localhost:8765'),
    playerCapPlayer: getStoredString('playercap_player', ''),
    playerCapTimeBasis: getStoredString('playercap_time_basis', 'play_time') === 'timestamp' ? 'timestamp' : 'play_time',
    playerCapSticky: getStoredBoolean('playercap_sticky', true),
    webObsThemeMode: readStoredWebObsThemeMode(),
    stageTrackPillMode: readStoredStageTrackPillMode(),
    stageTrackPillTimeoutSec: readStoredStageTrackPillTimeoutSec(),
    stageTrackPillOnHome: getStoredBoolean('stage_track_pill_on_home', false),
    stageTrackPillInObs: getStoredBoolean(STAGE_TRACK_PILL_IN_OBS_KEY, false),
    stageTrackPillPosition: readStoredCardPosition(),
    handleSetStageTrackPillPosition: (position) => {
        const next = normalizeNowPlayingCardPosition(position);
        setStoredString(STAGE_TRACK_PILL_POSITION_KEY, JSON.stringify(next));
        set({ stageTrackPillPosition: next });
    },
    obsKeepMainWindowAnimation: getStoredBoolean('obs_keep_main_window_animation', false),
    setWebStageSource: (source) => {
        const wasEnabled = get().enableNowPlayingStage || get().enablePlayerCapStage;
        const enableNowPlaying = source === 'now-playing';
        const enablePlayerCap = source === 'playercap';
        setStoredBoolean('enable_now_playing_stage', enableNowPlaying);
        setStoredBoolean('enable_playercap_stage', enablePlayerCap);
        set({ enableNowPlayingStage: enableNowPlaying, enablePlayerCapStage: enablePlayerCap });
        const nowEnabled = enableNowPlaying || enablePlayerCap;
        // Only notify on the enable/disable transition; switching between the two sources is silent. On disable, the controller's stageSource→null reactive effect handles teardown automatically.
        if (wasEnabled !== nowEnabled) {
            setStatusMessage({
                type: 'info',
                text: i18n.t('notifications.' + (nowEnabled ? 'stageModeOn' : 'stageModeOff')),
                // One card for the stage mode, whichever of its two sources was switched.
                channel: 'setting:enable_now_playing_stage',
            });
        }
    },
    setPlayerCapHost: (host) => {
        localStorage.setItem('playercap_host', host);
        set({ playerCapHost: host });
    },
    setPlayerCapPlayer: (player) => {
        localStorage.setItem('playercap_player', player);
        set({ playerCapPlayer: player });
    },
    setPlayerCapTimeBasis: (basis) => {
        localStorage.setItem('playercap_time_basis', basis);
        set({ playerCapTimeBasis: basis });
    },
    setPlayerCapSticky: (sticky) => {
        setStoredBoolean('playercap_sticky', sticky);
        set({ playerCapSticky: sticky });
    },
    setWebObsThemeMode: (mode) => {
        if (typeof window !== 'undefined') localStorage.setItem('web_obs_theme_mode', mode);
        set({ webObsThemeMode: mode });
    },
    handleSetStageTrackPillMode: (mode) => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('stage_track_pill_mode', mode);
        }
        set({ stageTrackPillMode: mode });
    },
    handleSetStageTrackPillTimeoutSec: (sec) => {
        const next = Math.max(3, Math.min(60, Math.round(sec)));
        if (typeof window !== 'undefined') {
            localStorage.setItem('stage_track_pill_timeout_sec', String(next));
        }
        set({ stageTrackPillTimeoutSec: next });
    },
    handleToggleStageTrackPillOnHome: (enable) => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('stage_track_pill_on_home', String(enable));
        }
        set({ stageTrackPillOnHome: enable });
    },
    handleToggleStageTrackPillInObs: (enable) => {
        setStoredBoolean(STAGE_TRACK_PILL_IN_OBS_KEY, enable);
        set({ stageTrackPillInObs: enable });
    },
    handleToggleObsKeepMainWindowAnimation: (enable) => {
        setStoredBoolean('obs_keep_main_window_animation', enable);
        set({ obsKeepMainWindowAnimation: enable });
    },
}));

/**
 * The StageSettings half of the former settings snapshot, for the surfaces that
 * legitimately edit this whole domain at once. Ordinary consumers select one field instead.
 */
export const selectStageSettingsSnapshot = (state: StageSettingsState) => ({
    enableNowPlayingStage: state.enableNowPlayingStage,
    enablePlayerCapStage: state.enablePlayerCapStage,
    playerCapHost: state.playerCapHost,
    playerCapPlayer: state.playerCapPlayer,
    playerCapTimeBasis: state.playerCapTimeBasis,
    playerCapSticky: state.playerCapSticky,
    webObsThemeMode: state.webObsThemeMode,
    stageTrackPillMode: state.stageTrackPillMode,
    stageTrackPillTimeoutSec: state.stageTrackPillTimeoutSec,
    stageTrackPillOnHome: state.stageTrackPillOnHome,
    stageTrackPillInObs: state.stageTrackPillInObs,
    stageTrackPillPosition: state.stageTrackPillPosition,
    handleSetStageTrackPillPosition: state.handleSetStageTrackPillPosition,
    obsKeepMainWindowAnimation: state.obsKeepMainWindowAnimation,
    setWebStageSource: state.setWebStageSource,
    setPlayerCapHost: state.setPlayerCapHost,
    setPlayerCapPlayer: state.setPlayerCapPlayer,
    setPlayerCapTimeBasis: state.setPlayerCapTimeBasis,
    setPlayerCapSticky: state.setPlayerCapSticky,
    setWebObsThemeMode: state.setWebObsThemeMode,
    handleSetStageTrackPillMode: state.handleSetStageTrackPillMode,
    handleSetStageTrackPillTimeoutSec: state.handleSetStageTrackPillTimeoutSec,
    handleToggleStageTrackPillOnHome: state.handleToggleStageTrackPillOnHome,
    handleToggleStageTrackPillInObs: state.handleToggleStageTrackPillInObs,
    handleToggleObsKeepMainWindowAnimation: state.handleToggleObsKeepMainWindowAnimation,
});
