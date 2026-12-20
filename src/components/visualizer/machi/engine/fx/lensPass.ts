import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { fullscreenMaterial, GLOW_GLSL, halfFloatTarget, type MachiGlowUniforms, type MachiSceneTarget } from './postPasses';

// src/components/visualizer/machi/engine/fx/lensPass.ts
// 町景的鏡頭 pass：按深度離焦的景深（散景），再加邊緣色差、暗角、膠片顆粒；晴夜的星星畫在景深之後（天空離焦最遠，
// 先畫的話會被虛掉）。
// 散景是“以收代散”的圓盤取樣：每個畫素按深度算出離焦圓的半徑（CoC，全解析度畫素；對焦面之前為負、之後為正，
// 移軸按畫面上下另算一份，當成後景）。先降到一半解析度（離焦大時再一層層降，讓最大的圓在那一層不超過十來個畫素，
// 取樣又夠密又不貴），在那一層按黃金角螺旋在圓盤裡取樣：後景只收“自己的圓蓋得到這裡、而且不比中心清楚”的樣，清楚的前景
// 不會被身後的虛景糊上；前景收所有蓋得到這裡的樣並記下蓋住的比例，虛掉的前景能蓋到身後清楚的東西上。再做一次小的
// 帳篷模糊抹掉取樣的顆粒，最後在全解析度上按這個畫素自己的 CoC 與前景蓋住的比例，在清楚的原圖和散景之間混合。
// 在色調對映之前的 HDR 上做：亮的燈、霓虹、雨裡的反光虛成圓形的亮斑（大光圈的樣子）。
// 讀的是氛圍畫好的畫面，bloom 與橫向光條在這裡取樣時現加（GLOW_GLSL）；最後順手做色調對映和 sRGB 編碼（原來的輸出 pass），
// 畫出來的已是顯示用的顏色：後面只剩抗鋸齒，或者直接上屏。
// 透明模式（MACHI_CUTOUT）：這一道也寫出畫面的 alpha，有東西的畫素取場景目標的覆蓋度（MSAA 解析過，邊緣是軟的），
// 天空畫素是 0；天空上的顏色（bloom、雨、光錐）留著，在預乘 alpha 的畫布上就是疊在桌面上的光。不畫星星。

/**
 * 散景那一層裡最大的離焦圓不超過這麼多畫素（超過就再降一層解析度）：圓越小取樣越少，預設的 f/8 在 1080p 上
 * 留在一半解析度，1440p 以上就降到四分之一，開銷不比原來的高斯離焦層高多少。
 */
const LEVEL_MAX_COC = 8;
/** 離焦層最多降到全解析度的 1/2、1/4……1/32（強度 2、f/1.4 在 4K 屏上也排得下）。 */
const LEVELS = 5;
/** 圓盤取樣最多幾個點（GLSL 的迴圈上限）。 */
const MAX_TAPS = 48;

/** 離焦圓的半徑，景深的幾道 pass 共用（uniform 也共用一份）。 */
const COC_GLSL = /* glsl */ `
uniform float uDepthRange;
uniform float uFocus;
uniform float uFocusBand;
uniform float uFocusFalloff;
uniform float uCocRadius;
uniform float uTiltRadius;
// 離焦圓的半徑（全解析度畫素）：對焦面之前為負、之後為正；移軸按畫面上下另算，當成後景。
float machiCoc(float depth01, vec2 uv) {
    float offset = depth01 * uDepthRange - uFocus;
    float coc = smoothstep(uFocusBand, uFocusBand + uFocusFalloff, abs(offset)) * uCocRadius * (offset < 0.0 ? -1.0 : 1.0);
    float tilt = smoothstep(0.2, 0.55, abs(uv.y - 0.5)) * uTiltRadius;
    return abs(coc) >= tilt ? coc : tilt;
}
`;

/**
 * 全解析度 → 一半：2×2 平均顏色，CoC 取四個裡離焦最多的那個（帶正負號），存在 alpha 裡。
 * 透明模式（MACHI_CUTOUT）：天空是透明的黑，不進顏色的平均，CoC 記 0（當清楚的）——後景收樣不會把它收進樓的邊緣，壓出一圈暗邊。
 */
