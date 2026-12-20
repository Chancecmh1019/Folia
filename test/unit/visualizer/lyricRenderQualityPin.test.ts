import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LyricRenderQualityGlobalContext, LyricRenderQualityPinContext } from '@/components/visualizer/renderQuality/lyricRenderQualityPin';
import { useLyricRenderQuality } from '@/components/visualizer/renderQuality/useLyricRenderQuality';
import type { LyricRenderOverride } from '@/types';
import { DEFAULT_LYRIC_RENDER_QUALITY } from '@/utils/lyricRenderQuality';

// test/unit/visualizer/lyricRenderQualityPin.test.ts
// 影片匯出釘住歌詞畫布的渲染質量：釘住時樣式拿到的就是釘住的那組（1×、各樣式預設的抗鋸齒），全域性擋位和樣式覆蓋都不算；
// 沒釘時照常是全域性疊覆蓋。（服務端渲染裡 store 讀的是初始值，所以這裡只拿覆蓋來分辨釘沒釘。）

const probe = (override: LyricRenderOverride, pinned: boolean) => {
    const Probe = () => JSON.stringify(useLyricRenderQuality(override));
    const element = createElement(Probe);
    const html = renderToString(pinned ? createElement(LyricRenderQualityPinContext.Provider, { value: DEFAULT_LYRIC_RENDER_QUALITY }, element) : element);
    return JSON.parse(html.replace(/&quot;/g, '"'));
};

describe('lyric render quality given from outside (the OBS page)', () => {
    // OBS 頁面經配置碼帶來全域性擋位：它替換全域性擋位，樣式自己的覆蓋照常生效（和釘住不同）
    const probeGiven = (override: LyricRenderOverride | null) => {
        const Probe = () => JSON.stringify(useLyricRenderQuality(override));
        const html = renderToString(createElement(LyricRenderQualityGlobalContext.Provider, { value: { scale: 1.5, antialias: 'off' } }, createElement(Probe)));
        return JSON.parse(html.replace(/&quot;/g, '"'));
    };

    it('uses the given global, and the style override still wins', () => {
        expect(probeGiven(null)).toEqual({ scale: 1.5, antialias: 'off' });
        expect(probeGiven({ scale: 0.75, antialias: 'on' })).toEqual({ scale: 0.75, antialias: 'on' });
    });
});

describe('lyric render quality pin', () => {
    it('ignores the style override while pinned', () => {
        const override = { scale: 0.75, antialias: 'on' } as const;
        expect(probe(override, false)).toEqual({ scale: 0.75, antialias: 'on' });
        expect(probe(override, true)).toEqual(DEFAULT_LYRIC_RENDER_QUALITY);
        expect(probe({ scale: 2, antialias: 'off' }, true)).toEqual(DEFAULT_LYRIC_RENDER_QUALITY);
    });
});
