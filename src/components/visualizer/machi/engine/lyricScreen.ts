import * as THREE from 'three';
import type { Line } from '../../../../types';
import { buildWordColorRangesFromMatchers, type WordColorMatcher } from '../../wordColoring';
import {
    layoutMachiBoardCard,
    layoutMachiBoardLine,
    resolveMachiBoardReveal,
    type MachiBoardBox,
    type MachiBoardLayout,
    type MachiMeasure,
} from './boardLayout';
import type { MachiBeatFrame } from './beatFx';
import type { MachiBoardTarget } from './director';
import type { MachiColorBlend, MachiMaterials } from './materials';
import type { MachiPalette } from './palette';
import { createCanvas, MACHI_REFERENCE_PX, paintMachiBoard, type MachiFont } from './signRaster';

// src/components/visualizer/machi/engine/lyricScreen.ts
// 逐字點亮當前行的 LED 屏（便利店屋頂的廣告塔、加油站アドトラック的貨廂側面）：一個著色器材質，幾塊面共用。
// 牌面貼圖是一個小池子（當前、下一行預先畫好、換行時的舊圖），每張上半是未唱的字、下半是唱到的字，著色器按點亮位置
// 在兩者之間切。著色器做成戶外 LED 屏：畫素格與 RGB 子畫素條（格子太小時淡掉防摩爾紋）、點亮邊界對齊畫素格、
// 慢重新整理帶、面板玻璃反光；換行時訊號切換（橫帶錯位、色散、雪花點）。最亮的通道壓到 bloom 門檻附近，字不被暈開。
// 智慧動感模式的大屏閃拍（engine/beatFx.ts）：每下軍鼓在屏上的一處慢慢亮起再暗下（寬的一片，整塊也跟著亮一點），
// 幾處疊起來有上限；亮著的時候放過一點 bloom 門檻。

export interface MachiLyricScreenContent {
    palette: MachiPalette;
    font: MachiFont;
    measure: MachiMeasure;
    matchers: WordColorMatcher[];
    /** 曲名卡上的兩行。 */
    cardTitle: string;
    cardSubtitle: string;
}

export interface MachiLyricScreenFrame {
    songTime: number;
    ambientTime: number;
    delta: number;
    staticMode: boolean;
    chorus: number;
    audio: number;
    /** 智慧動感模式這一幀的量：螢幕只讀大屏閃拍那幾處。 */
    beat: Pick<MachiBeatFrame, 'swellAt' | 'swellAmp'>;
}

