import type { LyricAntialias, LyricRenderOverride, LyricRenderQuality, LyricRenderScale } from '../types';

// src/utils/lyricRenderQuality.ts
// 歌詞畫布的解析度與抗鋸齒（#929）：「動畫與效能」裡一個全域性擋位，用 canvas / WebGL 畫的歌詞樣式各自有一份覆蓋，
// 預設「跟隨全域性」。這裡是純函式：校驗存著的值、合出一個樣式實際用的那一組、按樣式自己的預設畫素密度算出渲染倍率。
// 全域性擋位存在 useVisualizerSettingsStore，樣式的覆蓋存在樣式自己的 tuning 裡，模組經 folium.visualizer 讀寫全域性擋位。

export const LYRIC_RENDER_QUALITY_STORAGE_KEY = 'lyric_render_quality';

export const LYRIC_RENDER_SCALES = [0.5, 0.75, 1, 1.5, 2] as const satisfies readonly LyricRenderScale[];
export const LYRIC_ANTIALIAS_MODES = ['auto', 'on', 'off'] as const satisfies readonly LyricAntialias[];
/** 樣式覆蓋裡抗鋸齒的取值（「自動」只在全域性擋位裡有：就是跟著樣式自己的預設）。 */
export const LYRIC_ANTIALIAS_OVERRIDES = ['global', 'on', 'off'] as const satisfies readonly LyricRenderOverride['antialias'][];

/** 預設就是各樣式原來的樣子：解析度不加不減，抗鋸齒按樣式自己的預設。 */
export const DEFAULT_LYRIC_RENDER_QUALITY: LyricRenderQuality = { scale: 1, antialias: 'auto' };
export const DEFAULT_LYRIC_RENDER_OVERRIDE: LyricRenderOverride = { scale: 'global', antialias: 'global' };

/** Presets only change the global canvas defaults, not per-style overrides or motion settings. */
export const LYRIC_RENDER_PRESETS = {
    economy: { scale: 0.75, antialias: 'off' },
    balanced: DEFAULT_LYRIC_RENDER_QUALITY,
    detail: { scale: 1.5, antialias: 'on' },
} as const satisfies Record<string, LyricRenderQuality>;

export type LyricRenderPreset = keyof typeof LYRIC_RENDER_PRESETS;
export const LYRIC_RENDER_PRESET_IDS = ['economy', 'balanced', 'detail'] as const satisfies readonly LyricRenderPreset[];

export const identifyLyricRenderPreset = (quality: LyricRenderQuality): LyricRenderPreset | 'custom' => (
    LYRIC_RENDER_PRESET_IDS.find(id => {
        const preset = LYRIC_RENDER_PRESETS[id];
        return preset.scale === quality.scale && preset.antialias === quality.antialias;
    }) ?? 'custom'
);

/** 超取樣後的渲染倍率最多到這麼大（2 倍屏上再超取樣 2 倍會是 4，視訊記憶體和填充率都吃不消）。 */
export const MAX_LYRIC_PIXEL_RATIO = 3;

export const isLyricRenderScale = (value: unknown): value is LyricRenderScale => (LYRIC_RENDER_SCALES as readonly unknown[]).includes(value);

/** 存著的（或模組給的）全域性擋位讀成合法值，缺的、不認識的取預設。 */
export const normalizeLyricRenderQuality = (raw: unknown): LyricRenderQuality => {
    const input = raw && typeof raw === 'object' ? raw as Partial<Record<keyof LyricRenderQuality, unknown>> : {};
    return {
        scale: isLyricRenderScale(input.scale) ? input.scale : DEFAULT_LYRIC_RENDER_QUALITY.scale,
        antialias: (LYRIC_ANTIALIAS_MODES as readonly unknown[]).includes(input.antialias) ? input.antialias as LyricAntialias : DEFAULT_LYRIC_RENDER_QUALITY.antialias,
    };
};

/** 樣式 tuning 裡存著的覆蓋讀成合法值；沒有這一項（舊的存檔）就是全跟隨全域性。 */
export const normalizeLyricRenderOverride = (raw: unknown): LyricRenderOverride => {
    const input = raw && typeof raw === 'object' ? raw as Partial<Record<keyof LyricRenderOverride, unknown>> : {};
    return {
        scale: isLyricRenderScale(input.scale) ? input.scale : 'global',
        antialias: input.antialias === 'on' || input.antialias === 'off' ? input.antialias : 'global',
    };
};

/** 一個樣式實際用的解析度倍數與抗鋸齒：覆蓋裡寫了具體值就用它，否則用全域性擋位。 */
export const resolveLyricRenderQuality = (global: LyricRenderQuality, override?: LyricRenderOverride | null): LyricRenderQuality => ({
    scale: override && override.scale !== 'global' ? override.scale : global.scale,
    antialias: override && override.antialias !== 'global' ? override.antialias : global.antialias,
});

/**
 * 渲染倍率：樣式自己的預設畫素密度（base，各樣式原來怎麼算還怎麼算）乘上解析度倍數，最多 MAX_LYRIC_PIXEL_RATIO；
 * 預設密度本來就超過上限時不再往上加，但縮小照樣生效。
 */
export const resolveLyricPixelRatio = (base: number, scale: LyricRenderScale, max = MAX_LYRIC_PIXEL_RATIO) => {
    const safeBase = Number.isFinite(base) && base > 0 ? base : 1;
    const ratio = safeBase * scale;
    return scale > 1 ? Math.max(safeBase, Math.min(ratio, max)) : ratio;
};

/** 抗鋸齒開不開：auto 用樣式自己的預設。 */
export const resolveLyricAntialias = (antialias: LyricAntialias, styleDefault: boolean) => (
    antialias === 'auto' ? styleDefault : antialias === 'on'
);

/** 面板和命令面板裡顯示的解析度倍數（“1.5×”）。 */
export const formatLyricRenderScale = (scale: LyricRenderScale) => `${scale}×`;
