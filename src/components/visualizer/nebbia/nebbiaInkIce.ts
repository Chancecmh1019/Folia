import type { InkContext } from './nebbiaInk';
import { iceParams, iceSizeScale } from './nebbiaSnowWater';

// src/components/visualizer/nebbia/nebbiaInkIce.ts
// 雪窗上寫字留下的水珠（擦痕邊的小水珠、收筆水珠、淌下來停住的那顆）也會結冰（原型）：和雪化成的水珠同一套引數（nebbiaSnowWater.ts 的 iceParams），
// 但寫字的水珠每幀按時刻重算、不留狀態，所以凍了多少都按「這顆水珠留下多久了」（age）直接算出來：
// 留夠 freezeAfter 秒（按大小放長，iceSizeScale；每顆再按種子早晚不同）開始從中間往外凍，凍的時候水的透鏡慢慢收成更小的冰珠（grow 倍）。
// 和雪化成的不一樣，寫字的凍在原地不滑（留住結冰的字形），大的凍即時往下墜一兩個畫素就停。還是跟著字一起起霧、淡沒（透明度照寫字的水珠）。
// 冰芯記進 ink.ice（ICE_FLOATS 個數一顆），nebbiaSnow.ts 排成 bead 貼圖的雪花例項畫。

/** 一顆冰芯：x、y（冰芯中心，已經放在水滴下面圓的那團上）、半徑、凍了多少（0..1）、轉角、透明度。 */
export const ICE_FLOATS = 6;

const hash = (s: number) => { const x = Math.sin(s * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

/** 冰芯放在水滴下面圓的那團（重心）上：比水珠的位置往下 0.42 個半徑。 */
const pushCore = (out: number[], x: number, y: number, r: number, ice: number, rot: number, alpha: number) => {
    out.push(x, y + r * 0.42, r * 1.05, ice, rot, alpha);
};

/**
 * 放一顆寫字留下的水珠：age 是它留下了多少秒（還在寫、還沒停住時傳負數），seed 定它的早晚、轉角。
 * 不是雪窗、關著、太小、還沒到時候的照常放；凍了的放在原地（墜一點），冰芯記進 ink.ice。
 */
export const putInkBead = (ink: InkContext, x: number, y: number, r: number, alpha: number, age: number, seed: number, sx = 1, sy = 1) => {
    const ice = ink.ice, p = iceParams;
    if (!ice || p.off || age < 0 || r < p.minR * ice.k) { ink.motion.put(x, y, r, alpha, sx, sy); return; }
    const h = hash(seed), k = ice.k;
    const scale = iceSizeScale(r, k);
    const t = age - p.freezeAfter * scale * (0.7 + 0.6 * h);
    if (t <= 0) { ink.motion.put(x, y, r, alpha, sx, sy); return; }
    const dur = Math.max(1, p.freezeDur * scale), frozen = Math.min(1, t / dur);
    const R = r * Math.max(0.25, p.grow) ** frozen;
    // 凍在原地不滑（留住字形）：大的凍即時往下墜一點就停（看得見的半徑每大 minR 墜 0.5 畫素，最多 2 畫素），緩入緩出
    const sag = Math.min(2 * k, 0.5 * k * Math.max(0, R / (p.minR * k) - 1)) * frozen * frozen * (3 - 2 * frozen);
    ink.motion.put(x, y + sag, R, alpha, sx, sy);
    pushCore(ice.out, x, y + sag, R, frozen, h * Math.PI * 2, alpha);
};
