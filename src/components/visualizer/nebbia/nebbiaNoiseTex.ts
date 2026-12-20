import { makeTex, type Tex } from './nebbiaGlUtils';

// src/components/visualizer/nebbia/nebbiaNoiseTex.ts
// 主畫面每個畫素都要的三個靜態噪聲（擦痕邊的細噪聲、重新起霧的大塊噪聲、霧上的閃點），只跟畫素位置有關，
// 改尺寸時用自己的小程式（nebbiaShaders.ts 的 NEBBIA_NOISE_FS）一次算進一張畫布大小的 RGBA8 紋理（R 細、G 大塊、B 閃點），
// 之後每幀取一次樣代替五次 value noise。顛簸時玻璃有小數畫素的偏移，取樣是雙線性插值，和現算差一點；8 位儲存讓擦痕邊上偶爾差一兩級。
// 畫布超過紋理尺寸上限，或還沒算好時，主畫面照舊現算（uNoiseOn 為假）。

export class NebbiaNoiseTex {
    readonly tex: Tex;
    private readonly fb: WebGLFramebuffer;
    private w = 1; private h = 1;
    private ok = false;
    private dirty = false;

    constructor(private readonly gl: WebGL2RenderingContext, unit: number) {
        this.tex = makeTex(gl, unit);
        this.fb = gl.createFramebuffer()!;
    }

    /** 畫布的畫素尺寸。 */
    resize(w: number, h: number) {
        const { gl } = this;
        const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
        this.w = w; this.h = h;
        this.ok = w <= max && h <= max;
        if (!this.ok) return;
        gl.activeTexture(gl.TEXTURE0 + this.tex.unit);
        gl.bindTexture(gl.TEXTURE_2D, this.tex.t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex.t, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this.dirty = true;
    }

    /**
     * 每幀在主畫面之前調（全屏四邊形已綁好）：改過尺寸就用 `prog`（NEBBIA_NOISE_FS）重算一次；返回主畫面能不能取紋理（uNoiseOn）。
     * 調完當前程式可能是 `prog`。
     */
    update(prog: WebGLProgram): boolean {
        const { gl } = this;
        if (this.ok && this.dirty) {
            // 畫進這張時先從取樣單元上卸下，不然算意見回饋環
            gl.activeTexture(gl.TEXTURE0 + this.tex.unit);
            gl.bindTexture(gl.TEXTURE_2D, null);
            gl.useProgram(prog);
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
            gl.viewport(0, 0, this.w, this.h);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.bindTexture(gl.TEXTURE_2D, this.tex.t);
            this.dirty = false;
        }
        return this.ok;
    }
}
