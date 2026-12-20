// Copyright (c) 2026 chthollyphile
import { normalizeLyricRenderOverride } from '../../../utils/lyricRenderQuality';
import { snapResolutionToTexturePool } from '../pixi/pixiTextureBudget';
import { numberWithin } from '../tuningDefinition';
import { DEFAULT_HANABI_TUNING, type HanabiRenderQuality, type HanabiTuning } from './types';

// src/components/visualizer/hanabi/hanabiTuning.ts
// 花火 tuning 的歸一化與執行時分類：存檔、匯入、同步、滑塊拖動都經 normalizeHanabiTuning 補齊欄位、鉗住範圍；
// 執行時按 HANABI_LIVE_KEYS 區分「每幀現讀、改了立刻生效」與「烘焙進場景、改了要重建」的欄位。
// 畫質檔的數值也在這裡（純函式，執行時與單測共用）。

/** 螢幕密度最多按 2 倍算：煙花是成千上萬的小精靈，3 倍屏上滿解析度只換來更貴的填充。 */
const MAX_BASE_RESOLUTION = 2;

/** 花火自己的畫素密度（解析度倍數為 1 時就是它，和沒有這個設定時一樣）；字形圖集按渲染倍率除以它算出超取樣倍數。 */
export const resolveHanabiBaseResolution = (devicePixelRatio: number) => Math.min(MAX_BASE_RESOLUTION, Math.max(1, devicePixelRatio || 1));

const COLOR_MODES: HanabiTuning['colorMode'][] = ['theme', 'vivid', 'mixed'];
const RENDER_QUALITIES: HanabiRenderQuality[] = ['full', 'balanced', 'low'];

/** 任何存下來的值 → 完整、合法的 tuning（缺欄位走預設，越界鉗住）。 */
export const normalizeHanabiTuning = (raw: unknown): HanabiTuning => {
    const input = { ...DEFAULT_HANABI_TUNING, ...(raw && typeof raw === 'object' ? raw as Partial<HanabiTuning> : {}) };
    const d = DEFAULT_HANABI_TUNING;
    return {
        render: normalizeLyricRenderOverride(input.render),
        colorMode: COLOR_MODES.includes(input.colorMode) ? input.colorMode : d.colorMode,
        sparkAmount: numberWithin(input.sparkAmount, d.sparkAmount, 0, 2),
        ornamentAmount: numberWithin(input.ornamentAmount, d.ornamentAmount, 0, 2),
        textMotion: numberWithin(input.textMotion, d.textMotion, 0, 2),
        blockOpacity: numberWithin(input.blockOpacity, d.blockOpacity, 0, 1),
        riseSpeed: numberWithin(input.riseSpeed, d.riseSpeed, 0, 2),
        spin: numberWithin(input.spin, d.spin, 0, 2),
        ambient: numberWithin(input.ambient, d.ambient, 0, 2),
        glow: numberWithin(input.glow, d.glow, 0, 2),
        bloom: numberWithin(input.bloom, d.bloom, 0, 2),
        chorusBloom: numberWithin(input.chorusBloom, d.chorusBloom, 0, 2),
        launches: input.launches !== false,
        overlayFrame: input.overlayFrame !== false,
        textOnly: input.textOnly === true,
        sky: numberWithin(input.sky, d.sky, 0, 1),
        collage: numberWithin(input.collage, d.collage, 0, 2),
        renderQuality: RENDER_QUALITIES.includes(input.renderQuality) ? input.renderQuality : d.renderQuality,
    };
};

/**
 * 每幀現讀、改了不用重建場景的欄位（夜空、全屏輝光）；畫框另由 HANABI_OVERLAY_KEYS 決定是否重畫。
 * render（解析度 / 抗鋸齒）不經 setTuning：外殼把合出來的倍數和抗鋸齒另外推給執行時，而且每次歸一化都是新物件，按引用比會次次重建。
 */
