import { clamp, NEBBIA_FIXED, MASK_SCALE, smooth } from './nebbiaConstants';
import { windDrift, type NebbiaGlassMotion } from './nebbiaDrops';
import { type Drip, type LaidChar } from './nebbiaScene';
import { pointAt, type GlyphStroke } from './nebbiaGlyphs';
import { interpolateAt } from './nebbiaFontField';
import type { NebbiaSegments } from './nebbiaSegments';
import { putInkBead } from './nebbiaInkIce';

// src/components/visualizer/nebbia/nebbiaInk.ts
// 在擦痕遮罩（半解析度，亮 = 擦開；線段先收進 nebbiaSegments.ts，再由 nebbiaMaskGl.ts 在 GPU 上畫）上畫手指寫的字：按演唱時長一筆一筆寫，筆尖前推著一顆收筆水珠，
// 擦痕邊凝出小水珠，少數筆畫寫完後淌下一顆水珠、留下水痕。著色器再按噪聲給遮罩取閾值，邊緣毛糙。

export interface InkContext {
    ctx: NebbiaSegments;
    motion: NebbiaGlassMotion;
    strokeWidth: number;
    writeSpeed: number;
    busSpeed: number;
    /** 雪窗、凝露時收這一幀掃過的幾段（筆尖、往下淌的水珠頭；nebbiaSnow.ts 的 PEN_FLOATS 格式）：抹雪、吸水。雨窗 null。 */
    sweeps: number[] | null;
    /** 雪窗、凝露時收這一幀寫好、邊上還掛著水珠的筆畫（同樣格式）：吸走挨著的雪水、小水珠。雨窗 null。 */
    wet: number[] | null;
    /** 雪窗時收這一幀寫字留下的水珠結的冰芯（nebbiaInkIce.ts）：out 是冰芯資料，k 是畫面高 / 1000，H 是畫面高；別的玻璃 null。 */
    ice: { out: number[]; k: number; H: number } | null;
}


/** 水珠流下來的水痕：寬度接近水珠本身，邊緣起伏，越往上越細；wob(y) 是 y 處的橫向偏移，和水珠頭同一條。 */
export const strokeTrail = (ctx: NebbiaSegments, x: number, y0: number, y1: number, width: number, v: number, seed: number, wob: (y: number) => number) => {
    if (y1 - y0 < 2) return;
    for (let y = y0; y < y1; y += 4) {
        const ye = Math.min(y1, y + 5);
        const along = (y - y0) / Math.max(1, y1 - y0);
        const w = width * (0.72 + 0.28 * along) * (0.85 + 0.3 * (0.5 + 0.5 * Math.sin(y * 0.19 + seed * 3)));
        ctx.moveTo(x + wob(y), y);
        ctx.lineTo(x + wob(ye), ye);
        ctx.stroke(w, v);
    }
};

// 某一筆在 [0, len] 上畫到 l 的部分，放進 p 的當前路徑
const partialPath = (p: NebbiaSegments, st: GlyphStroke, l: number) => {
    const { pts, cum } = st;
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) {
        if (cum[i] >= l) {
            const k = (l - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
            p.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k);
            return;
        }
        p.lineTo(pts[i][0], pts[i][1]);
    }
};

// 字內 em 座標 → 螢幕 CSS 畫素
const toScreen = (c: LaidChar, u: number, v: number): [number, number] => {
    const cs = Math.cos(c.rot), sn = Math.sin(c.rot), lx = (u - 0.5) * c.s, ly = (v - 0.5) * c.s;
    return [c.x + cs * lx - sn * ly, c.y + sn * lx + cs * ly];
};

/** 正在寫的這一筆：筆尖和它身後 PEN_TAIL 畫素那一段記進 sweeps（一幀筆尖能走好幾畫素，只記筆尖會漏掉路過的雪）。 */
const PEN_TAIL = 24;
const pushPen = (pens: number[], c: LaidChar, st: GlyphStroke, drawn: number, width: number) => {
    const [ux, uy] = pointAt(st, drawn), [vx, vy] = pointAt(st, Math.max(0, drawn - PEN_TAIL / c.s));
    const [x1, y1] = toScreen(c, ux, uy), [x0, y0] = toScreen(c, vx, vy);
    pens.push(x0, y0, x1, y1, width * c.s);
};

/** 這一筆已經寫出來的部分，按螢幕座標一段段記進 wet（寬是筆畫寬）。 */
const pushWet = (wet: number[], c: LaidChar, st: GlyphStroke, drawn: number, width: number) => {
    const { pts, cum } = st;
    let [x0, y0] = toScreen(c, pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length && cum[i - 1] < drawn; i += 1) {
        const [u, v] = cum[i] > drawn ? pointAt(st, drawn) : pts[i];
        const [x1, y1] = toScreen(c, u, v);
        wet.push(x0, y0, x1, y1, width * c.s);
        x0 = x1; y0 = y1;
    }
};

