import { clamp, NEBBIA_FIXED, smooth } from './nebbiaConstants';
import { lineRect, type LaidLine } from './nebbiaScene';
import { createVisualizerRng } from '../visualizerSeedHash';

// src/components/visualizer/nebbia/nebbiaBreath.ts
// 讓位時用來騰地方：屏上滿了，後面那句要寫到一句還沒消失的句子上（nebbiaScene.ts 的讓位），就在那句開寫前
// 對著舊句子哈一口氣。嘴哈出的是扁的一股氣，打到玻璃上先是貼著句子中線的一條橫帶（已有整句七成寬），
// 很快上下鼓開成一整片白氣（貼著整句外框的橢圓再疊幾團大圓），舊句子被蓋掉（nebbiaScene.ts 的 yieldFactor），
// 新句子馬上寫在白氣上；新句子唱完後白氣再留一會兒，慢慢從薄的邊上往裡散，散完就是普通的霧。白氣只是這一片的霧變密（著色器把它
// 加進霧的濃度），所以寫過的地方照樣擦開、水珠周圍照樣抹開一圈。白氣畫在一張 1/4 解析度的遮罩上：
// R 通道是形狀（散的時候變小，著色器按噪聲取閾值，所以邊往裡退），G 通道是濃度（剛哈出來的頭一下淡），
// B 通道是蓋住的舊字糊開多少（只在鼓開的那一陣）。
// 省 CPU：每幀先只記下要畫哪幾口、濃淡（取整到 0..255）和鼓開的進度，和上一幀一樣就不重畫（掛著的那段一直一樣，慢慢散的 8 秒裡
// 也大約 4 幀才變一級），version 不變，nebbiaGl.ts 也就不重傳紋理。
// 出現方式選了「哈氣後書寫」的句子也用同一口氣：開寫前對著自己的位置哈，再寫在白氣上（nebbiaScene.ts 的 applyAppear）。
// 原型在 fog-write-demo 的 index.html。

const BREATH_SCALE = 0.25;

interface Lobe { x: number; y: number; rx: number; ry: number }
export interface NebbiaBreath { lobes: Lobe[]; cx: number; cy: number; ry: number }

/** 一句的白氣：貼著整句外框的橢圓，再在四周疊幾團大圓，邊緣不齊。 */
export const buildBreath = (line: LaidLine, idx: number): NebbiaBreath | null => {
    const rnd = createVisualizerRng((idx * 6151 + 29) >>> 0);
    const { x0, x1, y0, y1, S } = lineRect(line);
    if (!Number.isFinite(x0)) return null;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 + S * 0.3, ry = (y1 - y0) / 2 + S * 0.3;
    const lobes: Lobe[] = [{ x: cx, y: cy, rx: rx * 0.95, ry: ry * 0.95 }];
    const n = 5 + Math.floor(rnd() * 2), r0 = Math.min(rx, ry);
    for (let k = 0; k < n; k += 1) {
        const a = (k + rnd() * 0.6) / n * Math.PI * 2, r = r0 * (0.45 + rnd() * 0.25);
        lobes.push({ x: cx + Math.cos(a) * rx * 0.6, y: cy + Math.sin(a) * ry * 0.6, rx: r, ry: r });
    }
    return { lobes, cx, cy, ry };
};

/**
 * 這一幀要畫的一口氣：畫哪口、形狀濃度（0..255）、頭上濃度（0..255）、糊開舊字多少（B 通道，0..255）、鼓開的進度。
 * 同一句的讓位白氣和出場白氣是同一個 `b`，所以每一項都要比，少比一項會把兩口氣當成一樣。
 */
interface Puff { b: NebbiaBreath; c0: number; g0: number; b0: number; u: number }

const samePuffs = (a: readonly Puff[], b: readonly Puff[]) => (
    a.length === b.length && a.every((p, i) => p.b === b[i].b && p.c0 === b[i].c0 && p.g0 === b[i].g0 && p.b0 === b[i].b0 && p.u === b[i].u)
);

