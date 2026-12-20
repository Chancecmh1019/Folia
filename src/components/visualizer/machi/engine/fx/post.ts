import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { compileInto } from '../programWarmup';
import type { MachiRenderQuality } from '../quality';
import { MachiBloomPass } from './bloomPass';
import { MachiLensPass, type MachiLensSettings } from './lensPass';
import { createGlowUniforms, halfFloatTarget, MachiAtmospherePass, MachiStreakPass, type MachiSceneTarget } from './postPasses';

// src/components/visualizer/machi/engine/fx/post.ts
// 町景的後處理鏈：場景畫進單獨一張帶深度貼圖的 HDR 目標（MSAA，不參與合成器的來回交換）→ 氛圍（墨線、貼地薄霧與燈的散射、雲和閃電）
// → bloom（柔和、寬，讓招牌和燈在雨夜裡暈開）→ 橫向鏡頭光條 → 鏡頭（疊上 bloom 與光條，散景景深、色差、暗角、顆粒，色調對映輸出）
// → 抗鋸齒（FXAA 或 SMAA，在輸出之後的 sRGB 上做，邊緣檢測才準；墨線是氛圍 pass 描的，場景目標的 MSAA 管不到它）。
// 透明模式（cutout）：場景不畫天空，氛圍 pass 不在天空上畫雲，鏡頭 pass 寫出 alpha（天空透明），輸出和抗鋸齒都帶著 alpha 走。
// 全解析度的讀寫只有氛圍和鏡頭兩道（再加抗鋸齒）：bloom、光條只畫自己的低解析度貼圖，鏡頭 pass 取樣時現加，
// 色調對映也在鏡頭 pass 裡做（原來各自整屏疊一遍、再單獨一道輸出，視網膜屏上每道都是幾百萬畫素的 HDR 讀寫）。
// 畫質（engine/quality.ts）決定場景目標的 MSAA、墨線的取樣步長、開不開 bloom / 光條 / 景深離焦層、最後用哪種抗鋸齒。

/** bloom 那條鏈從畫面的幾分之一解析度起（bloomPass.ts）：四分之一，模糊核跟著減半，光暈在螢幕上一樣大。 */
const BLOOM_SCALE = 4;

/** 一道 pass 自己持有的材質（欄位裡的材質和材質陣列；bloom 的幾道模糊在一個數組裡）。 */
const passMaterials = (pass: Pass) => {
    const materials = new Set<THREE.Material>();
    Object.values(pass).forEach(value => {
        if (value instanceof THREE.Material) materials.add(value);
        else if (Array.isArray(value)) value.forEach(item => { if (item instanceof THREE.Material) materials.add(item); });
    });
    return materials;
};

/** 後處理要的那幾項畫質。 */
export type MachiPostQuality = Pick<MachiRenderQuality, 'samples' | 'bloom' | 'streaks' | 'dof' | 'postAA' | 'inkScale'>;

/** 場景畫進的 HDR 目標（帶深度貼圖，MSAA 取樣數按畫質）。 */
const createSceneTarget = (width: number, height: number, samples: number) => {
    const depthTexture = new THREE.DepthTexture(width, height);
    depthTexture.type = THREE.UnsignedIntType;
    const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples, depthTexture });
    target.texture.name = 'machi:scene';
    return target;
};

export interface MachiAtmosphereFrame {
    time: number;
    mistColor: THREE.Color;
    mistAmount: number;
    cloudColor: THREE.Color;
    /** 雲量 0..1（晴天少，陰雨霧雪多）、晴夜的星星、霧天整體的灰。 */
    cloudAmount: number;
    stars: number;
    haze: number;
    lightning: number;
    /** 霧裡的兩處燈：xyz 位置、半徑，顏色已乘好亮度。 */
    glowA: THREE.Vector4;
    glowColorA: THREE.Color;
    glowB: THREE.Vector4;
    glowColorB: THREE.Color;
    wind: THREE.Vector2;
}

export class MachiPost {
    private readonly composer: EffectComposer;
    private readonly scene: MachiSceneTarget;
    private readonly atmosphere: MachiAtmospherePass;
    private readonly bloom: MachiBloomPass;
    private readonly streaks: MachiStreakPass;
    private readonly lens: MachiLensPass;
    private readonly fxaa: FXAAPass;
    private readonly smaa: SMAAPass;
    /** bloom、光條的取樣（光條、鏡頭 pass 共用）；關著的那項指向這張黑貼圖。 */
    private readonly glow = createGlowUniforms();
    private readonly black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    private readonly bufferSize = new THREE.Vector2();
    private bloomAllowed = true;
    private streaksAllowed = true;
    private bloomStrength = 0.5;
    private streakStrength = 0.55;