// 一顆往下淌的水珠：從筆畫最低處出發，走走停停，越走越小，留下一道擦開的水痕
const drawDrip = (ink: InkContext, c: LaidChar, st: GlyphStroke, d: Drip, age: number, width: number, clarity: number, beadV: number,
    alive: ((x: number, y: number) => number) | null, scale: number) => {
    let bx = 0, by = -1e9;
    for (const q of st.pts) { const [x, y] = toScreen(c, q[0], q[1]); if (y > by) { bx = x; by = y; } }
    by += width * c.s * 0.35;
    const u = clamp(age / d.dur), f = u - Math.sin(u * 6 * Math.PI) / (6 * Math.PI);
    const dist = d.len * f, r = d.r * scale * (1 - 0.35 * u);
    const wob = (y: number) => Math.sin(y * 0.07 + d.seed) * 1.6 + Math.sin(y * 0.023 + d.seed * 2) * 2.5 + windDrift(y, ink.busSpeed);
    if (dist > 1 && clarity > 0.002) strokeTrail(ink.ctx, bx, by, by + dist, r * 1.5, clarity * 0.95, d.seed, y => wob(y - by));
    // 哈氣蓋掉的舊字只留擦痕的印子，水珠已經沒了
    if (beadV <= 0.002) return;
    // 走的時候被拉長，停下來變回圓一點；身後零星留下小水珠
    const speed = 1 - Math.cos(u * 6 * Math.PI);
    // 手指搓過的地方（alive 為 0）水珠被帶走
    for (let y = 14 + (d.seed % 7) * 2; y < dist - r * 2; y += 18 + ((y * 7 + d.seed * 13) % 11)) {
        const x = bx + wob(y), v = alive ? beadV * alive(x, by + y) : beadV;
        if (v > 0.002) ink.motion.put(x, by + y, r * (0.3 + 0.2 * (((y + d.seed) * 0.37) % 1)), v);
    }
    // 淌完停住的那顆：停下以後算結冰（nebbiaInkIce.ts）
    const ex = bx + wob(dist), ey = by + dist + r * 0.3, ev = alive ? beadV * alive(ex, ey) : beadV;
    if (ev > 0.002) putInkBead(ink, ex, ey, r, ev, u < 1 ? -1 : age - d.dur, d.seed + 0.5, 1, 1 + 0.35 * speed * (u < 1 ? 1 : 0));
    // 雪窗、凝露：還在往下淌的水珠頭掃過的一段（沖掉路上的雪和水珠）
    if (ink.sweeps && u < 1 && dist > 1 && beadV > 0.3) {
        const ya = Math.max(0, dist - r * 3);
        ink.sweeps.push(bx + wob(ya), by + ya, bx + wob(dist), by + dist + r * 0.3, r * 2.4);
    }
};

/**
 * 畫一個字到時刻 T：從 c.wt 起用 c.wd 秒寫完（整句的書寫節奏在 nebbiaScene.ts 的 applyAppear）。clarity 管擦痕，beadV 管擦痕邊的水珠
 * （水珠比擦痕晚很久才被霧吞掉）；alive(x, y) 為 0 的地方水珠已經被手指抹走。慢慢顯現的字一次畫全，不帶水珠。
 */
