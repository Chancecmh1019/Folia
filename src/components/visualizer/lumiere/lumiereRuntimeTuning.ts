// Copyright (c) 2026 chthollyphile
import type { LumiereRenderQuality, LumiereTuning, LyricRenderScale } from '../../../types';
import { resolveLyricPixelRatio } from '../../../utils/lyricRenderQuality';
import { snapResolutionToTexturePool } from '../pixi/pixiTextureBudget';
import type { LumiereProgramOptions } from './lumiereProgram';
import type { LumiereSceneTuning } from './types';

// src/components/visualizer/lumiere/lumiereRuntimeTuning.ts
// 使用者 tuning（LumiereTuning）→ 場景 tuning（LumiereSceneTuning）的對映、畫質檔的數值，以及哪些改動要重建場景。
// 純函式，不碰 Pixi，執行時與單測共用。
//
// 畫質檔只動開銷最大的那一塊：圖形組（光場著色器 + 煙霧 fbm + 圖形組 bloom 的整條降取樣鏈）。
// 圖形組本來就是整屏的柔光與煙霧，低頻為主，降解析度幾乎看不出來；文字組、畫框和片尾卡的字仍按滿解析度
// 光柵化與合成，所以歌詞保持清晰。見 resolveLumiereGraphicsResolution。
//
// 解析度倍數（#929，全域性擋位 / 樣式覆蓋）先乘在渲染解析度上（resolveLumiereScaledRenderResolution），
// 畫質檔再從乘過的渲染解析度往下降圖形組：兩者相乘，互不覆蓋。

export interface LumiereQualityProfile {
    /** 圖形組相對渲染解析度的倍率（按軸）；畫素數是它的平方。 */
    graphicsScale: number;
    /** 煙霧噪聲倍頻數上限（使用者設定更低時按使用者的）。 */
    maxFogOctaves: number;
    /** 浮塵數量倍率（乘在使用者設定上）。 */
    moteScale: number;
}

/**
 * 三檔的數值：
 * - full：圖形組與螢幕同分辨率，倍頻按使用者設定（2..6）。
 * - balanced：圖形組每軸 0.7（畫素約 49%），倍頻 ≤ 4。bloom 按對數就近減一級（不減會寬 1.43 倍，
 *   減一級窄到 0.71 倍，後者更近），輝光略收、開銷再降一截。
 * - low（省電）：圖形組每軸 0.5（畫素 25%），倍頻 ≤ 3，浮塵 ×0.6。解析度正好減半，bloom 少降一級，
 *   最小一級與 full 完全同尺寸，輝光寬度不變。
 */
export const LUMIERE_QUALITY_PROFILES: Record<LumiereRenderQuality, LumiereQualityProfile> = {
    full: { graphicsScale: 1, maxFogOctaves: 6, moteScale: 1 },
    balanced: { graphicsScale: 0.7, maxFogOctaves: 4, moteScale: 1 },
    low: { graphicsScale: 0.5, maxFogOctaves: 3, moteScale: 0.6 },
};

/** 渲染解析度上限：再高的螢幕也按 2 倍畫，4K / 高 DPI 下整屏光場的開銷是按畫素數漲的。 */
export const LUMIERE_MAX_RENDER_RESOLUTION = 2;

/** 畫布（文字、畫框）的渲染解析度：devicePixelRatio 鉗在 1..2。 */
export const resolveLumiereRenderResolution = (devicePixelRatio: number | undefined) => {
    const ratio = typeof devicePixelRatio === 'number' && Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1;
    return Math.min(LUMIERE_MAX_RENDER_RESOLUTION, Math.max(1, ratio));
};

/**
 * 實際的渲染解析度：上面的 base（dpr 鉗在 1..2）乘上使用者選的解析度倍數（>1 時封頂 3，見 utils/lyricRenderQuality.ts）。
 * 倍數為 1 時與沒有這個設定時完全一樣。
 */
export const resolveLumiereScaledRenderResolution = (devicePixelRatio: number | undefined, scale: LyricRenderScale) => (
    resolveLyricPixelRatio(resolveLumiereRenderResolution(devicePixelRatio), scale)
);

/**
 * 圖形組 filter 的解析度：滿畫質時就是渲染解析度；降檔時乘上倍率，再按 Pixi 紋理池的 2 的冪分桶往下吸附
 * （pixiTextureBudget.ts：最多再讓 25%，換一個小一號的桶）。吸附只對圖形組做——它是柔光，軟一點看不出來；
 * 文字不吸附，保證清晰。
 */
export const resolveLumiereGraphicsResolution = (
    width: number,
    height: number,
    renderResolution: number,
    quality: LumiereRenderQuality,
) => {
    const { graphicsScale } = LUMIERE_QUALITY_PROFILES[quality];
    if (graphicsScale >= 1) return renderResolution;
    return snapResolutionToTexturePool(width, height, renderResolution * graphicsScale);
};