    constructor(
        private readonly renderer: THREE.WebGLRenderer,
        private readonly sceneGraph: THREE.Scene,
        private readonly camera: THREE.OrthographicCamera,
        quality: MachiPostQuality,
        cutout = false,
    ) {
        const size = renderer.getDrawingBufferSize(new THREE.Vector2());
        const lit = halfFloatTarget();
        lit.texture.name = 'machi:lit';
        lit.setSize(size.x, size.y);
        this.scene = { target: createSceneTarget(size.x, size.y, quality.samples), lit };
        // 合成器那兩張緩衝只裝鏡頭 pass 畫好的顯示用顏色（給抗鋸齒讀）：8 位，比預設的半精度浮點省一半頻寬。
        this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.UnsignedByteType, depthBuffer: false }));
        this.black.needsUpdate = true;
        this.atmosphere = new MachiAtmospherePass(this.scene, cutout);
        this.composer.addPass(this.atmosphere);
        this.bloom = new MachiBloomPass(this.scene, BLOOM_SCALE, 0.5, 0.62, 0.86);
        this.composer.addPass(this.bloom);
        this.streaks = new MachiStreakPass(this.scene, this.glow);
        this.composer.addPass(this.streaks);
        // 色調對映按渲染器的設定（和 OutputPass 第一次畫時寫 defines 的規則一樣）。
        this.lens = new MachiLensPass(this.scene, this.glow, {
            neutralToneMapping: renderer.toneMapping === THREE.NeutralToneMapping,
            srgb: THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer,
        }, cutout);
        this.composer.addPass(this.lens);
        // 合成器把最後一道開著的 pass 畫到螢幕上：兩種抗鋸齒都關著時，鏡頭那道直接上屏。
        this.fxaa = new FXAAPass();
        this.composer.addPass(this.fxaa);
        this.smaa = new SMAAPass();
        // SMAA 的邊緣、權重兩張中間圖：值都在 0..1，SMAA 原版就是 8 位（three 給的是半精度浮點）。還沒分配視訊記憶體，改型別就行。
        const smaaTargets = this.smaa as unknown as Record<string, THREE.WebGLRenderTarget | undefined>;
        [smaaTargets._edgesRT, smaaTargets._weightsRT].forEach(target => { if (target) target.texture.type = THREE.UnsignedByteType; });
        this.composer.addPass(this.smaa);
        this.setQuality(quality);
    }

    /** 場景畫進的那張 HDR 目標（預編主場景的著色器時按它編）。 */
    get sceneTarget() {
        return this.scene.target;
    }

    /**
     * 跟著畫布改尺寸（在 renderer.setSize 之後調）。所有緩衝區都用畫布的整數畫素尺寸：畫布是 floor(寬 × 畫素比)，
     * 合成器自己乘畫素比會得到帶小數的尺寸（墨線的取樣步長按它算），場景目標原來又是四捨五入，畫素比讓尺寸帶小數時
     * （Windows 125% 縮放、畫質 75%）三者差出一列，按最近鄰取深度的墨線在畫面中段多跳一個紋素，畫出一整條豎線。
     */
    setSize() {
        const { x: width, y: height } = this.renderer.getDrawingBufferSize(this.bufferSize);
        this.composer.setPixelRatio(1);
        this.composer.setSize(width, height);
        this.scene.target.setSize(width, height);
        this.scene.lit.setSize(width, height);
    }

    /** 換畫質：MSAA 取樣數變了就換一張場景目標（氛圍、鏡頭 pass 讀的是同一個 MachiSceneTarget，自動跟上）。 */
    setQuality(quality: MachiPostQuality) {
        const current = this.scene.target;
        if (current.samples !== quality.samples) {
            this.scene.target = createSceneTarget(current.width, current.height, quality.samples);
            current.depthTexture?.dispose();
            current.dispose();
        }
        this.atmosphere.material.uniforms.uInkScale!.value = quality.inkScale;
        this.bloomAllowed = quality.bloom;
        this.streaksAllowed = quality.streaks;
        this.lens.dofEnabled = quality.dof;
        this.fxaa.enabled = quality.postAA === 'fxaa';
        this.smaa.enabled = quality.postAA === 'smaa';
        this.applyGlow();
    }

    /**
     * 預編後處理的著色器（programWarmup.ts）：每道 pass 的材質按它畫進的目標編，中間的都畫進合成器的 HDR 緩衝，
     * 最後一道開著的（SMAA、FXAA 或鏡頭）上屏。bloom、光條也編：它們隨夜色開關，開的那一刻不該卡。沒選的抗鋸齒不編。
     */
    compile() {
        const passes = this.composer.passes.filter(pass => (pass !== this.fxaa && pass !== this.smaa) || pass.enabled);
        const last = passes[passes.length - 1];
        // 和合成器的全屏三角形一樣只有 position 和 uv：多了法線（PlaneGeometry）就是另一套變體。
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
        const quad = new THREE.Mesh(geometry);
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        // 全屏四邊形是自己當場景畫的：沒有燈、沒有霧，這裡也給一個空場景。
        const empty = new THREE.Scene();
        passes.forEach(pass => {
            passMaterials(pass).forEach(material => {
                quad.material = material;
                compileInto(this.renderer, this.composer.renderTarget1, quad, camera, empty);
                if (pass === last) compileInto(this.renderer, null, quad, camera, empty);
            });
        });
        quad.geometry.dispose();
    }

    /** 光暈的強度隨環境走：夜裡 bloom 與橫向光條明顯，白天幾乎沒有（為 0 時整道 pass 跳過）。 */
    setGlow(bloom: number, streaks: number) {
        if (bloom === this.bloomStrength && streaks === this.streakStrength) return;
        this.bloomStrength = bloom;
        this.streakStrength = streaks;
        this.applyGlow();
    }

    private applyGlow() {
        this.bloom.strength = this.bloomStrength;
        this.bloom.enabled = this.bloomAllowed && this.bloomStrength > 0.005;
        this.streaks.enabled = this.streaksAllowed && this.streakStrength > 0.005;
        // 沒畫的那項取黑貼圖：鏡頭 pass 照樣加，加的是 0。
        this.glow.tBloom.value = this.bloom.enabled ? this.bloom.texture : this.black;
        this.glow.tStreak.value = this.streaks.enabled ? this.streaks.texture : this.black;
        this.glow.uStreakStrength.value = this.streakStrength;
    }

    /**
     * 畫一幀。墨線門檻跟著每個畫素代表的世界尺寸走，縮放後線不變粗也不消失；centerDistance 是鏡頭到畫面中心（目標點）
     * 的距離，霧的遠近按它；lens.focus 是對焦深度（離鏡頭的距離）。
     */
    render(pixelWorldSize: number, centerDistance: number, atmosphere: MachiAtmosphereFrame, lens: MachiLensSettings) {
        const camera = this.camera;
        const range = camera.far - camera.near;
        const uniforms = this.atmosphere.material.uniforms;
        uniforms.uDepthRange!.value = range;
        // 墨線按螢幕畫素取樣（超取樣時步長大於一個內部畫素），門檻跟著取樣步長代表的世界尺寸走。
        uniforms.uThreshold!.value = Math.max(0.004, pixelWorldSize * (uniforms.uInkScale!.value as number) * 0.7);
        (uniforms.uProjInv!.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
        (uniforms.uCamWorld!.value as THREE.Matrix4).copy(camera.matrixWorld);
        uniforms.uTime!.value = atmosphere.time;
        (uniforms.uMistColor!.value as THREE.Color).copy(atmosphere.mistColor);
        uniforms.uMistAmount!.value = atmosphere.mistAmount;
        (uniforms.uCloudColor!.value as THREE.Color).copy(atmosphere.cloudColor);
        uniforms.uCloudAmount!.value = atmosphere.cloudAmount;
        uniforms.uHaze!.value = atmosphere.haze;
        (uniforms.uHazeRange!.value as THREE.Vector2).set(centerDistance - camera.near - 8, centerDistance - camera.near + 14);
        uniforms.uLightning!.value = atmosphere.lightning;
        (uniforms.uGlowA!.value as THREE.Vector4).copy(atmosphere.glowA);
        (uniforms.uGlowColorA!.value as THREE.Color).copy(atmosphere.glowColorA);
        (uniforms.uGlowB!.value as THREE.Vector4).copy(atmosphere.glowB);
        (uniforms.uGlowColorB!.value as THREE.Color).copy(atmosphere.glowColorB);
        (uniforms.uWind!.value as THREE.Vector2).copy(atmosphere.wind);
        this.lens.configure({ ...lens, focus: lens.focus - camera.near, stars: atmosphere.stars }, range, atmosphere.time);
        this.renderer.setRenderTarget(this.scene.target);
        this.renderer.clear();
        this.renderer.render(this.sceneGraph, camera);
        this.composer.render();
    }

    dispose() {
        this.atmosphere.dispose();
        this.bloom.dispose();
        this.streaks.dispose();
        this.lens.dispose();
        this.black.dispose();
        this.fxaa.dispose();
        this.smaa.dispose();
        this.composer.dispose();
        this.scene.target.depthTexture?.dispose();
        this.scene.target.dispose();
        this.scene.lit.dispose();
    }
}