/** 字面貼圖的寬度（每半張）：高度按字面寬高比取。 */
const TEXTURE_WIDTH = 1280;
/** 換行時螢幕訊號切換的總時長（秒）。 */
const SWITCH_SECONDS = 0.3;
/** 橫向的畫素格數（豎向按面的寬高比取，格子是方的）。 */
const CELLS_X = 150;
/** 螢幕最亮的通道壓到這裡：深色屏的字只輕輕碰到 bloom 門檻，亮色屏的底不進 bloom。 */
const PEAK = { dark: 0.95, light: 0.8 } as const;
const POOL_SIZE = 3;

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewNormal;
void main() {
    vUv = uv;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uBase;
uniform float uBright;
uniform float uLitGain;
uniform float uUnlitGain;
uniform vec3 uRowBottom;
uniform vec3 uReveal;
uniform float uSoft;
uniform vec2 uCells;
uniform float uTime;
uniform float uGlitch;
uniform float uPeak;
uniform vec3 uSheen;
uniform vec4 uSwellAt;
uniform vec4 uSwellAmp;
varying vec2 vUv;
varying vec3 vViewNormal;
float bHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
    // 換行時的訊號切換：幾條橫帶錯開、色散變大、亮度掉一下。
    vec2 uv = vUv;
    float tear = bHash(floor(vUv.y * 22.0) + floor(uTime * 24.0) * 7.0);
    uv.x += (tear - 0.5) * 0.08 * uGlitch * step(0.62, tear);
    // 畫素格：貼圖按原解析度取（字不糊），點亮的邊界對齊到格；格子小到約 2.5 個螢幕畫素以下就把網格淡掉，免得出摩爾紋。
    vec2 cellUv = vUv * uCells;
    vec2 perPixel = fwidth(cellUv);
    float grid = 1.0 - smoothstep(0.3, 0.55, max(perPixel.x, perPixel.y));
    float y = 1.0 - vUv.y;
    float split = 0.0008 + 0.006 * uGlitch;
    vec4 unlit = texture2D(uMap, vec2(uv.x, 0.5 + uv.y * 0.5));
    vec4 litR = texture2D(uMap, vec2(uv.x + split, uv.y * 0.5));
    vec4 litG = texture2D(uMap, vec2(uv.x, uv.y * 0.5));
    vec4 litB = texture2D(uMap, vec2(uv.x - split, uv.y * 0.5));
    float reveal = y < uRowBottom.x ? uReveal.x : (y < uRowBottom.y ? uReveal.y : uReveal.z);
    float snapped = (floor(vUv.x * uCells.x) + 0.5) / uCells.x;
    float on = 1.0 - smoothstep(reveal - uSoft, reveal + uSoft, mix(vUv.x, snapped, grid));
    // 螢幕的底：邊緣一圈略暗（畫素老化 / 邊框陰影）。
    float edge = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x) * smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
    vec3 base = uBase * (0.92 + 0.08 * smoothstep(1.0, 0.0, y)) * (0.8 + 0.2 * edge);
    vec3 color = mix(base, unlit.rgb * uUnlitGain, unlit.a);
    color = mix(color, vec3(litR.r, litG.g, litB.b) * uLitGain, vec3(litR.a, litG.a, litB.a) * on);
    // 畫素之間的黑縫與 RGB 子畫素條（按格的可見度淡入淡出），平均亮度不變。
    vec2 f = fract(cellUv) - 0.5;
    float gap = smoothstep(0.5, 0.38, abs(f.x)) * smoothstep(0.5, 0.36, abs(f.y));
    vec3 stripe = clamp(1.6 - abs(vec3(fract(cellUv.x) * 3.0) - vec3(0.5, 1.5, 2.5)) * 1.1, 0.0, 1.0) * 2.0;
    vec3 mask = gap * mix(vec3(1.0), stripe, 0.35) / 0.78;
    color *= mix(vec3(1.0), mask, grid * 0.8);
    // 慢慢往下走的重新整理帶，切換時的雪花點。
    float roll = fract(vUv.y + uTime * 0.07);
    color *= (1.0 + 0.045 * exp(-pow((roll - 0.5) * 9.0, 2.0))) * (1.0 - 0.3 * uGlitch);
    color += (bHash(dot(floor(cellUv), vec2(1.0, 157.0)) + floor(uTime * 30.0)) - 0.5) * 0.12 * uGlitch;
    color = max(color * uBright, 0.0);
    // 大屏閃拍：幾處寬的亮斑（整塊也帶一點），疊起來按 1 - e^-x 收住，軍鼓再密也不過亮；字和底色一起提亮。
    vec4 swellDx = vec4(vUv.x) - uSwellAt;
    float swell = 1.0 - exp(-dot(uSwellAmp, 0.2 + 0.8 * exp(-swellDx * swellDx * 10.0)));
    color = color * (1.0 + 0.85 * swell) + uBase * 0.5 * swell;
    // 最亮的通道壓到 uPeak（保色相）：字清楚，不被 bloom 暈開。
    float peak = max(max(color.r, color.g), color.b);
    color *= min(1.0, (uPeak + 0.55 * swell) / max(peak, 1e-4));
    // 面板玻璃：一點天光反射，側著看更明顯，再加一道斜的柔光。
    float fresnel = pow(1.0 - clamp(vViewNormal.z, 0.0, 1.0), 3.0);
    float glare = smoothstep(0.22, 0.0, abs(vUv.x * 0.7 + vUv.y * 0.9 - 1.05));
    color += uSheen * (0.035 + 0.22 * fresnel + 0.05 * glare);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