/**
 * 圖形組解析度降了多少，bloom 就少降幾級：bloom 每級是上一級的一半解析度，輸入已經降了 2^k 倍時去掉 k 級，
 * 最小一級的紋素（決定輝光有多寬）才和滿畫質一樣大。
 */
export const resolveLumiereBloomLevelDrop = (renderResolution: number, graphicsResolution: number) => (
    graphicsResolution > 0 && graphicsResolution < renderResolution
        ? Math.max(0, Math.round(Math.log2(renderResolution / graphicsResolution)))
        : 0
);

export interface LumiereSceneTuningContext {
    /** false 時不畫歌詞：背景歌詞碎片也關掉（它們是歌詞的字），光照照常。 */
    showText: boolean;
}

/** 使用者 tuning → 場景 tuning。畫質檔在這裡折進倍頻與浮塵；「僅顯示歌詞文字」即場景的 textOnly。 */
export const toLumiereSceneTuning = (
    tuning: LumiereTuning,
    context: LumiereSceneTuningContext,
): LumiereSceneTuning => {
    const profile = LUMIERE_QUALITY_PROFILES[tuning.renderQuality] ?? LUMIERE_QUALITY_PROFILES.full;
    return {
        lightIntensity: tuning.lightIntensity,
        audioResponse: tuning.audioResponse,
        fogDensity: tuning.fogDensity,
        darkField: tuning.darkField,
        moteAmount: tuning.moteAmount * profile.moteScale,
        bloom: tuning.bloom,
        textBloom: tuning.textBloom,
        unlitOpacity: tuning.unlitOpacity,
        windowNeighbors: tuning.windowNeighbors,
        decay: tuning.decay,
        echo: context.showText ? tuning.echo : 0,
        fogOctaves: Math.min(tuning.fogOctaves, profile.maxFogOctaves),
        lineArt: tuning.lineArt,
        frontBokeh: tuning.frontBokeh,
        trails: tuning.trails,
        hideTrails: tuning.hideTrails,
        overlayFrame: tuning.overlayFrame,
        textOnly: tuning.textOnly,
        keywordColors: tuning.keywordColors,
        themeIcons: tuning.themeIcons,
        themeColorMix: tuning.themeColorMix,
    };
};

/**
 * 每幀才讀的欄位：直接改執行時持有的那份 tuning 物件就生效，不必重建。
 * （光強、隨音樂、煙霧濃度、未唱字透明度、倍頻在 scene.update 裡現讀；暗場強度由執行時的暗場層每幀現讀。）
 */
export const LUMIERE_LIVE_SCENE_KEYS = [
    'lightIntensity',
    'audioResponse',
    'fogDensity',
    'darkField',
    'unlitOpacity',
    'fogOctaves',
    'hideTrails',
] as const satisfies readonly (keyof LumiereSceneTuning)[];

/**
 * 改變編譯結果的欄位：既不是每幀現讀，也不是場景重建——程式本身要重新編譯（VisualizerLumiere 的 useMemo），
 * 新程式經 swapSong 的同曲替換路徑交給執行時（commitSong 清掉場景快取，下一幀按新程式建），不重建 WebGL 上下文。
 * 軌跡過渡把整首歌編成一個單元，所以它在這裡，不在場景 tuning 裡。
 */
export const LUMIERE_COMPILE_KEYS = ['seamlessTransitions'] as const satisfies readonly (keyof LumiereTuning)[];

/** 使用者 tuning → 編譯選項（只取 LUMIERE_COMPILE_KEYS 裡的欄位）。 */
export const resolveLumiereCompileOptions = (
    tuning: Pick<LumiereTuning, typeof LUMIERE_COMPILE_KEYS[number]>,
): Pick<LumiereProgramOptions, 'seamless'> => ({ seamless: tuning.seamlessTransitions });

/** 兩個 bloom 倍率：強度直接寫進現有 filter 的 options；只有跨過 0（要掛 / 摘 filter）時才重建。 */
const crossesZero = (previous: number, next: number) => (previous > 0) !== (next > 0);

/**
 * 場景建置時烘焙進去的欄位變了，快取的場景就得重建（執行時會防抖）。畫框只在 overlay 裡，不算。
 */
export const requiresLumiereSceneRebuild = (previous: LumiereSceneTuning, next: LumiereSceneTuning) => (
    previous.moteAmount !== next.moteAmount
    || previous.windowNeighbors !== next.windowNeighbors
    || previous.decay !== next.decay
    || previous.echo !== next.echo
    || previous.lineArt !== next.lineArt
    || previous.frontBokeh !== next.frontBokeh
    || previous.trails !== next.trails
    || previous.textOnly !== next.textOnly
    || previous.keywordColors !== next.keywordColors
    || previous.themeIcons !== next.themeIcons
    // 調色盤在建場景時算好（光色、字色、線稿與關鍵字的混色都從它來）。
    || previous.themeColorMix !== next.themeColorMix
    || crossesZero(previous.bloom, next.bloom)
    || crossesZero(previous.textBloom, next.textBloom)
);
