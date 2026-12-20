// Copyright (c) 2026 chthollyphile
import type { MotionValue } from 'framer-motion';
import type { Container } from 'pixi.js';
import type { LyricRenderScale, Theme } from '../../../types';
import { BEAT_EFFECT_IDS } from '../../../services/beatFx/beatEffects';
import {
    getBeatEffectStrength,
    getBeatFxEvents,
    getBeatFxIntensities,
    getBeatFxRotationSign,
    getBeatFxTrackScale,
    isBeatFxReady,
} from '../../../services/beatFx/beatFxLive';
import { resolveLucideIconNames } from '../../../services/lucideIconResolver';
import { resolveLyricPixelRatio } from '../../../utils/lyricRenderQuality';
import { beatImpact, downbeatImpact } from '../../../stores/motionSignals';
import { loadPixi } from '../pixi/loadPixi';
import { linkPixiPrograms } from '../pixi/pixiProgramLinks';
import { makePixiContext } from '../pixi/pixiWebGLContext';
import { destroyPixiContainerChildren } from '../pixi/pixiDisplayResources';
import { PixiSceneCache } from '../pixiSceneCache';
import { PixiSongSwap } from '../pixiSongSwap';
import { HanabiCreditsLayer, type HanabiCreditsMetadata } from './hanabiCreditsLayer';
import { findHanabiParagraphIndexAtTime, type HanabiProgram } from './hanabiProgram';
import { applyHanabiLayerFrame, buildHanabiSceneEntry, destroyHanabiSceneEntry, hanabiSpinDirection, type HanabiSceneEntry } from './hanabiSceneEntry';
import { resolveHanabiSceneFrames } from './hanabiSceneFrames';
import { HanabiSkyLayer } from './hanabiSky';
import { changedHanabiKeys, HANABI_OVERLAY_KEYS, requiresHanabiSceneRebuild, resolveHanabiBaseResolution } from './hanabiTuning';
import { createBloomFilter, type BloomFilter } from '../pixi/bloomFilter';
import { rescaleBeatEnvelope, resolveHanabiBeatPulse } from './hanabiBeatFx';
import { resolveHanabiChorusWeight, resolveHanabiScreenBloomStrength } from './hanabiScreenBloom';
import { createHanabiTextures } from './mg/textures';
import { setHanabiGlyphTextureLimit } from './text/glyphs';
import type { HanabiBeatSource } from './scene';
import { buildHanabiOverlay } from './overlay';
import type { HanabiTextures, HanabiTuning, PixiModule } from './types';

// src/components/visualizer/hanabi/createHanabiPixiRuntime.ts
// 花火的 Pixi 執行時：建一次，換歌就地交接（pixiRuntimeHost.ts）。每幀只讀 currentTime 這個 MotionValue，
// 按 hanabiSceneFrames 決定畫哪幾個段落場景，場景快取當前段 ±1（同繪光），一幀最多做一件貴的事
// （建一個場景 / 備一個馬上要出場的鏡頭 / 建片尾卡 / 銷燬一個被換下的場景）。粒子紋理整個執行時共用（解析度變了重畫）。
// 層級：夜空底 → 段落場景 → 片尾卡 → 畫框。
// 智慧動感模式（hanabiBeatFx.ts）：節拍表裝好、效果開著時，「隨拍開花」把節拍表交給在畫的場景，「隨拍推鏡」把拍的包絡
// 套在整個場景層上（以畫面中心推近、左右輕擺）。靜態模式下兩個都不放。
// 全屏輝光（hanabiScreenBloom.ts）：整體輝光 + 副歌輝光 × 副歌權重，掛在場景層上（夜空底與片尾卡不進），強度為 0 時摘掉。
// 解析度與抗鋸齒（#929）：外殼把合出來的倍數與抗鋸齒傳進來；倍數就地改（同窗口縮放：渲染器立刻跟上，場景防抖重建），
// 抗鋸齒只能建上下文時定，變了由外殼重建執行時。

/** 一首歌的全部輸入；seed 變了才是真正的換歌。 */
export interface HanabiSongContext {
    seed: string | number | undefined;
    program: HanabiProgram;
    theme: Theme;
}

