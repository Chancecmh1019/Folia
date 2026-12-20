import { clamp, MASK_SCALE, smooth } from './nebbiaConstants';
import type { NebbiaGlassMotion } from './nebbiaDrops';
import type { NebbiaSegments } from './nebbiaSegments';
import { lineRect, type LaidLine } from './nebbiaScene';
import { createVisualizerRng, mixVisualizerSeed } from '../visualizerSeedHash';
import { VOCAL_FPS, type VocalEnvelope } from '../../../services/analysis/vocalEnvelope';

// src/components/visualizer/nebbia/nebbiaHits.ts
// 雨點打在玻璃上，跟人聲走：
// - 小雨點：每 20 毫秒一格，按這一格的人聲能量以泊松速率 0.15–7 個/秒落下；每格的隨機數只由歌和格號決定，
//   同一時刻同一首歌落在同一處。
// - 大雨點：每個吐字砸一顆，濺出一圈小水珠，躲開正在唱的那句。整首一次排好。
// 落定前先被拍扁一下；大雨點砸開一個不規則的小清點，0.4 秒後用 0.3 × 起霧時間回霧。
//
// 人聲有兩個來源：
// - 智慧動感模式的「疏雨輕車」開著（雨點跟人聲）、這首歌分析過時，用 HTDemucs 分出的人聲軌（services/analysis/vocalEnvelope.ts）：
//   能量是逐幀響度按這首歌自己 ±1.5 秒內的人聲範圍歸一（和原型 vocal-fx-demo 的「吐字明暗」一樣），
//   大雨點砸在真實的起音上（夠響的都砸，輕的三成）。整首按時間定死，拖進度、暫停都對得上。
// - 否則退回播放器的人聲頻段（1–3.5 kHz，按最近幾秒自己的範圍歸一），大雨點砸在六成的詞開唱處。
// 中途切到霧箋時人聲軌只從切過來時的播放位置往後分（包絡的 `from`）：那之前的格子和詞照舊走頻段這條路。

export interface Hit { t: number; x: number; y: number; R: number; big: boolean; sat: [number, number, number][] | null; seed: number }

/** 一格 20 毫秒，正好是人聲包絡的一幀。 */
const BUCKET = 1 / VOCAL_FPS;

/** 升序數組裡第一個不小於 v 的位置。 */
const lowerBound = (sorted: number[], v: number) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
    return lo;
};

/**
 * 人聲軌逐幀能量 0..1：按 ±1.5 秒內唱著的幀（高於 top − 28 dB）的 10%–95% 範圍歸一，再 ^1.2。按包絡快取。
 * 視窗是一個隨幀滑動的有序陣列，進一幀插一個、出一幀刪一個，不再每幀重排（結果逐位相同）。
 */
const energies = new WeakMap<VocalEnvelope, Float32Array>();
export const vocalEnvelopeEnergy = (env: VocalEnvelope): Float32Array => {
    const known = energies.get(env);
    if (known) return known;
    const { db, top, fps } = env;
    const n = db.length, reach = Math.round(1.5 * fps), floor = top - 28;
    const e = new Float32Array(n);
    // 幀 i 的視窗是 [i − reach, i + reach)
    const win: number[] = [];
    for (let j = 0; j < Math.min(n, reach); j += 1) if (db[j] > floor) win.splice(lowerBound(win, db[j]), 0, db[j]);
    for (let i = 0; i < n; i += 1) {
        if (i > 0) {
            const enter = i + reach - 1, leave = i - reach - 1;
            if (enter < n && db[enter] > floor) win.splice(lowerBound(win, db[enter]), 0, db[enter]);
            if (leave >= 0 && db[leave] > floor) win.splice(lowerBound(win, db[leave]), 1);
        }
        if (db[i] <= floor) continue;
        const a = win[Math.floor(win.length * 0.1)], b = Math.max(a + 3, win[Math.floor(win.length * 0.95)]);
        e[i] = clamp((db[i] - a) / (b - a)) ** 1.2;
    }
    energies.set(env, e);
    return e;
};

/**
 * 整首歌唱得多響，乘在人聲軌的小雨點密度上：上面的逐幀能量只看前後幾秒的起伏，一首從頭喊到尾的和輕聲的慢歌
 * 平均下來雨一樣大。按人聲軌的 `top`（響的那一檔）算：−17.4 dB（鄭潤澤《您》）為 1 倍，每響 8 dB 翻一倍，
 * 夾在 0.5–3 倍（《鳳舞九天》的 −3.8 dB 約 3 倍）。
 */
