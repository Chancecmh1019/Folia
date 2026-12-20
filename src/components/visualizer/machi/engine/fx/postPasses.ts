import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

// src/components/visualizer/machi/engine/fx/postPasses.ts
// 町景後處理的兩道自定義 pass（鏡頭 pass 在 lensPass.ts）與它們共用的小工具：
// - 氛圍（MachiAtmospherePass）：深度拉普拉斯墨線；由深度還原世界座標，畫貼地的薄霧（隨風漂的噪聲，靠近店門和路燈時
//   被燈染暖，像光在霧裡散開），霧天再按深度蒙一層灰；天空畫素上畫慢慢漂的雲（雲量隨天氣）和閃電（透明模式 MACHI_CUTOUT 下天空不畫）。
// - 光條（MachiStreakPass）：亮處在四分之一解析度上只做橫向模糊，成為橫向的鏡頭光條（變形寬銀幕鏡頭那種）。
// 都只用全屏四邊形，額外的貼圖都在低解析度上。bloom（bloomPass.ts）和光條都不整屏疊回去：結果留在各自的低解析度貼圖上，
// 後面的 pass 取樣時用 GLOW_GLSL 現加（鏡頭 pass 最後一次畫出加好的畫面），少兩道全解析度的讀寫。

const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const NOISE_GLSL = /* glsl */ `
float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float pFbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
        value += amplitude * pNoise(p);
        p = p * 2.03 + vec2(17.1, 9.2);
        amplitude *= 0.5;
    }
    return value;
}
`;

/**
 * 場景畫進的目標：在合成器自己來回交換的兩張緩衝之外單獨一張（帶 MSAA 和深度貼圖），後面的 pass 隨時取它的深度，
 * 不會碰上“正在寫的幀緩衝上掛著的貼圖又被取樣”的意見回饋環。lit 是氛圍 pass 畫好的 HDR 畫面（bloom、光條、鏡頭都讀它）：
 * 也在合成器的緩衝之外，合成器那兩張只裝色調對映之後的顏色，用 8 位就夠。
 */
export interface MachiSceneTarget {
    target: THREE.WebGLRenderTarget;
    lit: THREE.WebGLRenderTarget;
}

/**
 * 氛圍之後的畫面加上光暈：machiBloomed 加 bloom（post.ts 的 BLOOM_SCALE 分之一解析度，雙線性放大，已乘強度），machiGlowed 再加橫向光條。
 * 用它的材質要有 tDiffuse（氛圍畫好的畫面）和 MachiGlowUniforms 那幾項。
 */
export const GLOW_GLSL = /* glsl */ `
uniform sampler2D tBloom;
uniform sampler2D tStreak;
uniform vec3 uStreakTint;
uniform float uStreakStrength;
vec3 machiBloomed(vec2 uv) { return texture2D(tDiffuse, uv).rgb + texture2D(tBloom, uv).rgb; }
vec3 machiGlowed(vec2 uv) { return machiBloomed(uv) + texture2D(tStreak, uv).rgb * uStreakTint * uStreakStrength; }
`;

/** GLOW_GLSL 的 uniform：光條、鏡頭 pass 共用同一份，MachiPost 每幀按 bloom、光條開沒開填（關著的是一張黑貼圖）。 */
export interface MachiGlowUniforms {
    tBloom: THREE.IUniform<THREE.Texture | null>;
    tStreak: THREE.IUniform<THREE.Texture | null>;
    uStreakTint: THREE.IUniform<THREE.Color>;
    uStreakStrength: THREE.IUniform<number>;
}

export const createGlowUniforms = (): MachiGlowUniforms => ({
    tBloom: { value: null },
    tStreak: { value: null },
    uStreakTint: { value: new THREE.Color(0.62, 0.74, 1.0) },
    uStreakStrength: { value: 0 },
});

/** 全屏 pass 的材質：不做深度測試、不寫深度。 */
export const fullscreenMaterial = (parameters: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    depthTest: false,
    depthWrite: false,
    ...parameters,
});

