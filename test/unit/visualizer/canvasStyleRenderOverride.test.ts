import { describe, expect, it } from 'vitest';
import cadenzaTuning from '@/components/visualizer/cadenza/tuning';
import dioramaTuning from '@/components/visualizer/diorama/tuning';
import fumeTuning from '@/components/visualizer/fume/tuning';
import monetTuning from '@/components/visualizer/monet/tuning';
import { DEFAULT_CADENZA_TUNING, DEFAULT_DIORAMA_TUNING, DEFAULT_FUME_TUNING, DEFAULT_MONET_TUNING } from '@/types';

// test/unit/visualizer/canvasStyleRenderOverride.test.ts
// 鏡臺、浮名、心象、莫奈 tuning 裡的解析度 / 抗鋸齒覆蓋（#929）：舊存檔沒有 render 就全跟隨全域性，
// 存著的 render 原樣讀回，不認識的值回退到「跟隨全域性」，改動只換 render 不碰別的項。

const GLOBAL = { scale: 'global', antialias: 'global' };

/** 四個樣式的 storage 放在一張表裡比，只看共同的形狀。 */
type HeldTuning = Record<string, unknown> & { render: unknown };
type TuningStorage = { read: (stored: unknown) => HeldTuning; merge: (held: HeldTuning, patch: Record<string, unknown>) => HeldTuning };

const styles = [
    { name: 'diorama', tuning: dioramaTuning, defaults: DEFAULT_DIORAMA_TUNING },
    { name: 'fume', tuning: fumeTuning, defaults: DEFAULT_FUME_TUNING },
    { name: 'cadenza', tuning: cadenzaTuning, defaults: DEFAULT_CADENZA_TUNING },
    { name: 'monet', tuning: monetTuning, defaults: DEFAULT_MONET_TUNING },
] as const;

describe.each(styles)('$name render override', ({ tuning, defaults }) => {
    const storage = tuning.storage as unknown as TuningStorage;
    const read = (stored: Record<string, unknown>) => storage.read(stored);

    it('follows the global level for an old save without render', () => {
        expect(read({}).render).toEqual(GLOBAL);
        expect(defaults.render).toEqual(GLOBAL);
    });

    it('reads a stored render back as it is', () => {
        expect(read({ render: { scale: 1.5, antialias: 'off' } }).render).toEqual({ scale: 1.5, antialias: 'off' });
        expect(read({ render: { scale: 0.5, antialias: 'global' } }).render).toEqual({ scale: 0.5, antialias: 'global' });
    });

    it('falls back to the global level for values it does not know', () => {
        expect(read({ render: { scale: 3, antialias: 'auto' } }).render).toEqual(GLOBAL);
        expect(read({ render: { scale: '2', antialias: true } }).render).toEqual(GLOBAL);
        expect(read({ render: 'high' }).render).toEqual(GLOBAL);
    });

    it('merges a change of render alone, keeping the rest of the tuning', () => {
        const held = read({});
        const merged = storage.merge(held, { render: { scale: 2, antialias: 'on' } });
        expect(merged.render).toEqual({ scale: 2, antialias: 'on' });
        expect({ ...merged, render: GLOBAL }).toEqual({ ...held, render: GLOBAL });
        // 不提 render 的改動不動它
        const { render: _render, ...rest } = held;
        expect(storage.merge(merged, rest).render).toEqual({ scale: 2, antialias: 'on' });
    });
});

describe('cadenza reset', () => {
    it('puts back only what its panel shows, keeping the fields only an import gives', () => {
        const storage = cadenzaTuning.storage!;
        const held = { ...DEFAULT_CADENZA_TUNING, fontScale: 1.4, widthRatio: 0.6, render: { scale: 2, antialias: 'global' } } as const;
        expect(storage.reset?.(held, DEFAULT_CADENZA_TUNING)).toEqual({ ...held, render: GLOBAL });
    });
});
