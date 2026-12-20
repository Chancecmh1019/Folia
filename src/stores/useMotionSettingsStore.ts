import { create } from 'zustand';
import { getStoredBoolean, setStoredBoolean } from './storagePrimitives';

// src/stores/useMotionSettingsStore.ts
// 降低動態效果的顯式控制面。
//
// 這裡存在的理由是 issue #370：Windows 的「動畫效果」一關，Chromium 就讓
// `prefers-reduced-motion: reduce` 命中，佇列拼貼的展開、相機飛行、入場波整套退化成瞬移，
// 使用者既沒有提示也沒有覆蓋入口，只能懷疑是應用壞了。所以動效不再無條件跟隨系統偏好：
// 預設全開，要降級得自己在實驗室設定或命令面板裡點。
//
// 刻意不進外觀配置的匯入匯出（buildVisualSettingsConfig）：短碼和 OBS 連結是拿來分享一套外觀的，
// 而「要不要降低動態效果」是接收者自己的無障礙偏好。匯入別人的主題順手把自己的動畫關掉是 bug，
// 不是功能。GridViewSettingsSection 出於同樣的理由留在 payload 之外。
//
// `followSystemReducedMotion` 是留給真正需要無障礙的人的兜底 —— 不給這個開關，這次改動等於
// 單方面把系統偏好廢掉了。它預設關閉，只有主動開啟才恢復舊行為。

/** 一個可以單獨降級的動效面。每個 id 對應一組使用者能指認出來的介面動畫。 */
export type MotionSurfaceId =
    | 'lattice'
    | 'transitionOverlay'
    | 'collectionMorph'
    | 'monetBackground'
    | 'uiMicroMotion'
    | 'settingsScroll';

export const MOTION_SURFACE_IDS = [
    'lattice',
    'transitionOverlay',
    'collectionMorph',
    'monetBackground',
    'uiMicroMotion',
    'settingsScroll',
] as const satisfies readonly MotionSurfaceId[];

export const SYSTEM_REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

// 每個 key 都寫成獨立常量而不是模板拼出來：dev/dedicatus/storageKeys/scanStorageKeys.mjs 的掃描器讀的是原始碼裡的
// 字面量，模板拼出來的 key 它看不見，而看不見的改名會靜默丟掉使用者的選擇（快照和設定目錄都靠這個掃描）。
const FOLLOW_SYSTEM_KEY = 'reduce_motion_follow_system';
const LATTICE_KEY = 'reduce_motion_lattice';
const TRANSITION_OVERLAY_KEY = 'reduce_motion_transitionOverlay';
const COLLECTION_MORPH_KEY = 'reduce_motion_collectionMorph';
const MONET_BACKGROUND_KEY = 'reduce_motion_monetBackground';
const UI_MICRO_MOTION_KEY = 'reduce_motion_uiMicroMotion';
const SETTINGS_SCROLL_KEY = 'reduce_motion_settingsScroll';

const SURFACE_STORAGE_KEYS: Record<MotionSurfaceId, string> = {
    lattice: LATTICE_KEY,
    transitionOverlay: TRANSITION_OVERLAY_KEY,
    collectionMorph: COLLECTION_MORPH_KEY,
    monetBackground: MONET_BACKGROUND_KEY,
    uiMicroMotion: UI_MICRO_MOTION_KEY,
    settingsScroll: SETTINGS_SCROLL_KEY,
};

const readSystemPreference = () => (
    typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(SYSTEM_REDUCED_MOTION_QUERY).matches
);

const readStoredSurfaces = (): Record<MotionSurfaceId, boolean> => (
    Object.fromEntries(
        MOTION_SURFACE_IDS.map(surface => [surface, getStoredBoolean(SURFACE_STORAGE_KEYS[surface], false)]),
    ) as Record<MotionSurfaceId, boolean>
);

export type MotionSettingsState = {
    /** 每個面自己的降級開關，全部預設 false，即完整動效。 */
    reducedMotionSurfaces: Record<MotionSurfaceId, boolean>;
    /** 開啟後系統偏好重新參與判定；預設關閉，這正是 #370 要解決的事。 */
    followSystemReducedMotion: boolean;
    /** 系統當前的偏好，由模組級監聽寫入，不由 UI 直接改。 */
    systemPrefersReducedMotion: boolean;

    handleToggleReducedMotionSurface: (surface: MotionSurfaceId, enabled: boolean) => void;
    handleToggleFollowSystemReducedMotion: (enabled: boolean) => void;
    setSystemPrefersReducedMotion: (matches: boolean) => void;
};

