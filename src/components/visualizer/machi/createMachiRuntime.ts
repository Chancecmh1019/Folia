import * as THREE from 'three';
import type { MotionValue } from 'framer-motion';
import type { AudioBands, Line, LyricRenderQuality, Theme } from '../../../types';
import { getDrumHits, type DrumHits } from '../../../services/analysis/drumHits';
import { BEAT_EFFECT_IDS, smartBeatActive } from '../../../services/beatFx/beatEffects';
import {
    getBeatEffectStrength,
    getBeatFxHeard,
    getBeatFxEvents,
    getBeatFxTrackScale,
    isBeatFxReady,
} from '../../../services/beatFx/beatFxLive';
import { resolveLucideIconNames } from '../../../services/lucideIconResolver';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import {
    createMachiBeatFrame,
    MACHI_BEAT,
    machiDrumHitsAt,
    machiRippleWetness,
    resetMachiBeatFrame,
    resolveMachiDrumRipples,
    resolveMachiNeonPulse,
    resolveMachiSteadyNeonPulse,
    resolveMachiSteadyScreenFlash,
    resolveMachiScreenFlash,
    type MachiBeatFrame,
} from './engine/beatFx';
import { MachiCamera } from './engine/camera';
import { MachiClock } from './engine/clock';
import {
    buildMachiLightningTimes,
    MachiAudioFollower,
    resolveMachiBoardTarget,
    resolveMachiChorus,
    resolveMachiFlicker,
    resolveMachiLightning,
    sameBoardTarget,
    type MachiBoardTarget,
} from './engine/director';
import {
    createMachiEnvironmentState,
    MACHI_DAYLIGHT,
    resolveMachiDaylight,
    resolveMachiEnvironmentLook,
    resolveMachiEnvironmentTarget,
    resolveMachiWeatherKind,
    sameMachiEnvironment,
    stepMachiEnvironment,
    type MachiEnvironmentLook,
    type MachiEnvironmentState,
    type MachiEnvironmentTarget,
} from './engine/environment';
import { MachiGround } from './engine/fx/ground';
import { MachiPost, type MachiAtmosphereFrame } from './engine/fx/post';
import { resolveMachiLens } from './engine/lens';
import { createMachiDegradeState, resolveMachiRenderQuality, stepMachiDegrade, type MachiRenderQuality } from './engine/quality';
import { MachiReflection } from './engine/fx/reflection';
import { compileInto, reportBrokenPrograms, waitForPrograms, yieldToMain } from './engine/programWarmup';
import { MachiWeather } from './engine/fx/weather';
import { MachiColorBlend, MachiMaterials } from './engine/materials';
import { resolveMachiPalette } from './engine/palette';
import { MachiSky } from './engine/sky';
import { MachiSkyLights } from './engine/skyLights';
import { createMachiSnowUniforms, setMachiSnowRoofs } from './engine/snow';
import { resolveMachiSceneId } from './machiTuning';
import { MACHI_SCENES } from './scenes';
import type { MachiScene, MachiSceneContent, MachiSceneContext } from './scenes/types';
import { isGpuAnalysisActive } from '../../../services/analysis/gpuActivity';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import { reportMachiDegrade, withdrawMachiDegrade } from './degradeStatus';
import { reportMachiShownScene, withdrawMachiShownScene } from './shownScene';
import type { MachiCameraView, MachiQuality, MachiSceneId, MachiTuning } from './types';

// src/components/visualizer/machi/createMachiRuntime.ts
// 町景的執行時：一個 WebGL 上下文，建一次；換歌、換主題、換設定、暫停都就地推給它（外殼用 useVisualizerPixiHost 託管）。
// 引擎管渲染器、鏡頭、天光、天氣、溼地面、倒影、後處理、時鐘、編排（牌面、副歌、閃爍、閃電、音訊）和環境（時間與天氣：
// 設定 → 目標，按真即時間漸變過去，天空、天光、人造光、雨雪、路面乾溼、積雪、bloom 都跟著它）；場景（scenes/）
// 管自己的幾何、燈、招牌和會動的東西。換場景只拆舊場景、建新場景，上下文和後處理留著。
// 自己的 requestAnimationFrame 迴圈：暫停時只在鏡頭還在動、顏色還在插值、或外面要求補一幀時出幀，其餘時間不跑。
// 每幀的時間只從 currentTime（歌詞）和 MachiClock（氛圍）讀，不進 React。
// 智慧動感模式（engine/beatFx.ts）：每幀按節拍表與鼓點算出霓虹、漣漪、閃拍的量，漣漪交給地面，其餘隨場景幀交給場景。
// 沒開智慧動感模式、開著「模擬節拍」（tuning.simulatedBeat）時，霓虹隨拍和大屏閃拍按固定節拍走（MACHI_BEAT.steady），沒有漣漪。

export interface MachiSongContext {
    seed: string | number;
    lines: Line[];
    isInstrumental: boolean;
    title: string;
    artist: string;
    album: string;
}

export interface MachiRuntimeOptions {
    host: HTMLDivElement;
    song: MachiSongContext;
    theme: Theme;
    tuning: MachiTuning;
    /** 歌詞畫布的全域性解析度與抗鋸齒擋位（畫質裡選了跟隨全域性的兩項用它）。 */
    renderQuality: LyricRenderQuality;
    currentTime: MotionValue<number>;
    audioPower: MotionValue<number>;
    audioBands: AudioBands;
    paused: boolean;
    staticMode: boolean;
    showText: boolean;
    /** 樣式架小圖、主題樂園預覽：低解析度、不接拖拽。 */
    previewMode: boolean;
    /** 透明模式：不畫天空，天空畫素透出底下的桌面（畫布帶 alpha；切換時外殼重建執行時）。 */
    transparent: boolean;
    /** 自定義視角下拖動停穩了：新視角（相對預設構圖）與它屬於哪個場景，交給外面存進 tuning。 */
    onViewChange?: (view: MachiCameraView, scene: MachiSceneId) => void;
    /** 換上了一個場景（取景控制條按它調視角）。 */
    onSceneShown?: (scene: MachiSceneId) => void;
    /** 主題沒有圖示時招牌上的兜底圖示。 */
    fallbackIcons: readonly string[];
    /** WebGL 上下文丟了：外殼重建執行時。 */
    onContextLost: () => void;
    signal: AbortSignal;
}

const throwIfAborted = (signal: AbortSignal) => {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
};

/** 換主題時只看真正影響畫面的欄位：主題物件在改字型時也會換引用。 */
const themeKey = (theme: Theme) => [
    theme.backgroundColor, theme.primaryColor, theme.accentColor, theme.secondaryColor,
    (theme.wordColors ?? []).map(entry => `${entry.word}=${entry.color}`).join(','),
    (theme.lyricsIcons ?? []).join(','),
    theme.fontStyle, theme.fontFamily ?? '', (theme.fontFamilyStack ?? []).join(','), String(theme.fontWeight ?? ''),
    theme.name ?? '', theme.description ?? '', theme.animationIntensity,
].join('|');