export class NebbiaBreathMask {
    readonly canvas = document.createElement('canvas');
    private readonly ctx: CanvasRenderingContext2D;
    /** 這一幀有白氣（沒有時不必上傳、著色器也不採樣）。 */
    active = false;
    /** 畫布內容的版本：重畫一次加一（nebbiaGl.ts 版本沒變就不重傳）。 */
    version = 0;
    private puffs: Puff[] = [];
    private drawn: Puff[] = [];

    constructor() {
        const ctx = this.canvas.getContext('2d');
        if (!ctx) throw new Error('Nebbia: no 2D context for the breath mask');
        this.ctx = ctx;
    }

    resize(W: number, H: number) {
        this.canvas.width = Math.max(1, Math.round(W * BREATH_SCALE));
        this.canvas.height = Math.max(1, Math.round(H * BREATH_SCALE));
        // 改尺寸會清空畫布：下一幀照畫
        this.drawn = [];
        this.version += 1;
    }

    /** 每幀開頭：重新記這一幀的幾口氣。 */
    begin() { this.puffs = []; }

    /**
     * 一句外框上的一口白氣：`t0` 起在 `spread` 秒裡從中線鼓開（要寫的那句 0.3 秒後開寫），到 `until`
     * 再用 breathFade 秒慢慢散。字照常寫（nebbiaMask.ts），寫過的地方在白氣上擦開。這裡只記下，end() 時才畫。
     * `melt`：讓位時蓋掉舊句的那口氣才把底下的字糊開（B 通道）；「哈氣後書寫」的出場白氣不糊旁邊的字。
     */
    drawLine(line: LaidLine, idx: number, T: number, t0: number, until: number, spread: number, melt: boolean) {
        const { breathFade } = NEBBIA_FIXED;
        if (T < t0) return;
        const s = 1 - smooth(clamp((T - Math.max(until, t0 + spread)) / breathFade));
        if (s <= 0.002) return;
        if (line.breath === undefined) line.breath = buildBreath(line, idx);
        const b = line.breath;
        if (!b) return;
        const u = clamp((T - t0) / spread);
        // G 濃度在鼓開的頭七成裡慢慢濃起來；B 是蓋住的舊字糊開多少（著色器），鼓開快完時回到 0，新句子寫上來時不糊
        const g0 = Math.round(255 * smooth(clamp(u * 1.4)));
        const b0 = melt ? Math.round(255 * smooth(clamp(u * 2.5)) * (1 - smooth(clamp((u - 0.8) / 0.2)))) : 0;
        this.puffs.push({ b, c0: Math.round(255 * s), g0, b0, u });
    }

    /** 每幀結尾：和上一幀畫的一樣就不動畫布，不一樣才清掉重畫。 */
    end() {
        const { puffs } = this;
        this.active = puffs.length > 0;
        if (samePuffs(puffs, this.drawn)) return;
        const { ctx } = this;
        if (this.drawn.length) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }
        for (const p of puffs) this.paint(p);
        this.drawn = puffs;
        this.version += 1;
    }

    private paint({ b, c0, g0, b0, u }: Puff) {
        const e = 1 - (1 - u) ** 3;
        const kx = 0.7 + 0.3 * e, ky = 0.08 + 0.92 * e;
        const { ctx } = this;
        ctx.globalCompositeOperation = 'lighten';
        for (const lb of b.lobes) {
            // 每團跟著往中線壓扁；按單位圓畫，用變換拉成橢圓
            const x = b.cx + (lb.x - b.cx) * kx, y = b.cy + (lb.y - b.cy) * ky;
            ctx.setTransform(BREATH_SCALE * lb.rx * kx, 0, 0, BREATH_SCALE * Math.max(lb.ry * ky, 4), BREATH_SCALE * x, BREATH_SCALE * y);
            const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
            gr.addColorStop(0, `rgb(${c0},${g0},${b0})`);
            gr.addColorStop(0.45, `rgb(${Math.round(c0 * 0.7)},${g0},${b0})`);
            gr.addColorStop(0.999, `rgb(0,${g0},${b0})`);
            gr.addColorStop(1, 'rgb(0,0,0)');
            ctx.fillStyle = gr;
            ctx.beginPath();
            ctx.arc(0, 0, 1, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
}