const PREFILTER_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uSourceTexel;
varying vec2 vUv;
${COC_GLSL}
${GLOW_GLSL}
float widest(float a, float b) { return abs(a) >= abs(b) ? a : b; }
void main() {
    vec2 o = uSourceTexel * 0.5;
    vec2 p0 = vUv + vec2(-o.x, -o.y);
    vec2 p1 = vUv + vec2(o.x, -o.y);
    vec2 p2 = vUv + vec2(-o.x, o.y);
    vec2 p3 = vUv + vec2(o.x, o.y);
#ifdef MACHI_CUTOUT
    float d0 = texture2D(tDepth, p0).x;
    float d1 = texture2D(tDepth, p1).x;
    float d2 = texture2D(tDepth, p2).x;
    float d3 = texture2D(tDepth, p3).x;
    float h0 = step(d0, 0.9999);
    float h1 = step(d1, 0.9999);
    float h2 = step(d2, 0.9999);
    float h3 = step(d3, 0.9999);
    float hits = h0 + h1 + h2 + h3;
    vec3 color = hits > 0.0
        ? (machiGlowed(p0) * h0 + machiGlowed(p1) * h1 + machiGlowed(p2) * h2 + machiGlowed(p3) * h3) / hits
        : (machiGlowed(p0) + machiGlowed(p1) + machiGlowed(p2) + machiGlowed(p3)) * 0.25;
    float coc = widest(
        widest(machiCoc(d0, p0) * h0, machiCoc(d1, p1) * h1),
        widest(machiCoc(d2, p2) * h2, machiCoc(d3, p3) * h3)
    );
#else
    vec3 color = (machiGlowed(p0) + machiGlowed(p1) + machiGlowed(p2) + machiGlowed(p3)) * 0.25;
    float coc = widest(
        widest(machiCoc(texture2D(tDepth, p0).x, p0), machiCoc(texture2D(tDepth, p1).x, p1)),
        widest(machiCoc(texture2D(tDepth, p2).x, p2), machiCoc(texture2D(tDepth, p3).x, p3))
    );
#endif
    gl_FragColor = vec4(color, coc);
}
`;

/** 再降一層：同樣 2×2 平均顏色、CoC 取離焦最多的那個。 */
const DOWNSAMPLE_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uSourceTexel;
varying vec2 vUv;
float widest(float a, float b) { return abs(a) >= abs(b) ? a : b; }
void main() {
    vec2 o = uSourceTexel * 0.5;
    vec4 s0 = texture2D(tSource, vUv + vec2(-o.x, -o.y));
    vec4 s1 = texture2D(tSource, vUv + vec2(o.x, -o.y));
    vec4 s2 = texture2D(tSource, vUv + vec2(-o.x, o.y));
    vec4 s3 = texture2D(tSource, vUv + vec2(o.x, o.y));
    gl_FragColor = vec4((s0.rgb + s1.rgb + s2.rgb + s3.rgb) * 0.25, widest(widest(s0.a, s1.a), widest(s2.a, s3.a)));
}
`;

/**
 * 圓盤取樣：uMaxCoc 是這一層裡最大的離焦圓（畫素），uLevelScale 是這一層一個畫素合多少全解析度畫素（alpha 裡的 CoC
 * 按全解析度畫素存）。輸出散景的顏色，alpha 是前景蓋住這裡的比例。
 */