/** 主題的動效強度 → 雨量、閃爍這些氛圍動效的倍數。 */
const INTENSITY_SCALE: Record<Theme['animationIntensity'], number> = { calm: 0.7, normal: 1, chaotic: 1.3 };
/** 每個視窗有車開過的機率，按主題的動效強度。 */
const TRAFFIC_CHANCE: Record<Theme['animationIntensity'], number> = { calm: 0.4, normal: 0.6, chaotic: 0.78 };

/** 自動降級至少隔這麼久才看一次（怎麼判見 engine/quality.ts 的 stepMachiDegrade）。 */
const DEGRADE_WINDOW_MS = 2500;
/** 剛起來、剛換了畫質的這麼久不算：著色器、貼圖還在熱身（新裝的版本快取是冷的），頭幾秒幀時偏高，不是跟不上。 */
const DEGRADE_SETTLE_MS = 10000;

/** 換主題時重畫招牌的防抖（調色時主題一直在變）。 */
const SIGN_REPAINT_DEBOUNCE_MS = 150;
/** 提前多久把下一行畫好。 */
const PREHEAT_LEAD_SECONDS = 2.5;
const DEG = Math.PI / 180;
/** 時間“自動”時多久看一次鍾。 */
const CLOCK_CHECK_MS = 30_000;
/** 換場景的淡出、淡入（秒）。 */
const SCENE_FADE_OUT = 0.18;
const SCENE_FADE_IN = 0.32;

const WHITE = new THREE.Color(1, 1, 1);
const lerpColor = (out: THREE.Color, a: THREE.Color, b: THREE.Color, t: number) => out.copy(a).lerp(b, t);
/** 畫質設定的指紋：設定面板每次給的是新物件，按內容比。 */
const qualityKey = (quality: MachiQuality) => [quality.renderScale, quality.antialias, quality.shadows, quality.reflections, quality.glow, quality.adaptive].join('|');

interface MachiDebugHook {
    setView: (azimuthDeg: number, elevationDeg: number, zoom?: number) => void;
    /** 回到靜止位置（預設構圖或自定義視角）。 */
    resetView: () => void;
    /** 此刻的視角，相對預設構圖。 */
    cameraOffset: () => MachiCameraView;
    renderAt: (songSeconds: number, ambientSeconds?: number) => void;
    /** 從氛圍時間 from 往後找下一輛開到路中間的車，返回那一刻的氛圍時間。 */
    nextCar: (from: number) => number | null;
    /** 改設定（場景、時間、天氣），環境直接跳到目標（不漸變），同步畫一幀。 */
    setTuning: (patch: Partial<MachiTuning>, transition?: boolean) => void;
    environment: () => MachiEnvironmentState;
    /** 智慧動感模式的鼓點改用這一份（null 回到聽到的這首歌的鼓點）：探針裡沒有分離，拿它看漣漪與閃拍。 */
    setDrumHits: (hits: DrumHits | null) => void;
    stats: () => Record<string, number | string>;
    runtime: MachiRuntime;
}

declare global {
    interface Window {
        __machiDebug?: MachiDebugHook;
    }
}

export class MachiRuntime {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    private readonly camera = new MachiCamera();
    private readonly clock = new MachiClock();
    private readonly blend: MachiColorBlend;
    private readonly materials: MachiMaterials;
    private readonly skyLights: MachiSkyLights;
    private readonly sky = new MachiSky();
    private readonly ground: MachiGround;
    private readonly reflection: MachiReflection;
    private readonly post: MachiPost;
    private stage!: MachiScene;
    private stageContext!: MachiSceneContext;
    private stageId!: MachiSceneId;
    private weather!: MachiWeather;
    private readonly snow = createMachiSnowUniforms();
    private environmentTarget: MachiEnvironmentTarget;
    private environment: MachiEnvironmentState;
    private look: MachiEnvironmentLook;
    private environmentDirty = true;
    private clockTimer = 0;
    /** 換場景的淡出淡入：畫面亮度、階段、淡出後要建的場景。 */
    private fade = 1;
    /** building：淡到黑以後建新場景、等它的著色器編好，這期間不出幀（畫布停在黑場上）。 */
    private fadePhase: 'idle' | 'out' | 'building' | 'in' = 'idle';
    private pendingScene: MachiSceneId | null = null;
    /** 起步還沒畫第一幀：不出幀（create 等著色器編好後 start）。 */
    private holding = true;
    /** 黑場裡建新場景的時候換了歌（場景沒變）：建完補一次 swapSong。 */
    private songChangedWhileBuilding = false;
    /** 拆掉時中止：還在等著色器的起步、換場景都停下來。 */
    private readonly lifetime = new AbortController();
    private readonly scratchColor = new THREE.Color();
    private readonly scratchColorB = new THREE.Color();
    private lightningTimes: number[] = [];
    /** 智慧動感模式這一幀的量（每幀就地改寫）與鼓點漣漪的幾圈。 */
    private readonly beat: MachiBeatFrame = createMachiBeatFrame();
    private readonly kickRings = new Float32Array(MACHI_BEAT.ripple.max * 2);
    /** 除錯鉤子給的鼓點（setDrumHits）。 */
    private debugDrumHits: DrumHits | null = null;
    /** 自動降級壓下去了幾格（改了畫質設定就歸零）。 */
    private degrade = 0;
    private renderQuality: MachiRenderQuality;
    private qualityCheckedAt = 0;
    /** 自動降級在兩次檢查之間記著的（重新整理間隔、連著幾次慢、剛降一格時那次的平均幀時）。 */
    private degradeState = createMachiDegradeState();
    /** 視窗所在的屏（尺寸、畫素比、在桌面上的位置）和全域性幀率上限：變了就是挪到了別的屏上或改了上限，重新整理間隔重新推。 */
    private degradeScreen = '';
    /** 這之前的幀不算進自動降級（NaN：還沒開始渲染，第一次檢查時從那一刻起算）。 */
    private settleUntil = Number.NaN;
    /** 最近一次看到 GPU 分析任務（拍點、鼓點分離）在跑的時刻：這段時間的幀不算進自動降級。 */
    private analysisSeenAt = Number.NEGATIVE_INFINITY;
    private size = { width: 1, height: 1 };
    private readonly audio = new MachiAudioFollower();
    private boardTarget: MachiBoardTarget | null = null;
    private chorus = 0;
    private signRepaintTimer = 0;
    /** 後處理的氛圍引數：霧、雲、閃電、霧裡的兩處燈（場景填），每幀更新。 */
    private readonly atmosphere: MachiAtmosphereFrame = {
        time: 0,
        mistColor: new THREE.Color(),
        mistAmount: 0.2,
        cloudColor: new THREE.Color(),
        cloudAmount: 1,
        stars: 0,
        haze: 0,
        lightning: 0,
        glowA: new THREE.Vector4(),
        glowColorA: new THREE.Color(),
        glowB: new THREE.Vector4(),
        glowColorB: new THREE.Color(),
        wind: new THREE.Vector2(),
    };
    private readonly resizeObserver: ResizeObserver;
    private raf = 0;
    private disposed = false;
    private paused: boolean;
    private staticMode: boolean;
    private showText: boolean;
    private song: MachiSongContext;
    private theme: Theme;
    private tuning: MachiTuning;
    private globalQuality: LyricRenderQuality;
    private themeSignature: string;
    private pixelRatio: number;
    private wantsFrame = true;
    private readonly frameTimes: number[] = [];
    private lastFrameAt = 0;
    private lastCalls = 0;
    private checkedProgramCount = 0;
    private lastTriangles = 0;

