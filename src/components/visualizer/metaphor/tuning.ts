import { normalizeLyricRenderOverride } from '../../../utils/lyricRenderQuality';
import { defineVisualizerTuning, modNumber, MOD_SWITCH, numberWithin } from '../tuningDefinition';
import { DEFAULT_METAPHOR_TUNING, METAPHOR_BOOLEAN_KEYS, METAPHOR_LIMITS, type MetaphorBooleanKey, type MetaphorNumberKey, type MetaphorTuning } from './types';

// src/components/visualizer/metaphor/tuning.ts
// 隱喻的 tuning：預設值、在設定 store 裡的欄位、存在哪。渲染器經 read() 從 tuning 包裡取（entry.tsx），沒有具名 prop。

declare module '../tuningDefinition' {
    interface VisualizerTuningSettings {
        metaphorTuning: MetaphorTuning;
        handleSetMetaphorTuning: (patch: Partial<MetaphorTuning>) => void;
        handleResetMetaphorTuning: () => void;
    }
}

/** 存著的值、匯入或同步來的值，讀成一份完整合法的 tuning：缺的、型別不對的用預設，數值夾進範圍。 */
export const normalizeMetaphorTuning = (stored: unknown): MetaphorTuning => {
    const values = (stored && typeof stored === 'object' ? stored : {}) as Partial<Record<keyof MetaphorTuning, unknown>>;
    const base = DEFAULT_METAPHOR_TUNING;
    const numbers = Object.fromEntries((Object.keys(METAPHOR_LIMITS) as MetaphorNumberKey[]).map(key => [
        key,
        numberWithin(values[key], base[key], METAPHOR_LIMITS[key].min, METAPHOR_LIMITS[key].max),
    ])) as Pick<MetaphorTuning, MetaphorNumberKey>;
    const switches = Object.fromEntries(METAPHOR_BOOLEAN_KEYS.map(key => [
        key,
        typeof values[key] === 'boolean' ? values[key] : base[key],
    ])) as Pick<MetaphorTuning, MetaphorBooleanKey>;
    return { render: normalizeLyricRenderOverride(values.render), ...numbers, ...switches };
};

export default defineVisualizerTuning<MetaphorTuning>({
    mode: 'metaphor',
    defaults: DEFAULT_METAPHOR_TUNING,
    // What mods may read and write (folium.visualizer.setTuning): the panel's own controls, without what the picture costs.
    modKeys: {
        ...Object.fromEntries(Object.entries(METAPHOR_LIMITS).map(([key, { min, max }]) => [key, modNumber(min, max)])),
        negative: MOD_SWITCH,
        flip: MOD_SWITCH,
        keywordColors: MOD_SWITCH,
        transitions: MOD_SWITCH,
    },
    settingsKey: 'metaphorTuning',
    settingsSetterKey: 'handleSetMetaphorTuning',
    settingsResetterKey: 'handleResetMetaphorTuning',
    storage: {
        key: 'metaphor_tuning',
        read: normalizeMetaphorTuning,
        // 先合併再歸一化：設定面板、匯入、同步、Folium 走同一套校驗。
        merge: (held, patch) => normalizeMetaphorTuning({ ...held, ...patch }),
        resetNotice: 'notifications.metaphorReset',
    },
});
