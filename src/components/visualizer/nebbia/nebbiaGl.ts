import { FOG_DIV, NEBBIA_FIXED } from './nebbiaConstants';
import raindropSpriteUrl from './nebbiaRaindrop.png';
import { BLD_FILL_UNIFORMS, NebbiaBuildingCache, type NebbiaBuildingState } from './nebbiaBuildingCache';
import { NebbiaFogGl } from './nebbiaFogGl';
import { NebbiaNoiseTex } from './nebbiaNoiseTex';
import { makeTex, type NebbiaUniforms, type Tex } from './nebbiaGlUtils';
import { NebbiaMaskGl } from './nebbiaMaskGl';
import { canRenderFogToFloat, NebbiaProgramBuild } from './nebbiaPrograms';
import type { NebbiaSegments } from './nebbiaSegments';
import { NebbiaSnowGl } from './nebbiaSnowGl';
import { NebbiaFireflyGl } from './nebbiaFireflyGl';
import type { NebbiaGlass, NebbiaWindowScene } from './types';

// src/components/visualizer/nebbia/nebbiaGl.ts
// 霧箋的 WebGL2 部分：霧的預渲染和主畫面兩個全屏著色器，四張玻璃上的紋理（擦痕遮罩（nebbiaMaskGl.ts 每幀畫）、擦痕邊 / 雨點的水珠、霧上的凝結水珠、哈氣的白氣），
// 兩張霧的預渲染（nebbiaFogGl.ts，RGBA16F，1/4、1/8 畫布解析度；不支援浮點渲染目標時主畫面自己算；凝露玻璃再加一張清晰的給細水珠折射，取樣單元 1），
// 窗外樓群的快取（nebbiaBuildingCache.ts，取樣單元 9–14，霧的預渲染和主畫面從它取樓群），
// 靜態噪聲紋理（nebbiaNoiseTex.ts，取樣單元 15）；雪窗的雪花在主畫面之後疊上去（nebbiaSnowGl.ts，圖集在取樣單元 1，凝露才用的那個）。
// 透明（seeThrough）時畫布帶透明通道，窗外不畫：樓群快取和霧的預渲染都跳過，主畫面輸出預乘的透明度。
// 窗外是水族箱（scene）時程式按水族箱編，沒有樓群快取，每幀多傳水母和氣泡的 uniform。
// 著色器在後臺編（nebbiaPrograms.ts）：`ready` 為真之前不畫。
// 水珠精靈是 raindrop-fx 1.0.8（MIT，見 nebbiaRaindrop.LICENSE.txt）的 assets/img/raindrop.png。

type Locations = Record<string, WebGLUniformLocation | null>;

// 街景（兩個程式都有）讀的 uniform；其餘只在主畫面
const PALETTE_UNIFORMS = ['uSky0', 'uSky1', 'uLa', 'uLb', 'uLc'];
// 水族箱的（uJelly 这些）在街景的程序里取不到位置，设了也没事
const SCENE_UNIFORMS = ['uRes', 'uSceneShift', 'uTime', 'uBus', 'uNeon', 'uSnowNight', 'uDay', 'uSnowLight', ...PALETTE_UNIFORMS, 'uSpotSrc', 'uSpotSrc2', 'uSpotTgt', 'uSpotR', 'uSpotI', 'uScenery', 'uBldOn', 'uBldGeo',
    'uJelly', 'uJellyC', 'uJellyN', 'uBubbles', 'uSway', 'uBurst', 'uBurstN', 'uBeatRows', 'uWeedIdle'];
const MAIN_UNIFORMS = [...SCENE_UNIFORMS, 'uDewGlint', 'uMist', 'uEdge', 'uRefract', 'uGlint', 'uGlassShift', 'uBreathOn', 'uBreathThick', 'uNoiseOn', 'uSeeThrough', 'uMistTint'];

/** uScenery 裡樓群那一位（nebbiaFrameUniforms.ts 的 SCENERY_BITS），和關著時給著色器的樓群快取狀態。 */
const SCN_BUILDINGS = 1;
const NO_BUILDINGS: NebbiaBuildingState = { on: [0, 0, 0], geo: [0, 1, 1, 0, 1, 1, 0, 1, 1] };