export const songLoudness = (top: number) => clamp(2 ** ((top + 17.4) / 8), 0.5, 3);

/** 某時刻正在唱的那句（原型 activeRect：開唱前 0.3 秒到唱完後 1 秒）。 */
const activeLine = (laid: LaidLine[], t: number) => laid.find(line => t >= line.t - 0.3 && t <= line.end + 1) ?? null;

/** 人聲頻段的自適應歸一：峰值慢慢回落、底慢慢抬升，大約對應原型的「±1.5 秒內的人聲範圍」。 */
export class VocalEnergy {
    private floor = 0;
    private peak = 1;
    value = 0;

    update(raw: number, dt: number) {
        const k = 1 - Math.exp(-dt / 3);
        this.peak = Math.max(raw, this.peak + (raw - this.peak) * k * 0.5);
        this.floor = Math.min(raw, this.floor + (raw - this.floor) * k * 0.3);
        this.value = clamp((raw - this.floor) / Math.max(this.peak - this.floor, 8)) ** 1.2;
        return this.value;
    }
}

export class NebbiaHits {
    private big: Hit[] = [];
    private small: Hit[] = [];
    private lastBucket = -1;
    /** 人聲軌的逐幀能量（幀 = 20 毫秒 = 一格），沒有人聲軌時 null。 */
    private vocal: Float32Array | null = null;
    /** 人聲軌從哪一格起有（包絡的 `from`），之前的格子走頻段。 */
    private vocalFrom = 0;
    /** 整首的響度倍數（songLoudness），只乘人聲軌的格子。 */
    private loud = 1;

    constructor(private seed: number) {}

    /**
     * 排好整首的大雨點，W、H 是 CSS 畫素，大小按 1 倍排、畫的時候再乘（`draw` 的 size），拖強度滑桿不用重排。
     * 有人聲軌（`env`）時砸在起音上，否則砸在詞開唱處；小雨點也改用人聲軌逐格的能量。
     */
    buildBig(laid: LaidLine[], words: number[][][], W: number, H: number, env: VocalEnvelope | null = null) {
        this.big = [];
        this.small = [];
        this.lastBucket = -1;
        this.vocal = env && env.fps === VOCAL_FPS ? vocalEnvelopeEnergy(env) : null;
        this.vocalFrom = this.vocal ? env?.from ?? 0 : 0;
        this.loud = env && this.vocal ? songLoudness(env.top) : 1;
        const rnd = createVisualizerRng(mixVisualizerSeed(this.seed, 911));
        const k = Math.min(W, H) / 720;
        const add = (t: number, line: LaidLine | null) => {
            const rect = line ? lineRect(line) : null;
            let x = 0, y = 0;
            for (let tries = 0; tries < 8; tries += 1) {
                x = W * (0.03 + 0.94 * rnd()); y = H * (0.03 + 0.94 * rnd());
                if (!rect || x < rect.x0 - 20 || x > rect.x1 + 20 || y < rect.y0 - 20 || y > rect.y1 + 20) break;
            }
            const R = (7 + rnd() * 6) * k;
            const sat = Array.from({ length: 4 + Math.floor(rnd() * 5) }, (): [number, number, number] => {
                const a = rnd() * 6.28, d = R * (1.5 + rnd() * 1.4);
                return [Math.cos(a) * d, Math.sin(a) * d * 0.85 + R * 0.2, (1 + rnd() * 1.6) * k];
            });
            this.big.push({ t, x, y, R, big: true, sat, seed: rnd() * 100 });
        };
        // 人聲軌開始之前（沒有人聲軌時是整首）砸在詞開唱處，之後砸在起音上
        const vocalStart = env && this.vocal ? this.vocalFrom / env.fps : Infinity;
        laid.forEach((line, li) => {
            for (const w of words[li] ?? []) {
                const t = line.chars[w[0]].t;
                if (t < vocalStart && rnd() < 0.6) add(t, line);
            }
        });
        if (env && this.vocal) {
            const e = this.vocal;
            for (const o of env.onsets) if (e[o] > 0.15 || rnd() < 0.3) add(o / env.fps, activeLine(laid, o / env.fps));
        }
        this.big.sort((a, b) => a.t - b.t);
    }

