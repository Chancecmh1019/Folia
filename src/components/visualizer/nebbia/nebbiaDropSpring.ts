import { clamp } from './nebbiaConstants';

// src/components/visualizer/nebbia/nebbiaDropSpring.ts
// 水珠的慣性：玻璃跟車身一震，掛在玻璃上的水珠被表面張力拉著，像掛在彈簧上一樣先被甩開、再阻尼回彈。
// 每顆水珠相對玻璃的偏移是一個彈簧阻尼振子 u'' + 2ζω u' + ω² u = -G·g''（g 是玻璃在螢幕上的位移）：
// 大水珠重、彈簧軟，頻率低、甩得開，回彈慢；小水珠被玻璃粘住，不動（PIN_R 以下），中間漸變。
// 按幾個半徑各算一個振子，中間插值。
// 振子只跟真即時間走（顛簸本來就不跟歌詞時間），暫停時停住。

/** 振子對應的可見半徑（CSS 畫素）和固有頻率（Hz）。 */
const RADII = [1.5, 3, 5, 8];
const FREQ = [11, 8, 5.5, 3.6];
const ZETA = 0.18;
/** 玻璃位移在螢幕上只有車身位移的 0.35（nebbiaFrameUniforms.ts 的 glassShift），水珠被甩開的幅度放大一點才看得出。 */
const GLASS = 0.35;
const GAIN = 3;
/** 半徑（CSS 畫素）在 PIN_R 以下的水珠被粘住不動，到 FREE_R 才完全甩得動。 */
const PIN_R = 2.5, FREE_R = 6;
/** 積分步長和二階差分的間隔（秒）。 */
const STEP = 1 / 480;

export class NebbiaDropSpring {
    private readonly u = RADII.map(() => [0, 0]);
    private readonly v = RADII.map(() => [0, 0]);
    private last = -1;

    /** 推進到 now：`shakeAt(t)` 是車身在 t 時刻的位移。frozen 時只記下時刻。 */
    step(now: number, frozen: boolean, shakeAt: (t: number) => [number, number]) {
        const from = this.last;
        this.last = now;
        if (frozen || from < 0 || now <= from) return;
        // 掉幀或切走很久回來：只補最後 0.1 秒，不一下子積分一大段
        let t = Math.max(from, now - 0.1);
        while (t < now) {
            const h = Math.min(STEP, now - t);
            const g0 = shakeAt(t - STEP), g1 = shakeAt(t), g2 = shakeAt(t + STEP);
            for (let axis = 0; axis < 2; axis += 1) {
                const acc = -GAIN * GLASS * (g2[axis] - 2 * g1[axis] + g0[axis]) / (STEP * STEP);
                RADII.forEach((_, i) => {
                    const w = FREQ[i] * Math.PI * 2;
                    const a = acc - 2 * ZETA * w * this.v[i][axis] - w * w * this.u[i][axis];
                    // 半隱式尤拉：先更新速度再更新位置，彈簧不會越積越大
                    this.v[i][axis] += a * h;
                    this.u[i][axis] += this.v[i][axis] * h;
                });
            }
            t += h;
        }
    }

    /** 半徑 r 的水珠這一幀相對玻璃的偏移 [dx, dy]，和順著甩動方向的拉長量（正 = 豎著拉長）。 */
    offset(r: number): [number, number, number] {
        let i = 0;
        while (i < RADII.length - 2 && r > RADII[i + 1]) i += 1;
        const f = clamp((r - RADII[i]) / (RADII[i + 1] - RADII[i]));
        const free = clamp((r - PIN_R) / (FREE_R - PIN_R));
        const dx = (this.u[i][0] + (this.u[i + 1][0] - this.u[i][0]) * f) * free;
        const dy = (this.u[i][1] + (this.u[i + 1][1] - this.u[i][1]) * f) * free;
        // 甩得越遠拉得越長：偏移和半徑比，豎的比橫的明顯
        const stretch = clamp((Math.abs(dy) - Math.abs(dx) * 0.5) / Math.max(r, 1) * 0.12, -0.25, 0.35);
        return [dx, dy, stretch];
    }
}