const HANABI_LIVE_KEYS: ReadonlyArray<keyof HanabiTuning> = ['render', 'sky', 'overlayFrame', 'bloom', 'chorusBloom'];
/** 改了要重畫畫框的欄位。 */
export const HANABI_OVERLAY_KEYS: ReadonlyArray<keyof HanabiTuning> = ['overlayFrame', 'colorMode', 'textOnly'];

/** 兩份 tuning 之間有沒有烘焙進場景的欄位變了（變了就防抖重建場景與片尾卡）。 */
export const requiresHanabiSceneRebuild = (previous: HanabiTuning, next: HanabiTuning) => (
    (Object.keys(next) as Array<keyof HanabiTuning>).some(key => !HANABI_LIVE_KEYS.includes(key) && previous[key] !== next[key])
);

export const changedHanabiKeys = (previous: HanabiTuning, next: HanabiTuning, keys: ReadonlyArray<keyof HanabiTuning>) => (
    keys.some(key => previous[key] !== next[key])
);

// ─── 畫質檔 ────────────────────────────────────────────────────────────
// 只動開銷最大、又最不怕軟的那一塊：每個鏡頭煙花層上的輝光（離屏畫一遍煙花，再走一條整條降取樣鏈）。
// 煙花本來就是柔光，降解析度幾乎看不出來；字、色塊、拼貼和全屏輝光仍按滿解析度合成，歌詞保持清晰。

export interface HanabiQualityProfile {
    /** 煙花輝光相對渲染解析度的倍率（按軸）；畫素數是它的平方。 */
    glowScale: number;
    /** 環境粒子（星點、火星、遠方小煙花）數量倍率（乘在使用者設定上）。 */
    ambientScale: number;
}

/**
 * - full：與螢幕同分辨率（預設，畫面與沒有畫質檔時完全一樣）。
 * - balanced：煙花輝光每軸 0.7（畫素約 49%），輝光少降一級，寬度不變。
 * - low（省電）：煙花輝光每軸 0.5（畫素 25%），環境粒子 ×0.6。
 */
export const HANABI_QUALITY_PROFILES: Record<HanabiRenderQuality, HanabiQualityProfile> = {
    full: { glowScale: 1, ambientScale: 1 },
    balanced: { glowScale: 0.7, ambientScale: 1 },
    low: { glowScale: 0.5, ambientScale: 0.6 },
};

/** 煙花輝光的 filter 解析度：滿畫質時就是渲染解析度；降檔時乘倍率，再按 Pixi 紋理池的 2 的冪分桶往下吸附。 */
export const resolveHanabiGlowResolution = (width: number, height: number, renderResolution: number, quality: HanabiRenderQuality) => {
    const { glowScale } = HANABI_QUALITY_PROFILES[quality] ?? HANABI_QUALITY_PROFILES.full;
    if (glowScale >= 1) return renderResolution;
    return snapResolutionToTexturePool(width, height, renderResolution * glowScale);
};

/** 輸入已經降了 2^k 倍，bloom 就少降 k 級：最小一級的紋素（決定輝光多寬）才和滿畫質一樣大。 */
export const resolveHanabiGlowLevelDrop = (renderResolution: number, glowResolution: number) => (
    glowResolution > 0 && glowResolution < renderResolution
        ? Math.max(0, Math.round(Math.log2(renderResolution / glowResolution)))
        : 0
);

/** 煙花輝光 filter 的畫質引數（mg/glow.ts 的 HanabiGlowQuality）：滿畫質時 resolution 為 null，跟渲染解析度。 */
export const resolveHanabiGlowQuality = (width: number, height: number, renderResolution: number, quality: HanabiRenderQuality) => {
    const resolution = resolveHanabiGlowResolution(width, height, renderResolution, quality);
    return {
        resolution: resolution < renderResolution ? resolution : null,
        levelDrop: resolveHanabiGlowLevelDrop(renderResolution, resolution),
    };
};