const GATHER_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uMaxCoc;
uniform float uLevelScale;
uniform float uTaps;
varying vec2 vUv;
// 每個取樣點比上一個多轉一個黃金角：方向用轉一個黃金角的矩陣一路乘下去，不用每個點算一次 cos、sin。
const mat2 GOLDEN_TURN = mat2(-0.73736888, 0.67549029, -0.67549029, -0.73736888);
const float MARGIN = 1.2;
void main() {
    vec4 center = texture2D(tSource, vUv);
    float centerCoc = center.a / uLevelScale;
    vec4 far = vec4(0.0);
    vec4 near = vec4(0.0);
    vec2 direction = vec2(1.0, 0.0);
    for (int i = 0; i < ${MAX_TAPS}; i++) {
        if (float(i) >= uTaps) break;
        float radius = sqrt((float(i) + 0.5) / uTaps) * uMaxCoc;
        vec4 tap = texture2D(tSource, vUv + direction * radius * uTexel);
        direction = GOLDEN_TURN * direction;
        float tapCoc = tap.a / uLevelScale;
        // 後景：取樣點的圓與中心的圓裡小的那個蓋得到這裡才收（清楚的前景不被身後的虛景糊上）。
        float farCoc = max(min(centerCoc, tapCoc), 0.0);
        float farWeight = clamp((farCoc - radius + MARGIN) / MARGIN, 0.0, 1.0);
        // 前景：自己的圓蓋得到這裡就收；清楚的點不算前景。
        float nearWeight = clamp((-tapCoc - radius + MARGIN) / MARGIN, 0.0, 1.0) * step(1.0, -tapCoc);
        far += vec4(tap.rgb, 1.0) * farWeight;
        near += vec4(tap.rgb, 1.0) * nearWeight;
    }
    vec3 farColor = far.a > 0.0 ? far.rgb / far.a : center.rgb;
    vec3 nearColor = near.a > 0.0 ? near.rgb / near.a : center.rgb;
    // 前景蓋住的比例：圓盤約三分之一的樣是前景時就算全蓋住。
    float nearAlpha = clamp(near.a * 3.14159 / uTaps, 0.0, 1.0);
    gl_FragColor = vec4(mix(farColor, nearColor, nearAlpha), nearAlpha);
}
`;

/** 抹掉取樣的顆粒：四個對角的雙線性取樣（合起來是 3×3 的帳篷）。 */
const TENT_FRAGMENT = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
    vec2 o = uTexel * 0.5;
    gl_FragColor = (texture2D(tSource, vUv + vec2(-o.x, -o.y)) + texture2D(tSource, vUv + vec2(o.x, -o.y))
        + texture2D(tSource, vUv + vec2(-o.x, o.y)) + texture2D(tSource, vUv + vec2(o.x, o.y))) * 0.25;
}
`;

const LENS_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tBokeh;
uniform sampler2D tDepth;
uniform sampler2D tCoverage;
uniform float uDofMix;
uniform vec2 uBlend;
uniform float uAberration;
uniform float uVignette;
uniform float uGrain;
uniform float uFade;
uniform float uStars;
uniform float uTime;
uniform float uAspect;
varying vec2 vUv;
${COC_GLSL}
${GLOW_GLSL}
#include <tonemapping_pars_fragment>
float gHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
    vec2 centered = vUv - 0.5;
    float edge = dot(centered, centered);
    // 邊緣色差：紅藍沿徑向錯開，中間不動。
    vec2 shift = centered * edge * uAberration;
    vec3 sharp = vec3(
        machiGlowed(vUv + shift).r,
        machiGlowed(vUv).g,
        machiGlowed(vUv - shift).b
    );
    // 景深：這個畫素自己離焦夠多（超過散景那一層一兩個畫素）就用散景；虛掉的前景蓋到這裡也用散景。
    vec4 bokeh = texture2D(tBokeh, vUv);
    float depth01 = texture2D(tDepth, vUv).x;
    float own = smoothstep(uBlend.x, uBlend.y, abs(machiCoc(depth01, vUv)));
    float amount = (own + bokeh.a - own * bokeh.a) * uDofMix;
    vec3 color = mix(sharp, bokeh.rgb, clamp(amount, 0.0, 1.0));
