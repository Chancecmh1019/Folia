import { clamp, NEBBIA_FIXED } from './nebbiaConstants';
import { NebbiaDropSpring } from './nebbiaDropSpring';
import { createVisualizerRng } from '../visualizerSeedHash';

// src/components/visualizer/nebbia/nebbiaDrops.ts
// 玻璃上的水珠和顛簸。水珠照 raindrop-fx 的做法：每顆是一張法線貼圖精靈，例項資料 6 個數
// （中心 x、y，寬、高（CSS 畫素），size = 寬/100 決定折射強度，alpha）；精靈只有中間約 1/4 寬能過合成閾值，
// 所以看得見半徑 r 的水珠，四邊形是 8r。顛簸：公交車壓過坑，車身一震，水珠被甩開再彈回來（nebbiaDropSpring.ts），
// 甩過的地方在霧上擦出一道印子（smears），大水珠被震落、留下水痕。

interface FieldDrop {
    x: number; y: number; w: number; h: number; phase: number;
    /** 最初凝結的位置：掉出螢幕的水珠在這裡重新凝出來。 */
    hx: number; hy: number;
    fall: null | { t0: number; y0: number; len: number; dur: number; trail: Trail };
    smear: Smear | null;
}
export interface Trail { x: number; y0: number; y1: number; w: number; end: number | null; seed: number }
/** 水珠被甩過的一段：靜止位置 (x, y) 加上甩到的兩頭 a、b（相對偏移），停下來的時刻 end 起重新起霧。 */
export interface Smear { x: number; y: number; w: number; ax: number; ay: number; bx: number; by: number; end: number | null; gone?: boolean }
/** 偏移超過這麼多畫素才算甩出印子（每顆水珠都算，印子寬跟著水珠大小走）；回到這麼近以內算停下。 */
const SMEAR_MIN = 0.6;
const SMEAR_REST = 0.3;

/** 風把下淌的水珠往後推：每往下 1 畫素橫向挪多少。 */
export const windDrift = (dy: number, busSpeed: number) => -dy * NEBBIA_FIXED.wind * busSpeed;

export class NebbiaGlassMotion {
    /** 這一幀要畫進水珠紋理的例項（擦痕邊、下淌、雨點）。 */
    readonly drops: number[] = [];
    readonly trails: Trail[] = [];
    readonly smears: Smear[] = [];
    private fieldDrops: FieldDrop[] = [];
    private bumps: { t: number; a: number }[] = [];
    private nextBump = 0;
    private rng = createVisualizerRng(777);
    private now = 0;
    private H = 0;
    /** 上一次顛的時刻：顛得密（跟底鼓）時每一下震落的機率按間隔打折，不然幾分鐘裡大水珠全掉光。 */
    private lastTrigger = -Infinity;
    private readonly spring = new NebbiaDropSpring();
    bump = 1;

    /** 霧上的凝結水珠：下半部分略多略大。 */
    buildField(W: number, H: number) {
        const rnd = createVisualizerRng(4242), n = Math.round(W * H / 2200 * NEBBIA_FIXED.fieldDrops);
        this.fieldDrops = [];
        for (let i = 0; i < n; i += 1) {
            const big = rnd() < 0.12;
            const w = big ? 40 + rnd() * 34 : 14 + rnd() ** 1.4 * 22;
            const sp = rnd() * 0.25;
            const x = rnd() * W, y = H * (1 - rnd() ** 1.25);
            this.fieldDrops.push({ x, y, hx: x, hy: y, w: w * (1 + sp * 0.5), h: w * (1 + sp), phase: rnd() * 6.28, fall: null, smear: null });
        }
        this.trails.length = 0;
        this.smears.length = 0;
        this.H = H;
    }

    /** 每幀開頭：清空例項，按時間偶爾顛一下（`randomBumps` 為 false 時顛簸跟鼓點，由外面 trigger）。paused 時不顛。 */
    beginFrame(now: number, paused: boolean, randomBumps = true) {
        this.now = now;
        this.drops.length = 0;
        this.spring.step(now, paused, t => this.shakeAt(t));
        if (paused || !randomBumps || this.bump <= 0 || NEBBIA_FIXED.bumpRate <= 0) return;
        if (now > this.nextBump) {
            if (this.nextBump > 0) this.trigger(now, 0.5 + this.rng() * 0.7);
            this.nextBump = now + (3 + this.rng() * 9) / NEBBIA_FIXED.bumpRate;
        }
    }

    /** 顛一下：越大的水珠越容易被震落。 */
    trigger(now: number, a: number) {
        this.bumps.push({ t: now, a });
        while (this.bumps.length && now - this.bumps[0].t > 3) this.bumps.shift();
        // 隨機顛簸平均 7.5 秒一下，按這個間隔算滿；底鼓 0.5 秒一下就只有 1/15
        const fallShare = clamp((now - this.lastTrigger) / 7.5);
        this.lastTrigger = now;
        for (const d of this.fieldDrops) {
            if (d.fall || d.w < 26) continue;
            if (this.rng() < NEBBIA_FIXED.bumpFall * a * fallShare * (d.w - 24) / 45) {
                // 掉下去的水珠不再接著它原來位置上的甩痕
                if (d.smear && d.smear.end === null) d.smear.end = now;
                d.smear = null;
                const trail: Trail = { x: d.x, y0: d.y - d.h * 0.05, y1: d.y, w: d.w, end: null, seed: this.rng() * 100 };
                d.fall = { t0: now + this.rng() * 0.12, y0: d.y, len: (30 + this.rng() * 150) * d.w / 50, dur: 1 + this.rng() * 2.2, trail };
                this.trails.push(trail);
            }
        }
    }

