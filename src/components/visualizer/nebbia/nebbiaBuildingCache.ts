import { makeTex, type Tex } from './nebbiaGlUtils';

// src/components/visualizer/nebbia/nebbiaBuildingCache.ts
// 窗外樓群的快取：樓群只跟橫向位置（隨車速平移）和縱向位置有關，不隨時間變，所以遠近兩層 × 三檔模糊
// （主畫面清晰的 0.0012，霧的 0.03、0.09）各存一張橫向環形的紋理（預乘顏色），車往前開時每幀只補畫新露出來的幾列，
// 主畫面和霧的預渲染從快取取，不再每個畫素現算樓群。清晰那檔存半解析度（窗格邊略軟），約 17 MB（2K 屏）。
// 整張重畫（剛開始、改尺寸、換配色、車速突變）一幀最多一張，還沒畫好的那檔著色器照舊現算。
// 補畫用自己的程式（nebbiaShaders.ts 的 NEBBIA_BLD_FILL_FS）；取樣的 uBldOn、uBldGeo 由 nebbiaGl.ts 設到用快取的程式上。

interface Level { b: number; y0: number; y1: number; fog: boolean }
/** 三檔模糊和各自要存的縱向範圍（屏高比例）：上面高過最高的天線，下面過了樓底以後每行都一樣（取樣夾到邊上）。 */
const LEVELS: Level[] = [
    { b: 0.0012, y0: 0.03, y1: 0.63, fog: false },
    { b: 0.03, y0: 0.0, y1: 0.66, fog: true },
    { b: 0.09, y0: -0.06, y1: 0.73, fog: true },
];
/** 遠近兩層的平移速度，和著色器 building() 裡的一樣。 */
const SPEED = [0.02, 0.035];
/** 清晰那檔相對畫布的解析度。 */
const SHARP_SCALE = 0.5;
/** 螢幕左右各多留的寬度（顛簸會取到屏外一點），和環形快取比需要的多出的寬度。 */
const MARGIN = 0.15, SLACK = 0.2;

/**
 * 世界橫座標 [a, b) 落在寬 w 畫素、週期 span 的環形快取上的列：起始世界座標 x0（著色器按它把每列換回世界座標）
 * 和一到兩段 [起始列, 列數]（折回開頭時兩段）。x0 取在列的邊界上，每列中心離 [x0, x0 + span) 兩端都有半列，
 * 單精度的 fract 不會把哪一列算到另一個週期去。
 */
export const ringColumns = (a: number, b: number, span: number, w: number) => {
    const ca = Math.floor(a / span * w), n = Math.min(w, Math.ceil(b / span * w) - ca);
    const start = ((ca % w) + w) % w, first = Math.min(Math.max(n, 0), w - start);
    const runs: [number, number][] = n <= 0 ? [] : n > first ? [[start, first], [0, n - first]] : [[start, n]];
    return { x0: ca * span / w, runs };
};

interface Cache { tex: Tex; fb: WebGLFramebuffer; level: number; layer: number; w: number; h: number; lo: number; hi: number; valid: boolean }
type Locations = Record<string, WebGLUniformLocation | null>;
/** 補畫程式的 uniform。 */
export const BLD_FILL_UNIFORMS = ['uFillB', 'uFillLayer', 'uFillX0', 'uFillGeo', 'uFillSize'];
/** 用快取的程式要設的：每檔畫好了沒有、每檔的 (y0, y1, 橫向週期)。 */
export interface NebbiaBuildingState { on: [number, number, number]; geo: number[] }

export class NebbiaBuildingCache {
    private readonly caches: Cache[] = [];
    private span = 1;
    private aspect = 1;

    constructor(private readonly gl: WebGL2RenderingContext, firstUnit: number) {
        LEVELS.forEach((_, level) => SPEED.forEach((__, layer) => {
            const tex = makeTex(gl, firstUnit + level * 2 + layer);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            this.caches.push({ tex, fb: gl.createFramebuffer()!, level, layer, w: 1, h: 1, lo: 0, hi: 0, valid: false });
        }));
    }