#ifndef MACHI_CUTOUT
    // 晴夜的星星：天空畫素上格子裡稀疏的亮點，各自慢慢閃。
    if (uStars > 0.001 && depth01 > 0.9999) {
        vec2 sp = vec2(vUv.x * uAspect, vUv.y) * 140.0;
        vec2 cell = floor(sp);
        float starSeed = gHash(cell);
        vec2 starAt = vec2(gHash(cell + 3.7), gHash(cell + 9.1)) * 0.6 + 0.2;
        float star = step(0.984, starSeed) * smoothstep(0.24, 0.0, length(fract(sp) - starAt))
            * (0.55 + 0.45 * sin(uTime * (0.8 + starSeed * 3.0) + starSeed * 60.0));
        color += vec3(0.85, 0.9, 1.0) * star * uStars * 1.3 * smoothstep(0.1, 0.55, vUv.y);
    }
#endif
    // 暗角。
    vec2 v = centered * vec2(uAspect, 1.0);
    float vignette = smoothstep(1.15, 0.35, length(v) * 1.15);
    color *= mix(1.0, vignette, uVignette);
    // 顆粒：跟亮度走，暗部更細。
    float grain = gHash(vUv * vec2(1733.0, 977.0) + fract(uTime * 7.31)) - 0.5;
    color += grain * uGrain * (0.25 + dot(color, vec3(0.3333)));
#ifdef MACHI_CUTOUT
    float alpha = depth01 > 0.9999 ? 0.0 : clamp(texture2D(tCoverage, vUv).a, 0.0, 1.0);
    gl_FragColor = vec4(max(color, 0.0), alpha) * uFade;
#else
    gl_FragColor = vec4(max(color, 0.0) * uFade, 1.0);
#endif
    // 色調對映與 sRGB 編碼（和 three 的 OutputPass 一樣，defines 由 MachiPost 按渲染器的設定給）。
#ifdef NEUTRAL_TONE_MAPPING
    gl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb);
#endif
#ifdef SRGB_TRANSFER
    gl_FragColor = sRGBTransferOETF(gl_FragColor);