`;

interface ScreenSlot {
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
    key: string;
    layout: MachiBoardLayout | null;
    usedAt: number;
}

export class MachiLyricScreen {
    readonly material: THREE.ShaderMaterial;
    private readonly pool: ScreenSlot[];
    private slot: ScreenSlot | null = null;
    private pendingSlot: ScreenSlot | null = null;
    private switchElapsed = SWITCH_SECONDS;
    private target: MachiBoardTarget | null = null;
    private readonly box: MachiBoardBox;
    private content: MachiLyricScreenContent | null = null;
    private lines: readonly Line[] = [];
    private chorusGlow = 0;
    private readonly geometries: THREE.BufferGeometry[] = [];

    /** width / height 是屏幕面的尺寸（米）。 */
    constructor(materials: MachiMaterials, private readonly blend: MachiColorBlend, private readonly width: number, private readonly height: number) {
        const half = Math.round(TEXTURE_WIDTH * (height / width));
        this.box = { width: TEXTURE_WIDTH, height: half, paddingX: 0.05, referencePx: MACHI_REFERENCE_PX };
        this.pool = Array.from({ length: POOL_SIZE }, () => {
            const canvas = createCanvas(TEXTURE_WIDTH, half * 2);
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 8;
            return { canvas, texture, key: '', layout: null, usedAt: 0 };
        });
        this.material = materials.track(new THREE.ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: {
                uMap: { value: this.pool[0]!.texture },
                uBase: { value: new THREE.Color() },
                uBright: { value: 1 },
                uLitGain: { value: 1.25 },
                uUnlitGain: { value: 0.9 },
                uRowBottom: { value: new THREE.Vector3(1, 1, 1) },
                uReveal: { value: new THREE.Vector3(0, 0, 0) },
                uSoft: { value: 0.004 },
                uCells: { value: new THREE.Vector2(CELLS_X, Math.round(CELLS_X * height / width)) },
                uTime: { value: 0 },
                uGlitch: { value: 0 },
                uPeak: { value: PEAK.dark },
                uSheen: { value: new THREE.Color() },
                uSwellAt: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) },
                uSwellAmp: { value: new THREE.Vector4() },
            },
        }));
        this.material.name = 'machi:lyricScreen';
    }

    /** 一塊螢幕面（平面網格），擺在 position、繞 y 轉 rotationY。 */
    createFace(position: THREE.Vector3, rotationY: number, name: string) {
        const geometry = new THREE.PlaneGeometry(this.width, this.height);
        this.geometries.push(geometry);
        const face = new THREE.Mesh(geometry, this.material);
        face.name = name;
        face.position.copy(position);
        face.rotation.y = rotationY;
        return face;
    }

    /** 換歌 / 換主題：牌面按新顏色、字型重畫。 */
    setContent(content: MachiLyricScreenContent) {
        this.content = content;
        this.pool.forEach(slot => { slot.key = ''; });
        const target = this.target;
        this.target = null;
        if (target) this.show(target, this.lines, true);
    }

    private slotKey(target: MachiBoardTarget, showText: boolean) {
        return target.kind === 'line' && showText ? `line:${target.index}` : 'card';
    }

    /** 把 target 畫進一個空閒槽（或命中已畫好的槽）。 */
    private prepare(target: MachiBoardTarget, lines: readonly Line[], showText: boolean): ScreenSlot | null {
        const content = this.content;
        if (!content) return null;
        const key = this.slotKey(target, showText);
        const hit = this.pool.find(slot => slot.key === key);
        if (hit) {
            hit.usedAt = performance.now();
            return hit;
        }
        const slot = this.pool
            .filter(candidate => candidate !== this.slot && candidate !== this.pendingSlot)
            .sort((a, b) => a.usedAt - b.usedAt)[0];
        if (!slot) return null;
        const line = target.kind === 'line' ? lines[target.index] : undefined;
        const card = !line || !showText;
        const layout = card
            ? layoutMachiBoardCard(content.cardTitle, content.cardSubtitle, this.box, content.measure)
            : layoutMachiBoardLine(line, this.box, content.measure);
        const keywordRanges = card ? [] : buildWordColorRangesFromMatchers(line!.fullText, content.matchers);
        paintMachiBoard(slot.canvas, { layout, font: content.font, unlit: content.palette.boardUnlit, lit: content.palette.boardLit, keywordRanges, card });
        slot.texture.needsUpdate = true;
        slot.key = key;
        slot.layout = layout;
        slot.usedAt = performance.now();
        return slot;
    }

    /** 換牌面：畫好新的，訊號切換過去（靜態模式、暫停時直接換）。 */
    show(target: MachiBoardTarget, lines: readonly Line[], immediate: boolean, showText = true) {
        this.lines = lines;
        const sameKey = this.target && this.slotKey(this.target, showText) === this.slotKey(target, showText);
        this.target = target;
        const slot = this.prepare(target, lines, showText);
        if (!slot) return;
        if (sameKey && this.slot === slot) return;
        if (immediate || !this.slot) {
            this.apply(slot);
            this.switchElapsed = SWITCH_SECONDS;
            this.pendingSlot = null;
        } else {
            this.pendingSlot = slot;
            this.switchElapsed = 0;
        }
    }

    /** 空閒時提前畫好下一行。 */
    preheat(target: MachiBoardTarget, lines: readonly Line[], showText: boolean) {
        const key = this.slotKey(target, showText);
        if (this.pool.some(slot => slot.key === key)) return;
        this.prepare(target, lines, showText);
    }

    private apply(slot: ScreenSlot) {
        this.slot = slot;
        this.material.uniforms.uMap!.value = slot.texture;
        const layout = slot.layout;
        const bottoms = [1, 1, 1];
        if (layout) {
            layout.rows.forEach((row, index) => {
                if (index < 3) bottoms[index] = index === layout.rows.length - 1 ? 1 : (row.bottom / layout.height);
            });
        }
        (this.material.uniforms.uRowBottom!.value as THREE.Vector3).set(bottoms[0]!, bottoms[1]!, bottoms[2]!);
    }

    /** 每幀：點亮位置、換行的訊號切換、亮度（副歌、音訊）。 */
    update(frame: MachiLyricScreenFrame) {
        const content = this.content;
        if (!content) return;
        const palette = content.palette;
        // 換行：訊號切換——錯位、色散、雪花在中間最強，貼圖在峰值處換掉。
        let glitch = 0;
        if (this.switchElapsed < SWITCH_SECONDS) {
            this.switchElapsed += frame.staticMode ? SWITCH_SECONDS : Math.max(frame.delta, 1 / 120);
            const t = Math.min(1, this.switchElapsed / SWITCH_SECONDS);
            if (t >= 0.45 && this.pendingSlot) {
                this.apply(this.pendingSlot);
                this.pendingSlot = null;
            }
            glitch = t >= 1 ? 0 : Math.sin(Math.PI * t) ** 0.7;
        }
        this.chorusGlow += (frame.chorus - this.chorusGlow) * (1 - Math.exp(-frame.delta * 3));
        const layout = this.slot?.layout;
        const reveal = layout ? resolveMachiBoardReveal(layout, frame.songTime) : [];
        (this.material.uniforms.uReveal!.value as THREE.Vector3).set(
            (reveal[0] ?? 0) / this.box.width,
            (reveal[1] ?? 0) / this.box.width,
            (reveal[2] ?? 0) / this.box.width,
        );
        const uniforms = this.material.uniforms;
        (uniforms.uBase!.value as THREE.Color).copy(this.blend.get('boardBase')).multiplyScalar(palette.boardIsLight ? 0.98 : 1.0);
        uniforms.uLitGain!.value = palette.boardIsLight ? 1.0 : 1.25 + 0.2 * this.chorusGlow;
        uniforms.uUnlitGain!.value = palette.boardIsLight ? 1.0 : 0.9;
        uniforms.uBright!.value = 1 + 0.05 * frame.audio + 0.06 * this.chorusGlow;
        uniforms.uPeak!.value = palette.boardIsLight ? PEAK.light : PEAK.dark;
        uniforms.uGlitch!.value = glitch;
        uniforms.uTime!.value = frame.ambientTime;
        (uniforms.uSheen!.value as THREE.Color).copy(this.blend.get('moon')).multiplyScalar(0.35);
        (uniforms.uSwellAt!.value as THREE.Vector4).fromArray(frame.beat.swellAt);
        (uniforms.uSwellAmp!.value as THREE.Vector4).fromArray(frame.beat.swellAmp);
    }

    /** 副歌的平滑權重（招牌跟著它加亮、不閃）。 */
    get chorus() {
        return this.chorusGlow;
    }

    /** 螢幕上有切換動畫：暫停時也要繼續出幀。 */
    get busy() {
        return this.switchElapsed < SWITCH_SECONDS;
    }

    dispose() {
        this.pool.forEach(slot => slot.texture.dispose());
        this.geometries.forEach(geometry => geometry.dispose());
    }
}
