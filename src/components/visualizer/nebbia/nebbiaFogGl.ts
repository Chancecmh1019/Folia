import { FOG_DIV } from './nebbiaConstants';
import { makeTex, type Tex } from './nebbiaGlUtils';

// src/components/visualizer/nebbia/nebbiaFogGl.ts
// 霧的預渲染（從 nebbiaGl.ts 拆出）：霧後面兩層模糊的窗外各畫進一張 RGBA16F，主畫面放大采樣。
// 模糊半徑 0.03 那層 1/4 畫布解析度；0.09 那層糊得多（2K 屏上約 180 畫素），1/8 就夠。
// 用霧的預渲染程式（nebbiaShaders.ts 的 NEBBIA_FOG_FS）畫，一層畫一次。不能渲染到浮點紋理時（`ok` 為假，
// nebbiaPrograms.ts 的 canRenderFogToFloat）不分配、不畫，主畫面自己算霧。
// 凝露玻璃再多一層清晰的（模糊 0.006，和主畫面裡水珠折射現算的一樣）：細水珠折射時讀它，不逐畫素重算窗外。

interface FogLayer { tex: Tex; fb: WebGLFramebuffer | null; div: number; b: number; w: number; h: number }

/** 清晰那層的解析度（畫布的幾分之一）：模糊半徑 0.006 屏高在 2K 屏上約 11 畫素，1/4 的一格只有 4 畫素，同一幀放大對比看不出差別。 */
const SHARP_DIV = 4;

export class NebbiaFogGl {
    /** 兩層：0.03 的（主畫面的 uFogBlur）、0.09 的（uFogGlow），紋理掛在 `unit`、`unit + 1`；凝露玻璃再加清晰的一層（uFogSharp）掛在 `sharpUnit`。 */
    readonly layers: FogLayer[];

    constructor(private readonly gl: WebGL2RenderingContext, unit: number, private readonly ok: boolean, sharpUnit: number | null = null) {
        this.layers = [
            { tex: makeTex(gl, unit), fb: ok ? gl.createFramebuffer() : null, div: FOG_DIV, b: 0.03, w: 1, h: 1 },
            { tex: makeTex(gl, unit + 1), fb: ok ? gl.createFramebuffer() : null, div: FOG_DIV * 2, b: 0.09, w: 1, h: 1 },
        ];
        if (ok && sharpUnit !== null) this.layers.push({ tex: makeTex(gl, sharpUnit), fb: gl.createFramebuffer(), div: SHARP_DIV, b: 0.006, w: 1, h: 1 });
    }

    /** 畫布的畫素尺寸。幀緩衝能不能拼起來在建上下文時已經試過，這裡不再同步查狀態。 */
    resize(canvasW: number, canvasH: number) {
        const { gl } = this;
        if (!this.ok) return;
        for (const L of this.layers) {
            L.w = Math.max(1, Math.ceil(canvasW / L.div)); L.h = Math.max(1, Math.ceil(canvasH / L.div));
            gl.activeTexture(gl.TEXTURE0 + L.tex.unit);
            gl.bindTexture(gl.TEXTURE_2D, L.tex.t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, L.w, L.h, 0, gl.RGBA, gl.HALF_FLOAT, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, L.tex.t, 0);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    /**
     * 每幀在主畫面之前調：霧的預渲染程式是當前程式、街景 uniform 已設好、全屏四邊形已綁好；`uFogB` 是那個程式裡模糊半徑的位置。
     * 預渲染程式只取樣樓群快取，畫進霧紋理不會和取樣單元成意見回饋環。
     */
    draw(uFogB: WebGLUniformLocation | null) {
        const { gl } = this;
        if (!this.ok) return;
        for (const L of this.layers) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb);
            gl.viewport(0, 0, L.w, L.h);
            gl.uniform1f(uFogB, L.b);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
}
