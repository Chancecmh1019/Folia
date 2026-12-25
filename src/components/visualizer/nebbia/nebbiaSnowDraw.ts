import { FLAKE_STAGES, type FlakeKind } from './nebbiaSnowFlakes';
import { FLAKE_FLOATS } from './nebbiaSnowGl';
import type { WaterDrop } from './nebbiaSnowWater';
import { ICE_FLOATS } from './nebbiaInkIce';

// src/components/visualizer/nebbia/nebbiaSnowDraw.ts
// 雪窗的雪花怎麼擺（nebbiaSnow.ts 用）：每片雪算出這一幀的位置、大小、壓扁、透明度、融化階段，排成例項交給 WebGL 畫（nebbiaSnowGl.ts）。

export interface Flake {
    x: number; y: number; r: number; rot: number; spin: number; kind: FlakeKind;
    age: number; hold: number; dur: number; melt: number;
    /** 飄過來：用 app 秒，從落點偏 (ox, oy) 處出發，路線往一側彎 curl，飄晃頻率 ff、幅度 fa、相位 fp。 */
    app: number; ox: number; oy: number; curl: number; ff: number; fa: number; fp: number;
    /** 已經化出來的水（質量）；還在化的雪底下釘住的水珠，每處疙瘩一顆。 */
    water: number; drops: (WaterDrop | null)[] | null;
    /** 落在水上：水已經並進去了，雪只是很快化沒。 */
    quick: boolean;
    /** 被颠簸抖下去的底边雪晶：往下（带一点横甩）掉，掉出画面就移除；场上没有的不带这项。 */
    drop?: { vx: number; vy: number; spin: number };
}

/**
 * 排一片雪的例項（FLAKE_FLOATS 個數，寫到 out 的 o 處）：從遠處飄過來，按透視變大：先是窗外遠層那麼小、那麼淡、那麼糊的一點，跟著窗外的雪往下落，
 * 越近長得越快，最後一下子變大、變清楚、貼上；一路轉著、輕輕晃，快到時慢下來；
 * 貼上去輕輕壓扁一下再回來，不彈；化的時候冰往上縮一點，水在底下積。
 */
/** 飄過來時出發的地方離玻璃是貼上時的幾倍遠（出發時看著是貼上時的 1/這個，和窗外遠層的雪差不多大）。 */
const APPROACH_Z = 5;

const packFlake = (f: Flake, out: Float32Array, o: number) => {
    let x = f.x, y = f.y, r = f.r, scx = 1, scy = 1, alpha = 0.92, focus = 1;
    const p = Math.min(1, f.age / f.app);
    if (p < 1) {
        // 離落點還差 q（前面像窗外的雪一樣勻速落，快到才慢下來），路線往一側彎，再加上越近越小的飄晃
        const q = (1 - p) ** 1.2, bend = Math.sin(Math.PI * p) * f.curl, fl = f.fa * q;
        x += f.ox * q - f.oy * bend + Math.sin(f.age * f.ff + f.fp) * fl;
        y += f.oy * q + f.ox * bend + Math.cos(f.age * f.ff * 0.7 + f.fp) * fl;
        // 離玻璃的遠近 z 勻速從 APPROACH_Z 倍減到 1，看著的大小是 1/z；清楚的程度跟著大小走（遠的一直糊，最後才對上焦）；剛出現時淡入
        const s = 1 / (1 + (APPROACH_Z - 1) * (1 - p));
        r *= s; focus = (s - 1 / APPROACH_Z) / (1 - 1 / APPROACH_Z);
        alpha *= Math.min(1, p / 0.15) * (0.35 + 0.65 * focus);
    } else {
        const e = Math.exp(-(f.age - f.app) * 14);
        scx = 1 + 0.07 * e; scy = 1 - 0.08 * e;
        y -= f.r * 0.1 * f.melt;
    }
    out[o] = x; out[o + 1] = y; out[o + 2] = r; out[o + 3] = f.rot;
    out[o + 4] = Math.min(f.melt * (FLAKE_STAGES - 1), FLAKE_STAGES - 1.001); out[o + 5] = f.kind.row; out[o + 6] = alpha; out[o + 7] = focus;
    out[o + 8] = scx; out[o + 9] = scy;
};

/** 全部雪排進 buf 的第 start 片起（前面留給窗外的雪；不夠大時換一個更大的），返回用到的那個。 */
export const packFlakes = (flakes: readonly Flake[], buf: Float32Array, start = 0): Float32Array => {
    const n = start + flakes.length;
    if (buf.length < n * FLAKE_FLOATS) buf = new Float32Array(Math.ceil(n * 1.5) * FLAKE_FLOATS);
    for (let i = 0; i < flakes.length; i += 1) packFlake(flakes[i], buf, (start + i) * FLAKE_FLOATS);
    return buf;
};

