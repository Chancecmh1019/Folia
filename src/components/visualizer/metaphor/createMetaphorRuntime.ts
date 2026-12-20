import * as THREE from 'three';
import type { MotionValue } from 'framer-motion';
import type { Line, LyricRenderScale, Theme } from '../../../types';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import { resolveLyricPixelRatio } from '../../../utils/lyricRenderQuality';
import { BEAT_EFFECT_IDS } from '../../../services/beatFx/beatEffects';
import { getBeatEffectStrength, getBeatFxEvents, getBeatFxTrackScale, isBeatFxReady } from '../../../services/beatFx/beatFxLive';
import type { BeatFxEvent } from '../../../services/beatFx/clock';
import { whenIdle } from '../../../utils/whenIdle';
import { createVisualizerRng } from '../visualizerSeedHash';
import { buildWordColorRangesFromMatchers, prepareWordColorMatchers, resolveTokenColorMap } from '../wordColoring';
import { snapMetaphorCollisions, writeMetaphorBeatRings } from './metaphorBeatFx';
import {
    METAPHOR_EMPTY_STAGE,
    resolveMetaphorMelt,
    resolveMetaphorPose,
    resolveMetaphorReveal,
    resolveMetaphorStillPose,
    resolveMetaphorTransitionFx,
    type MetaphorPose,
    type MetaphorTransitionFx,
} from './metaphorCamera';
import { layoutMetaphorNotes, planMetaphorBackdrop, planMetaphorFigures } from './metaphorFigures';
import { buildMetaphorAtlas, METAPHOR_GLYPH_WORLD, METAPHOR_NOTE_PREFIX, MetaphorGlyphSource } from './metaphorGlyphs';
import { buildMetaphorLayout, buildMetaphorTextTokens, buildMetaphorTokens, type MetaphorLayout, type MetaphorToken } from './metaphorLayout';
import { resolveMetaphorKeywordColor, resolveMetaphorPalette, type MetaphorPalette } from './metaphorPalette';
import {
    compileMetaphorProgram,
    findMetaphorCue,
    findMetaphorShot,
    resolveMetaphorCueTime,
    type MetaphorCue,
    type MetaphorProgram,
} from './metaphorProgram';
import {
    METAPHOR_DEVELOP_FRAGMENT,
    METAPHOR_DEVELOP_VERTEX,
    METAPHOR_GLYPH_FRAGMENT,
    METAPHOR_GLYPH_VERTEX,
    METAPHOR_SHAPE_FRAGMENT,
    METAPHOR_SHAPE_VERTEX,
} from './metaphorShaders';
import {
    METAPHOR_COLLISION_APPROACH,
    METAPHOR_COLLISION_LIFE,
    METAPHOR_SHAPE_CAPACITY,
    METAPHOR_SHAPE_STRIDE,
    joinMetaphorShapes,
    planMetaphorShapes,
    planMetaphorCollisions,
    writeMetaphorCollisions,
    writeMetaphorPairs,
    writeMetaphorShapes,
    type MetaphorCollision,
    type MetaphorShape,
} from './metaphorShapes';
import type { MetaphorTuning } from './types';

// src/components/visualizer/metaphor/createMetaphorRuntime.ts
// 隱喻的執行時：一個 three.js 的 WebGL 上下文，建一次；換歌、換主題、換設定、暫停都就地推給它（外殼用 useVisualizerPixiHost 託管）。
// 每幀兩遍：字形和融球用加法混合畫進墨場（半浮點離屏圖），再全屏顯影成紙、墨、網點和顆粒（metaphorShaders.ts）。
// 畫什麼只由播放時間決定：分鏡表（metaphorProgram.ts）說這一刻是哪個 cue、哪個鏡頭，鏡頭的機位由 metaphorCamera.ts 算。
// 一個 cue 一套東西（排版、圖集、幾何、融球規劃、線稿和版面），按需建、提前一個備好，只留當前的和相鄰的。
// 自己的 requestAnimationFrame 迴圈（全侷限幀已經管著它）；暫停時不跑，拖進度時由外殼補一幀。時間只在迴圈裡讀 currentTime，不進 React。

export interface MetaphorSong {
    seed: string | number;
    lines: Line[];
    title: string;
}

export interface MetaphorRuntimeOptions {
    host: HTMLDivElement;
    song: MetaphorSong;
    theme: Theme;
    tuning: MetaphorTuning;
    renderScale: LyricRenderScale;
    currentTime: MotionValue<number>;
    audioPower: MotionValue<number>;
    paused: boolean;
    staticMode: boolean;
    showText: boolean;
    /** 播放頁透明：紙不畫，畫布帶 alpha（切換時外殼重建執行時）。 */
    seeThrough: boolean;
    /** WebGL 上下文丟了：外殼重建執行時。 */
    onContextLost: () => void;
    signal: AbortSignal;
}

