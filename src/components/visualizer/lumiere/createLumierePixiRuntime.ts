// Copyright (c) 2026 chthollyphile
import type { MotionValue } from 'framer-motion';
import type { Filter } from 'pixi.js';
import type { AudioBands, LumiereTuning, LyricRenderScale, Theme } from '../../../types';
import { PixiSceneCache } from '../pixiSceneCache';
import { loadPixi } from '../pixi/loadPixi';
import { linkPixiPrograms } from '../pixi/pixiProgramLinks';
import { makePixiContext } from '../pixi/pixiWebGLContext';
import { createLumiereAudioSampler, type LumiereAudioSampler } from './lumiereAudio';
import { findLumiereParagraphIndexAtTime, type LumiereProgram } from './lumiereProgram';
import {
    resolveLumiereBloomLevelDrop,
    resolveLumiereGraphicsResolution,
    resolveLumiereScaledRenderResolution,
    requiresLumiereSceneRebuild,
    toLumiereSceneTuning,
} from './lumiereRuntimeTuning';
import { resolveLumiereSceneFrames } from './lumiereSceneFrames';
import {
    applyLumiereLayerFrame,
    applyLumiereSceneQuality,
    buildLumiereSceneEntry,
    destroyLumiereSceneEntry,
    type LumiereSceneEntry,
    type LumiereSceneQuality,
} from './lumiereSceneEntry';
import { LumiereCreditsLayer } from './lumiereCreditsLayer';
import { LumiereDarkFieldLayer } from './lumiereDarkField';
import { PixiSongSwap } from '../pixiSongSwap';
import { buildLumiereOverlay } from './overlay';
import { createLightSprites, type LightSprites } from './light/sprites';
import type { LumiereSceneTuning } from './types';

// src/components/visualizer/lumiere/createLumierePixiRuntime.ts
// 繪光的 Pixi 執行時：建一次，換歌就地交接（pixiRuntimeHost.ts）。每幀只讀 currentTime 這個 MotionValue，
// 按 lumiereSceneFrames 決定畫哪幾個段落場景，場景快取當前段 ±1（同 tempera），一幀最多做一件貴的事
// （建一個場景 / 建片尾卡 / 銷燬一個被換下的場景）。幀率跟隨全侷限幀（Pixi ticker 走被 frameRateLimiter
// 接管的 requestAnimationFrame）。只支援 WebGL：光場、bloom 都是 GLSL。
// 解析度與抗鋸齒（#929）：外殼把合出來的倍數與抗鋸齒傳進來；倍數就地改（同窗口縮放：渲染器立刻跟上，場景防抖重建），
// 抗鋸齒只能建上下文時定，變了由外殼重建執行時。
type PixiModule = typeof import('pixi.js');

export interface LumiereSongMetadata {
    title?: string | null;
    artist?: string | null;
    album?: string | null;
}

/** 一首歌的全部輸入；identity 變了就交給 swapSong。 */
export interface LumiereSongContext {
    /** 曲目身份；只有它變了才是真正的換歌，其餘欄位變（主題、歌詞晚到）直接替換。 */
    seed: string | number | undefined;
    program: LumiereProgram;
    theme: Theme;
}

export interface LumiereRuntimeOptions {
    host: HTMLDivElement;
    song: LumiereSongContext;
    tuning: LumiereTuning;
    currentTime: MotionValue<number>;
    audioPower: MotionValue<number>;
    audioBands: AudioBands;
    staticMode: boolean;
    showText: boolean;
    paused: boolean;
    metadata: LumiereSongMetadata;
    /** 解析度倍數（乘在 resolveLumiereRenderResolution 上，畫質檔再從乘過的解析度降圖形組）；預覽傳 1。 */
    renderScale: LyricRenderScale;
    /** MSAA：建上下文時定，原來寫死關著。 */
    antialias: boolean;
    signal?: AbortSignal;
}

/** 場景要重建時等多久（滑塊拖動、視窗拖拽縮放時不每幀重建）。 */
const REBUILD_DEBOUNCE_MS = 220;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;

