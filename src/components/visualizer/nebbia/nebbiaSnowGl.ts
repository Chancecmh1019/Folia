import { FLAKE_FILL, FLAKE_STAGES } from './nebbiaSnowFlakes';
import { makeTex, type Tex } from './nebbiaGlUtils';
import { NEBBIA_FIRE_GLSL } from './nebbiaFireGlsl';

// src/components/visualizer/nebbia/nebbiaSnowGl.ts
// 雪窗的雪花在 WebGL 裡畫（nebbiaGl.ts 在主畫面之後調）：全部階段貼圖拼成一張圖集（nebbiaSnowFlakes.ts），每片雪一個例項，預乘透明度疊上去。
// 雪被身後窗外的光照著：取主畫面已經預渲染好的那層大範圍糊的窗外（霧的光暈層，uFogGlow），暖橙的燈下泛一點暖黃、藍的地方帶一點冷藍、
// 暗的地方暗下去；逆光時像冰一樣被照透，透過它看到身後折過來的窗外，冰稜和身後的光成固定角度時閃出色散的火彩（nebbiaFireGlsl.ts）；靠近亮光的雪外面再散一圈很淡、不大的柔光。透明、或不能預渲染霧時沒有這層，雪按中等亮度、不上色畫。
// 雪跟玻璃一起顛（和水珠紋理一樣按 glassShift 挪）。

/** 一片雪的例項：x、y、半徑（CSS 畫素）、轉角；融化階段（0..STAGES-1）、圖集裡第幾行、透明度、清楚的程度（1 = 貼上了、對上焦；飄過來時、窗外的雪小於 1，越小越糊）；橫、豎壓扁。 */
export const FLAKE_FLOATS = 10;
/** 火彩把貼圖分成幾乘幾格（每格一塊冰面，各有自己的折射角）。 */
const GLINT_GRID = '9.0';
/** 例項方塊的半邊長是雪花半徑的幾倍（要蓋住整張貼圖和飄過來時的糊光）。 */
const EXT = 2.6;

export const NEBBIA_FLAKE_VS = /* glsl */ `#version 300 es
in vec2 aCorner; in vec4 aA; in vec4 aB; in vec2 aC;
uniform vec2 uView, uShift;
out vec2 vLocal; out vec2 vHalo; out vec2 vFu; flat out vec4 vB; flat out float vR; flat out float vSeed;
void main() {
  vec2 c = (aCorner * 2.0 - 1.0) * ${EXT.toFixed(2)};
  float cs = cos(aA.w), sn = sin(aA.w);
  vec2 off = c * aA.z;
  vec2 p = aA.xy + vec2(off.x * cs - off.y * sn, off.x * sn + off.y * cs) + uShift;
  // vLocal：貼圖裡的座標（單位是雪花半徑，壓扁之前）；vHalo：糊光、柔光用的（不壓扁）
  vLocal = c / aC; vHalo = c; vB = aB; vR = aA.z;
  // 每片雪自己的隨機數（閃光用）：貼上以後轉角、種類都不再變
  vSeed = fract(sin(aA.w * 12.9898 + aB.y * 78.233) * 43758.5453);
  // 霧的預渲染紋理第 0 行是螢幕底部
  vFu = vec2(p.x / uView.x, 1.0 - p.y / uView.y);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`;