interface MetaphorSet {
    layout: MetaphorLayout;
    shapes: MetaphorShape[];
    collisions: MetaphorCollision[];
    /** 「湮滅對撞」開著時用的那一組：對撞挪到了拍上。按哪張節拍表挪的記在 from 裡，表換了重挪。 */
    snapped?: { from: readonly BeatFxEvent[]; collisions: MetaphorCollision[] };
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null;
    texture: THREE.DataTexture | null;
    /** 有強調色的字（關鍵字）：它們的顏色按紙和墨校過、寫在幾何裡，紙墨變了要重建。 */
    tinted: boolean;
}

interface MetaphorDebugHook {
    /** 按這個播放時間同步畫一幀，之後的幀也停在這一刻；傳 null 回到跟著歌走。 */
    renderAt: (seconds: number | null) => void;
    program: () => MetaphorProgram;
    /** 這一刻的 cue 序號、鏡頭種類、轉場。 */
    shotAt: (seconds: number) => { cue: number; kind: string; transition: string; invert: boolean };
    runtime: MetaphorRuntime;
}

declare global {
    interface Window {
        __metaphorDebug?: MetaphorDebugHook;
    }
}

/** 換主題時要重排的那部分（字型、關鍵詞、動效強度）；只改顏色不算。 */
const themeLayoutKey = (theme: Theme) => [
    resolveThemeFontStack(theme), resolveThemeFontWeight(theme, DEFAULT_WEIGHT), theme.animationIntensity,
    (theme.wordColors ?? []).map(entry => `${entry.word}:${entry.color}`).join(','),
].join('|');

/** 註記的字在字形幾何裡的結束時間：著色器靠它認出註記（metaphorShaders.ts）。 */
const NOTE_END = -100000;
/** 主題沒指定字重時用的：纖細的一檔（使用者定的）。墨切出來本來就比字形胖一圈，細字讀得更清楚。 */
const DEFAULT_WEIGHT = 300;
/** 裝飾跟著一張位移場抖多遠（世界單位，「流體」是 1 時）。 */
const WOBBLE = 0.05;
/** 提前多久把下一個 cue 備好。 */
const PREPARE_LEAD = 2.5;
/** 備下一個 cue 最多等空閒這麼久（毫秒），再久就直接建：總要趕在它開始之前。 */
const PREPARE_IDLE_TIMEOUT = 1000;
/** 網點格子的基礎大小（CSS 畫素）。 */
const DOT_SIZE = 7;
const DEG = Math.PI / 180;

const additive = (material: THREE.ShaderMaterial) => {
    material.blending = THREE.CustomBlending;
    material.blendEquation = THREE.AddEquation;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneFactor;
    material.blendSrcAlpha = THREE.OneFactor;
    material.blendDstAlpha = THREE.OneFactor;
    material.depthTest = false;
    material.depthWrite = false;
    material.transparent = true;
    material.side = THREE.DoubleSide;
    return material;
};