#endif
}
`;

export interface MachiLensSettings {
    /** 對焦深度（離鏡頭的距離）、清晰的半寬、從清晰到最虛的過渡寬度（都是米）。 */
    focus: number;
    focusBand: number;
    focusFalloff: number;
    /** 離焦最多處的離焦圓半徑、移軸那一份的半徑（都按畫面高度的比例；0 是不虛）。 */
    coc: number;
    tilt: number;
    aberration: number;
    vignette: number;
    grain: number;
    /** 晴夜的星星 0..1。 */
    stars?: number;
    /** 換場景時整幅畫面淡到黑（0）再淡回來（1）。 */
    fade?: number;
}

/** 散景那一層用第幾層（0 是一半解析度）、最大的圓在那一層多少畫素、取多少個樣（純函式，單測用）。 */
export const resolveMachiBokehLevel = (maxCocPx: number) => {
    let level = 0;
    let levelCoc = maxCocPx / 2;
    while (levelCoc > LEVEL_MAX_COC && level < LEVELS - 1) {
        level += 1;
        levelCoc /= 2;
    }
    // 取樣點之間約隔 2 個畫素（之後還有一道帳篷模糊）：小圓少取，大圓取滿。
    const taps = Math.min(MAX_TAPS, Math.max(12, Math.ceil((Math.PI * levelCoc * levelCoc) / 4)));
    return { level, levelCoc, taps, scale: 2 ** (level + 1) };
};

/** 鏡頭 pass 最後的色調對映與編碼：和渲染器的 toneMapping、outputColorSpace 對上（町景只用 Neutral + sRGB）。 */
export interface MachiLensOutput {
    neutralToneMapping: boolean;
    srgb: boolean;
}

/** 鏡頭：疊上 bloom 與光條，散景景深（降解析度的圓盤取樣，按深度與清楚的原圖混合），再加色差、暗角、顆粒，最後色調對映。 */
export class MachiLensPass extends Pass {
    /** 一半、四分之一……解析度的離焦層（alpha 裡是 CoC）。 */
    private readonly chain = Array.from({ length: LEVELS }, halfFloatTarget);
    /** 圓盤取樣與帳篷模糊在用的那一層上來回用的兩張。 */
    private readonly work = [halfFloatTarget(), halfFloatTarget()] as const;
    private readonly prefilter: THREE.ShaderMaterial;
    private readonly downsample: THREE.ShaderMaterial;
    private readonly gather: THREE.ShaderMaterial;
    private readonly tent: THREE.ShaderMaterial;
    readonly material: THREE.ShaderMaterial;
    private readonly quad = new FullScreenQuad();
    private readonly fullSize = new THREE.Vector2(1, 1);
    /** 畫質允許景深（自動降級會關掉）。 */
    dofEnabled = true;
    /** 這一幀有景深或移軸：沒有就不做離焦層。 */
    private dofActive = true;
    private bokeh = resolveMachiBokehLevel(0);

    /** glow：bloom 與光條的取樣（和光條 pass 共用）；cutout：透明模式，這一道寫出畫面的 alpha（天空透明）。 */
    constructor(private readonly scene: MachiSceneTarget, glow: MachiGlowUniforms, output: MachiLensOutput, cutout = false) {
        super();
        // 離焦圓的引數：預濾與最後的混合共用同一份 uniform。
        const coc = {
            uDepthRange: { value: 100 },
            uFocus: { value: 60 },
            uFocusBand: { value: 3 },
            uFocusFalloff: { value: 7 },
            uCocRadius: { value: 0 },
            uTiltRadius: { value: 0 },
        };
        this.prefilter = fullscreenMaterial({
            uniforms: { ...coc, ...glow, tDiffuse: { value: null }, tDepth: { value: null }, uSourceTexel: { value: new THREE.Vector2() } },
            fragmentShader: PREFILTER_FRAGMENT,
            defines: cutout ? { MACHI_CUTOUT: '' } : {},
        });
        this.downsample = fullscreenMaterial({
            uniforms: { tSource: { value: null }, uSourceTexel: { value: new THREE.Vector2() } },
            fragmentShader: DOWNSAMPLE_FRAGMENT,
        });
        this.gather = fullscreenMaterial({
            uniforms: {
                tSource: { value: null },
                uTexel: { value: new THREE.Vector2() },
                uMaxCoc: { value: 1 },
                uLevelScale: { value: 2 },
                uTaps: { value: 12 },
            },
            fragmentShader: GATHER_FRAGMENT,
        });
        this.tent = fullscreenMaterial({
            uniforms: { tSource: { value: null }, uTexel: { value: new THREE.Vector2() } },
            fragmentShader: TENT_FRAGMENT,
        });
        this.material = fullscreenMaterial({
            uniforms: {
                ...coc,
                ...glow,
                tDiffuse: { value: null },
                tBokeh: { value: null },
                tDepth: { value: null },
                tCoverage: { value: null },
                uDofMix: { value: 0 },
                uBlend: { value: new THREE.Vector2(1, 3) },
                uAberration: { value: 0.012 },
                uVignette: { value: 0.55 },
                uGrain: { value: 0.035 },
                uStars: { value: 0 },
                uFade: { value: 1 },
                uTime: { value: 0 },
                uAspect: { value: 16 / 9 },
            },
            fragmentShader: LENS_FRAGMENT,
            defines: {
                ...(cutout ? { MACHI_CUTOUT: '' } : {}),
                ...(output.neutralToneMapping ? { NEUTRAL_TONE_MAPPING: '' } : {}),
                ...(output.srgb ? { SRGB_TRANSFER: '' } : {}),
            },
            // 色調對映自己做（上面的 #include）：渲染器不再往上屏的著色器里加一份。
            toneMapped: false,
        });
    }

    setSize(width: number, height: number) {
        this.fullSize.set(Math.max(1, width), Math.max(1, height));
        this.chain.forEach((target, index) => {
            const divisor = 2 ** (index + 1);
            target.setSize(Math.max(1, Math.round(width / divisor)), Math.max(1, Math.round(height / divisor)));
        });
        this.material.uniforms.uAspect!.value = width / Math.max(1, height);
    }

    configure(settings: MachiLensSettings, depthRange: number, time: number) {
        const uniforms = this.material.uniforms;
        const height = this.fullSize.y;
        const cocPx = Math.max(0, settings.coc) * height;
        const tiltPx = Math.max(0, settings.tilt) * height;
        this.dofActive = this.dofEnabled && (cocPx > 0.5 || tiltPx > 0.5);
        this.bokeh = resolveMachiBokehLevel(Math.max(cocPx, tiltPx));
        uniforms.uDepthRange!.value = depthRange;
        uniforms.uFocus!.value = settings.focus;
        uniforms.uFocusBand!.value = settings.focusBand;
        uniforms.uFocusFalloff!.value = settings.focusFalloff;
        uniforms.uCocRadius!.value = this.dofActive ? cocPx : 0;
        uniforms.uTiltRadius!.value = this.dofActive ? tiltPx : 0;
        uniforms.uDofMix!.value = this.dofActive ? 1 : 0;
        // 離焦不到散景那一層的半個畫素時用原圖，到一個半畫素時全用散景。
        (uniforms.uBlend!.value as THREE.Vector2).set(0.5 * this.bokeh.scale, 1.5 * this.bokeh.scale);
        uniforms.uAberration!.value = settings.aberration;
        uniforms.uVignette!.value = settings.vignette;
        uniforms.uGrain!.value = settings.grain;
        uniforms.uStars!.value = settings.stars ?? 0;
        uniforms.uFade!.value = settings.fade ?? 1;
        uniforms.uTime!.value = time;
    }

    private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
        this.quad.material = material;
        renderer.setRenderTarget(target);
        this.quad.render(renderer);
    }

    /** 讀氛圍畫好的 scene.lit，畫進合成器的寫緩衝（8 位，已是顯示用的顏色）或直接上屏。 */
    render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget) {
        const uniforms = this.material.uniforms;
        const depth = this.scene.target.depthTexture;
        const lit = this.scene.lit.texture;
        uniforms.tBokeh!.value = lit;
        if (this.dofActive) {
            const { level, levelCoc, taps, scale } = this.bokeh;
            const [first] = this.chain as [THREE.WebGLRenderTarget];
            this.prefilter.uniforms.tDiffuse!.value = lit;
            this.prefilter.uniforms.tDepth!.value = depth;
            (this.prefilter.uniforms.uSourceTexel!.value as THREE.Vector2).set(1 / this.fullSize.x, 1 / this.fullSize.y);
            this.draw(renderer, this.prefilter, first);
            for (let index = 1; index <= level; index += 1) {
                const source = this.chain[index - 1]!;
                this.downsample.uniforms.tSource!.value = source.texture;
                (this.downsample.uniforms.uSourceTexel!.value as THREE.Vector2).set(1 / source.width, 1 / source.height);
                this.draw(renderer, this.downsample, this.chain[index]!);
            }
            const source = this.chain[level]!;
            const [gathered, smoothed] = this.work;
            gathered.setSize(source.width, source.height);
            smoothed.setSize(source.width, source.height);
            const gather = this.gather.uniforms;
            gather.tSource!.value = source.texture;
            (gather.uTexel!.value as THREE.Vector2).set(1 / source.width, 1 / source.height);
            gather.uMaxCoc!.value = levelCoc;
            gather.uLevelScale!.value = scale;
            gather.uTaps!.value = taps;
            this.draw(renderer, this.gather, gathered);
            this.tent.uniforms.tSource!.value = gathered.texture;
            (this.tent.uniforms.uTexel!.value as THREE.Vector2).set(1 / source.width, 1 / source.height);
            this.draw(renderer, this.tent, smoothed);
            uniforms.tBokeh!.value = smoothed.texture;
        }
        uniforms.tDiffuse!.value = lit;
        uniforms.tDepth!.value = depth;
        uniforms.tCoverage!.value = this.scene.target.texture;
        this.draw(renderer, this.material, this.renderToScreen ? null : writeBuffer);
    }

    dispose() {
        this.chain.forEach(target => target.dispose());
        this.work.forEach(target => target.dispose());
        this.prefilter.dispose();
        this.downsample.dispose();
        this.gather.dispose();
        this.tent.dispose();
        this.material.dispose();
        this.quad.dispose();
    }
}
