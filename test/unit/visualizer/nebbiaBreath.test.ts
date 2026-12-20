// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NebbiaBreathMask, type NebbiaBreath } from '@/components/visualizer/nebbia/nebbiaBreath';
import { NEBBIA_FIXED } from '@/components/visualizer/nebbia/nebbiaConstants';
import type { LaidLine } from '@/components/visualizer/nebbia/nebbiaScene';

// test/unit/visualizer/nebbiaBreath.test.ts
// 白氣遮罩只在這一幀要畫的氣和上一幀不一樣時才重畫、才加 version（nebbiaGl.ts 按 version 決定傳不傳紋理）：
// 掛著的那段不重畫，慢慢散時只在濃淡變了一級時重畫，改尺寸後照畫，白氣沒了清一次就停；
// 同一句的讓位白氣（糊開舊字）和出場白氣共用一個 breath 物件，只差 B 通道時也要重畫。

const { breathSpread, breathFade } = NEBBIA_FIXED;

/** 只數清屏和畫圓的次數，別的繪圖呼叫都是空的。 */
const fakeContext = () => {
    const calls = { fillRect: 0, arc: 0 };
    const ctx = {
        setTransform() {},
        beginPath() {},
        fill() {},
        fillRect() { calls.fillRect += 1; },
        arc() { calls.arc += 1; },
        createRadialGradient: () => ({ addColorStop() {} }),
        globalCompositeOperation: 'source-over',
        fillStyle: '#000' as unknown,
    };
    return { ctx, calls };
};

/** 一句帶著現成白氣的句子：drawLine 不必再從排版裡算外框。 */
const lineWithBreath = (): LaidLine => {
    const breath: NebbiaBreath = { lobes: [{ x: 100, y: 50, rx: 40, ry: 20 }, { x: 120, y: 60, rx: 15, ry: 15 }], cx: 100, cy: 50, ry: 20 };
    return { breath } as unknown as LaidLine;
};

/** 畫一幀：這一幀在 T 秒，這句的氣從 t0 起哈、用 spread 秒鼓開、掛到 until；melt 是讓位那口（糊開舊字）。 */
const frame = (mask: NebbiaBreathMask, line: LaidLine | null, T: number, t0 = 0, until = 10, spread = breathSpread, melt = true) => {
    mask.begin();
    if (line) mask.drawLine(line, 0, T, t0, until, spread, melt);
    mask.end();
};

describe('nebbia breath mask redraws only when the puffs change', () => {
    let calls: ReturnType<typeof fakeContext>['calls'];

    beforeEach(() => {
        const fake = fakeContext();
        calls = fake.calls;
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fake.ctx as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('draws once while the breath hangs, then keeps the canvas as it is', () => {
        const mask = new NebbiaBreathMask();
        mask.resize(800, 400);
        const line = lineWithBreath();
        const start = mask.version;
        frame(mask, line, breathSpread + 1);
        expect(mask.active).toBe(true);
        expect(mask.version).toBe(start + 1);
        const arcs = calls.arc;
        for (let k = 1; k <= 30; k += 1) frame(mask, line, breathSpread + 1 + k / 60);
        expect(mask.version).toBe(start + 1);
        expect(calls.arc).toBe(arcs);
    });

    it('redraws at most once per step of density while it fades out', () => {
        const mask = new NebbiaBreathMask();
        mask.resize(800, 400);
        const line = lineWithBreath();
        const until = 10;
        frame(mask, line, until);
        const start = mask.version;
        const frames = Math.round(breathFade * 60);
        for (let k = 1; k <= frames; k += 1) frame(mask, line, until + k / 60, 0, until);
        const redraws = mask.version - start;
        expect(redraws).toBeGreaterThan(0);
        // 濃淡取整到 0..255，單調變淡：最多 255 級，遠少於幀數
        expect(redraws).toBeLessThanOrEqual(256);
        expect(redraws).toBeLessThan(frames / 1.5);
    });

    it('draws again after a resize, even when the puffs are the same', () => {
        const mask = new NebbiaBreathMask();
        mask.resize(800, 400);
        const line = lineWithBreath();
        frame(mask, line, breathSpread + 1);
        const arcs = calls.arc;
        mask.resize(1000, 500);
        const resized = mask.version;
        frame(mask, line, breathSpread + 1.1);
        expect(mask.version).toBe(resized + 1);
        expect(calls.arc).toBeGreaterThan(arcs);
    });

    it('redraws when only the blur of the covered words differs (same breath object)', () => {
        const mask = new NebbiaBreathMask();
        mask.resize(800, 400);
        const line = lineWithBreath();
        // 鼓開到一半：讓位那口在 B 通道上糊開舊字，出場那口不糊
        const T = breathSpread * 0.3;
        frame(mask, line, T, 0, 10, breathSpread, true);
        const drawn = mask.version;
        frame(mask, line, T, 0, 10, breathSpread, false);
        expect(mask.version).toBe(drawn + 1);
    });

    it('clears once when the breath is gone, then leaves the canvas alone', () => {
        const mask = new NebbiaBreathMask();
        mask.resize(800, 400);
        const line = lineWithBreath();
        frame(mask, line, breathSpread + 1);
        const drawn = mask.version;
        const clears = calls.fillRect;
        frame(mask, null, breathSpread + 1.1);
        expect(mask.active).toBe(false);
        expect(mask.version).toBe(drawn + 1);
        expect(calls.fillRect).toBe(clears + 1);
        for (let k = 2; k <= 10; k += 1) frame(mask, null, breathSpread + 1 + k / 10);
        expect(mask.version).toBe(drawn + 1);
        expect(calls.fillRect).toBe(clears + 1);
    });
});