export interface HanabiRuntimeOptions {
    host: HTMLDivElement;
    song: HanabiSongContext;
    tuning: HanabiTuning;
    currentTime: MotionValue<number>;
    staticMode: boolean;
    showText: boolean;
    paused: boolean;
    metadata: HanabiCreditsMetadata;
    /** 解析度倍數（乘在 resolveBaseResolution 上）；預覽傳 1。 */
    renderScale: LyricRenderScale;
    /** MSAA：建上下文時定，原來寫死關著。 */
    antialias: boolean;
    signal?: AbortSignal;
}

/** 場景要重建時等多久（滑塊拖動、視窗拖拽縮放時不每幀重建）。 */
const REBUILD_DEBOUNCE_MS = 220;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
/** 夜空不透明度到這裡以上，配色按深色底算（紙白字、亮色描邊）。 */
const DARK_SKY = 0.5;
const NIGHT_BACKGROUND = '#0b0d24';

/** 實際的渲染倍率：花火自己的畫素密度（resolveHanabiBaseResolution）乘上使用者選的解析度倍數（>1 時封頂 3，見 utils/lyricRenderQuality.ts）。 */
const resolveRenderResolution = (devicePixelRatio: number, scale: LyricRenderScale) => (
    resolveLyricPixelRatio(resolveHanabiBaseResolution(devicePixelRatio), scale)
);

export class HanabiPixiRuntime {
    private readonly sceneCache = new PixiSceneCache<HanabiSceneEntry>({
        count: () => this.options.song.program.paragraphs.length,
        build: index => {
            const entry = this.buildEntry(this.options.song, index);
            this.sceneLayer.addChild(entry.holder);
            return entry;
        },
        destroy: entry => destroyHanabiSceneEntry(entry),
        detach: entry => entry.holder.parent?.removeChild(entry.holder),
    });
    private readonly songSwap = new PixiSongSwap<HanabiSongContext, HanabiSceneEntry>({
        stage: song => this.stageSong(song),
        commit: (song, staged) => this.commitSong(song, staged),
        discard: entry => destroyHanabiSceneEntry(entry),
    });
    private activeIndex = -1;
    private destroyed = false;
    private resizeObserver: ResizeObserver | null = null;
    private width = 0;
    private height = 0;
    private renderResolution = 1;
    private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
    private rebuildDue = false;
    /** 場景、片尾卡、畫框用的主題：夜空夠深時背景色換成夜色，配色按深色底取。 */
    private sceneTheme: { source: Theme; dark: boolean; theme: Theme } | null = null;

    private textures: HanabiTextures | null = null;
    private texturesResolution = 0;
    /** 解析度變了換下來的紋理：還被已建好的場景用著，等場景都換掉後再放。 */
    private readonly retiredTextures: HanabiTextures[] = [];
    /** 上一次重建之後，換下來的紋理可以放了。 */
    private texturesReleasable = false;

    /** 全屏輝光：第一次需要時才建；濾鏡區域固定為整個畫面（隨內容包圍盒變會讓降取樣網格跟著抖）。 */
    private screenBloom: BloomFilter | null = null;
    private screenBloomArea: import('pixi.js').Rectangle | null = null;

    /** 每幀交給場景的「隨拍開花」輸入（就地改，不分配）。 */
    private readonly beatSource: HanabiBeatSource = { events: [], strength: 0, trackScale: 1 };

    private sky!: HanabiSkyLayer;
    private sceneLayer!: Container;
    private overlayLayer!: Container;
    private credits!: HanabiCreditsLayer;

    private constructor(
        private readonly pixi: PixiModule,
        private readonly options: HanabiRuntimeOptions,
        private readonly app: import('pixi.js').Application,
    ) { }

