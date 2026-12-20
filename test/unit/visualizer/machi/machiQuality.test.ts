import { describe, expect, it } from 'vitest';
import { createMachiDegradeState, resolveMachiDegradeThreshold, resolveMachiRenderQuality, stepMachiDegrade } from '@/components/visualizer/machi/engine/quality';
import { DEFAULT_MACHI_QUALITY, MACHI_QUALITY_PRESETS, type MachiQuality } from '@/components/visualizer/machi/types';
import type { LyricRenderQuality } from '@/types';
import { DEFAULT_LYRIC_RENDER_QUALITY } from '@/utils/lyricRenderQuality';

// test/unit/visualizer/machi/machiQuality.test.ts
// 町景的畫質 → 渲染引數：各檔、各種抗鋸齒算出來的東西；超取樣的畫素比與封頂；解析度、抗鋸齒跟隨全域性擋位；自動降級只會比
// 使用者選的低、按順序一格格壓（省得多的先退，陰影最後）、壓到底就停；關了自動降級不壓；預覽（樣式小圖）的限制。

const at = (quality: MachiQuality, degrade = 0, devicePixelRatio = 1, previewMode = false, global: LyricRenderQuality = DEFAULT_LYRIC_RENDER_QUALITY) => (
    resolveMachiRenderQuality(quality, { degrade, devicePixelRatio, previewMode, global })
);