const locate = (gl: WebGL2RenderingContext, prog: WebGLProgram, names: string[]): Locations => (
    Object.fromEntries(names.map(n => [n, gl.getUniformLocation(prog, n)]))
);

export class NebbiaGl {
    private readonly gl: WebGL2RenderingContext;
    private readonly build: NebbiaProgramBuild;
    private readonly quadVao: WebGLVertexArrayObject;
    private readonly spriteVao: WebGLVertexArrayObject;
    private readonly instBuf: WebGLBuffer;
    /** 編好後取的 uniform 位置：主畫面、霧的預渲染、樓群快取的補畫。 */
    private U: Locations = {};
    private F: Locations = {};
    private B: Locations = {};
    /** 樓群快取，只有雨夜街景有（水族箱沒有樓群，不建這幾張紋理）。 */
    private readonly bld: NebbiaBuildingCache | null;
    private uView: WebGLUniformLocation | null = null;
    private uFogB: WebGLUniformLocation | null = null;
    private linked = false;
    private readonly mask: NebbiaMaskGl; private readonly drop: Tex; private readonly field: Tex; private readonly sprite: Tex; private readonly breath: Tex;
    private readonly fogGl: NebbiaFogGl;
    private readonly fogOK: boolean;
    private readonly noise: NebbiaNoiseTex;
    private readonly snow: NebbiaSnowGl | null;
    /** 凝露玻璃上的螢蟲；別的玻璃 null。 */
    private readonly fireflies: NebbiaFireflyGl | null;
    private W = 1; private H = 1;
    private spriteReady = false;
    /** 白氣紋理裡是哪一版畫布、多大（版本沒變不重傳）。 */
    private breathVersion = -1; private breathW = 0; private breathH = 0;
    /** 霧上水珠紋理是不是還是對的：換尺寸後、精靈貼圖載入好之前畫的都不算，下一幀照畫。 */
    private fieldValid = false;
    private instData = new Float32Array(0);
    /** 主題配色：編好之前先記下，編好時補上。 */
    private palette: number[][] | null = null;
    /** 白天（1）还是夜晚（0）的街景：楼群缓存里的立面颜色靠它，编好之前先记下。 */
    private dayOn = 0;
    /** 透明时雾的颜色（0..1 的 RGB），跟主题日夜。 */
    mistTint: [number, number, number] = [0.07, 0.08, 0.1];
    /** 精靈貼圖載入好時調（這之前不畫水珠）。 */
    onSpriteReady: (() => void) | null = null;