    static async create(options: HanabiRuntimeOptions) {
        const pixi = await loadPixi();
        const contextOptions = {
            // 畫布透明：夜空不透明度小於 1 時 folia 的共享背景要透出來。
            backgroundAlpha: 0,
            antialias: options.antialias,
            powerPreference: 'high-performance',
        } as const;
        const context = await makePixiContext(pixi, contextOptions, options.signal);
        const app = new pixi.Application();
        const width = Math.max(options.host.clientWidth, MIN_WIDTH);
        const height = Math.max(options.host.clientHeight, MIN_HEIGHT);
        const resolution = resolveRenderResolution(window.devicePixelRatio, options.renderScale);
        await app.init({
            width,
            height,
            ...contextOptions,
            ...context,
            autoDensity: true,
            resolution,
            autoStart: false,
            sharedTicker: false,
            preference: 'webgl',
        });
        if (app.renderer.type !== pixi.RendererType.WEBGL) {
            app.destroy({ removeView: true });
            throw new Error('Hanabi requires WebGL');
        }
        // 字形圖集按物理畫素封頂時要知道 GPU 單張紋理能多大。
        const gl = (app.renderer as { gl?: WebGLRenderingContext | WebGL2RenderingContext }).gl;
        if (gl) setHanabiGlyphTextureLimit(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
        const runtime = new HanabiPixiRuntime(pixi, options, app);
        runtime.renderResolution = resolution;
        runtime.sky = new HanabiSkyLayer(pixi);
        runtime.sceneLayer = new pixi.Container();
        // 交叉漸變時兩個段落場景疊放，按段落順序排。
        runtime.sceneLayer.sortableChildren = true;
        runtime.overlayLayer = new pixi.Container();
        runtime.credits = new HanabiCreditsLayer(pixi);
        app.stage.addChild(runtime.sky.view, runtime.sceneLayer, runtime.credits.holder, runtime.overlayLayer);

        if (options.signal?.aborted) {
            runtime.destroy();
            throw new DOMException('Hanabi runtime creation was cancelled', 'AbortError');
        }
        await runtime.install();
        if (options.signal?.aborted) {
            runtime.destroy();
            throw new DOMException('Hanabi runtime creation was cancelled', 'AbortError');
        }
        return runtime;
    }

    /** 第一幀分幾步做（同繪光）：建上下文後另起一個任務建第一個場景並連結著色器，之後畫布才放上頁面。 */
    private async install() {
        await new Promise((resolve) => { window.setTimeout(resolve); });
        if (this.options.signal?.aborted) return;
        this.resizeToHost(true);
        this.renderFrame();
        await linkPixiPrograms(this.pixi, this.app.renderer, this.app.stage, 'Hanabi', this.options.signal);
        if (this.options.signal?.aborted) return;
        this.options.host.appendChild(this.app.canvas);
        this.app.canvas.style.cssText = 'width:100%;height:100%;display:block';
        this.app.ticker.add(this.renderFrame);
        this.resizeObserver = new ResizeObserver(() => {
            if (this.destroyed || !this.resizeToHost(false)) return;
            if (this.options.paused) this.renderOnce();
        });
        this.resizeObserver.observe(this.options.host);
        this.app.renderer.render(this.app.stage);
        if (!this.options.paused) this.app.start();
    }

    /** 尺寸沒變返回 false。渲染器立刻跟上，場景（尺寸烘焙在裡面）防抖重建。 */
    private resizeToHost(immediate: boolean) {
        if (this.destroyed) return false;
        const width = Math.max(this.options.host.clientWidth, MIN_WIDTH);
        const height = Math.max(this.options.host.clientHeight, MIN_HEIGHT);
        const resolution = resolveRenderResolution(window.devicePixelRatio, this.options.renderScale);
        if (width === this.width && height === this.height && resolution === this.renderResolution) return false;
        this.width = width;
        this.height = height;
        this.renderResolution = resolution;
        this.app.renderer.resize(width, height, resolution);
        this.drawOverlay();
        if (immediate) this.rebuildDue = true;
        else this.scheduleRebuild();
        return true;
    }

    private scheduleRebuild() {
        if (this.rebuildTimer !== null) clearTimeout(this.rebuildTimer);
        this.rebuildTimer = setTimeout(() => {
            this.rebuildTimer = null;
            if (this.destroyed) return;
            this.rebuildDue = true;
            if (this.options.paused) this.renderOnce();
        }, REBUILD_DEBOUNCE_MS);
    }

    private themeFor(theme: Theme) {
        const dark = !this.options.tuning.textOnly && this.options.tuning.sky >= DARK_SKY;
        if (this.sceneTheme?.source !== theme || this.sceneTheme.dark !== dark) {
            this.sceneTheme = { source: theme, dark, theme: dark ? { ...theme, backgroundColor: NIGHT_BACKGROUND } : theme };
        }
        return this.sceneTheme.theme;
    }

    private texturesNow() {
        if (!this.textures || this.texturesResolution !== this.renderResolution) {
            if (this.textures) this.retiredTextures.push(this.textures);
            this.textures = createHanabiTextures(this.pixi, this.renderResolution);
            this.texturesResolution = this.renderResolution;
        }
        return this.textures;
    }

    private drawOverlay() {
        destroyPixiContainerChildren(this.overlayLayer);
        const { tuning } = this.options;
        if (!tuning.overlayFrame || tuning.textOnly || this.width === 0) return;
        this.overlayLayer.addChild(buildHanabiOverlay(
            this.pixi,
            this.width,
            this.height,
            this.themeFor(this.options.song.theme),
            tuning.colorMode,
            this.renderResolution,
        ));
    }

    private buildEntry(song: HanabiSongContext, index: number) {
        return buildHanabiSceneEntry(this.pixi, {
            width: this.width,
            height: this.height,
            resolution: this.renderResolution,
            program: song.program,
            theme: this.themeFor(song.theme),
            tuning: this.options.tuning,
            textures: this.texturesNow(),
            showText: this.options.showText,
            motifs: this.motifs(),
            songTitle: this.options.metadata.title?.trim() || null,
            songArtist: this.options.metadata.artist?.trim() || null,
            icons: this.iconsFor(song.theme),
        }, index);
    }

    /** 拼貼的字樣：曲名在前，再是 HANABI / 花火（沒有關鍵詞時重複字用它們）。 */
    private motifs() {
        const title = this.options.metadata.title?.trim();
        return [...(title ? [title] : []), 'HANABI', '花火'];
    }

    /** 主題圖示裡已經載入好的那些（外殼在建執行時與換歌前載入）；一個都沒有時拼貼用花。 */
    private iconsFor(theme: Theme) {
        return resolveLucideIconNames(theme.lyricsIcons);
    }

    private clearScenes() {
        this.sceneCache.clear();
        this.activeIndex = -1;
    }

    /**
     * 換下來的紋理只在解析度變化時出現，而解析度變化總會跟著一次重建：重建清掉快取場景與片尾卡之後（換歌換下、
     * 還沒銷燬完的場景也放完），就沒有誰再用它們了。重建之前（防抖期間）舊場景還在畫，不能放。
     */
    private releaseRetiredTextures() {
        if (!this.texturesReleasable || this.sceneCache.hasRetired || this.songSwap.active) return;
        this.texturesReleasable = false;
        this.retiredTextures.splice(0).forEach(textures => textures.destroy());
    }

    private renderFrame = () => {
        if (this.destroyed) return;
        const time = this.options.currentTime.get();
        this.songSwap.advance();
        if (this.rebuildDue) {
            this.rebuildDue = false;
            this.songSwap.dropStaged();
            this.clearScenes();
            this.credits.invalidate();
            // 解析度變了就在這裡換紋理：用舊紋理的場景剛清掉。
            this.texturesNow();
            if (this.retiredTextures.length > 0) this.texturesReleasable = true;
        }
        const { program, theme } = this.options.song;
        const { tuning } = this.options;
        this.sky.update(theme, tuning.textOnly ? 0 : tuning.sky, this.width, this.height);
        const frames = resolveHanabiSceneFrames(program, time, !this.options.staticMode);
        let builtThisFrame = false;
        if (frames.activeIndex !== this.activeIndex) {
            this.activeIndex = frames.activeIndex;
            this.sceneCache.prune(frames.activeIndex, new Set(frames.layers.map(layer => layer.index)));
        }
        frames.layers.forEach(layer => {
            if (!this.sceneCache.has(layer.index)) {
                this.sceneCache.ensure(layer.index);
                builtThisFrame = true;
            }
        });

        const creditsFrame = this.credits.resolveFrame(time, program, this.options.metadata);
        if (!builtThisFrame && !this.songSwap.active) {
            // 一幀只做一件貴的事，按優先順序：釋放換下的場景 → 備好馬上要出場的鏡頭 → 預建下一段 → 片尾卡 → 預建上一段。
            const next = frames.activeIndex + 1;
            const previous = frames.activeIndex - 1;
            if (this.sceneCache.hasRetired) {
                this.sceneCache.drainRetired();
            } else if (this.prepareShots(time)) {
                // 畫了一個鏡頭的字形圖集，或建了它的煙花池、裝飾件與拼貼。
            } else if (next < program.paragraphs.length && !this.sceneCache.has(next)) {
                this.sceneCache.ensure(next);
            } else if (this.credits.needsBuild(time, program, this.options.metadata)) {
                this.credits.build(this.creditBuildContext(theme));
            } else if (previous >= 0 && !this.sceneCache.has(previous)) {
                this.sceneCache.ensure(previous);
            }
        }
        if (creditsFrame.active && !this.credits.built && this.credits.hasMetadata(this.options.metadata)) {
            this.credits.build(this.creditBuildContext(theme));
        }
        this.releaseRetiredTextures();

        const beats = this.readBeatSource();
        this.applyBeatPulse();
        this.applyScreenBloom(time);

        const lyricAlpha = creditsFrame.active ? creditsFrame.lyricAlpha : 1;
        const lyricBlur = creditsFrame.active ? creditsFrame.lyricBlur : 0;
        const blurResolution = this.renderResolution * 0.5;
        const spinTurn = tuning.textOnly ? 0 : tuning.spin * hanabiSpinDirection(program.seed);
        this.sceneCache.forEach((entry, index) => {
            const layer = frames.layers.find(candidate => candidate.index === index);
            const alpha = (layer?.alpha ?? 0) * lyricAlpha;
            entry.holder.visible = alpha > 0.002;
            if (!entry.holder.visible || !layer) return;
            entry.scene.update(time, beats);
            applyHanabiLayerFrame(this.pixi, entry, {
                alpha,
                scale: layer.scale,
                blur: Math.max(layer.blur, lyricBlur),
                y: layer.y,
                // 段落轉場的旋轉跟著「旋轉」設定與整首歌的旋轉方向走；僅顯示歌詞文字時不轉。
                rotation: layer.rotation * spinTurn,
            }, { width: this.width, height: this.height }, blurResolution);
        });
        this.credits.update(time, creditsFrame, this.width, this.height);
    };

    /** 快取裡的場景（當前段與預建好的下一段）誰有馬上要出場的鏡頭就備一個；做了返回 true。 */
    private prepareShots(time: number) {
        let done = false;
        this.sceneCache.forEach(entry => {
            if (!done) done = entry.scene.prepare(time);
        });
        return done;
    }

    /** 「隨拍開花」這一幀的輸入；節拍表沒裝好、效果關著、靜態模式時為 null。 */
    private readBeatSource(): HanabiBeatSource | null {
        if (this.options.staticMode || this.options.tuning.textOnly || !isBeatFxReady()) return null;
        const strength = getBeatEffectStrength(BEAT_EFFECT_IDS.hanabiBeatBursts);
        if (strength <= 0) return null;
        this.beatSource.events = getBeatFxEvents();
        this.beatSource.strength = strength;
        this.beatSource.trackScale = getBeatFxTrackScale();
        return this.beatSource;
    }

    /** 全屏輝光：強度為 0 時摘掉 filter，否則掛上並按畫面尺寸固定濾鏡區域。 */
    private applyScreenBloom(time: number) {
        const { tuning, song } = this.options;
        const strength = resolveHanabiScreenBloomStrength(tuning.bloom, tuning.chorusBloom, resolveHanabiChorusWeight(song.program.chorus, time));
        if (strength <= 0.01) {
            if (this.sceneLayer.filters?.length) this.sceneLayer.filters = [];
            return;
        }
        if (!this.screenBloom) {
            // 亮部才進 bloom（字的白、煙花、貼紙的白邊），閾值比煙花層自己的輝光高，畫面不至於整片發灰。
            this.screenBloom = createBloomFilter(this.pixi, { strength, threshold: 0.5, knee: 0.3, levels: 5, spread: 0.85, tint: [1, 0.95, 0.98], padding: 0 });
            // 滿解析度：預設 1 時 1.5× / 2× 屏上整層字會先畫成 1× 再拉伸，開著輝光時字會糊。
            this.screenBloom.resolution = 'inherit';
            // 抗鋸齒跟隨畫布（樣式的抗鋸齒設定，跟隨全域性或單獨指定）：Pixi 的預設是 off，開著輝光時整層字和色塊
            // 先畫進的那張離屏紋理就吃不到畫布的 MSAA。
            this.screenBloom.antialias = 'inherit';
            this.screenBloomArea = new this.pixi.Rectangle();
        }
        this.screenBloom.options.strength = strength;
        this.screenBloomArea!.x = 0;
        this.screenBloomArea!.y = 0;
        this.screenBloomArea!.width = this.width;
        this.screenBloomArea!.height = this.height;
        this.sceneLayer.filterArea = this.screenBloomArea!;
        if (!this.sceneLayer.filters?.includes(this.screenBloom)) this.sceneLayer.filters = [this.screenBloom];
    }

    /** 「隨拍推鏡」：整個場景層以畫面中心推近、左右輕擺；沒有拍時復原。 */
    private applyBeatPulse() {
        const strength = this.options.staticMode || this.options.tuning.textOnly || !isBeatFxReady()
            ? 0
            : getBeatEffectStrength(BEAT_EFFECT_IDS.hanabiBeatPulse);
        this.sceneLayer.pivot.set(this.width / 2, this.height / 2);
        this.sceneLayer.position.set(this.width / 2, this.height / 2);
        if (strength <= 0) {
            this.sceneLayer.scale.set(1);
            this.sceneLayer.rotation = 0;
            return;
        }
        const clock = getBeatFxIntensities();
        const pulse = resolveHanabiBeatPulse(
            rescaleBeatEnvelope(beatImpact.get(), clock.beat, strength),
            rescaleBeatEnvelope(downbeatImpact.get(), clock.downbeat, strength),
            getBeatFxRotationSign(),
        );
        this.sceneLayer.scale.set(pulse.scale);
        this.sceneLayer.rotation = pulse.rotation;
    }

    private creditBuildContext(theme: Theme) {
        return {
            width: this.width,
            height: this.height,
            resolution: this.renderResolution,
            theme: this.themeFor(theme),
            metadata: this.options.metadata,
            tuning: this.options.tuning,
            textures: this.texturesNow(),
            icons: this.iconsFor(theme),
        };
    }

    renderOnce() {
        if (this.destroyed || !this.app.canvas.isConnected) return;
        this.renderFrame();
        if (this.destroyed) return;
        this.app.renderer.render(this.app.stage);
    }

    /**
     * 換歌：新歌當前段落的場景在第一幀建好（舊歌還在畫），第二幀切過去；換下的場景之後一幀銷燬一個。
     * 不是真正的換歌（同一個 seed：主題改了、歌詞晚到）、暫停中、還沒有畫面時直接替換。
     */
    swapSong(next: HanabiSongContext, signal?: AbortSignal): Promise<void> {
        if (this.destroyed) return Promise.resolve();
        if (
            next.seed === this.options.song.seed
            || this.songSwap.active
            || this.width === 0
            || this.sceneCache.size === 0
            || this.options.paused
            || signal?.aborted
        ) {
            this.commitSong(next, null);
            if (this.options.paused) this.renderOnce();
            return Promise.resolve();
        }
        return this.songSwap.begin(next, signal);
    }

    /** 交接的第一幀：離屏建好新歌當前段落的場景（不進快取，舊歌的場景被換下時它不受影響）。 */
    private stageSong(song: HanabiSongContext) {
        const index = findHanabiParagraphIndexAtTime(song.program, this.options.currentTime.get());
        if (index < 0 || index >= song.program.paragraphs.length) return null;
        const entry = this.buildEntry(song, index);
        entry.holder.visible = false;
        this.sceneLayer.addChild(entry.holder);
        return entry;
    }

    private commitSong(next: HanabiSongContext, staged: HanabiSceneEntry | null) {
        const themeChanged = next.theme !== this.options.song.theme;
        this.options.song = next;
        if (staged) {
            this.sceneCache.retireAll();
            this.sceneCache.adopt(staged.index, staged);
            this.activeIndex = staged.index;
        } else {
            this.clearScenes();
        }
        this.credits.invalidate();
        if (themeChanged) this.drawOverlay();
    }

    /** 就地應用 tuning：夜空每幀現讀，畫框按需重畫，烘焙進場景的欄位（含夜空深淺換配色）防抖重建。 */
    setTuning(tuning: HanabiTuning) {
        if (this.destroyed || tuning === this.options.tuning) return;
        const previous = this.options.tuning;
        this.options.tuning = tuning;
        const darkChanged = (previous.sky >= DARK_SKY) !== (tuning.sky >= DARK_SKY);
        if (changedHanabiKeys(previous, tuning, HANABI_OVERLAY_KEYS) || darkChanged) this.drawOverlay();
        if (requiresHanabiSceneRebuild(previous, tuning) || darkChanged) this.scheduleRebuild();
        if (this.options.paused) this.renderOnce();
    }

    /** 就地換解析度倍數：同窗口縮放，渲染器立刻跟上，場景（字形圖集、粒子紋理按解析度畫）防抖重建。 */
    setRenderScale(scale: LyricRenderScale) {
        if (this.destroyed || scale === this.options.renderScale) return;
        this.options.renderScale = scale;
        // 還沒裝好（第一幀前）時 install 裡的 resizeToHost 會按新倍數來。
        if (this.width === 0) return;
        if (this.resizeToHost(false) && this.options.paused) this.renderOnce();
    }

    setShowText(showText: boolean) {
        if (this.destroyed || showText === this.options.showText) return;
        this.options.showText = showText;
        const apply = (entry: HanabiSceneEntry) => entry.scene.setLayerVisibility({ graphics: true, text: showText, mid: false });
        this.sceneCache.forEach(apply);
        if (this.songSwap.staged) apply(this.songSwap.staged);
        if (this.options.paused) this.renderOnce();
    }

    setStaticMode(staticMode: boolean) {
        if (this.destroyed || staticMode === this.options.staticMode) return;
        this.options.staticMode = staticMode;
        if (this.options.paused) this.renderOnce();
    }

    setSongMetadata(metadata: HanabiCreditsMetadata) {
        if (this.destroyed) return;
        const current = this.options.metadata;
        if (current.title === metadata.title && current.artist === metadata.artist && current.album === metadata.album) return;
        const titleChanged = current.title?.trim() !== metadata.title?.trim() || current.artist?.trim() !== metadata.artist?.trim();
        this.options.metadata = { ...metadata };
        this.credits.invalidate();
        // 曲名、藝人烘焙進了拼貼的開場標題卡與重複字：換了就重建場景（防抖，同一首歌裡一般只在開頭晚到一次）。
        if (titleChanged) this.scheduleRebuild();
        if (this.options.paused) this.renderOnce();
    }

    setPaused(paused: boolean) {
        if (this.destroyed) return;
        this.options.paused = paused;
        if (paused) {
            this.app.stop();
            this.renderOnce();
        } else {
            this.app.start();
        }
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        // 先放掉等交接的人，否則 pixiRuntimeHost 的 drain 迴圈會一直停在這個 promise 上。
        this.songSwap.settle(false);
        if (this.rebuildTimer !== null) clearTimeout(this.rebuildTimer);
        this.rebuildTimer = null;
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.app.stop();
        this.app.ticker.remove(this.renderFrame);
        this.sceneCache.destroyAll();
        this.credits?.destroy();
        this.sky?.destroy();
        if (this.sceneLayer) this.sceneLayer.filters = [];
        this.screenBloom?.destroy();
        this.screenBloom = null;
        if (this.overlayLayer) destroyPixiContainerChildren(this.overlayLayer);
        // 粒子紋理由執行時持有，場景與片尾卡都已銷燬，這裡最後釋放。
        this.textures?.destroy();
        this.retiredTextures.splice(0).forEach(textures => textures.destroy());
        this.app.destroy({ removeView: true }, { children: true });
    }
}
