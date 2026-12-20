// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readStoredLyricRenderQuality } from '@/stores/visualizerSettingsPersistence';
import {
    DEFAULT_LYRIC_RENDER_QUALITY,
    identifyLyricRenderPreset,
    LYRIC_RENDER_PRESETS,
    LYRIC_RENDER_QUALITY_STORAGE_KEY,
    normalizeLyricRenderOverride,
    normalizeLyricRenderQuality,
    resolveLyricAntialias,
    resolveLyricPixelRatio,
    resolveLyricRenderQuality,
} from '@/utils/lyricRenderQuality';

// test/unit/visualizer/lyricRenderQuality.test.ts
// 歌詞畫布的解析度與抗鋸齒（#929）：全域性擋位與樣式覆蓋的讀取、合併，渲染倍率的封頂，抗鋸齒的「自動」。

describe('lyric render quality', () => {
    afterEach(() => localStorage.removeItem(LYRIC_RENDER_QUALITY_STORAGE_KEY));

    it('reads the stored global setting, falling back field by field', () => {
        expect(readStoredLyricRenderQuality()).toEqual(DEFAULT_LYRIC_RENDER_QUALITY);
        localStorage.setItem(LYRIC_RENDER_QUALITY_STORAGE_KEY, JSON.stringify({ scale: 1.5, antialias: 'off' }));
        expect(readStoredLyricRenderQuality()).toEqual({ scale: 1.5, antialias: 'off' });
        localStorage.setItem(LYRIC_RENDER_QUALITY_STORAGE_KEY, JSON.stringify({ scale: 3, antialias: 'on' }));
        expect(readStoredLyricRenderQuality()).toEqual({ scale: 1, antialias: 'on' });
        localStorage.setItem(LYRIC_RENDER_QUALITY_STORAGE_KEY, '{not json');
        expect(readStoredLyricRenderQuality()).toEqual(DEFAULT_LYRIC_RENDER_QUALITY);
        expect(normalizeLyricRenderQuality(null)).toEqual(DEFAULT_LYRIC_RENDER_QUALITY);
    });

    it.each(Object.entries(LYRIC_RENDER_PRESETS))('recognizes %s after reloading saved settings', (id, preset) => {
        localStorage.setItem(LYRIC_RENDER_QUALITY_STORAGE_KEY, JSON.stringify(preset));
        expect(identifyLyricRenderPreset(readStoredLyricRenderQuality())).toBe(id);
    });

    it('keeps independent adjustments as custom without changing baseline or style overrides', () => {
        expect(LYRIC_RENDER_PRESETS.balanced).toEqual(DEFAULT_LYRIC_RENDER_QUALITY);
        expect(identifyLyricRenderPreset({ scale: 1.5, antialias: 'auto' })).toBe('custom');
        expect(identifyLyricRenderPreset({ scale: 1, antialias: 'off' })).toBe('custom');
        expect(resolveLyricRenderQuality(LYRIC_RENDER_PRESETS.economy, { scale: 1, antialias: 'on' }))
            .toEqual({ scale: 1, antialias: 'on' });
    });

    it('reads a style override, following the global setting where it says nothing', () => {
        expect(normalizeLyricRenderOverride(undefined)).toEqual({ scale: 'global', antialias: 'global' });
        expect(normalizeLyricRenderOverride({ scale: 0.75, antialias: 'off' })).toEqual({ scale: 0.75, antialias: 'off' });
        // 全域性擋位才有「自動」，樣式覆蓋裡不認。
        expect(normalizeLyricRenderOverride({ scale: '2', antialias: 'auto' })).toEqual({ scale: 'global', antialias: 'global' });
    });

    it('lets an override win field by field', () => {
        const global = { scale: 2, antialias: 'auto' } as const;
        expect(resolveLyricRenderQuality(global, null)).toEqual(global);
        expect(resolveLyricRenderQuality(global, { scale: 0.5, antialias: 'global' })).toEqual({ scale: 0.5, antialias: 'auto' });
        expect(resolveLyricRenderQuality(global, { scale: 'global', antialias: 'on' })).toEqual({ scale: 2, antialias: 'on' });
    });

    it('multiplies the style base, capping supersampling at 3 but never going below the base', () => {
        expect(resolveLyricPixelRatio(1, 1)).toBe(1);
        expect(resolveLyricPixelRatio(2, 0.5)).toBe(1);
        expect(resolveLyricPixelRatio(1, 2)).toBe(2);
        expect(resolveLyricPixelRatio(2, 1.5)).toBe(3);
        expect(resolveLyricPixelRatio(2, 2)).toBe(3);
        // 預設密度本來就過了上限：不再加，但也不壓下來。
        expect(resolveLyricPixelRatio(3.5, 2)).toBe(3.5);
        expect(resolveLyricPixelRatio(Number.NaN, 1)).toBe(1);
    });

    it('keeps the style default when anti-aliasing is auto', () => {
        expect(resolveLyricAntialias('auto', true)).toBe(true);
        expect(resolveLyricAntialias('auto', false)).toBe(false);
        expect(resolveLyricAntialias('on', false)).toBe(true);
        expect(resolveLyricAntialias('off', true)).toBe(false);
    });
});
