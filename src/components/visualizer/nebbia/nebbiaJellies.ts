import type { NebbiaBeatHit } from './nebbiaBeatCursor';
import type { NebbiaAquaUniforms } from './nebbiaGlUtils';
import { NEBBIA_MAX_JELLIES, type NebbiaTuning } from './types';

// src/components/visualizer/nebbia/nebbiaJellies.ts
// 水族箱的水母（窗外是水族箱時執行時每幀調）：每隻自己的節奏一收一縮，縮的時候往上竄一點，慢慢浮上去，
// 浮出水面上沿就換個位置從底下再來。位置、大小、收縮、顏色算好寫進兩個陣列，著色器（nebbiaJellyGlsl.ts）只讀。
// 智慧動感模式「舞潮踏拍」的水母一項開著時（走過的拍由 nebbiaAquarium.ts 給），水母跟拍：每拍全部收一下，普通拍收得輕、小節第一拍收得重，
// 自己的節奏壓小，跟拍的那一下更大、往上竄得更多；拍的力度按節拍表的 accent。
// 顏色一半是固定的幾種鮮豔色、一半取主題的燈光色，近的大而亮，遠的小而暗。

type Rgb = [number, number, number];

interface Jelly { xf: number; y: number; depth: number; rate: number; phase: number; rise: number; hue: number; kick: number; kickFrom: number; kickAge: number; seed: number }

const VIVID: Rgb[] = [[1, 0.35, 0.72], [0.35, 0.8, 1], [0.72, 0.5, 1], [1, 0.72, 0.35]];
/** 浮到這裡（畫面上沿外）就從 BOTTOM 再來。 */
const TOP = -0.35, BOTTOM = 1.35;
/** 跟拍時自己那份節奏留多少。 */
const OWN_WITH_BEATS = 0.4;
/** 普通拍收多緊（小節第一拍按 1）。 */
const WEAK_BEAT = 0.6;

/** 0..1 的偽隨機，只由 n 決定。 */
const rand = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};
/** 跟拍那一下的收縮：從 from（上一下還沒舒張完的）70 毫秒收緊到 kick，再慢慢舒張。 */
const kickLevel = (j: Jelly) => (j.kickAge < 0.07 ? j.kickFrom + (j.kick - j.kickFrom) * j.kickAge / 0.07 : j.kick * Math.exp(-(j.kickAge - 0.07) / 0.3));
/** 跟拍開關時自己那份節奏在這麼多秒裡過渡，不突變。 */
const OWN_EASE = 1.5;

const spawn = (i: number, seed: number, y: number): Jelly => ({
    xf: rand(seed * 3.1 + i),
    y,
    depth: rand(seed * 5.7 + i * 1.3),
    rate: 1.6 + 0.9 * rand(seed * 2.3 + i),
    phase: rand(seed + i * 7.3) * Math.PI * 2,
    rise: 0.012 + 0.012 * rand(seed * 9.1 + i),
    hue: rand(seed * 4.4 + i * 11.0),
    kick: 0,
    kickFrom: 0,
    kickAge: 10,
    seed,
});

export class NebbiaJellies {
    private readonly list: Jelly[] = Array.from({ length: NEBBIA_MAX_JELLIES }, (_, i) => spawn(i, i + 1, TOP + rand(i * 13.7) * (BOTTOM - TOP)));
    private palette: Rgb[] = [[1, 0.81, 0.54], [0.54, 0.8, 1], [0.8, 0.54, 1]];
    /** 自己那份節奏留多少：不跟拍 1，跟拍 OWN_WITH_BEATS，切換時慢慢過渡。 */
    private own = 1;

    /** 主題的三個燈光色（nebbiaPalette.ts 的 la、lb、lc）。 */
    setPalette(la: Rgb, lb: Rgb, lc: Rgb) {
        this.palette = [la, lb, lc];
    }

    /**
     * 走一幀：dt 是窗外時鐘走的秒數（暫停時 0），time 是窗外時鐘，aspect 是畫面寬高比；fired 是這一幀走過的拍，
     * strength 是水母這一項的強度（0 就是不跟拍）。寫進 out 的水母幾項（jelly、jellyColor、count）。
     */
    step(out: NebbiaAquaUniforms, dt: number, time: number, aspect: number, tuning: NebbiaTuning, fired: readonly NebbiaBeatHit[], strength: number) {
        const count = Math.round(tuning.jellies);
        const target = strength > 0 ? OWN_WITH_BEATS : 1;
        this.own += Math.sign(target - this.own) * Math.min(Math.abs(target - this.own), dt * (1 - OWN_WITH_BEATS) / OWN_EASE);
        const { own } = this;
        const { jelly, jellyColor } = out;
        for (let i = 0; i < count; i += 1) {
            let j = this.list[i];
            j.phase += dt * j.rate;
            const swim = Math.max(Math.sin(j.phase), 0);
            for (const beat of fired) {
                if (strength <= 0) break;
                j.kickFrom = kickLevel(j);
                j.kick = Math.max(j.kickFrom, beat.gain * strength * (beat.down ? 1 : WEAK_BEAT));
                j.kickAge = 0;
            }
            j.kickAge += dt;
            const kick = kickLevel(j);
            j.y -= dt * (j.rise * (1 + 0.9 * swim * own) + 0.06 * kick);
            if (j.y < TOP) j = this.list[i] = spawn(i, j.seed + NEBBIA_MAX_JELLIES, BOTTOM);
            const x = (j.xf + 0.02 * Math.sin(time * 0.15 + j.hue * 10)) * (aspect + 0.2) - 0.1;
            const o = i * 4;
            jelly[o] = x; jelly[o + 1] = j.y; jelly[o + 2] = (0.03 + 0.055 * j.depth) * tuning.jellySize;
            jelly[o + 3] = Math.min(1.3, Math.max(swim ** 3 * own, kick));
            const vivid = VIVID[Math.floor(j.hue * 4) % 4], theme = this.palette[Math.floor((j.hue * 3.7 % 1) * 3)];
            const shade = 0.45 + 0.55 * j.depth;
            for (let c = 0; c < 3; c += 1) jellyColor[o + c] = (vivid[c] * 0.65 + theme[c] * 0.35) * shade;
            jellyColor[o + 3] = j.phase;
        }
        out.count = count;
    }
}
