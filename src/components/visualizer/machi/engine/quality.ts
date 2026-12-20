import type { LyricRenderQuality, LyricRenderScale } from '../../../../types';
import { DEFAULT_LYRIC_RENDER_QUALITY, MAX_LYRIC_PIXEL_RATIO } from '../../../../utils/lyricRenderQuality';
import type { MachiAntialias, MachiDetailLevel, MachiQuality } from '../types';

// src/components/visualizer/machi/engine/quality.ts
// 畫質設定 → 實際用的渲染引數（純函式，執行時與單測共用）。
// 解析度、抗鋸齒可以「跟隨全域性」（「動畫與效能」裡歌詞畫布的擋位）：全域性倍數照用（大於 1 就是超取樣），全域性抗鋸齒開是 SMAA、關是關。
// 自動降級：幀時長期偏高時（門檻按螢幕的重新整理間隔算，stepMachiDegrade），執行時把“降了幾格”加一，這裡在使用者那套
// 設定上按固定順序一格格往下壓（超取樣 → 幾何邊緣的 MSAA → 輝光 → 倒影 → 景深離焦層 → 解析度 → 後期抗鋸齒 → 陰影，一輪壓完
// 再來一輪），已經壓不動的跳過；所以只會比使用者選的低，不會高。
// 按實測省得多少排（2026-11 在視網膜屏上量）：超取樣是兩倍的畫素；MSAA 在 WebGL 裡解析要單獨整屏讀一遍樣本，4 倍時每幀約
// 2–3 毫秒，是剩下各項裡最貴的；輝光、倒影、景深離焦層都在零點幾毫秒；陰影圖是靜態的（只在光變了時重畫），平時幾乎不花什麼，
// 關掉反而要重編全部材質的著色器，放到最後。
// 抗鋸齒：SMAA 是幾何邊緣的 MSAA 加最後一道 SMAA（墨線與雨絲是後期描的，MSAA 管不到）；FXAA 只有最後一道；
// 超取樣按 2 倍解析度畫（總畫素比封頂 3），瀏覽器縮回螢幕尺寸時自然平均，墨線按螢幕畫素取樣，不變細。
// 預覽（樣式小圖）：解析度固定 1，不做超取樣和 MSAA，陰影最多 1024，不開輝光，不自動降級，也不跟全域性擋位。

export type MachiPostAntialias = 'none' | 'fxaa' | 'smaa';

export interface MachiRenderQuality {
    pixelRatio: number;
    /** 場景目標的 MSAA 取樣數。 */
    samples: number;
    postAA: MachiPostAntialias;
    /** 墨線取樣的步長（內部畫素）：超取樣時按螢幕畫素取，線才不變細。 */
    inkScale: number;
    /** 0 是不投陰影。 */
    shadowMapSize: number;
    /** 0 是不畫倒影。 */
    reflectionScale: number;
    bloom: boolean;
    streaks: boolean;
    /** 景深的離焦層（tuning 的景深強度另算）。 */
    dof: boolean;
    /** 降級之後實際用的抗鋸齒方式。 */
    antialias: MachiAntialias;
    /** 降級之後實際用的解析度倍數。 */
    renderScale: LyricRenderScale;
    /** 實際壓下去了幾格（已經壓到底時比執行時要的少）。 */
    degrade: number;
}

export interface MachiRenderQualityOptions {
    degrade: number;
    devicePixelRatio: number;
    previewMode: boolean;
    /** 歌詞畫布的全域性擋位：解析度、抗鋸齒選了「跟隨全域性」時用它。 */
    global: LyricRenderQuality;
}

const SHADOW_MAP_SIZES: Record<MachiDetailLevel, number> = { off: 0, low: 1024, high: 2048 };
const REFLECTION_SCALES: Record<MachiDetailLevel, number> = { off: 0, low: 0.3, high: 0.5 };
/** 高 DPI 屏上解析度最多按 2 倍 CSS 畫素算；超取樣後總畫素比最多 3。 */
const MAX_DEVICE_RATIO = 2;
const MAX_SUPERSAMPLED_RATIO = MAX_LYRIC_PIXEL_RATIO;
const SUPERSAMPLE = 2;
const PREVIEW_PIXEL_RATIO = 1;
const SMAA_SAMPLES = 4;

const LEVEL_DOWN: Record<MachiDetailLevel, MachiDetailLevel> = { high: 'low', low: 'off', off: 'off' };
const POST_AA_DOWN: Partial<Record<MachiAntialias, MachiAntialias>> = { smaa: 'fxaa', fxaa: 'off' };
/** 不超取樣的解析度往下退一格（到 0.5 為止）；超取樣的倍數（大於 1）一格就退回 1，和「超取樣」抗鋸齒一樣。 */
const SCALE_DOWN: Partial<Record<LyricRenderScale, LyricRenderScale>> = { 1: 0.75, 0.75: 0.5 };

/** 跟隨全域性展開以後的一套具體設定。 */
interface Settled {
    renderScale: LyricRenderScale;
    antialias: MachiAntialias;
    /** SMAA 那檔裡幾何邊緣的 MSAA（降級時先退它，留著後期那道 SMAA）。 */
    msaa: boolean;
    shadows: MachiDetailLevel;
    reflections: MachiDetailLevel;
    glow: boolean;
    dof: boolean;
}

