// src/components/visualizer/nebbia/nebbiaSegments.ts
// 擦痕遮罩的線段收集器：用法照 2D 畫布（setTransform、moveTo / lineTo、stroke），但不光柵化，
// 只把每段折線變換到遮罩畫素後記成「兩端點 + 線寬 + 亮度」，每幀由 nebbiaMaskGl.ts 一次例項化畫完。
// 圓頭、圓角的折線描邊正好是各段圓頭線段的並集，所以按段拆開、在 GPU 上取最大值，和畫布上 lighten 疊出來的一樣
// （只有幾筆交疊處的抗鋸齒邊緣有一兩級的差別）。

/** 每段 6 個數：x0, y0, x1, y1, 線寬（遮罩畫素）, 亮度 0..1。 */
export const SEGMENT_FLOATS = 6;

/** 點 (x, y) 到第 p 段（segs[p..p+3] 是兩頭；雪窗、凝露和歌詞的水聯動時用）的距離。 */
export const segDist = (x: number, y: number, segs: readonly number[], p: number): number => {
    const ax = segs[p], ay = segs[p + 1], dx = segs[p + 2] - ax, dy = segs[p + 3] - ay, l2 = dx * dx + dy * dy;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    return Math.hypot(x - ax - dx * u, y - ay - dy * u);
};

export class NebbiaSegments {
    data = new Float32Array(SEGMENT_FLOATS * 4096);
    /** 這一幀收了幾段。 */
    count = 0;
    private a = 1; private b = 0; private c = 0; private d = 1; private e = 0; private f = 0;
    /** 當前變換的縮放（矩陣都是旋轉 × 等比縮放）。 */
    private k = 1;
    /** 當前路徑的點（已變換），一個子路徑一段，NaN 分開。 */
    private path: number[] = [];

    /** 每幀開頭清空。 */
    clear() {
        this.count = 0;
        this.path.length = 0;
    }

    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
        this.a = a; this.b = b; this.c = c; this.d = d; this.e = e; this.f = f;
        this.k = Math.hypot(a, b);
    }

    moveTo(x: number, y: number) {
        if (this.path.length) this.path.push(NaN, NaN);
        this.lineTo(x, y);
    }

    lineTo(x: number, y: number) {
        this.path.push(this.a * x + this.c * y + this.e, this.b * x + this.d * y + this.f);
    }

    /** 描當前路徑（寬度在當前變換下），再清掉路徑。只有一個點的子路徑不畫（和畫布一樣）。 */
    stroke(width: number, v: number) {
        const p = this.path, w = width * this.k;
        for (let i = 2; i < p.length; i += 2) {
            if (Number.isNaN(p[i]) || Number.isNaN(p[i - 2])) continue;
            this.push(p[i - 2], p[i - 1], p[i], p[i + 1], w, v);
        }
        p.length = 0;
    }

    /**
     * 描当前路径，每一段的宽 = base × 两端倍数 rel 的平均（rel 按路径点的序号取，超出的用最后一个），不小于 minWidth（宽度在当前变换下）。
     * 相邻段宽度不同时圆头线段互相盖住，接缝处不会有缺口。
     */
    strokeProfile(rel: readonly number[], base: number, minWidth: number, v: number) {
        const p = this.path, last = rel.length - 1;
        for (let i = 2, j = 1; i < p.length; i += 2, j += 1) {
            if (Number.isNaN(p[i]) || Number.isNaN(p[i - 2])) continue;
            const w = Math.max(minWidth, base * (rel[Math.min(j - 1, last)] + rel[Math.min(j, last)]) * 0.5);
            this.push(p[i - 2], p[i - 1], p[i], p[i + 1], w * this.k, v);
        }
        p.length = 0;
    }

    private push(x0: number, y0: number, x1: number, y1: number, w: number, v: number) {
        if ((this.count + 1) * SEGMENT_FLOATS > this.data.length) {
            const grown = new Float32Array(this.data.length * 2);
            grown.set(this.data);
            this.data = grown;
        }
        const o = this.count * SEGMENT_FLOATS, dt = this.data;
        dt[o] = x0; dt[o + 1] = y0; dt[o + 2] = x1; dt[o + 3] = y1; dt[o + 4] = w; dt[o + 5] = v;
        this.count += 1;
    }
}