const ATMOSPHERE_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uInkScale;
uniform float uDepthRange;
uniform float uThreshold;
uniform vec3 uInk;
uniform float uInkStrength;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform float uTime;
uniform vec3 uMistColor;
uniform float uMistAmount;
uniform float uMistHeight;
uniform vec2 uWind;
uniform vec4 uGlowA;
uniform vec3 uGlowColorA;
uniform vec4 uGlowB;
uniform vec3 uGlowColorB;
uniform vec3 uCloudColor;
uniform float uCloudAmount;
uniform float uHaze;
uniform vec2 uHazeRange;
uniform float uLightning;
uniform vec3 uLightningColor;
uniform float uAspect;
varying vec2 vUv;
${NOISE_GLSL}
float depthAt(vec2 uv) { return texture2D(tDepth, uv).x * uDepthRange; }
void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    float raw = texture2D(tDepth, vUv).x;
    float d = raw * uDepthRange;
    bool sky = raw > 0.9999;
    // 墨線：平面上深度的二階差分為零，只有輪廓和折角不為零。取樣步長按螢幕畫素（超取樣時 uInkScale > 1），線寬不隨超取樣變。
    vec2 inkStep = uTexel * uInkScale;
    float l = depthAt(vUv - vec2(inkStep.x, 0.0));
    float r = depthAt(vUv + vec2(inkStep.x, 0.0));
    float u = depthAt(vUv + vec2(0.0, inkStep.y));
    float b = depthAt(vUv - vec2(0.0, inkStep.y));
    float lu = depthAt(vUv + vec2(-inkStep.x, inkStep.y));
    float rb = depthAt(vUv + vec2(inkStep.x, -inkStep.y));
    float ru = depthAt(vUv + inkStep);
    float lb = depthAt(vUv - inkStep);
    float laplace = abs(l + r - 2.0 * d) + abs(u + b - 2.0 * d) + 0.5 * (abs(lu + rb - 2.0 * d) + abs(ru + lb - 2.0 * d));
    float line = smoothstep(uThreshold, uThreshold * 2.6, laplace) * (sky ? 0.0 : 1.0);
    vec3 rgb = mix(color.rgb, uInk, line * uInkStrength);

    if (sky) {
#ifndef MACHI_CUTOUT
        // 天空：兩層慢慢漂的雲，閃電時從雲裡亮起來。
        vec2 p = vec2(vUv.x * uAspect, vUv.y) * 2.4 + vec2(uTime * 0.012, 0.0);
        float cloud = smoothstep(mix(0.62, 0.38, uCloudAmount), 0.85, pFbm(p)) * smoothstep(0.0, 0.55, vUv.y) * (0.35 + 0.65 * uCloudAmount);
        float wisp = smoothstep(0.55, 0.9, pFbm(p * 2.3 + vec2(uTime * 0.02, 3.1))) * (0.5 + 0.5 * uCloudAmount);
        rgb += uCloudColor * (cloud * 0.55 + wisp * 0.18);
        rgb += uLightningColor * uLightning * (0.18 + 1.1 * cloud + 0.4 * wisp);
        rgb = mix(rgb, uMistColor, uHaze * 0.7);
#endif
    } else {
        // 還原世界座標，畫貼地的霧。
        vec4 ndc = vec4(vUv * 2.0 - 1.0, raw * 2.0 - 1.0, 1.0);
        vec4 view = uProjInv * ndc;
        view /= view.w;
        vec3 world = (uCamWorld * view).xyz;
        float height = max(world.y, 0.0);
        float drift = pFbm(world.xz * 0.32 + uWind * uTime) * 0.65 + pFbm(world.xz * 0.9 - uWind * uTime * 1.7) * 0.35;
        float density = uMistAmount * exp(-height / uMistHeight) * (0.35 + 0.9 * drift);
        // 燈在霧裡散開：離店門、路燈越近，霧越亮越暖。
        vec2 da = world.xz - uGlowA.xz;
        vec2 db = world.xz - uGlowB.xz;
        vec3 lit = uMistColor
            + uGlowColorA * exp(-dot(da, da) / (uGlowA.w * uGlowA.w)) * exp(-height / 2.2)
            + uGlowColorB * exp(-dot(db, db) / (uGlowB.w * uGlowB.w)) * exp(-height / 3.0);
        rgb = mix(rgb, lit, clamp(density, 0.0, 0.85));
        // 霧天：離鏡頭越遠越灰。
        rgb = mix(rgb, uMistColor, uHaze * (0.3 + 0.7 * smoothstep(uHazeRange.x, uHazeRange.y, d)));
        rgb += rgb * uLightning * 0.18;
    }
    gl_FragColor = vec4(rgb, color.a);
}
`;

export class MachiAtmospherePass extends Pass {
    readonly material: THREE.ShaderMaterial;
    private readonly quad: FullScreenQuad;

    /** cutout：透明模式，天空畫素上不畫雲、閃電和霧天的灰。 */
    constructor(private readonly scene: MachiSceneTarget, cutout = false) {
        super();
        this.needsSwap = false;
        this.material = fullscreenMaterial({
            uniforms: {
                tDiffuse: { value: null },
                tDepth: { value: null },
                uTexel: { value: new THREE.Vector2() },
                uInkScale: { value: 1 },
                uDepthRange: { value: 100 },
                uThreshold: { value: 0.05 },
                uInk: { value: new THREE.Color(0x0b0f1a) },
                uInkStrength: { value: 0.82 },
                uProjInv: { value: new THREE.Matrix4() },
                uCamWorld: { value: new THREE.Matrix4() },
                uTime: { value: 0 },
                uMistColor: { value: new THREE.Color() },
                uMistAmount: { value: 0.22 },
                uMistHeight: { value: 0.55 },
                uWind: { value: new THREE.Vector2(0.05, 0.02) },
                uGlowA: { value: new THREE.Vector4(0, 0, 0, 2.4) },
                uGlowColorA: { value: new THREE.Color() },
                uGlowB: { value: new THREE.Vector4(0, 0, 0, 1.8) },
                uGlowColorB: { value: new THREE.Color() },
                uCloudColor: { value: new THREE.Color() },
                uCloudAmount: { value: 1 },
                uHaze: { value: 0 },
                uHazeRange: { value: new THREE.Vector2(50, 70) },
                uLightning: { value: 0 },
                uLightningColor: { value: new THREE.Color(0xc9d8ff) },
                uAspect: { value: 16 / 9 },
            },
            fragmentShader: ATMOSPHERE_FRAGMENT,
            defines: cutout ? { MACHI_CUTOUT: '' } : {},
        });
        this.quad = new FullScreenQuad(this.material);
    }

    setSize(width: number, height: number) {
        (this.material.uniforms.uTexel!.value as THREE.Vector2).set(1 / Math.max(1, width), 1 / Math.max(1, height));
        this.material.uniforms.uAspect!.value = width / Math.max(1, height);
    }

    /** 讀的是單獨的場景目標，畫進 scene.lit（都不是合成器的緩衝）。 */
    render(renderer: THREE.WebGLRenderer) {
        this.material.uniforms.tDiffuse!.value = this.scene.target.texture;
        this.material.uniforms.tDepth!.value = this.scene.target.depthTexture;
        renderer.setRenderTarget(this.scene.lit);
        this.quad.render(renderer);
    }

    dispose() {
        this.material.dispose();
        this.quad.dispose();
    }
}

const BRIGHT_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
${GLOW_GLSL}
void main() {
    vec3 c = machiBloomed(vUv + uTexel * vec2(-1.0, -1.0))
        + machiBloomed(vUv + uTexel * vec2(1.0, -1.0))
        + machiBloomed(vUv + uTexel * vec2(-1.0, 1.0))
        + machiBloomed(vUv + uTexel * vec2(1.0, 1.0));
    c *= 0.25;
    float luminance = dot(c, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.5, luminance), 1.0);
}
`;

