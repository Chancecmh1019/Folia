import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { fullscreenMaterial, type MachiSceneTarget } from './postPasses';

// src/components/visualizer/machi/engine/fx/bloomPass.ts
// 町景的 bloom：沿用 three 的 UnrealBloomPass 的做法（提亮 → 五級逐級降解析度的高斯模糊 → 按各級權重、色調合成），合成結果
// 留在自己的低解析度貼圖上（texture），不整屏疊回去；光條、鏡頭 pass 取樣時自己加上（postPasses.ts 的 GLOW_GLSL）。
// 讀的是氛圍畫好的 scene.lit（不是合成器的讀緩衝）。
// 整條鏈從 1/scale 解析度起：scale 為 4 時比 UnrealBloomPass 的一半解析度再小一半，各級的模糊核半徑跟著減半，每一級的光暈
// 在螢幕上的大小不變；提亮取四個點、各自過門檻再平均，等於原來一半解析度的提亮再縮小一半（小燈不會隨鏡頭移動一閃一閃）。
// 模糊：同一解析度上讀同一解析度的那幾道（第一級的橫豎兩道、每級的豎向那道）成對取樣——相鄰兩個點按各自的高斯權重合成
// 一次雙線性取樣，取樣點少一半，結果不變；往下降一級的橫向那道讀的是兩倍大的圖，取樣點不在紋素中心上，照原樣逐點取。
// 合成用 UnrealBloomPass 自己的材質（各級權重、色調、強度、半徑）。

/** UnrealBloomPass 一半解析度時各級的模糊核半徑。 */
const KERNEL_SIZES = [6, 10, 14, 18, 22];
const BLUR_X = new THREE.Vector2(1, 0);
const BLUR_Y = new THREE.Vector2(0, 1);

type Uniforms = Record<string, THREE.IUniform>;

/** 高斯權重（和 UnrealBloomPass 的演算法一樣：sigma 是半徑的三分之一）。 */
const gaussian = (kernelRadius: number) => {
    const sigma = kernelRadius / 3;
    return Array.from({ length: kernelRadius }, (_, i) => 0.39894 * Math.exp(-0.5 * i * i / (sigma * sigma)) / sigma);
};

/** 模糊的取樣：paired 時第 i、i+1 個點合成一次，取在兩點之間按權重分的位置上（純函式，單測用）。 */
export const blurTaps = (kernelRadius: number, paired: boolean) => {
    const w = gaussian(kernelRadius);
    const offsets: number[] = [];
    const weights: number[] = [];
    for (let i = 1; i < kernelRadius; i += paired ? 2 : 1) {
        const a = w[i]!;
        const b = paired && i + 1 < kernelRadius ? w[i + 1]! : 0;
        offsets.push(i + b / (a + b));
        weights.push(a + b);
    }
    return { center: w[0]!, offsets, weights };
};

const BLUR_FRAGMENT = (taps: number) => /* glsl */ `
uniform sampler2D colorTexture;
uniform vec2 invSize;
uniform vec2 direction;
uniform float uCenter;
uniform float uOffsets[${taps}];
uniform float uWeights[${taps}];
varying vec2 vUv;
void main() {
    vec3 sum = texture2D(colorTexture, vUv).rgb * uCenter;
    for (int i = 0; i < ${taps}; i++) {
        vec2 offset = direction * invSize * uOffsets[i];
        sum += (texture2D(colorTexture, vUv + offset).rgb + texture2D(colorTexture, vUv - offset).rgb) * uWeights[i];
    }
    gl_FragColor = vec4(sum, 1.0);
}
`;

const blurMaterial = (kernelRadius: number, paired: boolean) => {
    const { center, offsets, weights } = blurTaps(kernelRadius, paired);
    return fullscreenMaterial({
        uniforms: {
            colorTexture: { value: null },
            invSize: { value: new THREE.Vector2() },
            direction: { value: new THREE.Vector2() },
            uCenter: { value: center },
            uOffsets: { value: offsets },
            uWeights: { value: weights },
        },
        fragmentShader: BLUR_FRAGMENT(offsets.length),
    });
};

/**
 * 提亮：亮度過門檻的留下，其餘為黑（和 UnrealBloomPass 的 LuminosityHighPass 一樣）。MACHI_SPREAD 時取四個點
 * （各是一塊 2×2 的平均）各自過門檻再平均。
 */
const HIGH_PASS_FRAGMENT = /* glsl */ `
#include <common>
uniform sampler2D tDiffuse;
uniform float luminosityThreshold;
uniform float smoothWidth;
uniform vec2 uSpread;
varying vec2 vUv;
vec3 bright(vec2 uv) {
    vec3 texel = texture2D(tDiffuse, uv).rgb;
    return texel * smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(texel));
}
void main() {
#ifdef MACHI_SPREAD
    vec3 c = (bright(vUv - uSpread) + bright(vUv + vec2(uSpread.x, -uSpread.y))
        + bright(vUv + vec2(-uSpread.x, uSpread.y)) + bright(vUv + uSpread)) * 0.25;
#else
    vec3 c = bright(vUv);
#endif
    gl_FragColor = vec4(c, 1.0);
}
`;