describe('resolveMachiRenderQuality', () => {
    it('turns the presets into render parameters', () => {
        // 高檔跟隨全域性：全域性擋位預設時是 1 倍 + SMAA（MSAA×4 加 SMAA），和原來的高檔一樣。
        expect(at(DEFAULT_MACHI_QUALITY)).toEqual({
            pixelRatio: 1, samples: 4, postAA: 'smaa', inkScale: 1, shadowMapSize: 2048, reflectionScale: 0.5,
            bloom: true, streaks: true, dof: true, antialias: 'smaa', renderScale: 1, degrade: 0,
        });
        expect(at({ ...MACHI_QUALITY_PRESETS.balanced, adaptive: true })).toMatchObject({ samples: 0, postAA: 'fxaa', shadowMapSize: 1024, reflectionScale: 0.3, bloom: true });
        expect(at({ ...MACHI_QUALITY_PRESETS.low, adaptive: true })).toMatchObject({ pixelRatio: 0.75, samples: 0, postAA: 'none', shadowMapSize: 0, reflectionScale: 0, bloom: false, streaks: false });
    });

    it('anti-aliases each way', () => {
        const with_ = (antialias: MachiQuality['antialias']) => at({ ...DEFAULT_MACHI_QUALITY, antialias });
        expect(with_('off')).toMatchObject({ samples: 0, postAA: 'none', inkScale: 1, pixelRatio: 1 });
        expect(with_('fxaa')).toMatchObject({ samples: 0, postAA: 'fxaa', inkScale: 1, pixelRatio: 1 });
        expect(with_('smaa')).toMatchObject({ samples: 4, postAA: 'smaa', inkScale: 1, pixelRatio: 1 });
        expect(with_('ssaa')).toMatchObject({ samples: 0, postAA: 'none', inkScale: 2, pixelRatio: 2 });
    });

    it('supersamples twice the pixels up to a total ratio of 3, and samples ink per screen pixel', () => {
        const ssaa = { ...DEFAULT_MACHI_QUALITY, antialias: 'ssaa' as const };
        expect(at(ssaa, 0, 1)).toMatchObject({ pixelRatio: 2, inkScale: 2 });
        expect(at(ssaa, 0, 1.25)).toMatchObject({ pixelRatio: 2.5, inkScale: 2 });
        expect(at(ssaa, 0, 2)).toMatchObject({ pixelRatio: 3, inkScale: 1.5 });
        // 高 DPI 屏最多按 2 倍算。
        expect(at(ssaa, 0, 3)).toMatchObject({ pixelRatio: 3, inkScale: 1.5 });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 3)).toMatchObject({ pixelRatio: 2 });
        expect(at({ ...ssaa, renderScale: 0.5 }, 0, 1)).toMatchObject({ pixelRatio: 1, inkScale: 2 });
    });

    it('scales the resolution by the share of screen pixels', () => {
        expect(at({ ...DEFAULT_MACHI_QUALITY, renderScale: 0.75 }, 0, 2).pixelRatio).toBe(1.5);
        expect(at({ ...DEFAULT_MACHI_QUALITY, renderScale: 0.5 }, 0, 1).pixelRatio).toBe(0.5);
    });

    it('follows the global lyric canvas setting where it is told to', () => {
        // 全域性倍數大於 1：按超取樣畫，封頂 3，墨線按螢幕畫素取樣。
        expect(at(DEFAULT_MACHI_QUALITY, 0, 1, false, { scale: 2, antialias: 'auto' })).toMatchObject({ pixelRatio: 2, inkScale: 2, samples: 4, renderScale: 2 });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 2, false, { scale: 2, antialias: 'auto' })).toMatchObject({ pixelRatio: 3, inkScale: 1.5 });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 1, false, { scale: 0.5, antialias: 'on' })).toMatchObject({ pixelRatio: 0.5, antialias: 'smaa' });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 1, false, { scale: 1, antialias: 'off' })).toMatchObject({ samples: 0, postAA: 'none', antialias: 'off' });
        // 選了具體值的不跟。
        expect(at({ ...DEFAULT_MACHI_QUALITY, renderScale: 0.75, antialias: 'fxaa' }, 0, 1, false, { scale: 2, antialias: 'off' })).toMatchObject({ pixelRatio: 0.75, postAA: 'fxaa' });
    });

    it('degrades one notch at a time in order, cheapest savings last, never above the chosen settings', () => {
        const steps = Array.from({ length: 14 }, (_, degrade) => at(DEFAULT_MACHI_QUALITY, degrade));
        const picked = steps.map(step => [step.dof, step.samples, step.reflectionScale, step.bloom, step.pixelRatio, step.antialias, step.shadowMapSize, step.degrade]);
        expect(picked.slice(0, 8)).toEqual([
            [true, 4, 0.5, true, 1, 'smaa', 2048, 0],
            // 沒有超取樣可退：第一格是幾何邊緣的 MSAA（後期 SMAA 留著）。
            [true, 0, 0.5, true, 1, 'smaa', 2048, 1],
            [true, 0, 0.5, false, 1, 'smaa', 2048, 2],
            [true, 0, 0.3, false, 1, 'smaa', 2048, 3],
            [false, 0, 0.3, false, 1, 'smaa', 2048, 4],
            [false, 0, 0.3, false, 0.75, 'smaa', 2048, 5],
            [false, 0, 0.3, false, 0.75, 'fxaa', 2048, 6],
            // 陰影最後。
            [false, 0, 0.3, false, 0.75, 'fxaa', 1024, 7],
        ]);
        // 第二圈：倒影關掉，解析度到一半，抗鋸齒關掉，陰影關掉；之後壓不動了。
        expect(steps[11]).toMatchObject({ reflectionScale: 0, shadowMapSize: 0, pixelRatio: 0.5, antialias: 'off', degrade: 11 });
        expect(steps[13]).toEqual(steps[11]);
        // 每一格都不比前一格高。
        steps.slice(1).forEach((step, index) => {
            const before = steps[index]!;
            expect(step.pixelRatio).toBeLessThanOrEqual(before.pixelRatio);
            expect(step.samples).toBeLessThanOrEqual(before.samples);
            expect(step.reflectionScale).toBeLessThanOrEqual(before.reflectionScale);
            expect(step.shadowMapSize).toBeLessThanOrEqual(before.shadowMapSize);
            expect(Number(step.bloom)).toBeLessThanOrEqual(Number(before.bloom));
        });
    });

    it('drops supersampling first, then the geometry MSAA', () => {
        const ssaa = { ...DEFAULT_MACHI_QUALITY, antialias: 'ssaa' as const };
        const ratios = Array.from({ length: 8 }, (_, degrade) => [at(ssaa, degrade).pixelRatio, at(ssaa, degrade).antialias, at(ssaa, degrade).samples]);
        expect(ratios).toEqual([
            [2, 'ssaa', 0], [1, 'smaa', 4], [1, 'smaa', 0], [1, 'smaa', 0], [1, 'smaa', 0], [1, 'smaa', 0], [0.75, 'smaa', 0], [0.75, 'fxaa', 0],
        ]);
        // 全域性倍數的超取樣也是一格退回 1 倍。
        const global = { scale: 2, antialias: 'auto' } as const;
        expect([0, 1, 2].map(degrade => at(DEFAULT_MACHI_QUALITY, degrade, 1, false, global).pixelRatio)).toEqual([2, 1, 1]);
    });

    it('skips notches that are already at the bottom', () => {
        const low = { ...MACHI_QUALITY_PRESETS.low, adaptive: true };
        // 低檔只剩景深離焦層、解析度（0.75 → 0.5）可以壓。
        expect(at(low, 1)).toMatchObject({ dof: false, pixelRatio: 0.75, degrade: 1 });
        expect(at(low, 2)).toMatchObject({ dof: false, pixelRatio: 0.5, degrade: 2 });
        expect(at(low, 5)).toMatchObject({ degrade: 2 });
    });

    it('ignores the degrade count when auto-degrade is off', () => {
        const fixed = { ...DEFAULT_MACHI_QUALITY, adaptive: false };
        expect(at(fixed, 6)).toEqual(at(fixed, 0));
        expect(at(fixed, 6).degrade).toBe(0);
    });

    it('keeps previews small and cheap, whatever the global setting says', () => {
        const preview = at({ ...DEFAULT_MACHI_QUALITY, antialias: 'ssaa' }, 4, 2, true);
        expect(preview).toMatchObject({ pixelRatio: 1, samples: 0, postAA: 'smaa', inkScale: 1, shadowMapSize: 1024, bloom: false, streaks: false, dof: true, degrade: 0 });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 2, true)).toMatchObject({ pixelRatio: 1, samples: 0, postAA: 'smaa' });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 2, true, { scale: 2, antialias: 'on' })).toMatchObject({ pixelRatio: 1, inkScale: 1 });
        expect(at(DEFAULT_MACHI_QUALITY, 0, 1, true, { scale: 1, antialias: 'off' })).toMatchObject({ postAA: 'smaa', antialias: 'smaa' });
    });

    it('sets the degrade threshold from the display refresh, between 90 fps and the old 21 ms', () => {
        expect(resolveMachiDegradeThreshold(8.33)).toBeCloseTo(1000 / 90, 2);
        expect(resolveMachiDegradeThreshold(10)).toBeCloseTo(13.3, 2);
        expect(resolveMachiDegradeThreshold(16.67)).toBe(21);
        expect(resolveMachiDegradeThreshold(25)).toBe(21);
        expect(resolveMachiDegradeThreshold(0)).toBe(21);
    });

    it('asks no more than 90 fps of a 144 Hz or 240 Hz display', () => {
        expect(resolveMachiDegradeThreshold(1000 / 144)).toBeCloseTo(1000 / 90, 2);
        expect(resolveMachiDegradeThreshold(1000 / 240)).toBeCloseTo(1000 / 90, 2);
        // 240Hz 上穩定 120fps：不降。
        const step = stepMachiDegrade(createMachiDegradeState(), Array.from({ length: 120 }, (_, i) => (i % 2 === 0 ? 1000 / 240 : 1000 / 80)));
        expect(step).toMatchObject({ degrade: false, state: { slowChecks: 0 } });
    });

    it('degrades after two slow checks, keeping the fastest refresh seen so far', () => {
        const frames = (fast: number, slow: number, slowEvery: number) => Array.from({ length: 120 }, (_, i) => (i % slowEvery === 0 ? slow : fast));
        // 120Hz、每十幀掉一幀（約 109fps）：不降。
        let step = stepMachiDegrade(createMachiDegradeState(), frames(8.33, 16.67, 10));
        expect(step).toMatchObject({ degrade: false, state: { slowChecks: 0 } });
        expect(step.state.refresh).toBeCloseTo(8.33);
        // 之後每幀都趕不上（穩定 60fps，這一段較快的幀也是 16.67）：門檻仍按 120Hz 算，連著兩次就降。
        const at60 = Array.from({ length: 120 }, () => 16.67);
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: false, state: { slowChecks: 1 } });
        expect(step.state.refresh).toBeCloseTo(8.33);
        expect(step.threshold).toBeCloseTo(1000 / 90, 2);
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: true, state: { slowChecks: 0 } });
        expect(step.state.refresh).toBeCloseTo(8.33);
        expect(step.state.degradedAverage).toBeCloseTo(16.67);
    });

    it('takes the display as slowed down when a step down did not speed the frames up', () => {
        // 120Hz 上學到 8.33，螢幕自己降到 60Hz（動態重新整理率、低電量）：兩次檢查後降了一格。
        let step = stepMachiDegrade(createMachiDegradeState(), Array.from({ length: 120 }, () => 8.33));
        const at60 = Array.from({ length: 120 }, () => 16.67);
        step = stepMachiDegrade(step.state, at60);
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: true });
        // 降了一格還是 16.67：卡住的是重新整理，按 60Hz 重新認，門檻回到 21 毫秒，不再降。
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: false, threshold: 21, state: { slowChecks: 0, degradedAverage: 0 } });
        expect(step.state.displayFloor).toBeCloseTo(16.67);
        expect(step.state.refresh).toBeCloseTo(16.67);
        for (let check = 0; check < 6; check += 1) {
            step = stepMachiDegrade(step.state, at60);
            expect(step.degrade).toBe(false);
        }
    });

    it('keeps the learned refresh when a step down did speed the frames up, and compares only once', () => {
        let step = stepMachiDegrade(createMachiDegradeState(), Array.from({ length: 120 }, () => 8.33));
        const at60 = Array.from({ length: 120 }, () => 16.67);
        step = stepMachiDegrade(step.state, at60);
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: true });
        // 降了一格到 80fps：確實變快了，仍按 8.33 判斷（門檻約 11.1，80fps 仍算慢）。
        const at80 = Array.from({ length: 120 }, () => 12.5);
        step = stepMachiDegrade(step.state, at80);
        expect(step).toMatchObject({ degrade: false, state: { slowChecks: 1, degradedAverage: 0 } });
        expect(step.state.refresh).toBeCloseTo(8.33);
        expect(step.threshold).toBeCloseTo(1000 / 90, 2);
        // 下一次又慢回 60fps：不再拿降級那次的平均比，照舊按 8.33 判斷，降。
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: true });
        expect(step.threshold).toBeCloseTo(1000 / 90, 2);
    });

    it('does not loosen the refresh when the GPU falls short on a 120 Hz display', () => {
        // 120Hz 上學到 8.33，之後 GPU 不夠，幀對齊到重新整理間隔的整數倍：16.67 和 25 交替（約 48fps），較快那一成是 16.67。
        let step = stepMachiDegrade(createMachiDegradeState(), Array.from({ length: 120 }, () => 8.33));
        const uneven = Array.from({ length: 120 }, (_, i) => (i % 2 === 0 ? 16.67 : 25));
        step = stepMachiDegrade(step.state, uneven);
        step = stepMachiDegrade(step.state, uneven);
        expect(step).toMatchObject({ degrade: true });
        // 降的這一格省得很少，沒變快：但間隔快慢混著，不是螢幕卡著重新整理，不放寬，接著降。
        step = stepMachiDegrade(step.state, uneven);
        expect(step).toMatchObject({ degrade: false, state: { slowChecks: 1, displayFloor: 0 } });
        expect(step.state.refresh).toBeCloseTo(8.33);
        expect(step.threshold).toBeCloseTo(1000 / 90, 2);
        step = stepMachiDegrade(step.state, uneven);
        expect(step).toMatchObject({ degrade: true });
    });

    it('holds the slowed-down display refresh when a dynamic refresh rate briefly goes back up', () => {
        let step = stepMachiDegrade(createMachiDegradeState(), Array.from({ length: 120 }, () => 8.33));
        const at60 = Array.from({ length: 120 }, () => 16.67);
        step = stepMachiDegrade(step.state, at60);
        step = stepMachiDegrade(step.state, at60);
        expect(step).toMatchObject({ degrade: true });
        step = stepMachiDegrade(step.state, at60);
        expect(step.state.displayFloor).toBeCloseTo(16.67);
        // 之後螢幕時不時升回 120Hz 一小會兒（一段裡一成半的幀是 8.33）：較快的幀不把重新整理拉回 8.33，不再白降。
        const burst = Array.from({ length: 120 }, (_, i) => (i < 18 ? 8.33 : 16.67));
        let degrades = 0;
        for (let round = 0; round < 6; round += 1) {
            for (const frames of [at60, at60, at60, burst]) {
                step = stepMachiDegrade(step.state, frames);
                if (step.degrade) degrades += 1;
            }
        }
        expect(degrades).toBe(0);
        expect(step.threshold).toBe(21);
    });

    it('keeps the 21 ms threshold at 60 Hz and before any frame', () => {
        const step = stepMachiDegrade(createMachiDegradeState(), Array.from({ length: 120 }, (_, i) => (i % 5 === 0 ? 33.3 : 16.67)));
        expect(step).toMatchObject({ degrade: false, threshold: 21 });
        expect(stepMachiDegrade(createMachiDegradeState(), [])).toMatchObject({ degrade: false, threshold: 21 });
    });
});