export const NEBBIA_FLAKE_FS = /* glsl */ `#version 300 es
precision mediump float;
uniform sampler2D uAtlas, uGlow, uBehind;
uniform bool uLit; uniform vec2 uGrid; uniform highp vec2 uView;
in vec2 vLocal; in vec2 vHalo; in vec2 vFu; flat in vec4 vB; flat in float vR; flat in float vSeed;
out vec4 o;
${NEBBIA_FIRE_GLSL}
vec4 tile(float col, vec2 t, float bias) { return texture(uAtlas, (vec2(col, vB.y) + t) / uGrid, bias); }
void main() {
  float p = vB.w;
  vec2 t = 0.5 + vLocal * ${(FLAKE_FILL / 2).toFixed(3)};
  // 相鄰兩個融化階段交叉；還沒飄到焦點上的取更糊的一級。不放在分支裡取（分支裡取樣的 mipmap 級別不可靠），格子外面乘 0
  float st = floor(vB.x), fr = vB.x - st, bias = 2.0 * (1.0 - p);
  vec2 tc = clamp(t, 0.0, 1.0);
  vec4 c = mix(tile(st, tc, bias), tile(min(st + 1.0, uGrid.x - 1.0), tc, bias), fr);
  c *= vB.z * float(t == tc);
  // 身後的光：顏色帶大半（還看得出是白雪），亮度跟著走：暗處壓得很暗，燈下亮過霧
  vec3 L = uLit ? texture(uGlow, vFu).rgb : vec3(0.42);
  float lum = dot(L, vec3(0.3, 0.59, 0.11));
  vec3 hue = clamp(mix(vec3(1.0), L / max(lum, 0.02), 0.8), 0.0, 2.2);
  vec3 lit = hue * clamp(0.22 + 2.5 * lum, 0.0, 1.4);
  vec3 rgb = c.rgb * lit;
  // 逆光（身後有亮光）：雪像冰一樣被照透。冰晶的厚薄（貼圖的不透明度）當成表面的起伏，斜的地方把身後的窗外往裡折（取主畫面那層稍糊的窗外，uBehind），
  // 透過來的光比四周亮一點；薄的邊、斜面上再亮一道。暗處照舊是白雪。只在對上焦（貼上玻璃）後，化得越多越弱（化成水交給水珠去折射）
  float back = float(uLit) * smoothstep(0.08, 0.45, lum) * p * (1.0 - 0.7 * vB.x / ${(FLAKE_STAGES - 1).toFixed(1)});
  float a0 = c.a / max(vB.z, 0.001);
  vec2 n = vec2(dFdx(a0), dFdy(a0)) * vR;
  float edge = clamp(length(n) * 0.5, 0.0, 1.0);
  // 色散（比真冰放大了不少，要看得出）：紅、綠、藍折得不一樣多，稜上再沿斜的方向分開一點，透過來的窗外在邊上錯出彩邊、顏色加濃；
  vec2 bend = n * vR * 0.7 / uView, split = n / max(length(n), 0.001) * vR * 0.35 * edge / uView;
  vec3 through = vec3(texture(uBehind, vFu - bend * 0.8 - split).r, texture(uBehind, vFu - bend).g, texture(uBehind, vFu - bend * 1.25 + split).b);
  vec3 gray = vec3(dot(through, vec3(0.3333)));
  through = gray + (through - gray) * (1.0 + 1.5 * edge);
  vec3 ice = (through * (1.1 + 0.3 * edge) + min(L, vec3(1.2)) * edge * 0.3) * c.a + c.rgb * lit * 0.15;
  rgb = mix(rgb, ice, back * 0.85);
  float d = length(vHalo);
  // 還沒飄到焦點上：外面套一圈糊的
  float ha = 0.35 * (1.0 - p) * max(0.0, 1.0 - d / (1.6 - 0.6 * p));
  rgb = vec3(0.92, 0.95, 1.0) * lit * ha + rgb * (1.0 - ha);
  float a = ha + c.a * (1.0 - ha);
  // 靠近亮光：外面散一圈很淡的柔光（只加顏色，比雪花大不了多少），化得越多越淡；沒有光照（透明）時不加
  float soft = float(uLit) * smoothstep(0.12, 0.6, lum) * 0.45 * exp(-d * d * 2.4) * vB.z * (1.0 - vB.x / ${(FLAKE_STAGES - 1).toFixed(1)});
  // 火彩（色散）：貼圖按格子分，每格一塊冰面、有自己固定的折射角，只有冰稜上（斜面）的格子會出；顏色由斜面和光的方向定（nebbiaFireGlsl.ts），
  // 只加光，亮度按身後光的亮度給，不跟燈的顏色走；約四成格子有朝得對的冰面
  vec2 g = tc * ${GLINT_GRID}, gc = floor(g), gf = fract(g) - 0.5;
  float h = fract(sin(dot(gc, vec2(12.9898, 78.233)) + vSeed * 91.7) * 43758.5453);
  vec3 fire = fixedFire(uGlow, vFu, n, fract(h * 7.31)) * step(h, 0.4);
  float glint = back * exp(-dot(gf, gf) * 18.0) * edge * (0.6 + 2.0 * lum) * vB.z;
  o = vec4(rgb + min(L, vec3(1.2)) * soft + fire * glint * 2.2, a);
}`;