export const useMotionSettingsStore = create<MotionSettingsState>(set => ({
    reducedMotionSurfaces: readStoredSurfaces(),
    followSystemReducedMotion: getStoredBoolean(FOLLOW_SYSTEM_KEY, false),
    systemPrefersReducedMotion: readSystemPreference(),

    handleToggleReducedMotionSurface: (surface, enabled) => {
        set(state => ({ reducedMotionSurfaces: { ...state.reducedMotionSurfaces, [surface]: enabled } }));
        setStoredBoolean(SURFACE_STORAGE_KEYS[surface], enabled);
    },
    handleToggleFollowSystemReducedMotion: (enabled) => {
        set({ followSystemReducedMotion: enabled });
        setStoredBoolean(FOLLOW_SYSTEM_KEY, enabled);
    },
    setSystemPrefersReducedMotion: (matches) => set({ systemPrefersReducedMotion: matches }),
}));

/**
 * 某個動效面此刻是否應該降級。自己的開關優先，系統偏好只在使用者主動選擇跟隨時才參與。
 *
 * 寫成接 state 的純函式而不是 hook，是因為 CSS 屬性同步和命令面板這些地方要在 React 之外讀它。
 */
export const resolveReducedMotion = (
    state: Pick<MotionSettingsState, 'reducedMotionSurfaces' | 'followSystemReducedMotion' | 'systemPrefersReducedMotion'>,
    surface: MotionSurfaceId,
): boolean => (
    state.reducedMotionSurfaces[surface]
    || (state.followSystemReducedMotion && state.systemPrefersReducedMotion)
);

/** 當前處於降級狀態的面，拼成 `data-reduce-motion` 用的空格分隔串。空串表示全部完整播放。 */
export const selectReducedSurfaceList = (
    state: Pick<MotionSettingsState, 'reducedMotionSurfaces' | 'followSystemReducedMotion' | 'systemPrefersReducedMotion'>,
): string => MOTION_SURFACE_IDS.filter(surface => resolveReducedMotion(state, surface)).join(' ');

/**
 * 把降級狀態寫到 `<html data-reduce-motion="...">`，供純 CSS 的動效讀取。
 *
 * CSS 裡原來寫的是 `@media (prefers-reduced-motion: reduce)`，媒體查詢讀不到 store，所以改成
 * `[data-reduce-motion~="lattice"]` 這類屬性選擇器 —— `~=` 匹配空格分隔的詞，一個屬性就能帶多個面。
 */
const syncMotionSurfaceAttribute = (state: MotionSettingsState): void => {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const reducedSurfaces = selectReducedSurfaceList(state);
    if (reducedSurfaces) {
        document.documentElement.setAttribute('data-reduce-motion', reducedSurfaces);
    } else {
        document.documentElement.removeAttribute('data-reduce-motion');
    }
};

/** 非響應式讀取，給只在動畫啟動那一刻取值的命令式程式碼用。 */
export const readReducedMotion = (surface: MotionSurfaceId): boolean => (
    resolveReducedMotion(useMotionSettingsStore.getState(), surface)
);

// 系統偏好只需要一份監聽。掛在模組級而不是某個元件裡：它跟任何一棵子樹的生命週期都無關，
// 而且 CSS 屬性同步也要在沒有元件掛載的時候讀到正確的值。
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const query = window.matchMedia(SYSTEM_REDUCED_MOTION_QUERY);
    query.addEventListener('change', event => {
        useMotionSettingsStore.getState().setSystemPrefersReducedMotion(event.matches);
    });
}

// 屬性同步同樣掛在模組級，而不是某個根元件的 effect 裡：bootstrap 按 URL 掛的是主視窗、遠端控制視窗
// 或 OBS 源之一，遠端視窗的進度輝光也讀這個屬性，只在 App 裡同步的話它永遠拿不到。import 時先寫一次，
// 第一幀就是對的，不會先閃一下完整動效再降級。
syncMotionSurfaceAttribute(useMotionSettingsStore.getState());
useMotionSettingsStore.subscribe(syncMotionSurfaceAttribute);