    /**
     * 建執行時：引擎、場景、著色器分幾段做，中間讓出主執行緒；著色器交給 GPU 在後臺編，編好再畫第一幀
     * （programWarmup.ts）。換樣式的過渡等第一幀（firstFrame.ts），等的這段時間頁面上別的動畫照常走。
     */
    static async create(options: MachiRuntimeOptions) {
        throwIfAborted(options.signal);
        const runtime = new MachiRuntime(options);
        try {
            // 建渲染器、後處理是一段，建場景是另一段：中間先讓一次。
            await yieldToMain();
            throwIfAborted(options.signal);
            const loaded = await runtime.loadScene(resolveMachiSceneId(options.tuning, options.song.seed), options.signal);
            throwIfAborted(options.signal);
            if (!loaded) throw new DOMException('Aborted', 'AbortError');
            runtime.start();
        } catch (error) {
            runtime.destroy();
            throw error;
        }
        return runtime;
    }

    private constructor(private readonly options: MachiRuntimeOptions) {
        this.paused = options.paused;
        this.staticMode = options.staticMode;
        this.showText = options.showText;
        this.song = options.song;
        this.theme = options.theme;
        this.tuning = options.tuning;
        this.globalQuality = options.renderQuality;
        this.themeSignature = themeKey(options.theme);
        this.renderQuality = this.resolveQuality();
        this.pixelRatio = this.renderQuality.pixelRatio;

        // 抗鋸齒交給後處理（場景目標的 MSAA、最後的 FXAA / SMAA、超取樣），畫布本身不開。透明模式下畫布帶 alpha（預乘）。
        this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: options.transparent, powerPreference: 'high-performance', stencil: false });
        this.renderer.setPixelRatio(this.pixelRatio);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.NeutralToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.info.autoReset = false;
        // 著色器出錯的檢查：開發時用 three 自己的（逐個取日誌，慢）；生產建置編好後只查連結狀態（reportBrokenPrograms）。
        this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
        const canvas = this.renderer.domElement;
        canvas.style.position = 'absolute';
        canvas.style.inset = '0';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        // 第一幀畫好之前不露出來（起步分幾段做，沒畫過的畫布是一塊黑）。
        canvas.style.visibility = 'hidden';
        canvas.addEventListener('webglcontextlost', this.onContextLost);
        options.host.appendChild(canvas);

        const sceneId = resolveMachiSceneId(options.tuning, options.song.seed);
        this.blend = new MachiColorBlend(resolveMachiPalette(options.theme, options.song.seed, MACHI_SCENES[sceneId].resolveArt));
        this.materials = new MachiMaterials(this.blend, this.snow);
        this.lightningTimes = buildMachiLightningTimes(options.song.lines);
        this.environmentTarget = this.resolveEnvironmentTarget();
        this.environment = createMachiEnvironmentState(this.environmentTarget);
        this.look = resolveMachiEnvironmentLook(this.environment);
        this.ground = new MachiGround(this.materials, this.blend, this.snow);
        const quality = this.renderQuality;
        this.skyLights = new MachiSkyLights(this.blend, quality.shadowMapSize);
        this.scene.add(this.skyLights.group);
        this.reflection = new MachiReflection(0.06, quality.reflectionScale || 0.3);
        this.ground.uniforms.uReflection.value = this.reflection.target.texture;
        this.ground.setReflections(quality.reflectionScale > 0);
        this.post = new MachiPost(this.renderer, this.scene, this.camera.camera, quality, options.transparent);
        this.scene.background = options.transparent ? null : this.sky.texture;
        this.camera.onCommit = view => this.options.onViewChange?.(view, this.stageId);
        this.camera.onWake = () => this.wake();
        this.camera.setMotion(options.tuning.motion, options.tuning.motionSpeed);
        this.resizeObserver = new ResizeObserver(this.onResize);
        this.resizeObserver.observe(options.host);
        this.resize(options.host.clientWidth, options.host.clientHeight);
        this.clock.paused = this.paused || this.staticMode;
    }

    /** 場景和著色器都好了：接上拖拽和時鐘，畫第一幀，開始迴圈。 */
    private start() {
        this.holding = false;
        this.reportDegrade();
        if (!this.options.previewMode) this.camera.attach(this.renderer.domElement);
        this.clockTimer = window.setInterval(this.onClockCheck, CLOCK_CHECK_MS);
        // 第一幀在 create 裡畫好：換樣式的過渡等它（firstFrame.ts）。
        this.renderFrame(performance.now());
        this.renderer.domElement.style.visibility = '';
        this.wake();
        if (import.meta.env.DEV) this.installDebugHook();
    }

    /** 招牌要的東西：歌、主題、調色盤、字型、圖示。 */
    private sceneContent(palette = resolveMachiPalette(this.theme, this.song.seed, MACHI_SCENES[this.stageId].resolveArt)): MachiSceneContent {
        return {
            song: this.song,
            theme: this.theme,
            palette,
            font: { stack: resolveThemeFontStack(this.theme), weight: resolveThemeFontWeight(this.theme, 700) },
            icons: resolveLucideIconNames(this.theme.lyricsIcons),
            fallbacks: this.options.fallbackIcons,
        };
    }

    /** 建場景（或換場景：先拆舊的）：幾何、燈、招牌進場景樹，溼地面、天氣、鏡頭取景、倒影平面跟著換。同步做完（預覽、除錯鉤子）。 */
    private mountScene(id: MachiSceneId) {
        this.buildStage(id);
        this.fillStage();
    }

    /**
     * 起步和換場景：建場景、讓出一次主執行緒、畫招牌，再把這一幀要用的著色器交給 GPU 編、等它們編好。
     * 中途執行時被拆了返回 false（不拋錯）；signal 中止時拋 AbortError。
     */
    private async loadScene(id: MachiSceneId, signal: AbortSignal = this.lifetime.signal) {
        this.buildStage(id);
        await yieldToMain();
        if (this.disposed) return false;
        throwIfAborted(signal);
        this.fillStage();
        await yieldToMain();
        if (this.disposed) return false;
        throwIfAborted(signal);
        this.compilePrograms();
        await waitForPrograms(this.renderer, signal);
        if (this.disposed) return false;
        reportBrokenPrograms(this.renderer);
        return true;
    }

    /**
     * 把這一幀會用到的著色器都交給 GPU 去編（不等結果）：主場景畫進後處理的 HDR 目標，倒影畫進倒影目標（只有 REFLECT 圖層，
     * 不帶燈），後處理各道 pass 按各自的目標。都要和真正畫時同一個目標，不然編出的變體用不上（programWarmup.ts）。
     */
    private compilePrograms() {
        const camera = this.camera.camera;
        compileInto(this.renderer, this.post.sceneTarget, this.scene, camera, this.scene, object => object.layers.test(camera.layers));
        if (this.renderQuality.reflectionScale > 0) this.reflection.compile(this.renderer, this.scene);
        this.post.compile();
    }

    /** 拆舊場景、建新場景的幾何、燈和天氣（招牌在 fillStage 裡畫）。 */
    private buildStage(id: MachiSceneId) {
        if (this.stage) {
            this.stage.dispose();
            this.weather.group.removeFromParent();
            this.weather.dispose();
        }
        const definition = MACHI_SCENES[id];
        const palette = resolveMachiPalette(this.theme, this.song.seed, definition.resolveArt);
        this.blend.setTarget(palette, !this.stage || this.staticMode);
        this.stageId = id;
        // 新場景按此刻的歌建：建好以前再換的歌由 switchScene 補上。
        this.songChangedWhileBuilding = false;
        this.stageContext = {
            materials: new MachiMaterials(this.blend, this.snow, id),
            blend: this.blend,
            geometryCache: new Map(),
            song: this.song,
            previewMode: this.options.previewMode,
            invalidateShadows: () => this.skyLights.invalidateShadows(),
        };
        const stage = definition.create(this.stageContext);
        this.stage = stage;
        stage.surfaces.road.forEach(surface => { surface.material = this.ground.asphalt; });
        stage.surfaces.lot.forEach(surface => { surface.material = this.ground.concrete; });
        this.ground.uniforms.uPuddleOffset.value.set(stage.puddles.offset[0], stage.puddles.offset[1]);
        this.ground.uniforms.uPuddleAmount.value = stage.puddles.amount;
        this.scene.add(stage.root);
        this.weather = new MachiWeather(
            this.stageContext.materials,
            this.blend,
            stage.weather,
            this.options.previewMode ? { rain: 800, splash: 160, snow: 500 } : { rain: 2000, splash: 560, snow: 1400 },
        );
        this.scene.add(this.weather.group);
        setMachiSnowRoofs(this.snow, stage.weather.roofs);
        this.atmosphere.wind.set(Math.sin(stage.weather.windYaw), Math.cos(stage.weather.windYaw)).multiplyScalar(0.06);
        this.reflection.planeY = stage.reflectionPlaneY;
        this.camera.setFraming(stage.framing, this.customView(id));
    }

    /** 新場景畫上招牌（歌、主題、調色盤、字型、圖示），顏色同步一次，報出換上了哪個場景。 */
    private fillStage() {
        const id = this.stageId;
        reportMachiShownScene(this, id);
        this.options.onSceneShown?.(id);
        this.stage.setContent(this.sceneContent());
        this.boardTarget = null;
        this.environmentDirty = true;
        this.syncColors();
        this.skyLights.invalidateShadows();
        this.wantsFrame = true;
    }

    /**
     * 換場景：先淡出，在黑場裡拆舊建新、等新場景的著色器在後臺編好（loadScene，期間不出幀），再淡入。
     * 正在黑場裡建的時候又要換：記下來，建完接著建。預覽和除錯鉤子直接同步換。
     */
    private requestScene(id: MachiSceneId, immediate = this.options.previewMode) {
        if (immediate && this.fadePhase !== 'building') {
            this.pendingScene = null;
            this.fadePhase = 'idle';
            this.fade = 1;
            this.mountScene(id);
            this.compilePrograms();
            return;
        }
        this.pendingScene = id;
        if (this.fadePhase === 'building') return;
        this.fadePhase = 'out';
        this.wantsFrame = true;
        this.wake();
    }

    /** 黑場裡換場景：建完若又有要換的就接著建，最後淡入。 */
    private async switchScene() {
        try {
            await yieldToMain();
            while (this.pendingScene && !this.disposed) {
                const id = this.pendingScene;
                this.pendingScene = null;
                if (!(await this.loadScene(id))) return;
            }
        } catch (error) {
            if (this.disposed) return;
            console.warn('[Machi] scene switch failed', error);
            // 建壞了就停在這裡：別留著一個永遠沒人建的場景，換歌會一直被它擋住。
            this.pendingScene = null;
        }
        if (this.disposed) return;
        // 黑場裡又換了歌（場景沒變）：新場景是按換歌之前的歌建的，補一次。
        if (this.songChangedWhileBuilding) {
            this.songChangedWhileBuilding = false;
            const palette = resolveMachiPalette(this.theme, this.song.seed, MACHI_SCENES[this.stageId].resolveArt);
            this.blend.setTarget(palette, this.staticMode);
            this.stage.swapSong(this.song, this.sceneContent(palette));
            this.boardTarget = null;
        }
        this.fadePhase = 'in';
        this.wantsFrame = true;
        this.wake();
    }

    /** 推進淡出淡入（真即時間，暫停時也走完）；淡到黑時建新場景。 */
    private stepFade(delta: number) {
        const step = Math.min(delta, 1 / 30);
        if (this.fadePhase === 'out') {
            this.fade = Math.max(0, this.fade - step / SCENE_FADE_OUT);
            if (this.fade === 0) {
                if (this.pendingScene) {
                    // 這一幀先按全黑畫完，下一個任務裡再拆舊建新（switchScene 先讓一次）。
                    this.fadePhase = 'building';
                    void this.switchScene();
                } else {
                    this.fadePhase = 'in';
                }
            }
        } else if (this.fadePhase === 'in') {
            this.fade = Math.min(1, this.fade + step / SCENE_FADE_IN);
            if (this.fade === 1) this.fadePhase = 'idle';
        }
    }

    /** 某個場景的自定義視角；預設視角時是 null。 */
    private customView(id: MachiSceneId) {
        return this.tuning.camera === 'custom' ? this.tuning.views[id] : null;
    }

    /** 正在畫的場景，或淡出後馬上要換上的場景。 */
    private get targetSceneId() {
        return this.pendingScene ?? this.stageId;
    }

    private readonly onContextLost = (event: Event) => {
        event.preventDefault();
        console.warn('[Machi] WebGL context lost, rebuilding the runtime');
        this.stopLoop();
        this.options.onContextLost();
    };

    private readonly onResize = (entries: ResizeObserverEntry[]) => {
        const entry = entries[0];
        if (!entry) return;
        this.resize(entry.contentRect.width, entry.contentRect.height);
        this.wake();
    };

    private resize(width: number, height: number) {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        this.size = { width: w, height: h };
        this.renderer.setSize(w, h, false);
        this.camera.setAspect(w, h);
        this.post.setSize();
        this.reflection.setSize(w * this.pixelRatio, h * this.pixelRatio);
        this.wantsFrame = true;
    }

    /** 畫質設定 + 自動降級的格數 → 實際用的渲染引數。 */
    private resolveQuality(degrade = this.degrade): MachiRenderQuality {
        return resolveMachiRenderQuality(this.tuning.quality, {
            degrade,
            devicePixelRatio: window.devicePixelRatio || 1,
            previewMode: this.options.previewMode,
            global: this.globalQuality,
        });
    }

    /** 把畫質用上：DPR、倒影、陰影、後處理（MSAA、抗鋸齒、bloom / 光條、景深離焦層）。改設定與自動降級都走這裡。 */
    private applyQuality() {
        const quality = this.resolveQuality();
        this.renderQuality = quality;
        this.pixelRatio = quality.pixelRatio;
        this.renderer.setPixelRatio(quality.pixelRatio);
        if (quality.reflectionScale > 0) this.reflection.setScale(quality.reflectionScale, this.size.width * quality.pixelRatio, this.size.height * quality.pixelRatio);
        this.ground.setReflections(quality.reflectionScale > 0);
        this.skyLights.setShadowMapSize(quality.shadowMapSize);
        this.post.setQuality(quality);
        this.resize(this.size.width, this.size.height);
        this.frameTimes.length = 0;
        this.degradeState = { ...this.degradeState, slowChecks: 0 };
        this.settleUntil = performance.now() + DEGRADE_SETTLE_MS;
        this.reportDegrade();
        this.wake();
    }

    /** 幀時一直偏高就在使用者那套畫質之下再壓一格（engine/quality.ts 的順序），只降不升；自動降級關著時不管。 */
    private adaptQuality(now: number) {
        if (this.options.previewMode || !this.tuning.quality.adaptive) return;
        // 剛起來或剛換畫質（熱身）、暫停、視窗在後臺、GPU 分析任務（換歌時的拍點、鼓點分離）佔著 GPU：這段的幀不算，攢的也清掉，回來重新攢。
        if (isGpuAnalysisActive(now)) this.analysisSeenAt = now;
        if (Number.isNaN(this.settleUntil)) this.settleUntil = now + DEGRADE_SETTLE_MS;
        if (now < this.settleUntil || this.clock.paused || document.visibilityState !== 'visible' || now - this.analysisSeenAt < DEGRADE_WINDOW_MS) {
            this.frameTimes.length = 0;
            if (this.degradeState.slowChecks !== 0) this.degradeState = { ...this.degradeState, slowChecks: 0 };
            this.qualityCheckedAt = now;
            return;
        }
        if (now - this.qualityCheckedAt < DEGRADE_WINDOW_MS || this.frameTimes.length < 60) return;
        this.qualityCheckedAt = now;
        // 全域性的幀率上限也算進來：改了上限，一幀應有的間隔跟著變，學到的作廢重新推。
        const { screen } = window;
        const frameRate = useVisualizerSettingsStore.getState().visualizerFrameRate;
        const screenKey = `${screen.width}x${screen.height}@${window.devicePixelRatio}:${(screen as Screen & { availLeft?: number }).availLeft ?? 0},${(screen as Screen & { availTop?: number }).availTop ?? 0}|${frameRate}`;
        if (screenKey !== this.degradeScreen) {
            const changed = this.degradeScreen !== '';
            this.degradeScreen = screenKey;
            this.degradeState = createMachiDegradeState();
            // 中途換了屏或上限：這一段前後兩種間隔混著，較快那一成可能是換之前的，丟掉從現在起重新攢。
            if (changed) {
                this.frameTimes.length = 0;
                return;
            }
        }
        const { state, degrade, average, threshold } = stepMachiDegrade(this.degradeState, this.frameTimes);
        this.degradeState = state;
        if (!degrade) return;
        // 已經壓到底：再要一格也壓不下去了。
        if (this.resolveQuality(this.degrade + 1).degrade <= this.renderQuality.degrade) return;
        this.degrade += 1;
        this.applyQuality();
        console.info(`[Machi] frame time ${average.toFixed(1)} ms (threshold ${threshold.toFixed(1)} ms), degraded ${this.degrade} step(s)`);
    }

    /**
     * 天空、天光、月光 / 太陽的顏色按環境推：夜、黃昏、白天三套之間插值（換時間時經過黃昏，像日落日出），
     * 陰天往灰里拉，積雪時地面反上來的光更亮。結果蓋在調色盤的同名鍵上（MachiColorBlend.setDerived）。
     */
    private applyEnvironmentColors() {
        const { daylight, snowCover } = this.environment;
        const { overcast } = this.look;
        const color = this.scratchColor;
        const other = this.scratchColorB;
        const dusk = MACHI_DAYLIGHT.dusk;
        (['skyTop', 'skyBottom', 'hemiSky', 'hemiGround', 'moon'] as const).forEach(key => {
            if (daylight <= dusk) lerpColor(color, this.blend.raw(key), this.blend.raw(`${key}Dusk`), daylight / dusk);
            else lerpColor(color, this.blend.raw(`${key}Dusk`), this.blend.raw(`${key}Day`), (daylight - dusk) / (1 - dusk));
            // 陰天：去飽和、白天略提亮（一片灰白的天），夜裡壓暗一點。
            const luminance = color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
            other.setRGB(luminance, luminance, luminance).multiplyScalar(key === 'moon' ? 1 : 0.9 + 0.35 * daylight);
            color.lerp(other, overcast * (key === 'moon' ? 0.45 : 0.7));
            if (key === 'hemiGround') color.lerp(other.setRGB(0.55, 0.6, 0.7).multiplyScalar(0.35 + 0.65 * daylight), snowCover * 0.5);
            this.blend.setDerived(key, color);
        });
    }

    /** 插值後的顏色寫回材質、燈、天空、場景。 */
    private syncColors() {
        this.applyEnvironmentColors();
        this.materials.syncColors();
        this.skyLights.sync();
        this.sky.paint(this.blend.get('skyTop'), this.blend.get('skyBottom'));
        this.ground.syncColors();
        this.weather.syncColors();
        this.stage.syncColors();
    }

    private wake() {
        if (this.disposed || this.raf || this.holding || this.fadePhase === 'building') return;
        this.clock.resync();
        this.raf = requestAnimationFrame(this.frame);
    }

    private stopLoop() {
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = 0;
    }

    private readonly frame = (now: number) => {
        this.raf = 0;
        if (this.disposed || this.holding || this.fadePhase === 'building') return;
        this.renderFrame(now);
        // 這一幀裡可能已經有人 wake() 排過下一幀（鏡頭擺位、換場景都會叫醒）：再排一次就多出一條並行的渲染鏈，
        // 每個重新整理週期畫兩遍，而且會越滾越多。
        if (this.raf) return;
        const animating = !this.clock.paused;
        if (animating || this.camera.busy || this.stage.busy || this.wantsFrame || this.environmentMoving || this.fadePhase !== 'idle') {
            this.raf = requestAnimationFrame(this.frame);
        }
    };

    /** 推進一幀並畫出來。 */
    private renderFrame(now: number) {
        this.clock.tick(now);
        this.wantsFrame = false;
        if (this.lastFrameAt > 0) {
            const interval = now - this.lastFrameAt;
            if (interval > 0 && interval < 100) {
                this.frameTimes.push(interval);
                if (this.frameTimes.length > 120) this.frameTimes.shift();
            }
        }
        this.lastFrameAt = now;

        this.stepFade(this.clock.realDelta);
        this.camera.update(this.clock.realDelta, this.clock.delta);
        this.stepEnvironment(this.clock.realDelta);
        if (this.blend.step(this.clock.realDelta) || this.environmentDirty) {
            this.environmentDirty = false;
            this.syncColors();
            this.wantsFrame = true;
        }
        this.direct();

        this.renderer.info.reset();
        if (this.skyLights.moon.shadow.needsUpdate) this.renderer.shadowMap.needsUpdate = true;
        const camera = this.camera.camera;
        // 乾的路面不映倒影、畫質裡關了倒影：都省掉倒影那一遍。
        if (this.environment.wetness > 0.02 && this.renderQuality.reflectionScale > 0) {
            this.reflection.render(this.renderer, this.scene, camera);
            this.ground.uniforms.uReflectMatrix.value.copy(this.reflection.textureMatrix);
        }
        const pixelWorldSize = (camera.top - camera.bottom) / camera.zoom / Math.max(1, this.size.height * this.pixelRatio);
        // 景深按相對預設構圖的縮放走：預設構圖下的微縮感不變，拉近時景深變淺。光圈按 f/8 換算：光圈每大一檔，
        // 清晰的那一層薄一截、離焦圓大一圈（resolveMachiLens）。
        const zoom = camera.zoom / this.camera.defaultView.zoom;
        this.post.render(pixelWorldSize, this.camera.focusDistance, this.atmosphere, {
            focus: this.focusDepth(),
            ...resolveMachiLens(this.tuning, zoom),
            aberration: 0.014,
            vignette: 0.55,
            grain: 0.032,
            fade: this.fade,
        });
        this.adaptQuality(now);
        // 畫的時候才編出來的程式（改了畫質之類）：數目變了就查一遍連結狀態。
        const programCount = this.renderer.info.programs?.length ?? 0;
        if (programCount !== this.checkedProgramCount) {
            this.checkedProgramCount = programCount;
            reportBrokenPrograms(this.renderer);
        }
        this.lastCalls = this.renderer.info.render.calls;
        this.lastTriangles = this.renderer.info.render.triangles;
        this.camera.rendered();
    }

    /** 設定 + 歌（自動天氣按 seed）+ 本地時鐘（自動時間）→ 環境目標。 */
    private resolveEnvironmentTarget(): MachiEnvironmentTarget {
        return resolveMachiEnvironmentTarget(
            resolveMachiDaylight(this.tuning.timeOfDay, new Date()),
            resolveMachiWeatherKind(this.tuning.weather, this.song.seed),
        );
    }

    /** 目標變了（設定、換歌、鍾走到了黃昏）：靜態模式直接跳過去，否則漸變。 */
    private refreshEnvironmentTarget(immediate = this.staticMode) {
        this.environmentTarget = this.resolveEnvironmentTarget();
        if (immediate) {
            this.environment = createMachiEnvironmentState(this.environmentTarget);
            this.look = resolveMachiEnvironmentLook(this.environment);
            this.skyLights.invalidateShadows();
        }
        this.environmentDirty = true;
        this.wantsFrame = true;
        this.wake();
    }

    private readonly onClockCheck = () => {
        if (this.tuning.timeOfDay !== 'auto' || this.disposed) return;
        const daylight = resolveMachiDaylight('auto', new Date());
        if (Math.abs(daylight - this.environmentTarget.daylight) > 1e-3) this.refreshEnvironmentTarget();
    };

    /** 環境按真即時間追目標（暫停時也走完，設定改了能看到結果）；沒在變就什麼都不做。 */
    private stepEnvironment(delta: number) {
        const next = stepMachiEnvironment(this.environment, this.environmentTarget, Math.min(delta, 0.1));
        if (sameMachiEnvironment(next, this.environment)) return;
        this.environment = next;
        this.look = resolveMachiEnvironmentLook(next);
        this.environmentDirty = true;
        // 太陽停下來了：按最終的方向補一次陰影。
        if (next.daylight === this.environmentTarget.daylight) this.skyLights.settleShadows();
    }

    /** 環境還在漸變：暫停時也要繼續出幀。 */
    private get environmentMoving() {
        const target = this.environmentTarget;
        const state = this.environment;
        return state.daylight !== target.daylight || state.rain !== target.rain || state.snow !== target.snow || state.fog !== target.fog
            || state.wetness !== Math.max(target.rain, target.fog * 0.35) || state.snowCover !== target.snow;
    }

    /** 按歌曲時間決定牌面、副歌、閃電；按氛圍時鐘決定閃爍；音訊包絡平滑；場景推一步。 */
    private direct() {
        const songTime = this.options.currentTime.get();
        const beat = this.stepBeat(songTime);
        const lines = this.song.lines;
        const target: MachiBoardTarget = this.showText ? resolveMachiBoardTarget(lines, songTime) : { kind: 'card' };
        const targetChanged = !sameBoardTarget(this.boardTarget, target);
        let preheat: MachiBoardTarget | null = null;
        if (targetChanged) {
            this.boardTarget = target;
            this.wantsFrame = true;
        } else if (target.kind === 'line' && !this.clock.paused) {
            const next = lines[target.index + 1];
            if (next && next.startTime - songTime < PREHEAT_LEAD_SECONDS) preheat = { kind: 'line', index: target.index + 1 };
        }
        const chorusTarget = resolveMachiChorus(lines, target);
        this.chorus += (chorusTarget - this.chorus) * (1 - Math.exp(-this.clock.delta * 2.5));
        if (this.staticMode) this.chorus = chorusTarget;
        const audio = this.clock.paused ? this.audio.step(0, 0) : this.audio.step(this.options.audioPower.get(), this.clock.delta);
        const flicker = this.staticMode ? 1 : resolveMachiFlicker(this.clock.elapsed, this.song.seed);
        const intensity = INTENSITY_SCALE[this.theme.animationIntensity] ?? 1;
        const environment = this.environment;
        const look = this.look;
        const rain = environment.rain * (0.62 + 0.22 * audio + 0.12 * this.chorus) * intensity;
        const camera = this.camera.camera;
        const pixelsPerUnit = (this.size.height * this.pixelRatio) / ((camera.top - camera.bottom) / camera.zoom);
        this.weather.update({
            time: this.clock.elapsed,
            rain,
            snow: environment.snow * (0.75 + 0.25 * intensity),
            wetness: environment.wetness,
            glint: 1 - 0.9 * environment.daylight,
            pixelsPerUnit,
        });
        // 閃電只在下雨時有。
        const lightning = this.staticMode || environment.rain < 0.5 ? 0 : resolveMachiLightning(this.lightningTimes, songTime) * environment.rain;
        this.skyLights.update({ daylight: environment.daylight, sunIntensity: look.sunIntensity, hemiIntensity: look.hemiIntensity, flash: lightning });
        this.post.setGlow(look.bloom * beat.bloom, look.streaks);
        const atmosphere = this.atmosphere;
        atmosphere.lightning = lightning;
        atmosphere.time = this.clock.elapsed;
        const skyBottom = this.blend.get('skyBottom');
        atmosphere.mistColor.copy(skyBottom).multiplyScalar(1.35 - 0.4 * environment.daylight);
        atmosphere.mistAmount = look.mist + 0.06 * Math.min(1, rain);
        // 雲：夜裡是天色裡帶一點月光，白天是偏白的雲，陰天更灰。
        lerpColor(this.scratchColor, skyBottom, this.blend.get('moon'), 0.25).multiplyScalar(0.7);
        this.scratchColorB.copy(skyBottom).lerp(WHITE, 0.55 - 0.25 * look.overcast).multiplyScalar(0.55);
        atmosphere.cloudColor.copy(this.scratchColor).lerp(this.scratchColorB, environment.daylight);
        atmosphere.cloudAmount = look.clouds;
        atmosphere.stars = look.stars;
        atmosphere.haze = look.haze;
        this.ground.uniforms.uTime.value = this.clock.elapsed;
        this.ground.uniforms.uRain.value = environment.rain > 0.02 ? Math.min(1, 0.45 + 0.5 * rain) : 0;
        this.ground.uniforms.uWet.value = environment.wetness;
        this.snow.uMachiSnow.value = environment.snowCover;
        this.snow.uMachiWet.value = environment.wetness;
        this.snow.uMachiViewUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
        this.stage.direct({
            songTime,
            ambientTime: this.clock.elapsed,
            delta: this.clock.delta,
            staticMode: this.staticMode,
            immediate: this.staticMode || this.clock.paused,
            showText: this.showText,
            seed: this.song.seed,
            lines,
            target,
            targetChanged,
            preheat,
            chorus: this.chorus,
            audio,
            flicker,
            rain,
            trafficChance: TRAFFIC_CHANCE[this.theme.animationIntensity] ?? 0.6,
            environment,
            look,
            pixelsPerUnit,
            atmosphere,
            beat,
        });
    }

    /**
     * 智慧動感模式：霓虹隨拍讀整張節拍表、鼓點效果讀這首歌的鼓點，都按聽到的時間取；漣漪交給地面。
     * 靜態模式、暫停（停在霓虹或大屏亮到一半的那幀不留著）、效果關著、拍點 / 鼓點還沒有時都是常態值。
     * 沒開智慧動感模式時，開著「模擬節拍」就讓霓虹隨拍和大屏閃拍按氛圍時鐘上的固定節拍走（engine/beatFx.ts 的
     * MACHI_BEAT.steady），關著就是常態值。
     */
    private stepBeat(songTime: number): MachiBeatFrame {
        const beat = resetMachiBeatFrame(this.beat);
        const idle = this.clock.paused;
        const focus = this.stage.focusPoint;
        if (!smartBeatActive(useVisualizerSettingsStore.getState().smartBeat)) {
            // 沒開智慧動感：沒有鼓點，漣漪清空；開著模擬節拍時霓虹、大屏按固定節拍走。
            resolveMachiDrumRipples(null, 0, 0, this.kickRings);
            this.ground.setKicks(focus.x, focus.z, this.kickRings);
            if (idle || !this.tuning.simulatedBeat) return beat;
            resolveMachiSteadyNeonPulse(this.clock.elapsed, 1, beat);
            resolveMachiSteadyScreenFlash(this.clock.elapsed, 1, beat);
            return beat;
        }
        const neonStrength = idle ? 0 : getBeatEffectStrength(BEAT_EFFECT_IDS.machiNeonPulse);
        const rippleStrength = idle ? 0 : getBeatEffectStrength(BEAT_EFFECT_IDS.machiDrumRipple);
        const flashStrength = idle ? 0 : getBeatEffectStrength(BEAT_EFFECT_IDS.machiScreenFlash);
        const heard = getBeatFxHeard();
        const time = heard.time ?? songTime;
        if (neonStrength > 0 && isBeatFxReady()) {
            resolveMachiNeonPulse(getBeatFxEvents(), time, neonStrength, getBeatFxTrackScale(), beat);
        }
        let hits: DrumHits | null = null;
        if (rippleStrength > 0 || flashStrength > 0) {
            hits = machiDrumHitsAt(this.debugDrumHits ?? getDrumHits(heard.key), time);
        }
        // 光斑的一跳只在乾的地面上（溼的地面上是漣漪）。
        beat.thump = resolveMachiDrumRipples(hits, time, rippleStrength, this.kickRings) * (1 - machiRippleWetness(this.environment.wetness));
        resolveMachiScreenFlash(hits, time, flashStrength, beat);
        this.ground.setKicks(focus.x, focus.z, this.kickRings);
        return beat;
    }

    /** 主題 / 歌換了：按目標調色盤、字型、圖示重畫招牌。 */
    private repaintSigns() {
        window.clearTimeout(this.signRepaintTimer);
        this.signRepaintTimer = 0;
        this.stage.setContent(this.sceneContent());
        this.boardTarget = null;
        this.wantsFrame = true;
    }

    swapSong(song: MachiSongContext) {
        const seedChanged = song.seed !== this.song.seed;
        this.song = song;
        this.lightningTimes = buildMachiLightningTimes(song.lines);
        // 天氣“自動”按歌選：換歌可能換天氣（漸變過去）。
        this.refreshEnvironmentTarget();
        const sceneId = resolveMachiSceneId(this.tuning, song.seed);
        if (sceneId !== this.targetSceneId || (seedChanged && this.stage.rebuildsForSeed)) {
            this.requestScene(sceneId);
        } else if (this.fadePhase === 'building') {
            this.songChangedWhileBuilding = true;
        } else if (!this.pendingScene) {
            const palette = resolveMachiPalette(this.theme, song.seed, MACHI_SCENES[sceneId].resolveArt);
            this.blend.setTarget(palette, this.staticMode);
            this.stage.swapSong(song, this.sceneContent(palette));
            this.boardTarget = null;
        }
        this.wantsFrame = true;
        this.wake();
    }

    setTheme(theme: Theme) {
        const signature = themeKey(theme);
        this.theme = theme;
        if (signature === this.themeSignature) return;
        this.themeSignature = signature;
        this.blend.setTarget(resolveMachiPalette(theme, this.song.seed, MACHI_SCENES[this.stageId].resolveArt), this.staticMode);
        if (this.staticMode) this.syncColors();
        window.clearTimeout(this.signRepaintTimer);
        this.signRepaintTimer = window.setTimeout(() => {
            if (this.disposed) return;
            this.repaintSigns();
            this.wake();
        }, SIGN_REPAINT_DEBOUNCE_MS);
        this.wake();
    }

    /** 對焦深度（離鏡頭的距離）：畫面中心、歌詞屏，或畫面中心往前往後挪。 */
    private focusDepth() {
        const tuning = this.tuning;
        if (tuning.focus === 'lyrics') return this.camera.depthOf(this.stage.focusPoint);
        const center = this.camera.focusDistance;
        return tuning.focus === 'manual' ? center + tuning.focusOffset : center;
    }

    /** 設定變了：場景不同就換場景；時間、天氣漸變到新目標；鏡頭換到這個場景的新視角、開關運鏡；景深下一幀就用新值。 */
    setTuning(tuning: MachiTuning) {
        const previous = this.tuning;
        if (previous === tuning) return;
        this.tuning = tuning;
        if (previous.scene !== tuning.scene) {
            const sceneId = resolveMachiSceneId(tuning, this.song.seed);
            if (sceneId !== this.targetSceneId) this.requestScene(sceneId);
        }
        if (previous.timeOfDay !== tuning.timeOfDay || previous.weather !== tuning.weather) this.refreshEnvironmentTarget();
        this.camera.setCustom(this.customView(this.stageId));
        this.camera.setMotion(tuning.motion, tuning.motionSpeed);
        if (qualityKey(previous.quality) !== qualityKey(tuning.quality)) {
            // 換了畫質設定：自動降級從這套設定重新開始，不拿上一套降級時的平均幀時比。
            this.degrade = 0;
            this.degradeState = { ...this.degradeState, degradedAverage: 0 };
            this.applyQuality();
        }
        this.wantsFrame = true;
        this.wake();
    }

    /** 全域性擋位改了：畫質裡跟隨全域性的兩項跟著變，自動降級從頭算（和改了畫質設定一樣）；兩項都沒跟隨全域性時什麼也不變。 */
    setRenderQuality(renderQuality: LyricRenderQuality) {
        const previous = this.globalQuality;
        if (previous.scale === renderQuality.scale && previous.antialias === renderQuality.antialias) return;
        this.globalQuality = renderQuality;
        const { renderScale, antialias } = this.tuning.quality;
        if (renderScale !== 'global' && antialias !== 'global') return;
        this.degrade = 0;
        this.degradeState = { ...this.degradeState, degradedAverage: 0 };
        this.applyQuality();
    }

    /** 報出自動降級壓了幾格（面板上看）；預覽不降級，不報，免得蓋住播放頁那個。 */
    private reportDegrade() {
        if (!this.options.previewMode) reportMachiDegrade(this, this.renderQuality.degrade);
    }

    setPaused(paused: boolean) {
        this.paused = paused;
        this.clock.paused = this.paused || this.staticMode;
        this.wake();
    }

    setStaticMode(staticMode: boolean) {
        this.staticMode = staticMode;
        if (staticMode) this.refreshEnvironmentTarget(true);
        this.clock.paused = this.paused || this.staticMode;
        this.wake();
    }

    setShowText(showText: boolean) {
        if (this.showText === showText) return;
        this.showText = showText;
        this.boardTarget = null;
        this.wantsFrame = true;
        this.wake();
    }

    /** 暫停時外面要求補一幀（拖進度條、換行）。 */
    renderOnce() {
        this.wantsFrame = true;
        this.wake();
    }

    private installDebugHook() {
        window.__machiDebug = {
            // 除錯時窗格可能在後臺、沒有 requestAnimationFrame：直接同步畫一幀。
            setView: (azimuthDeg, elevationDeg, zoom) => {
                this.camera.placeAt({ azimuth: azimuthDeg * DEG, elevation: elevationDeg * DEG, zoom: zoom ?? this.camera.defaultView.zoom });
                this.renderFrame(performance.now());
            },
            resetView: () => {
                this.camera.placeAtRest();
                this.renderFrame(performance.now());
            },
            cameraOffset: () => this.camera.offset(),
            renderAt: (songSeconds: number, ambientSeconds?: number) => {
                this.options.currentTime.set(songSeconds);
                if (ambientSeconds !== undefined) this.clock.elapsed = ambientSeconds;
                this.renderFrame(performance.now());
            },
            nextCar: from => this.stage.nextCar?.(from, this.song.seed, TRAFFIC_CHANCE[this.theme.animationIntensity] ?? 0.6) ?? null,
            setTuning: (patch, transition = false) => {
                const sceneId = resolveMachiSceneId({ ...this.tuning, ...patch }, this.song.seed);
                if (!transition && sceneId !== this.targetSceneId) this.requestScene(sceneId, true);
                this.setTuning({ ...this.tuning, ...patch });
                if (!transition) this.refreshEnvironmentTarget(true);
                this.renderFrame(performance.now());
            },
            environment: () => ({ ...this.environment }),
            setDrumHits: hits => {
                this.debugDrumHits = hits;
                this.renderFrame(performance.now());
            },
            stats: () => {
                const average = this.frameTimes.length ? this.frameTimes.reduce((sum, value) => sum + value, 0) / this.frameTimes.length : 0;
                return {
                    scene: this.stageId,
                    daylight: Math.round(this.environment.daylight * 100) / 100,
                    weather: resolveMachiWeatherKind(this.tuning.weather, this.song.seed),
                    calls: this.lastCalls,
                    triangles: this.lastTriangles,
                    geometries: this.renderer.info.memory.geometries,
                    textures: this.renderer.info.memory.textures,
                    programs: this.renderer.info.programs?.length ?? 0,
                    frameMs: Math.round(average * 100) / 100,
                    pixelRatio: this.pixelRatio,
                    antialias: this.renderQuality.antialias,
                    samples: this.renderQuality.samples,
                    degrade: this.renderQuality.degrade,
                    showText: this.showText ? 1 : 0,
                };
            },
            runtime: this,
        };
    }

    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.lifetime.abort();
        this.stopLoop();
        window.clearTimeout(this.signRepaintTimer);
        window.clearInterval(this.clockTimer);
        this.resizeObserver.disconnect();
        this.camera.dispose();
        withdrawMachiShownScene(this);
        withdrawMachiDegrade(this);
        const canvas = this.renderer.domElement;
        canvas.removeEventListener('webglcontextlost', this.onContextLost);
        // 起步中途被拆時場景可能還沒建。
        this.stage?.dispose();
        this.weather?.dispose();
        this.materials.dispose();
        this.skyLights.dispose();
        this.reflection.dispose();
        this.post.dispose();
        this.sky.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        canvas.remove();
        if (window.__machiDebug?.runtime === this) delete window.__machiDebug;
    }
}
