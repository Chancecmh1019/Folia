import type { LyricRenderOverride, LyricRenderScale } from '../../../types';
import { LYRIC_RENDER_SCALES, normalizeLyricRenderOverride } from '../../../utils/lyricRenderQuality';
import { defineVisualizerTuning, modNumber, MOD_SWITCH, modChoice, numberWithin, type StoredTuningFields } from '../tuningDefinition';
import {
    DEFAULT_NEBBIA_TUNING,
    NEBBIA_APPEAR_STYLES,
    NEBBIA_BEHIND,
    NEBBIA_FADE_STYLES,
    NEBBIA_LAYOUTS,
    NEBBIA_GLASS,
    NEBBIA_GLASS_FOR,
    NEBBIA_LIMITS,
    NEBBIA_RAIN,
    NEBBIA_SCENERY,
    type NebbiaNumberKey,
    type NebbiaTuning,
} from './types';

// src/components/visualizer/nebbia/tuning.ts
// 霧箋的 tuning：預設值、在設定 store 裡的欄位、存在哪。渲染器經 read() 從 tuning 包裡取（entry.tsx），沒有具名 prop。

declare module '../tuningDefinition' {
    interface VisualizerTuningSettings extends StoredTuningFields<'nebbiaTuning', 'handleSetNebbiaTuning', 'handleResetNebbiaTuning', NebbiaTuning> {}
}

/** 一組開關：只留認得的、按固定順序排，一個都沒有就用預設。 */
const subsetOf = <T extends string>(choices: readonly T[], value: unknown, fallback: T[]): T[] => {
    const picked = Array.isArray(value) ? choices.filter(c => value.includes(c)) : [];
    return picked.length ? picked : [...fallback];
};

/** 早期存的單選（appearMode / fadeMode）換成開關。 */
const LEGACY_APPEAR: Record<string, NebbiaTuning['appear']> = { auto: ['write', 'fade'], write: ['write'], fade: ['fade'] };
const LEGACY_FADE: Record<string, NebbiaTuning['fade']> = { fog: ['fog'], fingers: ['fingers'], mix: ['fog', 'fingers'] };

/**
 * 解析度與抗鋸齒（#929）。以前霧箋自己有一個解析度滑塊（`resolution`，0.5–2 倍，1 是原樣），現在換成了共用的
 * 「跟隨全域性 / 指定倍數」：存檔裡有 `render` 就只看它；只有舊的 `resolution`、又不是 1 時，換成最接近的倍數
 * （兩邊一樣近取大的那個，老使用者調高是想要更清楚），這樣調過的值保留下來；是 1 或沒有就跟隨全域性。
 */
const readRender = (render: unknown, legacyResolution: unknown): LyricRenderOverride => {
    if (render !== undefined) return normalizeLyricRenderOverride(render);
    const override = normalizeLyricRenderOverride(null);
    if (legacyResolution === undefined) return override;
    const resolution = numberWithin(legacyResolution, 1, 0.5, 2);
    if (resolution === 1) return override;
    const scale = LYRIC_RENDER_SCALES.reduce<LyricRenderScale>(
        (best, next) => (Math.abs(next - resolution) <= Math.abs(best - resolution) ? next : best),
        LYRIC_RENDER_SCALES[0],
    );
    return { ...override, scale };
};

/** 存著的值、匯入或同步來的值，讀成一份完整合法的 tuning：缺的、型別不對的用預設，數值夾進範圍。 */
export const normalizeNebbiaTuning = (stored: unknown): NebbiaTuning => {
    const values = (stored && typeof stored === 'object' ? stored : {}) as Partial<Record<keyof NebbiaTuning | 'appearMode' | 'fadeMode' | 'resolution', unknown>>;
    const base = DEFAULT_NEBBIA_TUNING;
    const numbers = Object.fromEntries((Object.keys(NEBBIA_LIMITS) as NebbiaNumberKey[]).map(key => [
        key,
        numberWithin(values[key], base[key], NEBBIA_LIMITS[key].min, NEBBIA_LIMITS[key].max),
    ])) as Pick<NebbiaTuning, NebbiaNumberKey>;
    const appear = values.appear ?? LEGACY_APPEAR[String(values.appearMode)];
    const fade = values.fade ?? LEGACY_FADE[String(values.fadeMode)];
    const behind = NEBBIA_BEHIND.find(b => b === values.behind) ?? base.behind;
    return {
        render: readRender(values.render, values.resolution),
        appear: subsetOf(NEBBIA_APPEAR_STYLES, appear, base.appear),
        fade: subsetOf(NEBBIA_FADE_STYLES, fade, base.fade),
        layouts: subsetOf(NEBBIA_LAYOUTS, values.layouts, base.layouts),
        behind,
        // 沒存過玻璃（舊的 tuning）時按窗外的預設搭配
        glass: NEBBIA_GLASS.find(g => g === values.glass) ?? NEBBIA_GLASS_FOR[behind] ?? base.glass,
        // 窗外可以全關：只有沒存過（舊的 tuning）才用預設
        scenery: Array.isArray(values.scenery) ? NEBBIA_SCENERY.filter(c => (values.scenery as unknown[]).includes(c)) : [...base.scenery],
        rain: NEBBIA_RAIN.find(r => r === values.rain) ?? base.rain,
        credits: typeof values.credits === 'boolean' ? values.credits : base.credits,
        ...numbers,
    };
};

export default defineVisualizerTuning<NebbiaTuning>({
    mode: 'nebbia',
    defaults: DEFAULT_NEBBIA_TUNING,
    // What mods may read and write (folium.visualizer.setTuning): the panel's own controls, without what the picture costs.
    modKeys: {
        behind: modChoice(NEBBIA_BEHIND),
        glass: modChoice(NEBBIA_GLASS),
        rain: modChoice(NEBBIA_RAIN),
        credits: MOD_SWITCH,
        ...Object.fromEntries(Object.entries(NEBBIA_LIMITS).map(([key, { min, max }]) => [key, modNumber(min, max)])),
        // A count of jellyfish: whole ones, as the panel's slider steps.
        jellies: modNumber(NEBBIA_LIMITS.jellies.min, NEBBIA_LIMITS.jellies.max, 1),
    },
    settingsKey: 'nebbiaTuning',
    settingsSetterKey: 'handleSetNebbiaTuning',
    settingsResetterKey: 'handleResetNebbiaTuning',
    storage: {
        key: 'nebbia_tuning',
        read: normalizeNebbiaTuning,
        // 先合併再歸一化：設定面板、匯入、同步走同一套校驗。
        // 匯入或同步來的舊配置只有 resolution、沒有 render：先遷成 render，不然 held 裡已有的 render 會把它蓋掉。
        merge: (held, patch) => {
            const legacyResolution = (patch as { resolution?: unknown }).resolution;
            const migrated = patch.render === undefined && legacyResolution !== undefined
                ? { ...patch, render: readRender(undefined, legacyResolution) }
                : patch;
            return normalizeNebbiaTuning({ ...held, ...migrated });
        },
        resetNotice: 'notifications.nebbiaReset',
    },
});