export class LumierePixiRuntime {
    /** 換歌時換下來的場景進快取的 retired 佇列，之後一幀銷燬一個，免得交接那一幀卡住。 */
    private readonly sceneCache = new PixiSceneCache<LumiereSceneEntry>({
        count: () => this.options.song.program.paragraphs.length,
        build: index => {
            const entry = this.buildEntry(this.options.song, index);
            this.sceneLayer.addChild(entry.holder);
            return entry;
        },
        destroy: entry => this.destroyEntry(entry),
        detach: entry => entry.holder.parent?.removeChild(entry.holder),
    });
    private activeIndex = -1;
    private destroyed = false;
    private resizeObserver: ResizeObserver | null = null;
    private width = 0;
    private height = 0;
    private renderResolution = 1;
    private readonly quality: LumiereSceneQuality = {
        bloom: 1, textBloom: 1, graphicsResolution: null, bloomLevelDrop: 0, passthrough: null,
    };
    /** 所有場景共用、就地修改的場景 tuning：每幀現讀的欄位改了立刻生效（見 LUMIERE_LIVE_SCENE_KEYS）。 */
    private readonly sceneTuning: LumiereSceneTuning;
    private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
    private rebuildDue = false;
    private readonly songSwap = new PixiSongSwap<LumiereSongContext, LumiereSceneEntry>({
        stage: song => this.stageSong(song),
        commit: (song, staged) => this.commitSong(song, staged),
        discard: entry => this.destroyEntry(entry),
    });
    private readonly audio: LumiereAudioSampler;
    private readonly audioAt = () => this.audio.frame;

    /** 暗場底：在所有場景與片尾卡之下，不隨段落轉場變（見 lumiereDarkField.ts）。 */
    private darkField!: LumiereDarkFieldLayer;
    private sceneLayer!: import('pixi.js').Container;
    private overlayLayer!: import('pixi.js').Container;
    private credits!: LumiereCreditsLayer;
    private sprites!: LightSprites;
    private passthrough!: Filter;

    private constructor(
        private readonly pixi: PixiModule,
        private readonly options: LumiereRuntimeOptions,
        private readonly app: import('pixi.js').Application,
    ) {
        this.sceneTuning = toLumiereSceneTuning(options.tuning, { showText: options.showText });
        this.audio = createLumiereAudioSampler({ audioPower: options.audioPower, audioBands: options.audioBands });
    }

    static async create(options: LumiereRuntimeOptions) {
        const pixi = await loadPixi();
        // WebGL 上下文按這幾項先建好，再交給 Pixi（makePixiContext）。
        const contextOptions = {
            // 畫布透明：folia 的共享背景層要透出來，由執行時的暗場層按暗場強度壓暗。
            backgroundAlpha: 0,
            // 大頭（圖形組）畫進 filter 紋理，MSAA 管不到；只剩畫框細線，不值得整屏多重取樣的解析開銷。
            // 所以預設關；使用者在「抗鋸齒」裡選了開才開。
            antialias: options.antialias,
            powerPreference: 'high-performance',
        } as const;
        const context = await makePixiContext(pixi, contextOptions, options.signal);
        const app = new pixi.Application();
        const width = Math.max(options.host.clientWidth, MIN_WIDTH);
        const height = Math.max(options.host.clientHeight, MIN_HEIGHT);
        const resolution = resolveLumiereScaledRenderResolution(window.devicePixelRatio, options.renderScale);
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
            throw new Error('Lumiere requires WebGL');
        }
        const runtime = new LumierePixiRuntime(pixi, options, app);
        runtime.renderResolution = resolution;
        runtime.sprites = createLightSprites(pixi);
        // 抗鋸齒跟隨畫布（樣式的抗鋸齒設定；Pixi 的預設是 off）。
        runtime.passthrough = new pixi.AlphaFilter({ alpha: 1, antialias: 'inherit' });
        runtime.quality.passthrough = runtime.passthrough;
        runtime.darkField = new LumiereDarkFieldLayer(pixi);
        runtime.sceneLayer = new pixi.Container();
        // 交叉漸變時兩個段落場景疊放，按段落順序排。
        runtime.sceneLayer.sortableChildren = true;
        runtime.overlayLayer = new pixi.Container();
        runtime.credits = new LumiereCreditsLayer(pixi, runtime.sprites);
        app.stage.addChild(runtime.darkField.view, runtime.sceneLayer, runtime.credits.holder, runtime.overlayLayer);