export class NebbiaSnowGl {
    private readonly vao: WebGLVertexArrayObject;
    private readonly buf: WebGLBuffer;
    private readonly atlas: Tex;
    private prog: WebGLProgram | null = null;
    private uView: WebGLUniformLocation | null = null;
    private uShift: WebGLUniformLocation | null = null;
    private uGrid: WebGLUniformLocation | null = null;
    private rows = 0;
    /** 例項緩衝分配了多少個數（只在要放的比這多時重新分配，平時每幀只覆蓋內容）。 */
    private capacity = 0;

    constructor(private readonly gl: WebGL2RenderingContext, unit: number) {
        this.atlas = makeTex(gl, unit);
        this.vao = gl.createVertexArray()!;
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.buf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
        const stride = FLAKE_FLOATS * 4;
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0); gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16); gl.vertexAttribDivisor(2, 1);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 32); gl.vertexAttribDivisor(3, 1);
        gl.bindVertexArray(null);
    }

    /** 程式編好時調：取 uniform 位置、指好圖集、霧的光暈層（glowUnit）和稍糊的窗外（behindUnit，冰折射用）；lit 為假時不取光。 */
    attach(prog: WebGLProgram, glowUnit: number, behindUnit: number, lit: boolean) {
        const { gl } = this;
        this.prog = prog;
        gl.useProgram(prog);
        this.uView = gl.getUniformLocation(prog, 'uView');
        this.uShift = gl.getUniformLocation(prog, 'uShift');
        this.uGrid = gl.getUniformLocation(prog, 'uGrid');
        gl.uniform1i(gl.getUniformLocation(prog, 'uAtlas'), this.atlas.unit);
        gl.uniform1i(gl.getUniformLocation(prog, 'uGlow'), glowUnit);
        gl.uniform1i(gl.getUniformLocation(prog, 'uBehind'), behindUnit);
        gl.uniform1i(gl.getUniformLocation(prog, 'uLit'), lit ? 1 : 0);
    }

    /** 上傳圖集（每種一行、每個階段一格），帶 mipmap：小雪花、飄過來時的糊都從這裡取。 */
    setAtlas(canvas: HTMLCanvasElement, rows: number) {
        const { gl } = this;
        this.rows = rows;
        gl.activeTexture(gl.TEXTURE0 + this.atlas.unit);
        gl.bindTexture(gl.TEXTURE_2D, this.atlas.t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        // 再小格子就和隔壁的階段混了
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
    }

    /** 疊到當前幀緩衝上：data 裡 count 片雪，W、H 是 CSS 畫素，shift 是玻璃顛簸（CSS 畫素）。 */
    draw(data: Float32Array, count: number, W: number, H: number, shift: [number, number]) {
        const { gl } = this;
        if (!this.prog || !this.rows || !count) return;
        gl.useProgram(this.prog);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
        // 按 data 的容量分配一次（它變大了才重新分配），之後每幀只傳這一幀用到的那段
        if (data.length > this.capacity) {
            gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
            this.capacity = data.length;
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLAKE_FLOATS);
        gl.uniform2f(this.uView, W, H);
        gl.uniform2f(this.uShift, shift[0], shift[1]);
        gl.uniform2f(this.uGrid, FLAKE_STAGES, this.rows);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
    }
}