    /** 這一幀的車身位移（CSS 畫素）。 */
    shake(): [number, number] { return this.shakeAt(this.now); }

    /** 这一帧的颠簸能量（几下底鼓叠起来、震后衰减，已乘颠簸强度）：窗底的积雪按它抖落。 */
    jolt(): number {
        let e = 0;
        for (const b of this.bumps) {
            const dt = this.now - b.t;
            if (dt >= 0) e += b.a * Math.exp(-dt * 6);
        }
        return e * this.bump;
    }

    /** t 时刻的车身位移：先往下一沉，再阻尼回弹，横向带一点。 */
    private shakeAt(t: number): [number, number] {
        let x = 0, y = 0;
        for (const b of this.bumps) {
            const dt = t - b.t;
            if (dt < 0) continue;
            const k = b.a * this.bump;
            y += k * 7 * Math.exp(-dt * 4.5) * Math.sin(dt * Math.PI * 2 * 3.8);
            // 橫向的正弦帶初相，顛的那一刻會跳一下：頭 50 毫秒漸入，不然水珠的慣性被這一跳橫著猛甩出去
            x += k * 2 * Math.exp(-dt * 5.5) * Math.sin(dt * Math.PI * 2 * 2.7 + 1.2) * (1 - Math.exp(-dt * 60));
        }
        return [x, y];
    }

    /** 水珠表面的細顫：顛簸後自己來回壓扁、拉長几下（被甩開的拉長另算，見 nebbiaDropSpring.ts）。 */
    wobble(phase: number) {
        let w = 0;
        for (const b of this.bumps) {
            const dt = this.now - b.t;
            if (dt >= 0) w += b.a * this.bump * 0.07 * Math.exp(-dt * 3.2) * Math.sin(dt * Math.PI * 2 * 7 + phase);
        }
        return w;
    }

    /** 放一顆水珠：r 是看得見的半徑，sx / sy 壓扁拉長。 */
    put(x: number, y: number, r: number, alpha: number, sx = 1, sy = 1) {
        if (r < 0.5 || alpha <= 0.01) return;
        const [dx, dy, st] = this.spring.offset(r);
        const wb = this.wobble(x * 0.05 + y * 0.03) - st;
        const w = r * 8 * sx * (1 + wb), h = r * 8 * sy * (1 - wb);
        this.drops.push(x + dx, y + dy, w, h, w / 100, Math.min(1, alpha));
    }

    /** 霧上水珠這一幀的例項：晃動，掉落中的往下走走停停並拉長。 */
    fieldInstances(out: number[], busSpeed: number) {
        out.length = 0;
        for (const d of this.fieldDrops) {
            let x = d.x, y = d.y, stretch = 0;
            if (d.fall) {
                const f = d.fall, tr = f.trail, u = clamp((this.now - f.t0) / f.dur);
                y = f.y0 + f.len * (u - Math.sin(u * 6 * Math.PI) / (6 * Math.PI));
                x = tr.x + Math.sin(y * 0.07 + tr.seed) * 1.4 + Math.sin(y * 0.021 + tr.seed * 2) * 2.2 + windDrift(y - tr.y0, busSpeed);
                stretch = 0.4 * (1 - Math.cos(u * 6 * Math.PI)) * (u < 1 ? 1 : 0);
                tr.y1 = y;
                if (u >= 1) {
                    tr.end = this.now;
                    d.fall = null;
                    // 掉出螢幕的在原處重新凝出來，否則留在落點
                    if (y - d.h / 8 > this.H) { d.x = d.hx; d.y = d.hy; } else { d.x = x; d.y = y; }
                }
            }
            const [dx, dy, st] = this.spring.offset(d.w / 8);
            if (!d.fall) this.trackSmear(d, dx, dy);
            const wb = this.wobble(d.phase) - st;
            out.push(x + dx, y + dy, d.w * (1 + wb), d.h * (1 - wb + stretch), d.w / 100, 1);
        }
        return out;
    }

    /** 記下一顆水珠甩過的範圍：沿著甩動方向的兩頭，甩得更遠就往外擴；停下後由 nebbiaMask.ts 慢慢回霧。 */
    private trackSmear(d: FieldDrop, dx: number, dy: number) {
        const far = Math.hypot(dx, dy);
        let m = d.smear;
        if (far < SMEAR_REST) {
            if (m && m.end === null) m.end = this.now;
            return;
        }
        // 上一道已經回霧了的不再續，另起一道
        if (m?.gone) m = null;
        if (!m) {
            if (far < SMEAR_MIN) return;
            m = { x: d.x, y: d.y, w: d.w, ax: 0, ay: 0, bx: 0, by: 0, end: null };
            d.smear = m;
            this.smears.push(m);
        }
        m.end = null;
        // 兩頭按豎直方向分：往上甩的最遠點、往下甩的最遠點（橫向跟著）
        if (dy < m.ay) { m.ax = dx; m.ay = dy; }
        if (dy > m.by) { m.bx = dx; m.by = dy; }
    }
}