export class MetaphorRuntime {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly fieldTarget: THREE.WebGLRenderTarget;
    private readonly fieldScene = new THREE.Scene();
    private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400);
    private readonly developScene = new THREE.Scene();
    private readonly developCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly glyphMaterial: THREE.ShaderMaterial;
    private readonly shapeMaterial: THREE.ShaderMaterial;
    private readonly developMaterial: THREE.ShaderMaterial;
    private readonly shapeData = new Float32Array(METAPHOR_SHAPE_CAPACITY * METAPHOR_SHAPE_STRIDE);
    private readonly shapeBuffer: THREE.InstancedInterleavedBuffer;
    private readonly shapeGeometry = new THREE.InstancedBufferGeometry();
    private readonly developGeometry = new THREE.BufferGeometry();
    private readonly glyphs: MetaphorGlyphSource;
    private readonly sets = new Map<number, MetaphorSet>();
    private readonly fx: MetaphorTransitionFx = { flood: 0 };
    private readonly resizeObserver: ResizeObserver;
    private program: MetaphorProgram;
    private shown: MetaphorSet | null = null;
    private song: MetaphorSong;
    private theme: Theme;
    private themeKey: string;
    private tuning: MetaphorTuning;
    private renderScale: LyricRenderScale;
    private paused: boolean;
    private staticMode: boolean;
    private showText: boolean;
    private fontReady: boolean;
    private width = 0;
    private height = 0;
    private pixelRatio = 1;
    /** 擺線稿時用的寬高比。 */
    private layoutAspect = 1.6;
    private raf = 0;
    private disposed = false;
    /** 音量 0..1（起音快、釋放慢）；見過大於 1 的值就按 0..255 換算（主播放器是 0..255，預覽是 0..1）。 */
    private audio = 0;
    private palette: MetaphorPalette | null = null;
    private paletteKey = '';
    private audioRaw = false;
    private audioAt = 0;
    private debugTime: number | null = null;
    /** 正在畫的 cue。 */
    private current = -1;
    /** 每拆一次套就加一：等空閒時備的那一套靠它認出自己過時了。 */
    private generation = 0;
    /** 等著空閒時備的是第幾個 cue（-1 是沒有），和撤掉它的函式。 */
    private preparing = -1;
    private cancelPrepare: (() => void) | null = null;

    /** 建執行時並畫好第一幀（換樣式的過渡等它）。 */
    static async create(options: MetaphorRuntimeOptions) {
        options.signal.throwIfAborted();
        const runtime = new MetaphorRuntime(options);
        try {
            // 主題字型可能還在路上：等它一小會兒，免得第一句用回退字型畫出來再整個換掉
            if (!runtime.fontReady) await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 400))]);
            options.signal.throwIfAborted();
            runtime.fontReady = runtime.glyphs.fontReady();
            runtime.render();
            runtime.renderer.domElement.style.visibility = '';
            runtime.requestFrame();
        } catch (error) {
            runtime.destroy();
            throw error;
        }
        return runtime;
    }

    private constructor(private readonly options: MetaphorRuntimeOptions) {
        this.song = options.song;
        this.theme = options.theme;
        this.themeKey = themeLayoutKey(options.theme);
        this.tuning = options.tuning;
        this.renderScale = options.renderScale;
        this.paused = options.paused;
        this.staticMode = options.staticMode;
        this.showText = options.showText;
        // 會拋錯的兩樣（拿不到 2D 畫布、編分鏡）放在建 WebGL 上下文之前：拋了也沒有上下文要收
        this.glyphs = new MetaphorGlyphSource(resolveThemeFontStack(options.theme), resolveThemeFontWeight(options.theme, DEFAULT_WEIGHT));
        this.fontReady = this.glyphs.fontReady();
        this.program = this.compile();

        this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: options.seeThrough, depth: false, stencil: false, powerPreference: 'high-performance' });
        this.renderer.autoClear = false;
        this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
        const canvas = this.renderer.domElement;
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;visibility:hidden';
        options.host.appendChild(canvas);

        // 墨場要能加過 1（幾個融球疊在一起）：半浮點；這臺機器畫不了半浮點時退回 8 位，疊多了會封頂，畫面只是略平
        const floatTarget = this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float');
        this.fieldTarget = new THREE.WebGLRenderTarget(1, 1, {
            type: floatTarget ? THREE.HalfFloatType : THREE.UnsignedByteType,
            format: THREE.RGBAFormat,
            // 第二張是強調色的墨的顏色（metaphorShaders.ts 的 uTint）
            count: 2,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: false,
            stencilBuffer: false,
            generateMipmaps: false,
        });

        this.glyphMaterial = additive(new THREE.ShaderMaterial({
            vertexShader: METAPHOR_GLYPH_VERTEX,
            fragmentShader: METAPHOR_GLYPH_FRAGMENT,
            uniforms: { uAtlas: { value: null }, uTime: { value: 0 }, uReveal: { value: 1 }, uMelt: { value: 0 }, uPop: { value: 1 }, uShakeTime: { value: 0 }, uWobble: { value: WOBBLE } },
        }));
        this.shapeMaterial = additive(new THREE.ShaderMaterial({
            vertexShader: METAPHOR_SHAPE_VERTEX,
            fragmentShader: METAPHOR_SHAPE_FRAGMENT,
            uniforms: { uTime: { value: 0 }, uWobble: { value: WOBBLE }, uAccent: { value: new THREE.Vector3() } },
        }));

        this.shapeGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        this.shapeGeometry.setIndex([0, 1, 2, 0, 2, 3]);
        this.shapeBuffer = new THREE.InstancedInterleavedBuffer(this.shapeData, METAPHOR_SHAPE_STRIDE);
        this.shapeBuffer.setUsage(THREE.DynamicDrawUsage);
        this.shapeGeometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(this.shapeBuffer, 2, 0));
        this.shapeGeometry.setAttribute('iScale', new THREE.InterleavedBufferAttribute(this.shapeBuffer, 2, 2));
        this.shapeGeometry.setAttribute('iRot', new THREE.InterleavedBufferAttribute(this.shapeBuffer, 1, 4));
        this.shapeGeometry.setAttribute('iMix', new THREE.InterleavedBufferAttribute(this.shapeBuffer, 3, 5));
        this.shapeGeometry.setAttribute('iShape', new THREE.InterleavedBufferAttribute(this.shapeBuffer, 1, 8));
        this.shapeGeometry.setAttribute('iParam', new THREE.InterleavedBufferAttribute(this.shapeBuffer, 1, 9));
        this.shapeGeometry.instanceCount = 0;
        const shapeMesh = new THREE.Mesh(this.shapeGeometry, this.shapeMaterial);
        shapeMesh.frustumCulled = false;
        this.fieldScene.add(shapeMesh);

        this.developMaterial = new THREE.ShaderMaterial({
            vertexShader: METAPHOR_DEVELOP_VERTEX,
            fragmentShader: METAPHOR_DEVELOP_FRAGMENT,
            blending: THREE.NoBlending,
            depthTest: false,
            depthWrite: false,
            uniforms: {
                uField: { value: this.fieldTarget.textures[0] },
                uTint: { value: this.fieldTarget.textures[1] },
                uRes: { value: new THREE.Vector2(1, 1) },
                uPixelRatio: { value: 1 },
                uTime: { value: 0 },
                uFlow: { value: 1 },
                uGrain: { value: 1 },
                uDot: { value: DOT_SIZE },
                uAngle: { value: 0.5 },
                uFlood: { value: 0 },
                uInvert: { value: 0 },
                uSeed: { value: 0 },
                uSeeThrough: { value: options.seeThrough ? 1 : 0 },
                uPaper: { value: new THREE.Vector3() },
                uInk: { value: new THREE.Vector3() },
                uAccent: { value: new THREE.Vector3() },
                uTone: { value: new THREE.Vector3() },
            },
        });
        // 一個蓋住全屏的三角形
        this.developGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        const developMesh = new THREE.Mesh(this.developGeometry, this.developMaterial);
        developMesh.frustumCulled = false;
        this.developScene.add(developMesh);

        this.applyPalette();

        canvas.addEventListener('webglcontextlost', this.handleContextLost);
        document.fonts.addEventListener('loadingdone', this.handleFontsLoaded);
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(options.host);
        this.resize();

        // 先建的那個佔著（播放頁的）：設定視窗的小圖後建後拆，不搶也不拆掉它
        if (import.meta.env.DEV && !window.__metaphorDebug) {
            window.__metaphorDebug = {
                renderAt: (seconds) => {
                    this.debugTime = seconds;
                    this.render();
                    this.requestFrame();
                },
                program: () => this.program,
                shotAt: (seconds) => {
                    const cueIndex = findMetaphorCue(this.program, seconds);
                    const cue = this.program.cues[cueIndex];
                    const shot = findMetaphorShot(cue, resolveMetaphorCueTime(cue, seconds));
                    return { cue: cueIndex, kind: shot.kind, transition: cue.transition, invert: shot.invert };
                },
                runtime: this,
            };
        }
    }

    swapSong(song: MetaphorSong) {
        this.song = song;
        this.rebuildProgram();
    }

    setTheme(theme: Theme) {
        const key = themeLayoutKey(theme);
        this.theme = theme;
        this.applyPalette();
        if (key !== this.themeKey) {
            this.themeKey = key;
            if (this.glyphs.setFont(resolveThemeFontStack(theme), resolveThemeFontWeight(theme, DEFAULT_WEIGHT))) this.fontReady = this.glyphs.fontReady();
            this.rebuildProgram();
        }
        this.requestFrame();
    }

    setTuning(tuning: MetaphorTuning) {
        const previous = this.tuning;
        this.tuning = tuning;
        // 切鏡頭的快慢、反相、轉場是編進分鏡表的；融球的多少是每個 cue 的規劃裡的
        if (previous.cutPace !== tuning.cutPace || previous.negative !== tuning.negative || previous.transitions !== tuning.transitions) this.rebuildProgram();
        else if (previous.blobs !== tuning.blobs || previous.keywordColors !== tuning.keywordColors) this.clearSets();
        if (previous.flip !== tuning.flip) this.applyPalette();
        this.requestFrame();
    }

    /** 解析度倍數變了：就地換畫布和墨場的尺寸，不重建上下文。 */
    setRenderScale(scale: LyricRenderScale) {
        if (scale === this.renderScale) return;
        this.renderScale = scale;
        this.resize();
    }

    setShowText(show: boolean) {
        this.showText = show;
        this.requestFrame();
    }

    setPlayback(paused: boolean, staticMode: boolean) {
        this.paused = paused;
        this.staticMode = staticMode;
        this.requestFrame();
    }

    /** 補畫一幀（暫停時拖進度）；在跑迴圈時什麼都不做。 */
    requestFrame() {
        if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.frame);
    }

    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        cancelAnimationFrame(this.raf);
        this.resizeObserver.disconnect();
        document.fonts.removeEventListener('loadingdone', this.handleFontsLoaded);
        const canvas = this.renderer.domElement;
        canvas.removeEventListener('webglcontextlost', this.handleContextLost);
        this.clearSets();
        this.shapeGeometry.dispose();
        this.developGeometry.dispose();
        this.glyphMaterial.dispose();
        this.shapeMaterial.dispose();
        this.developMaterial.dispose();
        this.fieldTarget.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        canvas.remove();
        if (import.meta.env.DEV && window.__metaphorDebug?.runtime === this) delete window.__metaphorDebug;
    }

    private handleContextLost = (event: Event) => {
        event.preventDefault();
        if (this.disposed) return;
        cancelAnimationFrame(this.raf);
        this.options.onContextLost();
    };

    // 別的字型載入完也會觸發：只在主題字型剛變成可用時重排（之前畫的是回退字型）
    private handleFontsLoaded = () => {
        if (this.disposed) return;
        const ready = this.glyphs.fontReady();
        const arrived = ready && !this.fontReady;
        this.fontReady = ready;
        if (!arrived) return;
        this.glyphs.clear();
        this.clearSets();
        this.requestFrame();
    };

    private compile() {
        return compileMetaphorProgram(this.song.lines, {
            seed: this.song.seed,
            title: this.song.title,
            cutPace: this.tuning.cutPace,
            negative: this.tuning.negative,
            transitions: this.tuning.transitions,
            intensity: this.theme.animationIntensity,
        });
    }

    private rebuildProgram() {
        this.program = this.compile();
        this.clearSets();
        this.requestFrame();
    }

    private applyPalette() {
        const palette = resolveMetaphorPalette(this.theme, this.tuning.flip);
        const { uniforms } = this.developMaterial;
        (uniforms.uPaper.value as THREE.Vector3).fromArray(palette.paper);
        (uniforms.uInk.value as THREE.Vector3).fromArray(palette.ink);
        (uniforms.uAccent.value as THREE.Vector3).fromArray(palette.accent);
        (this.shapeMaterial.uniforms.uAccent.value as THREE.Vector3).fromArray(palette.accent);
        // 關鍵字的顏色是按紙和墨校過的，寫在那個 cue 的幾何裡：紙墨變了只重建有關鍵字的（關鍵字著色關著時一個都沒有）
        const key = [...palette.paper, ...palette.ink, ...palette.accent].join(',');
        if (this.palette && key !== this.paletteKey) this.dropSets(set => set.tinted);
        this.paletteKey = key;
        this.palette = palette;
        (uniforms.uTone.value as THREE.Vector3).fromArray(palette.tone);
    }

    private resize() {
        // 量排版尺寸，不量 getBoundingClientRect：樣式小圖把大舞臺縮小了畫，量到的會是縮小後的尺寸
        const { clientWidth: width, clientHeight: height } = this.options.host;
        if (width < 1 || height < 1) return;
        const pixelRatio = resolveLyricPixelRatio(Math.min(2, window.devicePixelRatio || 1), this.renderScale);
        if (width === this.width && height === this.height && pixelRatio === this.pixelRatio) return;
        this.width = width;
        this.height = height;
        this.pixelRatio = pixelRatio;
        this.renderer.setPixelRatio(pixelRatio);
        this.renderer.setSize(width, height, false);
        const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
        const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
        this.fieldTarget.setSize(pixelWidth, pixelHeight);
        (this.developMaterial.uniforms.uRes.value as THREE.Vector2).set(pixelWidth, pixelHeight);
        this.developMaterial.uniforms.uPixelRatio.value = pixelRatio;
        this.camera.aspect = width / height;
        // 線稿是按畫面的寬高比擺的：比例變了不少（橫豎互換、拉成長條）就重擺
        if (Math.abs(Math.log(width / height / this.layoutAspect)) > 0.25) {
            this.layoutAspect = width / height;
            this.clearSets();
        }
        this.requestFrame();
    }

    private disposeSet(set: MetaphorSet) {
        if (set.mesh) {
            this.fieldScene.remove(set.mesh);
            set.mesh.geometry.dispose();
        }
        set.texture?.dispose();
        if (this.shown === set) this.shown = null;
    }

    private clearSets() {
        this.dropSets(() => true);
    }

    /** 拆掉符合條件的那幾套；等著空閒時備的那一套也撤掉（它是按拆之前的樣子排的）。 */
    private dropSets(which: (set: MetaphorSet) => boolean) {
        this.sets.forEach((set, index) => {
            if (!which(set)) return;
            this.disposeSet(set);
            this.sets.delete(index);
        });
        this.generation += 1;
        this.cancelPrepare?.();
        this.cancelPrepare = null;
        this.preparing = -1;
    }

    /**
     * 等頁面空下來再備下一個 cue 的那一套：畫字形圖集（每個新字一次光柵化、回讀和十二遍模糊）不佔畫幀的時間。
     * 空閒來之前換了分鏡、清過、或者拖走了，就不建了（建了會把正在畫的那套擠掉）；來不及備的到時候在畫幀裡現建。
     */
    private prepare(cueIndex: number) {
        if (this.preparing === cueIndex) return;
        this.cancelPrepare?.();
        this.preparing = cueIndex;
        const generation = this.generation;
        this.cancelPrepare = whenIdle(() => {
            this.cancelPrepare = null;
            this.preparing = -1;
            if (this.disposed || generation !== this.generation || cueIndex !== this.current + 1 || this.sets.has(cueIndex)) return;
            this.ensureSet(cueIndex);
        }, PREPARE_IDLE_TIMEOUT);
    }

    /** 一個 cue 的那套東西：排版、圖集、幾何、融球規劃。 */
    private buildSet(cueIndex: number): MetaphorSet {
        const cue = this.program.cues[cueIndex];
        const rng = createVisualizerRng(`metaphor:${this.song.seed}:${cueIndex}`);
        const line = cue.lineIndex >= 0 ? this.song.lines[cue.lineIndex] : null;
        const tokens = line ? buildMetaphorTokens(line) : cue.text ? buildMetaphorTextTokens(cue.text, cue.start - 10) : [];
        const layout: MetaphorLayout = tokens.some(token => !token.space)
            ? buildMetaphorLayout({
                tokens, composition: cue.composition, measure: this.glyphs.measure, rng,
                tints: line ? this.keywordTints(tokens) : undefined,
            })
            : { composition: 'block', glyphs: [], words: [], bounds: METAPHOR_EMPTY_STAGE };
        const interlude = cue.lineIndex < 0;
        const blobs = planMetaphorShapes(layout.bounds, rng, this.tuning.blobs, interlude);
        const collisions = planMetaphorCollisions(layout.bounds, rng, this.collisionTimes(cue, layout, rng), this.tuning.blobs, interlude);
        const backdrop = planMetaphorBackdrop(layout.bounds, rng, this.tuning.blobs, interlude, { index: cue.lineIndex + 1, time: cue.singStart });
        const figures = planMetaphorFigures(layout.bounds, rng, this.tuning.blobs, interlude, this.layoutAspect);
        // 版面的網點在最底下，線稿在最上面（都是加法，先後不影響結果，只是容量滿了先丟後面的）；小墨滴的 parent 跟著挪
        const shapes = joinMetaphorShapes(backdrop.shapes, blobs, figures.shapes);
        const notes = layoutMetaphorNotes([...backdrop.notes, ...figures.notes], this.glyphs.measureNote);
        // 字形幾何裡先是歌詞的字，後面是註記的字（註記的開始時間是它冒出來的時刻，結束時間是 NOTE_END）
        const entries = [
            ...layout.glyphs.map(glyph => ({ ...glyph, key: glyph.char })),
            ...notes.map(note => ({
                key: METAPHOR_NOTE_PREFIX + note.char, x: note.x, y: note.y, size: note.size, rot: note.rot,
                t0: cue.start + note.born, t1: NOTE_END, accent: false, tint: null as string | null, seed: rng(),
            })),
        ];
        if (entries.length === 0) return { layout, shapes, collisions, mesh: null, texture: null, tinted: false };

        const atlas = buildMetaphorAtlas(this.glyphs, entries.map(entry => entry.key));
        const texture = new THREE.DataTexture(atlas.data, atlas.width, atlas.height, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;

        const count = entries.length;
        const positions = new Float32Array(count * 12);
        const offsets = new Float32Array(count * 8);
        const uvs = new Float32Array(count * 8);
        const times = new Float32Array(count * 8);
        const metas = new Float32Array(count * 12);
        const tints = new Float32Array(count * 12);
        const palette = this.palette ?? resolveMetaphorPalette(this.theme, this.tuning.flip);
        const tintCache = new Map<string, readonly number[]>();
        const tintOf = (color: string | null | undefined): readonly number[] => {
            if (!color) return palette.accent;
            let rgb = tintCache.get(color);
            if (!rgb) tintCache.set(color, rgb = resolveMetaphorKeywordColor(color, palette));
            return rgb;
        };
        const indices: number[] = [];
        // 四個角：左下、右下、右上、左上
        const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        entries.forEach((glyph, index) => {
            const half = (glyph.size * METAPHOR_GLYPH_WORLD) / 2;
            const cos = Math.cos(glyph.rot);
            const sin = Math.sin(glyph.rot);
            const [u0, v0, u1, v1] = atlas.rects.get(glyph.key) ?? [0, 0, 0, 0];
            const tint = tintOf(glyph.tint);
            CORNERS.forEach(([cx, cy], corner) => {
                const vertex = index * 4 + corner;
                positions.set([glyph.x, glyph.y, 0], vertex * 3);
                offsets.set([(cx * cos - cy * sin) * half, (cx * sin + cy * cos) * half], vertex * 2);
                // 圖集資料的第一行是字的上沿
                uvs.set([cx < 0 ? u0 : u1, cy > 0 ? v0 : v1], vertex * 2);
                times.set([glyph.t0, glyph.t1], vertex * 2);
                metas.set([glyph.seed, glyph.accent ? 1 : 0, glyph.size], vertex * 3);
                tints.set(tint, vertex * 3);
            });
            indices.push(index * 4, index * 4 + 1, index * 4 + 2, index * 4, index * 4 + 2, index * 4 + 3);
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 2));
        geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geometry.setAttribute('aTime', new THREE.BufferAttribute(times, 2));
        geometry.setAttribute('aMeta', new THREE.BufferAttribute(metas, 3));
        geometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 3));
        geometry.setIndex(indices);
        const mesh = new THREE.Mesh(geometry, this.glyphMaterial);
        mesh.frustumCulled = false;
        return { layout, shapes, collisions, mesh, texture, tinted: layout.glyphs.some(glyph => glyph.accent) };
    }

    /**
     * 一句歌詞每個 token 的關鍵字顏色（不是關鍵字的是 null）。匹配走各樣式共用的 wordColoring：中日韓按短語包含、英文按詞。
     * 「關鍵字著色」關著、主題沒有關鍵字時全是 null。
     */
    private keywordTints(tokens: readonly MetaphorToken[]): Array<string | null> {
        const matchers = prepareWordColorMatchers(this.theme.wordColors, this.tuning.keywordColors);
        const none = tokens.map(() => null);
        if (matchers.length === 0) return none;
        const ranges = buildWordColorRangesFromMatchers(tokens.map(token => token.text).join(''), matchers);
        if (ranges.length === 0) return none;
        let offset = 0;
        const spans = tokens.map((token, index) => {
            const span = { key: String(index), timed: !token.space, startOffset: offset, endOffset: offset + token.text.length };
            offset += token.text.length;
            return span;
        });
        const colors = resolveTokenColorMap(spans, ranges);
        return tokens.map((_, index) => colors.get(String(index)) ?? null);
    }

    /** 一個 cue 裡哪幾個時刻對撞：歌詞是隔幾個詞挑一個詞的開唱時刻（卡在詞上），間奏是隔幾秒一次。 */
    private collisionTimes(cue: MetaphorCue, layout: MetaphorLayout, rng: () => number): number[] {
        if (cue.lineIndex >= 0) {
            const onsets = [...new Set(layout.words.map(word => word.t0))].sort((a, b) => a - b);
            const first = Math.floor(rng() * Math.min(3, onsets.length));
            return onsets.filter((_, index) => index >= first && (index - first) % 3 === 0).slice(0, 3);
        }
        const times: number[] = [];
        const end = cue.loop > 0 ? cue.start + cue.loop : cue.end;
        // 迴圈的 cue 裡，最後一次的碎片要在折回去之前散完
        for (let at = cue.start + METAPHOR_COLLISION_APPROACH; at < end - METAPHOR_COLLISION_LIFE && times.length < 12; at += 5 + rng() * 4) times.push(at);
        return times;
    }

    /** 挪到拍上的那組對撞。迴圈的 cue 時間會折回去，對不上拍，不挪。 */
    private snappedCollisions(set: MetaphorSet, cue: MetaphorCue, events: readonly BeatFxEvent[]): MetaphorCollision[] {
        if (cue.loop > 0) return set.collisions;
        if (set.snapped?.from !== events) {
            set.snapped = { from: events, collisions: snapMetaphorCollisions(set.collisions, events, cue.start) };
        }
        return set.snapped.collisions;
    }

    /** 取（沒有就建）一個 cue 的那套東西；只留它和前後相鄰的。 */
    private ensureSet(cueIndex: number): MetaphorSet {
        let set = this.sets.get(cueIndex);
        if (!set) {
            set = this.buildSet(cueIndex);
            this.sets.set(cueIndex, set);
            this.sets.forEach((other, index) => {
                if (Math.abs(index - cueIndex) > 1) {
                    this.disposeSet(other);
                    this.sets.delete(index);
                }
            });
        }
        return set;
    }

    private show(set: MetaphorSet) {
        if (this.shown === set) return;
        if (this.shown?.mesh) this.fieldScene.remove(this.shown.mesh);
        this.shown = set;
        if (set.mesh) this.fieldScene.add(set.mesh);
        this.glyphMaterial.uniforms.uAtlas.value = set.texture;
    }

    private sampleAudio(now: number) {
        const raw = this.options.audioPower.get();
        if (raw > 1) this.audioRaw = true;
        const level = this.paused || !Number.isFinite(raw) ? 0 : Math.min(1, Math.max(0, this.audioRaw ? raw / 255 : raw));
        const dt = this.audioAt > 0 ? Math.min(0.1, (now - this.audioAt) / 1000) : 0.016;
        this.audioAt = now;
        this.audio += (level - this.audio) * (1 - Math.exp(-dt / (level > this.audio ? 0.3 : 0.9)));
    }

    private aim(pose: MetaphorPose) {
        this.camera.fov = pose.fov;
        // 永遠正對畫面：只有平移、遠近和繞視線的滾轉
        this.camera.position.set(pose.x, pose.y, pose.distance);
        this.camera.rotation.set(0, 0, pose.roll);
        this.camera.updateProjectionMatrix();
    }

    private render() {
        if (this.disposed || !this.width || !this.height) return;
        const still = this.staticMode;
        const tuning = this.tuning;
        const time = this.debugTime ?? this.options.currentTime.get();
        const safeTime = Number.isFinite(time) ? Math.max(0, time) : 0;
        const cueIndex = findMetaphorCue(this.program, safeTime);
        const cue: MetaphorCue = this.program.cues[cueIndex];
        this.current = cueIndex;
        const set = this.ensureSet(cueIndex);
        this.show(set);
        // 下一個快到了：等空閒時備好，不在畫幀裡建
        const following = cueIndex + 1;
        if (following < this.program.cues.length && this.program.cues[following].start - safeTime < PREPARE_LEAD && !this.sets.has(following)) this.prepare(following);

        const cueTime = resolveMetaphorCueTime(cue, safeTime);
        const shot = findMetaphorShot(cue, cueTime);
        const fx = resolveMetaphorTransitionFx(this.program, cueIndex, safeTime, this.fx);
        const aspect = this.width / this.height;
        this.aim(still
            ? resolveMetaphorStillPose(set.layout, aspect)
            : resolveMetaphorPose({ shot, layout: set.layout, time: cueTime, aspect, motion: tuning.cameraMotion }));

        // 靜態模式：字照常跟著唱，融球停在這個 cue 開頭的樣子，流場不動，沒有轉場
        const fluidTime = still ? cue.start : safeTime;
        this.sampleAudio(performance.now());
        const audio = still ? 0 : this.audio;
        const glyph = this.glyphMaterial.uniforms;
        glyph.uTime.value = safeTime;
        glyph.uReveal.value = resolveMetaphorReveal(cue, safeTime);
        glyph.uMelt.value = resolveMetaphorMelt(cue, safeTime);
        glyph.uPop.value = still ? 0 : 1;
        if (set.mesh) set.mesh.visible = this.showText;

        // 線稿一筆一筆冒出來；靜態模式直接是畫完的樣子
        let count = writeMetaphorShapes(set.shapes, fluidTime, audio, tuning.flow, this.shapeData, still ? Number.POSITIVE_INFINITY : safeTime - cue.start);
        if (!still) {
            if (this.showText) count = writeMetaphorPairs(set.layout.glyphs, safeTime, this.shapeData, count);
            // 智慧動感的「湮滅對撞」：對撞挪到拍上，平常的拍從對撞點放小環。沒就緒、關著時走原來的那一組
            const strength = isBeatFxReady() ? getBeatEffectStrength(BEAT_EFFECT_IDS.metaphorAnnihilation) : 0;
            const events = strength > 0 ? getBeatFxEvents() : null;
            const collisions = events ? this.snappedCollisions(set, cue, events) : set.collisions;
            count = writeMetaphorCollisions(collisions, cueTime, this.shapeData, count);
            if (events) count = writeMetaphorBeatRings(collisions, events, safeTime, cueTime - safeTime, strength, getBeatFxTrackScale(), this.shapeData, count);
        }
        // 和流場一樣每秒 8 格地跳
        this.shapeMaterial.uniforms.uTime.value = Math.floor(fluidTime * 8) / 8;
        glyph.uShakeTime.value = Math.floor(fluidTime * 8) / 8;
        glyph.uWobble.value = WOBBLE * tuning.flow;
        this.shapeMaterial.uniforms.uWobble.value = WOBBLE * tuning.flow;
        this.shapeGeometry.instanceCount = count;
        // 只傳這一幀寫了的那一段
        if (count > 0) {
            this.shapeBuffer.addUpdateRange(0, count * METAPHOR_SHAPE_STRIDE);
            this.shapeBuffer.needsUpdate = true;
        }

        const develop = this.developMaterial.uniforms;
        develop.uTime.value = fluidTime;
        develop.uFlow.value = still ? tuning.flow * 0.5 : tuning.flow * (1 + audio * 0.6);
        develop.uGrain.value = tuning.grain;
        develop.uDot.value = DOT_SIZE * tuning.halftone;
        develop.uAngle.value = still ? 30 * DEG : shot.screenAngle;
        develop.uFlood.value = still ? 0 : fx.flood;
        develop.uInvert.value = !still && shot.invert ? 1 : 0;
        develop.uSeed.value = still ? 0.37 : shot.seed;

        this.renderer.setRenderTarget(this.fieldTarget);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear();
        this.renderer.render(this.fieldScene, this.camera);
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.developScene, this.developCamera);
    }

    private frame = () => {
        this.raf = 0;
        if (this.disposed) return;
        this.render();
        if (!this.paused && this.debugTime === null) this.raf = requestAnimationFrame(this.frame);
    };
}