    constructor(private readonly canvas: HTMLCanvasElement, private readonly seeThrough = false, scene: NebbiaWindowScene = 'night', glass: NebbiaGlass = 'rain') {
        const gl = canvas.getContext('webgl2', { antialias: false, alpha: seeThrough, preserveDrawingBuffer: false });
        if (!gl) throw new Error('Nebbia: WebGL2 unavailable');
        this.gl = gl;
        this.fogOK = canRenderFogToFloat(gl);
        this.build = new NebbiaProgramBuild(gl, this.fogOK, scene, glass);
        this.quadVao = gl.createVertexArray()!;
        gl.bindVertexArray(this.quadVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        // 屬性位置在 nebbiaPrograms.ts 裡綁死：aPos 0；aCorner 0、aRect 1、aParam 2；遮罩 aCorner 0、aSeg 1、aParam 2
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.mask = new NebbiaMaskGl(gl, 2);
        this.drop = makeTex(gl, 3);
        this.field = makeTex(gl, 4);
        this.sprite = makeTex(gl, 5);
        this.fogGl = new NebbiaFogGl(gl, 6, this.fogOK, glass === 'dew' && !seeThrough ? 1 : null);
        this.breath = makeTex(gl, 8);
        this.bld = scene !== 'aquarium' ? new NebbiaBuildingCache(gl, 9) : null;
        this.noise = new NebbiaNoiseTex(gl, 15);
        // 雪夜街道窗外一直在下雪，融雪玻璃上贴着雪：雪花和贴窗的雪共用一个程序
        this.snow = scene === 'snowNight' || glass === 'snow' ? new NebbiaSnowGl(gl, 1) : null;
        this.fireflies = glass === 'dew' ? new NebbiaFireflyGl(gl) : null;

        this.spriteVao = gl.createVertexArray()!;
        gl.bindVertexArray(this.spriteVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.instBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
        gl.bindVertexArray(null);
        this.loadSprite();
    }

    get isContextLost() {
        return this.gl.isContextLost();
    }

    /** 著色器編好了沒有（沒編好不等）；編好的那一次取 uniform 位置、指好取樣器。連結失敗時拋錯。 */
    get ready(): boolean {
        if (this.linked) return true;
        if (!this.build.poll()) return false;
        const { gl } = this;
        const { main, fog, sprite, mask, bldFill, flake, firefly } = this.build.programs;
        this.mask.attach(mask);
        this.U = locate(gl, main, MAIN_UNIFORMS);
        gl.useProgram(main);
        const [fogBlur, fogGlow, fogSharp] = this.fogGl.layers;
        const samplers: [string, Tex][] = [['uMask', this.mask.tex], ['uDrop', this.drop], ['uField', this.field], ['uFogBlur', fogBlur.tex], ['uFogGlow', fogGlow.tex], ['uBreath', this.breath], ['uNoise', this.noise.tex]];
        if (fogSharp) samplers.push(['uFogSharp', fogSharp.tex]);
        for (const [name, tex] of samplers) gl.uniform1i(gl.getUniformLocation(main, name), tex.unit);
        gl.uniform1f(this.U.uBreathThick, NEBBIA_FIXED.breathThick);
        gl.uniform1i(this.U.uSeeThrough, this.seeThrough ? 1 : 0);
        this.bld?.bindSamplers(main);
        if (fog) {
            this.F = locate(gl, fog, SCENE_UNIFORMS);
            this.uFogB = gl.getUniformLocation(fog, 'uFogB');
            this.bld?.bindSamplers(fog);
        }
        if (bldFill) this.B = locate(gl, bldFill, [...PALETTE_UNIFORMS, 'uDay', ...BLD_FILL_UNIFORMS]);
        if (flake) this.snow?.attach(flake, fogGlow.tex.unit, fogBlur.tex.unit, this.fogOK && !this.seeThrough);
        if (firefly) this.fireflies?.attach(firefly, fogGlow.tex.unit, this.fogOK && !this.seeThrough);
        gl.useProgram(sprite);
        this.uView = gl.getUniformLocation(sprite, 'uView');
        gl.uniform1i(gl.getUniformLocation(sprite, 'uSprite'), this.sprite.unit);
        this.linked = true;
        if (this.palette) this.applyPalette(this.palette);
        if (this.dayOn) this.applyDay();
        return true;
    }

    private loadSprite() {
        const img = new Image();
        img.onload = () => {
            const { gl } = this;
            if (gl.isContextLost()) return;
            gl.activeTexture(gl.TEXTURE0 + this.sprite.unit);
            gl.bindTexture(gl.TEXTURE_2D, this.sprite.t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            this.spriteReady = true;
            this.onSpriteReady?.();
        };
        img.src = raindropSpriteUrl;
    }

    /** 主題配色：天色兩檔、三個燈光色，0..1 的 RGB。 */
    setPalette(sky0: number[], sky1: number[], la: number[], lb: number[], lc: number[]) {
        this.palette = [sky0, sky1, la, lb, lc];
        if (this.linked) this.applyPalette(this.palette);
    }

    private applyPalette([sky0, sky1, la, lb, lc]: number[][]) {
        const { gl } = this;
        const { main, fog, bldFill } = this.build.programs;
        for (const [prog, L] of [[main, this.U], [fog, this.F], [bldFill, this.B]] as const) {
            if (!prog) continue;
            gl.useProgram(prog);
            gl.uniform3fv(L.uSky0, sky0); gl.uniform3fv(L.uSky1, sky1);
            gl.uniform3fv(L.uLa, la); gl.uniform3fv(L.uLb, lb); gl.uniform3fv(L.uLc, lc);
        }
        // 樓群的顏色跟著配色：快取全部重畫
        this.bld?.invalidate();
    }

    /** 白天（1）还是夜晚（0）的街景：楼群缓存里的立面颜色靠它。天色换由 setPalette 做，配色变了缓存本来就会重画。 */
    setDay(day: number) {
        if (this.dayOn === day) return;
        this.dayOn = day;
        if (this.linked) this.applyDay();
    }

    private applyDay() {
        const { gl } = this;
        const { main, fog, bldFill } = this.build.programs;
        for (const [prog, L] of [[main, this.U], [fog, this.F], [bldFill, this.B]] as const) {
            if (!prog) continue;
            gl.useProgram(prog);
            gl.uniform1f(L.uDay, this.dayOn);
        }
    }

    /** W、H 是 CSS 像素（水珠纹理用这个分辨率），dpr 是画布的像素比。 */
    resize(W: number, H: number, dpr: number) {
        const { gl } = this;
        this.W = Math.max(1, Math.round(W)); this.H = Math.max(1, Math.round(H));
        this.canvas.width = Math.max(1, Math.round(W * dpr));
        this.canvas.height = Math.max(1, Math.round(H * dpr));
        this.mask.resize(W, H);
        this.fieldValid = false;
        for (const tex of [this.drop, this.field]) {
            gl.activeTexture(gl.TEXTURE0 + tex.unit);
            gl.bindTexture(gl.TEXTURE_2D, tex.t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.W, this.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            if (!tex.fb) tex.fb = gl.createFramebuffer()!;
            gl.bindFramebuffer(gl.FRAMEBUFFER, tex.fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.t, 0);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this.fogGl.resize(this.canvas.width, this.canvas.height);
        this.noise.resize(this.canvas.width, this.canvas.height);
        this.bld?.resize(this.canvas.width, this.canvas.height, Math.max(1, Math.ceil(this.canvas.height / FOG_DIV)));
    }

    // 水珠例項畫進一張水珠紋理（CSS 解析度）
    // inst 是 Float32Array（凝露的冷凝水珠，nebbiaCondensation.ts）時直接上傳，不再拷一遍
    private renderDrops(tex: Tex, inst: number[] | Float32Array) {
        const { gl } = this;
        gl.bindFramebuffer(gl.FRAMEBUFFER, tex.fb!);
        gl.viewport(0, 0, this.W, this.H);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (inst.length && this.spriteReady) {
            let data: Float32Array;
            if (inst instanceof Float32Array) data = inst;
            else {
                if (this.instData.length < inst.length) this.instData = new Float32Array(Math.ceil(inst.length * 1.5));
                this.instData.set(inst);
                data = this.instData.subarray(0, inst.length);
            }
            gl.useProgram(this.build.programs.sprite);
            gl.bindVertexArray(this.spriteVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
            gl.uniform2f(this.uView, this.W, this.H);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, inst.length / 6);
            gl.disable(gl.BLEND);
            gl.bindVertexArray(null);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // 街景要的 uniform（兩個程式都設）
    private setScene(L: Locations, u: NebbiaUniforms) {
        const { gl } = this;
        gl.uniform2f(L.uRes, this.canvas.width, this.canvas.height);
        gl.uniform1f(L.uTime, u.time); gl.uniform1f(L.uBus, u.bus); gl.uniform1f(L.uNeon, u.neon); gl.uniform1f(L.uSnowNight, u.snowNight); gl.uniform1f(L.uDay, u.day); gl.uniform1f(L.uSnowLight, u.snowLight);
        gl.uniform2fv(L.uSceneShift, u.sceneShift);
        gl.uniform2fv(L.uSpotSrc, u.spotSrc); gl.uniform2fv(L.uSpotSrc2, u.spotSrc2); gl.uniform2fv(L.uSpotTgt, u.spotTgt);
        gl.uniform1f(L.uSpotR, u.spotR); gl.uniform1f(L.uSpotI, u.spotI);
        gl.uniform1i(L.uScenery, u.scenery);
        gl.uniform1f(L.uDewGlint, u.dewGlint);
        if (u.aqua) {
            gl.uniform4fv(L.uJelly, u.aqua.jelly); gl.uniform4fv(L.uJellyC, u.aqua.jellyColor);
            gl.uniform1i(L.uJellyN, u.aqua.count); gl.uniform1f(L.uBubbles, u.aqua.bubbles);
            gl.uniform4fv(L.uSway, u.aqua.sway); gl.uniform4fv(L.uBurst, u.aqua.bursts); gl.uniform1i(L.uBurstN, u.aqua.burstCount);
            gl.uniform1f(L.uBeatRows, u.aqua.beatRows);
            gl.uniform1f(L.uWeedIdle, u.aqua.weedIdle);
        }
    }

    // 樓群快取的取樣狀態（兩個程式都設）
    private setBuildings(L: Locations, s: NebbiaBuildingState) {
        const { gl } = this;
        gl.uniform3i(L.uBldOn, s.on[0], s.on[1], s.on[2]);
        gl.uniform3fv(L.uBldGeo, s.geo);
    }

    /**
     * 畫一幀（`ready` 為真之後才調）：擦痕遮罩，白氣遮罩上傳（這一幀有哈氣、且畫布重畫過才傳，`breath` 為 null 就不傳），
     * 兩張水珠紋理，補畫樓群快取，靜態噪聲紋理（改尺寸後算一次），霧的預渲染，主畫面。
     */
    render(mask: NebbiaSegments, breath: { canvas: HTMLCanvasElement; version: number } | null, drops: number[], field: number[] | Float32Array, u: NebbiaUniforms, fieldChanged = true) {
        const { gl, U } = this;
        const { main, fog, bldFill, noise } = this.build.programs;
        this.mask.draw(mask);
        // 白氣畫布重畫過才重傳；尺寸沒變時只覆蓋內容，不重新分配紋理
        if (breath && breath.version !== this.breathVersion) {
            const { canvas: c } = breath;
            gl.activeTexture(gl.TEXTURE0 + this.breath.unit);
            gl.bindTexture(gl.TEXTURE_2D, this.breath.t);
            if (c.width === this.breathW && c.height === this.breathH) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
            this.breathVersion = breath.version; this.breathW = c.width; this.breathH = c.height;
        }
        this.renderDrops(this.drop, drops);
        // 霧上水珠沒變（凝露的冷凝水珠隔一陣才更新）時紋理留著上次的
        if (fieldChanged || !this.fieldValid) {
            this.renderDrops(this.field, field);
            this.fieldValid = this.spriteReady;
        }
        gl.bindVertexArray(this.quadVao);
        // 樓群關著時不補畫快取；再開啟時快取發現位置對不上，自己整張重畫。水族箱沒有樓群（沒有補畫程式）
        const buildings = u.scenery & SCN_BUILDINGS && !this.seeThrough && bldFill && this.bld ? this.bld.update(u.time * u.bus, bldFill, this.B) : NO_BUILDINGS;
        const noiseOn = this.noise.update(noise);
        if (fog && !this.seeThrough) {
            gl.useProgram(fog);
            this.setScene(this.F, u);
            this.setBuildings(this.F, buildings);
            this.fogGl.draw(this.uFogB);
        }
        gl.useProgram(main);
        this.setScene(U, u);
        this.setBuildings(U, buildings);
        gl.uniform1f(U.uMist, u.mist); gl.uniform1f(U.uEdge, u.edge);
        gl.uniform1f(U.uRefract, u.refract); gl.uniform1f(U.uGlint, u.glint);
        gl.uniform2fv(U.uGlassShift, u.glassShift);
        gl.uniform1i(U.uBreathOn, breath ? 1 : 0);
        gl.uniform1i(U.uNoiseOn, noiseOn ? 1 : 0);
        gl.uniform3fv(U.uMistTint, this.mistTint);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindVertexArray(null);
    }

    /** 雪花圖集（雪窗才有）。 */
    setFlakeAtlas(canvas: HTMLCanvasElement, rows: number) { this.snow?.setAtlas(canvas, rows); }

    /** render 之後疊上雪花：count 片，shift 是這一幀的玻璃顛簸（uniform 裡的 glassShift）。 */
    drawFlakes(data: Float32Array, count: number, shift: [number, number]) {
        this.snow?.draw(data, count, this.W, this.H, [-shift[0] * this.W, -shift[1] * this.H]);
    }

    /** render 之後疊上凝露玻璃上的螢蟲：count 只（nebbiaFireflies.ts 排好的例項）。 */
    drawFireflies(data: Float32Array, count: number) {
        this.fireflies?.draw(data, count, this.W, this.H);
    }

    destroy() {
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
}