export class MachiBloomPass extends UnrealBloomPass {
    private readonly quad = new FullScreenQuad();
    private readonly oldClearColor = new THREE.Color();
    private readonly highPass: THREE.ShaderMaterial;
    /** 各級的橫向、豎向模糊。 */
    private readonly blurX: THREE.ShaderMaterial[];
    private readonly blurY: THREE.ShaderMaterial[];

    /** scale：整條鏈從畫面的 1/scale 解析度起（2 是 UnrealBloomPass 原來的一半解析度）。 */
    constructor(private readonly scene: MachiSceneTarget, private readonly scale: number, strength: number, radius: number, threshold: number) {
        super(new THREE.Vector2(2, 2), strength, radius, threshold);
        // 提亮、模糊換成自己的材質：UnrealBloomPass 的那幾個不用，先放掉（也省得預編）。
        this.separableBlurMaterials.forEach(material => material.dispose());
        this.separableBlurMaterials = [];
        const kernels = KERNEL_SIZES.slice(0, this.nMips).map(size => Math.max(2, Math.round(size * 2 / scale)));
        this.blurX = kernels.map((size, i) => blurMaterial(size, i === 0));
        this.blurY = kernels.map(size => blurMaterial(size, true));
        this.highPass = fullscreenMaterial({
            uniforms: {
                tDiffuse: { value: null },
                luminosityThreshold: { value: threshold },
                smoothWidth: { value: 0.01 },
                uSpread: { value: new THREE.Vector2() },
            },
            fragmentShader: HIGH_PASS_FRAGMENT,
            defines: scale > 2 ? { MACHI_SPREAD: '' } : {},
        });
        this.materialHighPassFilter.dispose();
        this.materialHighPassFilter = this.highPass;
    }

    /** 合成好的 bloom（1/scale 解析度，已乘強度）。 */
    get texture() {
        return this.renderTargetsHorizontal[0]!.texture;
    }

    override setSize(width: number, height: number) {
        let x = Math.max(1, Math.round(width / this.scale));
        let y = Math.max(1, Math.round(height / this.scale));
        this.renderTargetBright.setSize(x, y);
        // 四個點各在一塊 2×2 的中間：離這一級畫素的中心四分之一個這一級畫素。
        (this.highPass.uniforms.uSpread!.value as THREE.Vector2).set(this.scale / 4 / Math.max(1, width), this.scale / 4 / Math.max(1, height));
        for (let i = 0; i < this.nMips; i += 1) {
            this.renderTargetsHorizontal[i]!.setSize(x, y);
            this.renderTargetsVertical[i]!.setSize(x, y);
            (this.blurX[i]!.uniforms.invSize!.value as THREE.Vector2).set(1 / x, 1 / y);
            (this.blurY[i]!.uniforms.invSize!.value as THREE.Vector2).set(1 / x, 1 / y);
            x = Math.max(1, Math.round(x / 2));
            y = Math.max(1, Math.round(y / 2));
        }
    }

    /** UnrealBloomPass.render 去掉最後那道疊回讀緩衝（也不支援直接上屏：町景的 bloom 後面總有鏡頭 pass）。 */
    override render(renderer: THREE.WebGLRenderer) {
        renderer.getClearColor(this.oldClearColor);
        const oldClearAlpha = renderer.getClearAlpha();
        const oldAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.setClearColor(this.clearColor, 0);
        const draw = (material: THREE.Material, target: THREE.WebGLRenderTarget) => {
            this.quad.material = material;
            renderer.setRenderTarget(target);
            renderer.clear();
            this.quad.render(renderer);
        };
        this.highPass.uniforms.tDiffuse!.value = this.scene.lit.texture;
        this.highPass.uniforms.luminosityThreshold!.value = this.threshold;
        draw(this.highPass, this.renderTargetBright);
        let input = this.renderTargetBright;
        for (let i = 0; i < this.nMips; i += 1) {
            const blurX = this.blurX[i]!;
            const blurY = this.blurY[i]!;
            blurX.uniforms.colorTexture!.value = input.texture;
            blurX.uniforms.direction!.value = BLUR_X;
            draw(blurX, this.renderTargetsHorizontal[i]!);
            blurY.uniforms.colorTexture!.value = this.renderTargetsHorizontal[i]!.texture;
            blurY.uniforms.direction!.value = BLUR_Y;
            draw(blurY, this.renderTargetsVertical[i]!);
            input = this.renderTargetsVertical[i]!;
        }
        const composite = this.compositeMaterial.uniforms as Uniforms;
        composite.bloomStrength!.value = this.strength;
        composite.bloomRadius!.value = this.radius;
        composite.bloomTintColors!.value = this.bloomTintColors;
        draw(this.compositeMaterial, this.renderTargetsHorizontal[0]!);
        renderer.setClearColor(this.oldClearColor, oldClearAlpha);
        renderer.autoClear = oldAutoClear;
    }

    override dispose() {
        super.dispose();
        // UnrealBloomPass.dispose() 不放提亮那道（materialHighPassFilter），換成的 highPass 在這裡放。
        this.highPass.dispose();
        [...this.blurX, ...this.blurY].forEach(material => material.dispose());
        this.quad.dispose();
    }
}