/** 降級的一格：把一項往下壓一檔；已經最低時返回 null（這格跳過）。 */
const DEGRADE_STEPS: ((settled: Settled) => Settled | null)[] = [
    s => {
        if (s.antialias === 'ssaa') return { ...s, antialias: 'smaa', msaa: true };
        return s.renderScale > 1 ? { ...s, renderScale: 1 } : null;
    },
    s => (s.antialias === 'smaa' && s.msaa ? { ...s, msaa: false } : null),
    s => (s.glow ? { ...s, glow: false } : null),
    s => (s.reflections !== 'off' ? { ...s, reflections: LEVEL_DOWN[s.reflections] } : null),
    s => (s.dof ? { ...s, dof: false } : null),
    s => {
        const lower = SCALE_DOWN[s.renderScale];
        return lower ? { ...s, renderScale: lower } : null;
    },
    s => {
        const lower = POST_AA_DOWN[s.antialias];
        return lower ? { ...s, antialias: lower } : null;
    },
    s => (s.shadows !== 'off' ? { ...s, shadows: LEVEL_DOWN[s.shadows] } : null),
];

/** 原來的門檻（60Hz 上約 48fps 以下）：按重新整理間隔算出來的門檻不比它高。 */
const DEGRADE_MAX_FRAME_MS = 21;
/**
 * 門檻最低到這裡（90fps）：144、165、240Hz 的屏按重新整理間隔乘 DEGRADE_SLACK 算只有 9.2、8.1、5.5 毫秒，100 多 fps 也要降，
 * 一路壓到底；重新整理率再高也只要求 90fps。
 */
const DEGRADE_MIN_FRAME_MS = 1000 / 90;
/**
 * 平均幀時超過一幀應有的間隔這麼多倍就算跟不上：120Hz 上約 11.1 毫秒（90fps 以下），視網膜屏上 4 倍 MSAA 的町景平時約 105fps，
 * 不動它；60Hz 上算出來比 21 毫秒高，仍按 21 毫秒，和原來一樣。
 */
const DEGRADE_SLACK = 1.33;
/** 連著這麼多次檢查都超過門檻才降一格（偶爾一下卡頓不算）。 */
const DEGRADE_SLOW_CHECKS = 2;
/** 降了一格之後平均幀時低於降級那次的這麼多倍，才算降級讓畫面變快了。 */
const DEGRADE_RELIEF = 0.95;
/**
 * 較慢那一成的幀間隔不超過較快那一成的這麼多倍，才算幀間隔擠在一起：螢幕卡著重新整理時幾乎每幀一樣長，
 * GPU 不夠時快慢混著（120Hz 上 16.7 和 25 交替）。
 */
const DEGRADE_STEADY = 1.2;

/** 自動降級在兩次檢查之間記著的東西。 */
export interface MachiDegradeState {
    /** 一幀應有的間隔（毫秒；0 是還沒見過幀）。 */
    refresh: number;
    /** 連著幾次超過門檻。 */
    slowChecks: number;
    /** 剛降過一格時，降級那次的平均幀時（毫秒；0 是沒有），降級後的第一次檢查拿它比一次。 */
    degradedAverage: number;
    /** 認定是螢幕卡著重新整理時的那個間隔（毫秒；0 是沒有）：之後一幀應有的間隔不再比它短，換屏、改幀率上限時隨整份狀態清掉。 */
    displayFloor: number;
}

/** 換到別的屏上（重新整理率可能不一樣）、改了幀率上限時也從這裡重新來。 */
export const createMachiDegradeState = (): MachiDegradeState => ({ refresh: 0, slowChecks: 0, degradedAverage: 0, displayFloor: 0 });

/** 幀時門檻（毫秒）：一幀應有的間隔乘 DEGRADE_SLACK，不低於 90fps 的幀時，不超過原來的 21 毫秒。 */
export const resolveMachiDegradeThreshold = (refresh: number) => (
    refresh > 0 ? Math.min(DEGRADE_MAX_FRAME_MS, Math.max(DEGRADE_MIN_FRAME_MS, refresh * DEGRADE_SLACK)) : DEGRADE_MAX_FRAME_MS
);

/**
 * 自動降級的一次檢查（純函式）：intervals 是這段時間的幀間隔。
 * 一幀應有的間隔（螢幕的重新整理間隔，開了幀率上限就是實際跑出來的間隔）取這段裡較快那一成的幀間隔，和以前檢查見過的取小的：
 * 不能只看這一段——高刷屏上幾乎每幀都趕不上重新整理時（120Hz 上穩定 55fps），這一段較快的幀也是兩個重新整理間隔，門檻跟著翻倍，
 * 反而不降。視窗挪到別的屏上時以前見過的就不對了，由外面換一份新的狀態（createMachiDegradeState）。
 * 螢幕自己降了重新整理率（Windows 的動態重新整理率、macOS 的低電量模式）從幀間隔上看和趕不上一樣，取小的就一直按原來的重新整理算、一路降到底：
 * 所以剛降過一格之後的第一次檢查，平均幀時要是沒比降級那次明顯變快、幀間隔又擠在一起，卡住的就不是渲染而是螢幕的重新整理，
 * 一幀應有的間隔改成這一段較快那一成的幀間隔，並且記成下限（displayFloor）：動態重新整理率偶爾升回去一下，較快的幀也不會把它拉回來、
 * 再白降一格。只比這一次，下一次檢查不再拿降級那次的平均比。幀間隔穩定在兩個重新整理間隔的 GPU 不夠從幀間隔上分不出來，
 * 也按螢幕卡著算，不再往下降（和原來固定 21 毫秒的門檻一樣）。
 */