const STREAK_BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.2;
    float weights[4];
    weights[0] = 0.17; weights[1] = 0.13; weights[2] = 0.08; weights[3] = 0.04;
    for (int i = 0; i < 4; i++) {
        vec2 offset = uStep * float(i + 1);
        sum += (texture2D(tDiffuse, vUv + offset).rgb + texture2D(tDiffuse, vUv - offset).rgb) * weights[i];
    }
    gl_FragColor = vec4(sum, 1.0);
}
`;

/** 低解析度的 HDR 中間貼圖（尺寸由用它的 pass 定）。 */
export const halfFloatTarget = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

/**
 * 橫向鏡頭光條：亮處（氛圍的畫面加上 bloom）降到四分之一解析度，橫向越擴越寬地模糊三次，結果留在 texture 上
 * （鏡頭 pass 疊，強度、色調在 MachiGlowUniforms 裡）。
 */
export class MachiStreakPass extends Pass {
    private readonly targets = [halfFloatTarget(), halfFloatTarget()];
    private readonly bright: THREE.ShaderMaterial;
    private readonly blur: THREE.ShaderMaterial;
    private readonly quad = new FullScreenQuad();
    private width = 1;
    /** 模糊完的光條（最後一次模糊畫進 targets 裡的哪張：三次來回，落在第二張）。 */
    readonly texture: THREE.Texture;

    constructor(private readonly scene: MachiSceneTarget, glow: MachiGlowUniforms) {
        super();
        this.needsSwap = false;
        this.bright = fullscreenMaterial({
            uniforms: { ...glow, tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.1 } },
            fragmentShader: BRIGHT_FRAGMENT,
        });
        this.blur = fullscreenMaterial({
            uniforms: { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() } },
            fragmentShader: STREAK_BLUR_FRAGMENT,
        });
        this.texture = this.targets[1]!.texture;
    }

    setSize(width: number, height: number) {
        this.width = Math.max(1, Math.round(width / 4));
        const h = Math.max(1, Math.round(height / 4));
        this.targets.forEach(target => target.setSize(this.width, h));
        (this.bright.uniforms.uTexel!.value as THREE.Vector2).set(1 / Math.max(1, width), 1 / Math.max(1, height));
    }

    render(renderer: THREE.WebGLRenderer) {
        const [a, b] = this.targets as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
        this.bright.uniforms.tDiffuse!.value = this.scene.lit.texture;
        this.quad.material = this.bright;
        renderer.setRenderTarget(a);
        this.quad.render(renderer);
        let source = a;
        let target = b;
        [1, 4, 14].forEach(spread => {
            this.blur.uniforms.tDiffuse!.value = source.texture;
            (this.blur.uniforms.uStep!.value as THREE.Vector2).set(spread / this.width, 0);
            this.quad.material = this.blur;
            renderer.setRenderTarget(target);
            this.quad.render(renderer);
            [source, target] = [target, source];
        });
    }

    dispose() {
        this.targets.forEach(target => target.dispose());
        this.bright.dispose();
        this.blur.dispose();
        this.quad.dispose();
    }
}
