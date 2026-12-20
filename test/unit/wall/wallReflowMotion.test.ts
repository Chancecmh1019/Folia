import { describe, expect, it } from 'vitest';
import { calcGeneratorDuration, spring } from 'framer-motion';
import { createWallReflowCurve, wallReflowSettleMs } from '@/components/wall/wallReflowMotion';

// test/unit/wall/wallReflowMotion.test.ts
// 塊內讓位的共享運動引數：Lattice 海報的彈簧本身，以及 bravais 用的 CSS linear() 取樣——與 framer 的彈簧逐點一致、
// 單調不過沖、首尾是 0 和 1、時長是 framer 把這段位移走到靜止的時刻。

const framerSpring = (distance: number) => spring({ stiffness: 300, damping: 34, keyframes: [0, distance] });

describe('wallReflowSettleMs', () => {
    it('settles a move at the moment framer finishes the same spring', () => {
        for (const distance of [40, 136, 544, 1624]) {
            expect(wallReflowSettleMs(distance)).toBe(calcGeneratorDuration(framerSpring(distance), 1));
        }
        expect(wallReflowSettleMs(1624)).toBeGreaterThan(wallReflowSettleMs(136));
    });
});

describe('createWallReflowCurve', () => {
    const distance = 1624;
    const curve = createWallReflowCurve(distance);

    it('emits a CSS linear() that starts at 0 and ends at 1', () => {
        expect(curve.durationMs).toBe(wallReflowSettleMs(distance));
        expect(curve.css.startsWith('linear(0, ')).toBe(true);
        expect(curve.css.endsWith(', 1)')).toBe(true);
        expect(curve.ease(0)).toBe(0);
        expect(curve.ease(1)).toBe(1);
    });

    it('rises monotonically and never passes the target', () => {
        const points = curve.css.slice('linear('.length, -1).split(', ').map(Number);
        for (let index = 1; index < points.length; index += 1) {
            expect(points[index]).toBeGreaterThanOrEqual(points[index - 1]!);
            expect(points[index]).toBeLessThanOrEqual(1);
        }
    });

    it('tracks the framer spring to within half a world unit on an 816-unit move', () => {
        const generator = framerSpring(816);
        for (let time = 0; time <= curve.durationMs; time += 3) {
            const expected = generator.next(time).value;
            expect(Math.abs(curve.ease(time / curve.durationMs) * 816 - expected)).toBeLessThan(0.5);
        }
    });
});