export const stepMachiDegrade = (state: MachiDegradeState, intervals: readonly number[]) => {
    const sorted = [...intervals].sort((a, b) => a - b);
    const fast = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
    const slow = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
    const average = intervals.reduce((sum, value) => sum + value, 0) / Math.max(1, intervals.length);
    const displayLimited = state.degradedAverage > 0 && average >= state.degradedAverage * DEGRADE_RELIEF && slow <= fast * DEGRADE_STEADY;
    const displayFloor = displayLimited ? fast : state.displayFloor;
    const learned = state.refresh > 0 && !displayLimited ? Math.min(state.refresh, fast) : fast;
    const refresh = Math.max(learned, displayFloor);
    const threshold = resolveMachiDegradeThreshold(refresh);
    if (average <= threshold) return { state: { refresh, slowChecks: 0, degradedAverage: 0, displayFloor }, degrade: false, average, threshold };
    const slowChecks = state.slowChecks + 1;
    if (slowChecks < DEGRADE_SLOW_CHECKS) return { state: { refresh, slowChecks, degradedAverage: 0, displayFloor }, degrade: false, average, threshold };
    return { state: { refresh, slowChecks: 0, degradedAverage: average, displayFloor }, degrade: true, average, threshold };
};

/** 把「跟隨全域性」換成全域性擋位裡的具體值。 */
const settle = (quality: MachiQuality, global: LyricRenderQuality): Settled => ({
    renderScale: quality.renderScale === 'global' ? global.scale : quality.renderScale,
    antialias: quality.antialias === 'global' ? (global.antialias === 'off' ? 'off' : 'smaa') : quality.antialias,
    msaa: true,
    shadows: quality.shadows,
    reflections: quality.reflections,
    glow: quality.glow,
    dof: true,
});

export const resolveMachiRenderQuality = (quality: MachiQuality, options: MachiRenderQualityOptions): MachiRenderQuality => {
    // 預覽不跟全域性擋位：跟隨全域性的兩項按全域性的預設值（1 倍、SMAA）算，和別的樣式的預覽一樣保持原樣。
    let settled = settle(quality, options.previewMode ? DEFAULT_LYRIC_RENDER_QUALITY : options.global);
    const wanted = quality.adaptive && !options.previewMode ? Math.max(0, Math.floor(options.degrade)) : 0;
    let degrade = 0;
    // 按順序轉圈，壓不動的格跳過；整整一圈都壓不動就到底了。
    for (let index = 0, idle = 0; degrade < wanted && idle < DEGRADE_STEPS.length; index += 1) {
        const next = DEGRADE_STEPS[index % DEGRADE_STEPS.length]!(settled);
        if (next) {
            settled = next;
            degrade += 1;
            idle = 0;
        } else {
            idle += 1;
        }
    }
    let { antialias, shadows, glow, renderScale } = settled;
    if (options.previewMode) {
        if (antialias === 'ssaa') antialias = 'smaa';
        if (shadows === 'high') shadows = 'low';
        glow = false;
        renderScale = 1;
    }
    const device = Math.min(Math.max(1, options.devicePixelRatio || 1), MAX_DEVICE_RATIO);
    // 不超取樣時的內部畫素比（墨線的取樣步長按它算）；倍數大於 1 是超取樣，和「超取樣」抗鋸齒一樣處理。
    const base = options.previewMode ? PREVIEW_PIXEL_RATIO : device * Math.min(1, renderScale);
    const scaled = renderScale > 1 ? Math.max(base, Math.min(base * renderScale, MAX_SUPERSAMPLED_RATIO)) : base;
    const pixelRatio = antialias === 'ssaa' ? Math.max(scaled, Math.min(scaled * SUPERSAMPLE, MAX_SUPERSAMPLED_RATIO)) : scaled;
    return {
        pixelRatio,
        samples: antialias === 'smaa' && settled.msaa && !options.previewMode ? SMAA_SAMPLES : 0,
        postAA: antialias === 'fxaa' ? 'fxaa' : antialias === 'smaa' ? 'smaa' : 'none',
        inkScale: pixelRatio / base,
        shadowMapSize: SHADOW_MAP_SIZES[shadows],
        reflectionScale: REFLECTION_SCALES[settled.reflections],
        bloom: glow,
        streaks: glow,
        dof: settled.dof,
        antialias,
        renderScale,
        degrade,
    };
};