    /** 用快取的程式（編好後）：取樣器 uBld0..5 指到各自的單元。 */
    bindSamplers(prog: WebGLProgram) {
        const { gl } = this;
        gl.useProgram(prog);
        this.caches.forEach((c, i) => gl.uniform1i(gl.getUniformLocation(prog, `uBld${i}`), c.tex.unit));
    }

    /** 配色變了：全部重畫。 */
    invalidate() { for (const c of this.caches) c.valid = false; }

    /** 畫布、霧的預渲染的畫素高度（fogH 是 1/4 解析度那張的高）。 */
    resize(canvasW: number, canvasH: number, fogH: number) {
        const { gl } = this;
        this.aspect = canvasW / canvasH;
        this.span = this.aspect + 2 * MARGIN + SLACK;
        const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
        for (const c of this.caches) {
            const L = LEVELS[c.level];
            // 每屏高多少畫素；太寬的屏按紋理上限收
            const dens = Math.min(L.fog ? fogH : canvasH * SHARP_SCALE, maxSize / this.span);
            c.w = Math.max(1, Math.ceil(this.span * dens)); c.h = Math.max(1, Math.ceil((L.y1 - L.y0) * dens));
            gl.activeTexture(gl.TEXTURE0 + c.tex.unit);
            gl.bindTexture(gl.TEXTURE_2D, c.tex.t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, c.w, c.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, c.fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c.tex.t, 0);
            c.valid = false;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    /**
     * 每幀在霧的預渲染之前調（全屏四邊形已綁好），t = uTime × uBus：用補畫程式 `prog`（uniform 位置 `F`）補畫快取，
     * 返回取樣要的 uBldOn、uBldGeo。調完當前程式可能是補畫程式。
     */
    update(t: number, prog: WebGLProgram, F: Locations): NebbiaBuildingState {
        const { gl } = this;
        // 整張重畫一幀只畫一檔（遠近兩層一起，一檔要兩層都畫好才用得上）
        let fullLevel = -1, drawing = false;
        for (const c of this.caches) {
            const off = t * SPEED[c.layer], lo = off - MARGIN, hi = off + this.aspect + MARGIN;
            if (c.valid && lo >= c.lo && hi <= c.hi) continue;
            const ahead = c.valid && lo >= c.lo && hi - c.hi < this.span / 2;
            if (!ahead && fullLevel >= 0 && fullLevel !== c.level) { c.valid = false; continue; }
            if (!drawing) { gl.useProgram(prog); gl.enable(gl.SCISSOR_TEST); drawing = true; }
            if (ahead) {
                // 往前開了一點：只補新露出來的那幾列，最舊的幾列被覆蓋掉
                const next = hi + SLACK / 4;
                this.fill(c, c.hi, next, F);
                c.hi = next; c.lo = next - this.span;
            } else {
                // 第一次、尺寸或配色變了、車速突變跳得太遠：整張重畫
                fullLevel = c.level;
                c.lo = lo - SLACK / 4; c.hi = c.lo + this.span;
                this.fill(c, c.lo, c.hi, F);
                c.valid = true;
            }
        }
        if (drawing) { gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
        const on = LEVELS.map((_, level) => (this.caches[level * 2].valid && this.caches[level * 2 + 1].valid ? 1 : 0));
        return { on: [on[0], on[1], on[2]], geo: LEVELS.flatMap(L => [L.y0, L.y1, this.span]) };
    }

    // 補畫世界橫座標 [a, b) 這一段
    private fill(c: Cache, a: number, b: number, U: Locations) {
        const { gl } = this;
        const L = LEVELS[c.level];
        const { x0, runs } = ringColumns(a, b, this.span, c.w);
        if (!runs.length) return;
        // 畫進這張時先從取樣單元上卸下，不然算意見回饋環
        gl.activeTexture(gl.TEXTURE0 + c.tex.unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.fb);
        gl.viewport(0, 0, c.w, c.h);
        gl.uniform1f(U.uFillB, L.b); gl.uniform1f(U.uFillLayer, c.layer); gl.uniform1f(U.uFillX0, x0);
        gl.uniform3f(U.uFillGeo, L.y0, L.y1, this.span); gl.uniform2f(U.uFillSize, c.w, c.h);
        for (const [start, n] of runs) {
            gl.scissor(start, 0, n, c.h);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.bindTexture(gl.TEXTURE_2D, c.tex.t);
    }
}