        if (options.signal?.aborted) {
            runtime.destroy();
            throw new DOMException('Lumiere runtime creation was cancelled', 'AbortError');
        }
        await runtime.install();
        if (options.signal?.aborted) {
            runtime.destroy();
            throw new DOMException('Lumiere runtime creation was cancelled', 'AbortError');
        }
        return runtime;
    }

    /**
     * 第一幀分幾步做，步與步之間頁面照常跑：建 WebGL 上下文之後另起一個任務建第一個場景，它的著色器程式
     * 在頁面照常跑時連結（linkPixiPrograms），之後畫布才放上頁面、畫出來。中途取消就提前返回。
     */
    private async install() {
        await new Promise((resolve) => { window.setTimeout(resolve); });
        if (this.options.signal?.aborted) return;
        this.resizeToHost(true);
        this.renderFrame();
        await linkPixiPrograms(this.pixi, this.app.renderer, this.app.stage, 'Lumiere', this.options.signal);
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
        const resolution = resolveLumiereScaledRenderResolution(window.devicePixelRatio, this.options.renderScale);
        if (width === this.width && height === this.height && resolution === this.renderResolution) return false;
        this.width = width;
        this.height = height;
        this.renderResolution = resolution;
        this.app.renderer.resize(width, height, resolution);
        this.refreshQuality();
        this.drawOverlay();
        if (immediate) this.rebuildDue = true;
        else this.scheduleRebuild();
        return true;
    }

    /** 畫質檔 + 視口 → 圖形組解析度與 bloom 減級，寫到所有現存場景與片尾卡上。 */
    private refreshQuality() {
        const graphicsResolution = resolveLumiereGraphicsResolution(
            this.width, this.height, this.renderResolution, this.options.tuning.renderQuality,
        );
        this.quality.bloom = this.sceneTuning.bloom;
        this.quality.textBloom = this.sceneTuning.textBloom;
        this.quality.graphicsResolution = graphicsResolution < this.renderResolution ? graphicsResolution : null;
        this.quality.bloomLevelDrop = resolveLumiereBloomLevelDrop(this.renderResolution, graphicsResolution);
        this.sceneCache.forEach(entry => applyLumiereSceneQuality(entry.unit.scene, this.quality));
        if (this.songSwap.staged) applyLumiereSceneQuality(this.songSwap.staged.unit.scene, this.quality);
        this.credits.applyQuality(this.quality);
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

    private drawOverlay() {
        // 畫框是自建 context 的 Graphics，帶 context: true 才會連 GPU 批資料一起放掉（見 lineArt 的 destroy）。
        this.overlayLayer.removeChildren().forEach(child => child.destroy({ children: true, context: true }));
        // 僅顯示歌詞文字時畫框也是裝飾，不畫。
        if (!this.options.tuning.overlayFrame || this.options.tuning.textOnly || this.width === 0) return;
        this.overlayLayer.addChild(buildLumiereOverlay(this.pixi, {
            width: this.width,
            height: this.height,
            theme: this.options.song.theme,
            themeColorMix: this.options.tuning.themeColorMix,
        }));
    }

    private buildEntry(song: LumiereSongContext, index: number) {
        return buildLumiereSceneEntry(this.pixi, {
            width: this.width,
            height: this.height,
            resolution: this.renderResolution,
            program: song.program,
            theme: song.theme,
            tuning: this.sceneTuning,
            sprites: this.sprites,
            audioAt: this.audioAt,
            showText: this.options.showText,
            quality: this.quality,
        }, index);
    }

    private destroyEntry(entry: LumiereSceneEntry) {
        destroyLumiereSceneEntry(entry, this.passthrough);
    }

    private clearScenes() {
        this.sceneCache.clear();
        this.activeIndex = -1;
    }

    private renderFrame = () => {
        if (this.destroyed) return;
        const time = this.options.currentTime.get();
        this.audio.sample(performance.now(), this.options.paused);
        this.songSwap.advance();
        if (this.rebuildDue) {
            this.rebuildDue = false;
            this.songSwap.dropStaged();
            this.clearScenes();
            this.credits.invalidate();
        }
        const { program, theme } = this.options.song;
        // 暗場強度每幀從共享 tuning 現讀：拖滑塊不重建場景；場景還沒建好的第一幀也已經鋪上。
        this.darkField.update(theme, this.sceneTuning.darkField, this.width, this.height);
        const frames = resolveLumiereSceneFrames(program, time, !this.options.staticMode);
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
            // 一幀只做一件貴的事，按優先順序：釋放換下的場景 → 預建下一段 → 片尾卡 → 預建上一段。
            const next = frames.activeIndex + 1;
            const previous = frames.activeIndex - 1;
            if (this.sceneCache.hasRetired) {
                this.sceneCache.drainRetired();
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

        const lyricAlpha = creditsFrame.active ? creditsFrame.lyricAlpha : 1;
        const lyricBlur = creditsFrame.active ? creditsFrame.lyricBlur : 0;
        const blurResolution = this.renderResolution * 0.5;
        this.sceneCache.forEach((entry, index) => {
            // 同時在畫的段落最多兩三個，直接找，不必每幀建一張表。
            const layer = frames.layers.find(candidate => candidate.index === index);
            const alpha = (layer?.alpha ?? 0) * lyricAlpha;
            entry.holder.visible = alpha > 0.002;
            if (!entry.holder.visible || !layer) return;
            entry.unit.update(time);
            applyLumiereLayerFrame(this.pixi, entry, {
                alpha,
                scale: layer.scale,
                blur: Math.max(layer.blur, lyricBlur),
            }, blurResolution);
        });
        this.credits.update(time, creditsFrame, this.width, this.height);
    };

    private creditBuildContext(theme: Theme) {
        return {
            width: this.width,
            height: this.height,
            resolution: this.renderResolution,
            theme,
            metadata: this.options.metadata,
            tuning: this.sceneTuning,
            quality: this.quality,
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
    swapSong(next: LumiereSongContext, signal?: AbortSignal): Promise<void> {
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
    private stageSong(song: LumiereSongContext) {
        const index = findLumiereParagraphIndexAtTime(song.program, this.options.currentTime.get());
        if (index < 0 || index >= song.program.paragraphs.length) return null;
        const entry = this.buildEntry(song, index);
        entry.holder.visible = false;
        this.sceneLayer.addChild(entry.holder);
        return entry;
    }

    private commitSong(next: LumiereSongContext, staged: LumiereSceneEntry | null) {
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

    /** 就地應用 tuning：每幀現讀的欄位直接改，bloom 強度寫進 filter，烘焙進場景的欄位防抖重建。 */
    setTuning(tuning: LumiereTuning) {
        if (this.destroyed || tuning === this.options.tuning) return;
        const previousTuning = this.options.tuning;
        this.options.tuning = tuning;
        this.applySceneTuning();
        if (
            previousTuning.overlayFrame !== tuning.overlayFrame
            || previousTuning.textOnly !== tuning.textOnly
            || previousTuning.themeColorMix !== tuning.themeColorMix
        ) this.drawOverlay();
        if (this.options.paused) this.renderOnce();
    }

    /** 就地換解析度倍數：同窗口縮放，渲染器立刻跟上，圖形組畫質隨之重算，場景（字按解析度光柵化）防抖重建。 */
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
        this.sceneCache.forEach(entry => {
            entry.unit.scene.text.visible = showText;
        });
        if (this.songSwap.staged) this.songSwap.staged.unit.scene.text.visible = showText;
        this.applySceneTuning();
        if (this.options.paused) this.renderOnce();
    }

    private applySceneTuning() {
        const previous = { ...this.sceneTuning };
        const next = toLumiereSceneTuning(this.options.tuning, { showText: this.options.showText });
        Object.assign(this.sceneTuning, next);
        this.refreshQuality();
        if (requiresLumiereSceneRebuild(previous, next)) this.scheduleRebuild();
    }

    setStaticMode(staticMode: boolean) {
        if (this.destroyed || staticMode === this.options.staticMode) return;
        this.options.staticMode = staticMode;
        if (this.options.paused) this.renderOnce();
    }

    setAudioSources(audioPower: MotionValue<number>, audioBands: AudioBands) {
        this.audio.setSources({ audioPower, audioBands });
    }

    setSongMetadata(metadata: LumiereSongMetadata) {
        if (this.destroyed) return;
        const current = this.options.metadata;
        if (current.title === metadata.title && current.artist === metadata.artist && current.album === metadata.album) return;
        this.options.metadata = { ...metadata };
        this.credits.invalidate();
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
        this.darkField?.destroy();
        this.overlayLayer?.removeChildren().forEach(child => child.destroy({ children: true, context: true }));
        // 光點紋理與直通 filter 由執行時持有，場景與片尾卡都已銷燬，這裡最後釋放。
        this.sprites?.destroy();
        this.passthrough?.destroy();
        this.app.destroy({ removeView: true }, { children: true });
    }
}
