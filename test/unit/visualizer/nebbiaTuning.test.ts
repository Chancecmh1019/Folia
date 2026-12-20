import { describe, expect, it } from 'vitest';
import nebbiaTuning, { normalizeNebbiaTuning } from '@/components/visualizer/nebbia/tuning';
import { DEFAULT_NEBBIA_TUNING } from '@/components/visualizer/nebbia/types';

// test/unit/visualizer/nebbiaTuning.test.ts
// 霧箋 tuning 的解析度一項（#929）：舊存檔的 resolution 滑塊值換成共用的解析度倍數，新存檔的 render 原樣讀回。

const GLOBAL = { scale: 'global', antialias: 'global' } as const;

describe('nebbia render override', () => {
    it('follows the global level when nothing about resolution is stored', () => {
        expect(normalizeNebbiaTuning({}).render).toEqual(GLOBAL);
        expect(normalizeNebbiaTuning(null).render).toEqual(GLOBAL);
        expect(normalizeNebbiaTuning({ mist: 0.5 })).toEqual({ ...DEFAULT_NEBBIA_TUNING, mist: 0.5 });
    });

    it('follows the global level for an old save whose resolution is 1', () => {
        expect(normalizeNebbiaTuning({ resolution: 1 }).render).toEqual(GLOBAL);
    });

    it('turns an old resolution other than 1 into the nearest scale', () => {
        const scaleOf = (resolution: unknown) => normalizeNebbiaTuning({ resolution }).render.scale;
        expect(scaleOf(0.5)).toBe(0.5);
        expect(scaleOf(0.75)).toBe(0.75);
        expect(scaleOf(1.5)).toBe(1.5);
        expect(scaleOf(2)).toBe(2);
        // 兩邊一樣近取大的那個
        expect(scaleOf(1.25)).toBe(1.5);
        expect(scaleOf(1.75)).toBe(2);
        expect(scaleOf(0.6)).toBe(0.5);
        // 越界的先夾進舊滑塊的範圍（0.5–2），不是數就當 1
        expect(scaleOf(0)).toBe(0.5);
        expect(scaleOf(9)).toBe(2);
        expect(scaleOf('2')).toBe('global');
        expect(normalizeNebbiaTuning({ resolution: 1.5 }).render.antialias).toBe('global');
    });

    it('reads a stored render as it is and ignores an old resolution beside it', () => {
        expect(normalizeNebbiaTuning({ render: { scale: 0.75, antialias: 'global' } }).render).toEqual({ scale: 0.75, antialias: 'global' });
        expect(normalizeNebbiaTuning({ render: GLOBAL, resolution: 2 }).render).toEqual(GLOBAL);
    });

    it('falls back to global for values it does not know', () => {
        expect(normalizeNebbiaTuning({ render: { scale: 1.25, antialias: 'auto' } }).render).toEqual(GLOBAL);
        expect(normalizeNebbiaTuning({ render: 'sharp' }).render).toEqual(GLOBAL);
    });

    it('does not keep the old resolution field in what it reads', () => {
        expect(normalizeNebbiaTuning({ resolution: 1.5 })).not.toHaveProperty('resolution');
    });

    it('migrates an old resolution laid onto a held render by an import or a sync', () => {
        const held = normalizeNebbiaTuning({});
        const merge = nebbiaTuning.storage!.merge;
        // 舊版匯出的配置：只有 resolution，沒有 render
        expect(merge(held, { resolution: 2 } as Partial<typeof held>).render).toEqual({ scale: 2, antialias: 'global' });
        expect(merge(held, { resolution: 1 } as Partial<typeof held>).render).toEqual(GLOBAL);
        // 新版匯出的 render 照舊蓋過 held 的
        expect(merge({ ...held, render: { scale: 0.5, antialias: 'global' } }, { render: GLOBAL }).render).toEqual(GLOBAL);
        // 帶 render 的 patch 不理旁邊的舊 resolution
        expect(merge(held, { render: GLOBAL, resolution: 2 } as Partial<typeof held>).render).toEqual(GLOBAL);
        // 沒提解析度的 patch 不動 held 的 render
        expect(merge({ ...held, render: { scale: 1.5, antialias: 'global' } }, { mist: 0.5 } as Partial<typeof held>).render).toEqual({ scale: 1.5, antialias: 'global' });
    });
});