export const drawChar = (ink: InkContext, c: LaidChar, T: number, clarityIn: number, beadIn = clarityIn, alive: ((x: number, y: number) => number) | null = null) => {
    const g = c.glyph;
    const fadeIn = c.appearDur > 0;
    if (!g || T < (fadeIn ? c.t : c.wt)) return;
    const { ctx, motion } = ink;
    let clarity = clarityIn, beadV = beadIn;
    if (fadeIn) { const a = smooth(clamp((T - c.t) / c.appearDur)); clarity *= a; beadV *= a; }
    const wd = c.wd;
    const gap = Math.min(0.06 / ink.writeSpeed, wd * 0.08);
    const inkTime = wd - gap * (g.strokes.length - 1);
    let local = T - (fadeIn ? c.t : c.wt);
    const k = MASK_SCALE, cs = Math.cos(c.rot), sn = Math.sin(c.rot);
    ctx.setTransform(cs * c.s * k, sn * c.s * k, -sn * c.s * k, cs * c.s * k, (c.x - c.s / 2 * (cs - sn)) * k, (c.y - c.s / 2 * (sn + cs)) * k);
    // 筆畫多的字筆畫收細一點，不然擠在一起糊成一團。寬度按字號（em）縮放：原來 8×thin 畫素的下限在字號小於 8 / strokeWidth
    // （預設約 89 畫素）時蓋過筆畫粗細設定，字越小筆畫相對越粗、堵住字腔。只留 0.6 個遮罩紋素的下限，半解析度遮罩上細筆畫不斷成點
    const thin = clamp(Math.sqrt(9 / g.strokes.length), 0.55, 1);
    const minWidth = 0.6 / (MASK_SCALE * c.s);
    // 字体笔画（中线笔画带字体笔宽剖面）：每点的笔宽 = 设置的笔宽 × 字体笔宽倍数，设置等于默认时和骨架字形一样粗；水痕、笔尖用倍数的中位数，水珠大小按它缩（细字体的水珠小一点）
    const base = ink.strokeWidth * thin, pen = g.penRel !== undefined ? g.penRel : null;
    const width = Math.max(pen !== null ? base * pen : base, minWidth);
    const beadScale = pen !== null ? clamp(Math.sqrt(pen), 0.6, 1) : 1;
    const drips: [GlyphStroke, Drip, number][] = [];
    g.strokes.forEach((st, si) => {
        const dur = fadeIn ? 0 : inkTime * st.len / g.total;
        if (local <= 0) return;
        const p = dur > 0 ? clamp(local / dur) : 1;
        const drawn = (p * 0.4 + smooth(p) * 0.6) * st.len;
        if (clarity > 0.002) {
            partialPath(ctx, st, drawn);
            if (st.pw) ctx.strokeProfile(st.pw, base, minWidth, clarity); else ctx.stroke(width, clarity);
        }
        if (ink.sweeps && !fadeIn && p > 0 && p < 1) pushPen(ink.sweeps, c, st, drawn, width);
        if (ink.wet && !fadeIn && drawn > 0 && beadV > 0.3) pushWet(ink.wet, c, st, drawn, width);
        if (!fadeIn) {
            for (const b of c.beads[si]) {
                if (b.s > drawn) break;
                const br = b.r * beadScale;
                const half = st.pw ? Math.max(base * interpolateAt(st.cum, st.pw, b.s), minWidth) / 2 : width / 2;
                const off = half + (br * 0.7 + b.j * 1.5 * beadScale) / c.s;
                const [x, y] = toScreen(c, b.x + b.nx * off, b.y + b.ny * off);
                const bv = alive && beadV > 0.002 ? beadV * alive(x, y) : beadV;
                // 哈氣蓋掉的舊字只留擦痕的印子，水珠已經沒了
                if (bv <= 0.002) continue;
                // 这一笔写完以后算结冰（nebbiaInkIce.ts）
                putInkBead(ink, x, y, br * (0.55 + 0.45 * bv), bv, p >= 1 ? local - dur : -1, b.x * 131.7 + b.y * 71.3 + si, 1 + b.j * 0.25, 1 + (1 - b.j) * 0.3);
            }
            // 收筆水珠：筆尖推著走的水越堆越多，寫到哪跟到哪；大小跟字號走，字太小就不留
            if (NEBBIA_FIXED.endBead > 0 && drawn > 0 && c.s >= NEBBIA_FIXED.endBeadMin) {
                const e = c.ends[si];
                const [ux, uy] = pointAt(st, drawn), [vx, vy] = pointAt(st, Math.max(0, drawn - 2 / c.s));
                let dx = ux - vx, dy = uy - vy;
                const dl = Math.hypot(dx, dy) || 1;
                dx /= dl; dy /= dl;
                const r = c.s * (0.031 + 0.018 * e.h) * NEBBIA_FIXED.endBead * beadScale * (0.5 + 0.5 * smooth(p));
                const [x, y] = toScreen(c, ux + (dx * r * 0.35) / c.s, uy + (dy * r * 0.35 + r * 0.15) / c.s);
                const ev = alive && beadV > 0.002 ? beadV * alive(x, y) : beadV;
                if (ev > 0.002) putInkBead(ink, x, y, r * (0.6 + 0.4 * ev), ev, p >= 1 ? local - dur : -1, c.x * 3.1 + c.y * 5.7 + si * 11, 1, 1.12 + e.j * 0.12);
            }
            const d = c.drips[si];
            if (d && p >= 1 && local - dur > d.delay) drips.push([st, d, local - dur - d.delay]);
        }
        local -= dur + (fadeIn ? 0 : gap);
    });
    ctx.setTransform(MASK_SCALE, 0, 0, MASK_SCALE, 0, 0);
    for (const [st, d, age] of drips) drawDrip(ink, c, st, d, age, width, clarity, beadV, alive, beadScale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
};