    /**
     * 補上新到的格子裡的小雨點；拖進度時只補最近 life 秒。有人聲軌時每格用那一格的能量，
     * 否則用這一幀播放器頻段的 `energy`。
     */
    advance(T: number, energy: number, density: number, life: number, W: number, H: number) {
        const bucket = Math.floor(T / BUCKET);
        if (bucket < this.lastBucket || bucket - this.lastBucket > life / BUCKET) {
            this.small = [];
            this.lastBucket = bucket - Math.ceil(life / BUCKET);
        }
        if (density > 0) {
            const k = Math.min(W, H) / 720, vocal = this.vocal;
            const rateOf = (e: number) => (0.15 + 7 * e * e) * density * BUCKET;
            const live = rateOf(energy);
            for (let b = this.lastBucket + 1; b <= bucket; b += 1) {
                const rnd = createVisualizerRng(mixVisualizerSeed(this.seed + b, 0x5ad1));
                if (rnd() >= (vocal && (b < 0 || b >= this.vocalFrom) ? rateOf(b >= 0 && b < vocal.length ? vocal[b] : 0) * this.loud : live)) continue;
                this.small.push({ t: (b + rnd()) * BUCKET, x: W * (0.03 + 0.94 * rnd()), y: H * (0.03 + 0.94 * rnd()), R: (2 + rnd() * 3.5) * k, big: false, sat: null, seed: rnd() * 100 });
            }
        }
        this.lastBucket = bucket;
        while (this.small.length && this.small[0].t < T - life) this.small.shift();
    }

    /** 畫還活著的雨點：清點進遮罩，水珠進 motion。`size` 乘大雨點的半徑和濺開的距離，半徑不到 1 畫素的不畫。 */
    draw(ctx: NebbiaSegments, motion: NebbiaGlassMotion, T: number, refog: number, beadHold: number, size: number) {
        const fogT = refog * 0.3, life = 0.4 + fogT + beadHold * 0.5 + refog;
        let lo = 0, hi = this.big.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (this.big[m].t < T - life) lo = m + 1; else hi = m; }
        ctx.setTransform(MASK_SCALE, 0, 0, MASK_SCALE, 0, 0);
        const one = (h: Hit, s: number) => {
            const R = h.R * s;
            const age = T - h.t;
            const v = 1 - smooth(clamp((age - 0.4) / fogT));
            const bv = 1 - smooth(clamp((age - 0.4 - beadHold * 0.5) / refog));
            // 大雨點砸開的清點比水珠略大一圈、很快回霧，不然顯成一個暗環
            if (h.big && v > 0.002) {
                for (let j = 0; j < 7; j += 1) {
                    const a = h.seed + j * 0.9, d = R * 0.3;
                    const x = h.x + Math.cos(a) * d, y = h.y + Math.sin(a * 1.3) * d;
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + 0.1, y);
                }
                ctx.stroke(R * 1.3, v);
            }
            if (bv > 0.01) {
                // 剛砸上時拍扁、橫向攤開，0.12 秒內回彈
                const sq = Math.exp(-age / 0.05);
                motion.put(h.x, h.y + R * 0.1, R * 0.9 * (0.6 + 0.4 * bv), bv, 1 + 0.5 * sq, 1 - 0.35 * sq);
                if (h.sat) for (const [dx0, dy0, r] of h.sat) {
                    const out = clamp(age / 0.08), dx = dx0 * s, dy = dy0 * s;
                    motion.put(h.x + dx * out, h.y + dy * out, r * (0.55 + 0.45 * bv), bv * out);
                }
            }
        };
        if (size > 0) for (let i = lo; i < this.big.length && this.big[i].t <= T; i += 1) if (this.big[i].R * size >= 1) one(this.big[i], size);
        for (const h of this.small) if (h.t <= T) one(h, 1);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    /** 排好的大雨點和還留著的小雨點（單測讀）。 */
    scheduled(): { big: readonly Hit[]; small: readonly Hit[] } {
        return { big: this.big, small: this.small };
    }

    /** 一顆雨點從落下到完全消失要幾秒。 */
    static lifeOf(refog: number, beadHold: number) {
        return 0.4 + refog * 0.3 + beadHold * 0.5 + refog;
    }
}