/**
 * 底边积着的雪晶（nebbiaSnow.ts）排在 buf 的第 start 片起，只取前 count 颗；它们已经贴稳，packFlake 按贴上后的样子画。
 * 扩缓冲时把前面窗外的雪和玻璃上的雪一起留下。
 */
export const packCrystals = (crystals: readonly Flake[], count: number, buf: Float32Array, start: number): [Float32Array, number] => {
    const n = Math.min(count, crystals.length);
    if (buf.length < (start + n) * FLAKE_FLOATS) {
        const next = new Float32Array(Math.ceil((start + n) * 1.5) * FLAKE_FLOATS);
        next.set(buf.subarray(0, start * FLAKE_FLOATS));
        buf = next;
    }
    for (let i = 0; i < n; i += 1) packFlake(crystals[i], buf, (start + i) * FLAKE_FLOATS);
    return [buf, n];
};

/**
 * 结了冰的水珠的冰芯（nebbiaSnowWater.ts 的 ice > 0）排在 buf 的第 start 片起：冰芯和看得见的水珠差不多大、放在水滴下面圆的那团（重心）上，冻得越透阶段越靠前
 * （bead 贴图的阶段倒过来用，冰芯从中间往外长），跟着水珠被拉长的样子压扁；返回用到的 buf 和排了几颗。
 */
export const packIce = (drops: readonly WaterDrop[], radius: (d: WaterDrop) => number, beads: readonly FlakeKind[], buf: Float32Array, start: number): [Float32Array, number] => {
    let n = 0;
    for (const d of drops) if (d.ice > 0 && !d.dead) n += 1;
    if (buf.length < (start + n) * FLAKE_FLOATS) {
        const next = new Float32Array(Math.ceil((start + n) * 1.5) * FLAKE_FLOATS);
        next.set(buf.subarray(0, start * FLAKE_FLOATS));
        buf = next;
    }
    let o = start * FLAKE_FLOATS;
    for (const d of drops) {
        if (!(d.ice > 0) || d.dead) continue;
        const kind = beads[Math.floor(d.rot * 10) % beads.length];
        // 水珠精靈是水滴形（上面尖、下面圓），重心在圓的那團裡，比水珠的位置偏下；被拉長時更靠下
        const r = radius(d);
        buf[o] = d.x; buf[o + 1] = d.y + r * (0.42 + 0.2 * d.sy); buf[o + 2] = r * 1.05; buf[o + 3] = d.rot + d.tilt;
        buf[o + 4] = Math.min((1 - d.ice) * (FLAKE_STAGES - 1), FLAKE_STAGES - 1.001); buf[o + 5] = kind.row;
        buf[o + 6] = 0.9 * Math.min(1, d.ice * 5); buf[o + 7] = 1;
        buf[o + 8] = 1 + d.sx * 0.5; buf[o + 9] = 1 + d.sy * 0.5;
        o += FLAKE_FLOATS;
    }
    return [buf, n];
};

/** 寫字留下的水珠結的冰芯（nebbiaInkIce.ts 收的，ICE_FLOATS 個數一顆，位置已經放好）排在 buf 的第 start 片起；返回用到的 buf 和排了幾顆。 */
export const packInkIce = (ice: readonly number[], beads: readonly FlakeKind[], buf: Float32Array, start: number): [Float32Array, number] => {
    const n = ice.length / ICE_FLOATS;
    if (buf.length < (start + n) * FLAKE_FLOATS) {
        const next = new Float32Array(Math.ceil((start + n) * 1.5) * FLAKE_FLOATS);
        next.set(buf.subarray(0, start * FLAKE_FLOATS));
        buf = next;
    }
    for (let i = 0; i < n; i += 1) {
        const q = i * ICE_FLOATS, o = (start + i) * FLAKE_FLOATS, frozen = ice[q + 3]!;
        buf[o] = ice[q]!; buf[o + 1] = ice[q + 1]!; buf[o + 2] = ice[q + 2]!; buf[o + 3] = ice[q + 4]!;
        buf[o + 4] = Math.min((1 - frozen) * (FLAKE_STAGES - 1), FLAKE_STAGES - 1.001);
        buf[o + 5] = beads[Math.floor(Math.abs(ice[q + 4]!) * 10) % beads.length]!.row;
        buf[o + 6] = 0.9 * Math.min(1, frozen * 5) * ice[q + 5]!; buf[o + 7] = 1;
        buf[o + 8] = 1; buf[o + 9] = 1;
    }
    return [buf, n];
};
