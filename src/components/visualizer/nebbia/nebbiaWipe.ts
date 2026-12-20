import { clamp } from './nebbiaConstants';
import { lineRect, type LaidLine } from './nebbiaScene';
import { createVisualizerRng } from '../visualizerSeedHash';

// src/components/visualizer/nebbia/nebbiaWipe.ts
// 「手指來回搓掉」的幾何：食指中指併攏，手從句子左頭往右走，邊走邊快速上下來回搓。一來一回基本走同一條道，
// 搓的角度隨著手往右走慢慢偏（離豎直 ±35° 裡擺），指尖走一道帶點弧的短線，搓過的地方連成一片蓋住整句。
// 兩根手指壓在一起沒有縫，只在端頭看得出兩個錯開的圓頭；哪根長、各多寬，整次抹除不變。
// 每條拖痕（一根手指搓的一下）有自己的時間窗 [a, b]（佔整個抹除過程的比例）。最後一下手指抬起的地方留幾顆被推過去的水珠。

/** box：外擴了帶走水珠半徑的包圍盒 [x0, y0, x1, y1]，isSwept 先用它排除。 */
export interface WipeStreak { pts: [number, number][]; w: number; a: number; b: number; box: [number, number, number, number] }
export interface NebbiaWipe {
    streaks: WipeStreak[];
    beads: { x: number; y: number; r: number }[];
    /** 抹完要几秒。 */
    dur: number;
}

export const buildWipe = (line: LaidLine, idx: number): NebbiaWipe | null => {
    const rnd = createVisualizerRng((idx * 4241 + 77) >>> 0);
    const { x0, x1, y0, y1, S } = lineRect(line);
    if (!Number.isFinite(x0)) return null;
    const fw = Math.max(14, S * 0.28), n = 2, gap = fw * 0.8;
    const handW = gap + fw, cy = (y0 + y1) / 2, pad = S * 0.3;
    // 上下搓一下的長度蓋住整句的高度；手每往右走半隻手寬搓一下
    // 同一隻手：兩根手指各多寬、哪根長（中指），整次不變；弧往哪邊彎也不變（手腕轉的方向）
    const fingers = [{ w: fw * (0.92 + rnd() * 0.08), lenK: 0.88 + rnd() * 0.04 }, { w: fw * (0.97 + rnd() * 0.08), lenK: 1 }];
    const bowDir = rnd() < 0.5 ? 1 : -1, phase = rnd() * Math.PI * 2, swing = 0.45 + rnd() * 0.15;
    // 搓是斜的，兩頭的上下角會漏：起止各往外多走斜出去的那一截
    const len = (y1 - y0) + pad * 2, slant = Math.sin(swing) * len * 0.5, xs = x0 - pad - slant, xe = x1 + pad + slant;
    const rubs = Math.max(6, Math.ceil((xe - xs) / (handW * 0.5)));
    const streaks: WipeStreak[] = [];
    for (let k = 0; k < rubs; k += 1) {
        const hx = xs + (xe - xs) * (k + 0.5) / rubs, down = k % 2 === 0 ? 1 : -1, pair = Math.floor(k / 2);
        // 一來一回同一個角度（只差一點），每來回一趟往一邊慢慢偏
        const ang = swing * Math.sin(phase + pair * 0.5) + (rnd() - 0.5) * 0.06, ca = Math.cos(ang), sa = Math.sin(ang);
        const L = len * (0.95 + rnd() * 0.1), bow = bowDir * S * (0.08 + rnd() * 0.03);
        // 搓得快：一下接一下沒有停頓，前後略有重疊
        const a = k / rubs * 0.96, b = Math.min(1, (k + 1) / rubs * 0.96 + 0.04);
        for (let f = 0; f < n; f += 1) {
            const off = (f - (n - 1) / 2) * gap, { w: fwk, lenK } = fingers[f];
            const pts: [number, number][] = [];
            for (let i = 0; i <= 12; i += 1) {
                // v 沿著搓的方向（-L/2..L/2，短的那根兩頭各短一點），w 是橫向的偏移（手指並排 + 弧）
                const t = i / 12, u = 2 * t - 1, v = down * (t - 0.5) * L * lenK, w = off + bow * (1 - u * u);
                pts.push([hx + sa * v + ca * w, cy + ca * v - sa * w]);
            }
            const r = fwk * 0.7, xsP = pts.map(q => q[0]), ysP = pts.map(q => q[1]);
            streaks.push({ pts, w: fwk, a, b, box: [Math.min(...xsP) - r, Math.min(...ysP) - r, Math.max(...xsP) + r, Math.max(...ysP) + r] });
        }
    }
    const beads: NebbiaWipe['beads'] = [];
    for (const st of streaks.slice(-n)) {
        const [ex, ey] = st.pts[st.pts.length - 1];
        beads.push({ x: ex, y: ey, r: st.w * 0.22 + 1.5 * rnd() });
        if (rnd() < 0.6) beads.push({ x: ex - (st.pts[1][0] - st.pts[0][0]) * 0.6 + (rnd() - 0.5) * st.w * 0.6, y: ey - (st.pts[1][1] - st.pts[0][1]) * 0.6, r: 1.5 + rnd() * 2.5 });
    }
    // 搓一下 0.08 秒，句子長的搓得更快，整次不超過 1.6 秒
    return { streaks, beads, dur: Math.min(0.08 * rubs, 1.6) };
};

/** 拖痕在整體進度 ue 下畫到哪：0..1。 */
export const streakProgress = (st: WipeStreak, ue: number) => clamp((ue - st.a) / (st.b - st.a));

/** (x, y) 處字邊的水珠是否已經被手指帶走：離哪條拖痕已經畫到的那段足夠近。 */
export const isSwept = (wipe: NebbiaWipe, ue: number, x: number, y: number) => wipe.streaks.some(st => {
    const lp = streakProgress(st, ue);
    if (lp <= 0) return false;
    const bx = st.box;
    if (x < bx[0] || x > bx[2] || y < bx[1] || y > bx[3]) return false;
    const pts = st.pts, last = lp * (pts.length - 1), r = st.w * 0.7, r2 = r * r;
    for (let i = 0; i < last; i += 1) {
        const [ax, ay] = pts[i], b = pts[i + 1], f = Math.min(1, last - i);
        const dx = (b[0] - ax) * f, dy = (b[1] - ay) * f;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
        const ex = x - ax - dx * t, ey = y - ay - dy * t;
        if (ex * ex + ey * ey < r2) return true;
    }
    return false;
});
