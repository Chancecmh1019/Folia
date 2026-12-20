import { DEFAULT_LUMIERE_TUNING, type LumiereRenderQuality, type LumiereTuning } from '../types';
import { normalizeLyricRenderOverride } from './lyricRenderQuality';

// src/utils/lumiereTuning.ts
// 繪光 tuning 的歸一化：localStorage、同步、外觀短碼 / JSON 匯入和 store setter 共用同一套鉗制規則。

const clampNumber = (value: unknown, fallback: number, min: number, max: number) => (
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(max, Math.max(min, value))
        : fallback
);

const pickBoolean = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

const RENDER_QUALITIES: readonly LumiereRenderQuality[] = ['full', 'balanced', 'low'];

/**
 * 把任意輸入收斂成合法的 LumiereTuning：數值鉗到各自區間，缺失或型別不對的欄位回落到預設值，
 * 列舉只認已知取值。輸入不是物件時直接返回預設值。
 */
export const normalizeLumiereTuning = (value: unknown): LumiereTuning => {
    const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const d = DEFAULT_LUMIERE_TUNING;
    const fogOctaves = clampNumber(raw.fogOctaves, d.fogOctaves, 2, 6);
    return {
        // 解析度與抗鋸齒的覆蓋（#929）：舊存檔沒有這一項就是全跟隨全域性。
        render: normalizeLyricRenderOverride(raw.render),
        lightIntensity: clampNumber(raw.lightIntensity, d.lightIntensity, 0.3, 2),
        audioResponse: clampNumber(raw.audioResponse, d.audioResponse, 0, 2),
        fogDensity: clampNumber(raw.fogDensity, d.fogDensity, 0, 2),
        darkField: clampNumber(raw.darkField, d.darkField, 0, 1),
        moteAmount: clampNumber(raw.moteAmount, d.moteAmount, 0, 2),
        bloom: clampNumber(raw.bloom, d.bloom, 0, 2),
        textBloom: clampNumber(raw.textBloom, d.textBloom, 0, 2),
        unlitOpacity: clampNumber(raw.unlitOpacity, d.unlitOpacity, 0.05, 0.6),
        windowNeighbors: raw.windowNeighbors === 1 || raw.windowNeighbors === 2 ? raw.windowNeighbors : d.windowNeighbors,
        decay: clampNumber(raw.decay, d.decay, 0, 2),
        echo: clampNumber(raw.echo, d.echo, 0, 2),
        fogOctaves: Math.round(fogOctaves),
        lineArt: pickBoolean(raw.lineArt, d.lineArt),
        frontBokeh: pickBoolean(raw.frontBokeh, d.frontBokeh),
        trails: pickBoolean(raw.trails, d.trails),
        hideTrails: pickBoolean(raw.hideTrails, d.hideTrails),
        seamlessTransitions: pickBoolean(raw.seamlessTransitions, d.seamlessTransitions),
        overlayFrame: pickBoolean(raw.overlayFrame, d.overlayFrame),
        textOnly: pickBoolean(raw.textOnly, d.textOnly),
        keywordColors: pickBoolean(raw.keywordColors, d.keywordColors),
        themeIcons: pickBoolean(raw.themeIcons, d.themeIcons),
        themeColorMix: clampNumber(raw.themeColorMix, d.themeColorMix, 0, 1),
        renderQuality: RENDER_QUALITIES.includes(raw.renderQuality as LumiereRenderQuality)
            ? raw.renderQuality as LumiereRenderQuality
            : d.renderQuality,
    };
};
