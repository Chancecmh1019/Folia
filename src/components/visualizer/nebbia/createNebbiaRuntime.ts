import type { LyricRenderScale, Theme } from '../../../types';
import { resolveLyricPixelRatio } from '../../../utils/lyricRenderQuality';
import { loadLucideIcons, resolveLucideIconNames } from '../../../services/lucideIconResolver';
import { resolveThemeFontStack, resolveThemeFontWeight } from '../../../utils/fontStacks';
import { buildNebbiaLines, collectEmojiIcons, NEBBIA_DEFAULT_DOODLES, type NebbiaSourceLine } from './nebbiaChars';
import { appendNebbiaCredits } from './nebbiaCredits';
import { NEBBIA_FIXED } from './nebbiaConstants';
import { NebbiaGlassMotion } from './nebbiaDrops';
import { NebbiaGl } from './nebbiaGl';
import { NebbiaGlyphCache } from './nebbiaGlyphs';
import { NebbiaHits, VocalEnergy } from './nebbiaHits';
import { NebbiaMask } from './nebbiaMask';
import { nebbiaDayMode, resolveNebbiaPalette } from './nebbiaPalette';
import { buildNebbiaScene, type LaidLine } from './nebbiaScene';
import { NebbiaSpot } from './nebbiaSpot';
import { loadNebbiaStrokes } from './nebbiaStrokes';
import { NebbiaFontLines } from './nebbiaFontLines';
import { fontStrokesKeyOf } from '../../../services/fontStrokes';
import type { NebbiaRuntimeInput, NebbiaSong, NebbiaTuning } from './types';
import { hashVisualizerSeed } from '../visualizerSeedHash';
import type { VocalEnvelope } from '../../../services/analysis/vocalEnvelope';
import { NebbiaDrizzleRide } from './nebbiaDrizzleRide';
import { NebbiaSnowRide } from './nebbiaSnowRide';
import { nebbiaFrameUniforms } from './nebbiaFrameUniforms';
import { NebbiaSceneClock } from './nebbiaSceneClock';
import { NebbiaCondensation } from './nebbiaCondensation';
import { NebbiaSnow } from './nebbiaSnow';
import { NebbiaFireflies } from './nebbiaFireflies';
import { NebbiaAquarium, type NebbiaAquaBeats } from './nebbiaAquarium';
import { BEAT_EFFECT_IDS, beatEffectPartId } from '../../../services/beatFx/beatEffects';
import { getBeatEffectStrength, getBeatFxEvents, getBeatFxHeard, isBeatEffectPlaying, isBeatFxReady } from '../../../services/beatFx/beatFxLive';

const AQUA_BEAT = BEAT_EFFECT_IDS.nebbiaAquaBeat;
const AQUA_JELLY = beatEffectPartId(AQUA_BEAT, 'jelly'), AQUA_WEED = beatEffectPartId(AQUA_BEAT, 'weed'), AQUA_BUBBLE = beatEffectPartId(AQUA_BEAT, 'bubble');
const AQUA_SPOT = beatEffectPartId(AQUA_BEAT, 'spot');

// src/components/visualizer/nebbia/createNebbiaRuntime.ts
// 霧箋的執行時：一塊畫布、一個 WebGL2 上下文，自己的 rAF 迴圈。React 外殼把歌、tuning、主題、暫停推進來，
// 每幀的播放時間和人聲能量只在迴圈裡讀，不進 React state。暫停時不跑迴圈，只在需要時補畫一幀；
// 靜態模式照常跟著歌詞寫字，窗外按車速勻速走，但不顛簸、沒有小雨點。著色器在後臺編（nebbiaPrograms.ts），編好之前迴圈空轉、不畫。
// 窗外是水族箱時每幀推著水母、跟拍的水草和大泡走（nebbiaAquarium.ts），智慧動感模式的「舞潮踏拍」開著就跟拍；
// 水族箱裡沒有雨打窗、車也不顛（疏雨輕車不算）。玻璃是雪窗時雪花和雪化成的水歸 nebbiaSnow.ts，寫字的手指經過時把雪抹開。

// 改了要重排整首的 tuning 项
/** 雾笺画字的默认字重（主题没定字重时）；字形缓存和字体笔画的键用同一个字重，存下的轮廓才和现画的墨对得上。 */
const NEBBIA_FONT_WEIGHT = 600;
/** 选了自定义歌词字体时，汉字和假名按这个字体的字形、由笔画服务给笔顺（nebbiaFontGlyph.ts、services/fontStrokes）；没选时照旧用 AnimCJK。返回字体键，不用时 null。 */
const fontStrokesKeyFor = (theme: Theme) => (theme.fontFamily?.trim() ? fontStrokesKeyOf(theme, resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT)) : null);

const LAYOUT_KEYS: (keyof NebbiaTuning)[] = ['appear', 'fade', 'layouts', 'credits', 'jitter', 'warp', 'hold', 'refog', 'writeSpeed', 'doodle'];
// 開關組是陣列，每次合併都是新的一份：按內容比
const sameValue = (a: unknown, b: unknown) => (Array.isArray(a) && Array.isArray(b) ? a.join() === b.join() : a === b);

export class NebbiaRuntime {
    private readonly canvas = document.createElement('canvas');
    private readonly gl: NebbiaGl;
    private readonly mask = new NebbiaMask();
    private readonly motion = new NebbiaGlassMotion();
    private readonly spot = new NebbiaSpot();
    private readonly energy = new VocalEnergy();
    private readonly fieldInst: number[] = [];
    /** 玻璃是凝露時霧上的細小冷凝水珠（代替 motion 的凝結水珠）；雨窗時 null。 */
    private readonly condensation: NebbiaCondensation | null;
    /** 玻璃是雪窗時玻璃上的雪和雪化成的水（代替 motion 的凝結水珠）；別的玻璃 null。 */
    private readonly snow: NebbiaSnow | null = null;
    /** 风雪街道：窗外下雪、底边积雪晶（前面的玻璃随之是融雪）。 */
    private readonly snowScene: boolean = false;
    /** 前面是融雪玻璃：雪贴在玻璃上、化成的水珠代替 motion 的凝结水珠。 */
    private readonly glassSnow: boolean = false;
    /** 玻璃是凝露时玻璃上的萤虫；别的玻璃 null。 */
    private readonly fireflies: NebbiaFireflies | null;
    private readonly observer: ResizeObserver | null = null;
    private readonly glyphs: NebbiaGlyphCache;
    private hits = new NebbiaHits(0);
    private laid: LaidLine[] = [];
    private words: number[][][] = [];
    /** 大雨點排好時用的人聲軌包絡（智慧動感模式「疏雨輕車」的雨點跟人聲），沒有時 null、退回頻段。 */
    private vocalEnv: VocalEnvelope | null = null;
    private readonly drizzleRide = new NebbiaDrizzleRide();
    /** 雪夜街道的「风雪行车」：车跟底鼓颠，落雪跟人声。 */
    private readonly snowRide = new NebbiaSnowRide();
    private readonly clock = new NebbiaSceneClock();
    /** 窗外是水族箱時的水母；街景時 null。 */
    private readonly aquarium: NebbiaAquarium | null;
    /** aquaBeats() 每幀改寫的那一份。 */
    private readonly aquaBeatsOut: NebbiaAquaBeats = { events: [], heard: 0, jelly: 0, weed: 0, bubble: 0, spot: 0 };
    private song: NebbiaSong = { lines: [], seed: 'nebbia' };
    private theme: Theme;
    /** 浅色主题：细雨都市画白天的阴天街景、风雪街道画白天雪景；深色主题都是夜景。 */
    private daylight = false;
    private tuning: NebbiaTuning;
    private fontScale = 1;
    /** 解析度倍數（#929）：外殼從全域性擋位和 tuning.render 合出來，預覽時是 1。 */
    private renderScale: LyricRenderScale;
    private showText = true;
    private paused = false;
    private still = false;
    private W = 0; private H = 0;
    private raf = 0;
    private buildToken = 0;
    private firstDrawn = false;
    private dead = false;
    /** 主題字型上次看時是否已載入：從沒載入變成載入了，骨架才要重追。 */
    private fontReady = true;
    /** 建執行時的時刻和著色器編好是否已記日誌：看預熱有沒有命中快取。 */
    private readonly startedAt = performance.now();
    private shadersLogged = false;
    /** 字体笔画：登记使用方，一批批到时只换还没开写的句子（nebbiaFontLines.ts）。 */
    private readonly fontLines: NebbiaFontLines;
    private source: NebbiaSourceLine[] = [];

    constructor(private readonly input: NebbiaRuntimeInput, theme: Theme, tuning: NebbiaTuning, renderScale: LyricRenderScale = 1) {
        this.theme = theme;
        this.tuning = tuning;
        this.renderScale = renderScale;
        this.aquarium = input.scene === 'aquarium' ? new NebbiaAquarium() : null;
        this.condensation = input.glass === 'dew' ? new NebbiaCondensation() : null;
        this.fireflies = input.glass === 'dew' ? new NebbiaFireflies() : null;
        this.snowScene = input.scene === 'snowNight';
        this.glassSnow = input.glass === 'snow';
        // 雪窗、凝露要知道歌词的水在哪（扫过的、写好的笔画），和玻璃上的雪、小水珠联动
        if (input.glass !== 'rain') { this.mask.sweeps = []; this.mask.wet = []; }
        // 雪窗：寫字留下的水珠也會結冰（nebbiaInkIce.ts）
        if (input.glass === 'snow') this.mask.ice = [];
        // setTuning 只在 tuning 變了才調：上下文恢復後重建的執行時要自己帶上顛簸強度
        this.motion.bump = tuning.bump;
        this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
        this.glyphs = new NebbiaGlyphCache(resolveThemeFontStack(theme), resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT));
        this.glyphs.setFontStrokesKey(fontStrokesKeyFor(theme));
        this.fontLines = new NebbiaFontLines({
            glyphs: this.glyphs, laid: () => this.laid, source: () => this.source, tuning: () => this.tuning,
            seed: () => this.song.seed, time: () => this.input.currentTime.get(), changed: () => this.requestFrame(),
        });
        input.host.appendChild(this.canvas);
        try {
            this.gl = new NebbiaGl(this.canvas, input.seeThrough, input.scene, input.glass);
            this.gl.onSpriteReady = () => this.requestFrame();
            if (this.glassSnow || this.snowScene) {
                this.snow = new NebbiaSnow();
                this.gl.setFlakeAtlas(...this.snow.atlas());
            }
            this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
            this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
            this.observer = new ResizeObserver(() => this.resize());
            this.observer.observe(input.host);
            this.applyTheme();
            this.resize();
        } catch (error) {
            // 著色器編不過之類：畫布、上下文、監聽都收回，外殼退回只顯示當前這句
            this.dead = true;
            this.observer?.disconnect();
            this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
            this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
            this.canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
            this.canvas.remove();
            throw error;
        }
        // 主題字型晚到：骨架是對著回退字型追的，作廢重排
        this.fontReady = this.glyphs.fontReady();
        document.fonts?.addEventListener('loadingdone', this.handleFontsLoaded);
        // 筆順資料只讀一次；到了以後字形快取作廢，下一次排版用上
        void loadNebbiaStrokes().then(data => { if (data && !this.dead) { this.glyphs.clear(); this.rebuild(); } });
    }

    setSong(song: NebbiaSong) {
        if (song.seed !== this.song.seed) this.clock.songChanged();
        this.song = song;
        this.rebuild();
    }
    setFontScale(scale: number) { if (scale !== this.fontScale) { this.fontScale = scale; this.rebuild(); } }
    setShowText(show: boolean) { if (show !== this.showText) { this.showText = show; this.rebuild(); } }
    /** 透明时雾的颜色跟主题日夜：日间乳白，夜间深色（像夜里起雾的车窗）；街景也跟着换白天/夜晚。 */
    setDaylight(daylight: boolean) {
        const changed = this.daylight !== daylight;
        this.daylight = daylight;
        this.gl.mistTint = daylight ? [0.86, 0.89, 0.92] : [0.07, 0.08, 0.1];
        if (changed) this.applyTheme();
        this.requestFrame();
    }

    // 只改配色時只換調色盤；字型或塗鴉圖示變了才重排整首
    setTheme(theme: Theme) {
        const iconsChanged = String(resolveLucideIconNames(theme.lyricsIcons)) !== String(resolveLucideIconNames(this.theme.lyricsIcons));
        this.theme = theme;
        let fontChanged = this.glyphs.setFont(resolveThemeFontStack(theme), resolveThemeFontWeight(theme, NEBBIA_FONT_WEIGHT));
        if (fontChanged) this.fontReady = this.glyphs.fontReady();
        if (this.glyphs.setFontStrokesKey(fontStrokesKeyFor(theme))) fontChanged = true;
        this.applyTheme();
        if (fontChanged || iconsChanged) this.rebuild();
        else this.requestFrame();
    }

    setTuning(tuning: NebbiaTuning) {
        const prev = this.tuning;
        this.tuning = tuning;
        this.motion.bump = tuning.bump;
        if (prev.behind !== tuning.behind) this.applyTheme();
        if (LAYOUT_KEYS.some(k => !sameValue(prev[k], tuning[k]))) this.rebuild();
        this.requestFrame();
    }

    /** 解析度倍數變了：就地換畫布和緩衝的尺寸，不重建上下文。 */
    setRenderScale(scale: LyricRenderScale) {
        if (scale === this.renderScale) return;
        this.renderScale = scale;
        this.resize();
    }

    setPlayback(paused: boolean, still: boolean) {
        this.paused = paused;
        this.still = still;
        this.requestFrame();
    }

    /** 補畫一幀（暫停時拖進度）；在跑迴圈時什麼都不做。 */
    requestFrame() {
        if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this.frame);
    }

    destroy() {
        this.dead = true;
        cancelAnimationFrame(this.raf);
        this.observer?.disconnect();
        this.fontLines.dispose();
        document.fonts?.removeEventListener('loadingdone', this.handleFontsLoaded);
        this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
        this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
        this.gl.destroy();
        this.canvas.remove();
    }

    private handleContextLost = (event: Event) => {
        event.preventDefault();
        cancelAnimationFrame(this.raf);
        this.dead = true;
        this.input.onFailed();
    };

    // 上下文回來了：紋理、程式都沒了，整個執行時由外殼重建
    private handleContextRestored = () => {
        this.input.onRestored();
    };

    // 別的字型載入完也會觸發：只在主題字型剛變成可用時重排
    private handleFontsLoaded = () => {
        if (this.dead) return;
        const ready = this.glyphs.fontReady();
        const arrived = ready && !this.fontReady;
        this.fontReady = ready;
        if (!arrived) return;
        this.glyphs.clear();
        this.rebuild();
    };

    private applyTheme() {
        const day = nebbiaDayMode(this.tuning.behind, this.daylight);
        const p = resolveNebbiaPalette(this.theme, day);
        this.gl.setPalette(p.sky0, p.sky1, p.la, p.lb, p.lc);
        this.gl.setDay(day === 'none' ? 0 : 1);
        this.aquarium?.setPalette(p.la, p.lb, p.lc);
        this.fireflies?.setPalette(p.la, p.lb, p.lc);
    }

    /** 「舞潮踏拍」：開著、節拍表裝好、不是靜態模式時給的節拍表和三項強度。 */
    private aquaBeats(): NebbiaAquaBeats | null {
        if (this.still || !isBeatFxReady() || !isBeatEffectPlaying(AQUA_BEAT)) return null;
        // 按聽到的時刻走（扣掉輸出延遲），和其他跟拍效果一樣
        const heard = getBeatFxHeard().time;
        if (heard === null) return null;
        const out = this.aquaBeatsOut;
        out.events = getBeatFxEvents();
        out.heard = heard;
        out.jelly = getBeatEffectStrength(AQUA_JELLY);
        out.weed = getBeatEffectStrength(AQUA_WEED);
        out.bubble = getBeatEffectStrength(AQUA_BUBBLE);
        out.spot = getBeatEffectStrength(AQUA_SPOT);
        return out;
    }

    private resize() {
        // 量排版尺寸，不量 getBoundingClientRect：樣式小圖和樣式視窗的大樣張把視窗大的舞臺縮小了畫（preview/previewScale.ts），
        // 量到縮小後的尺寸，整首就排在小畫布上，字號算小（#963 當時表現為筆畫被 8 畫素的下限蓋過，調筆畫粗細看不出變化）
        const { clientWidth: width, clientHeight: height } = this.input.host;
        if (width < 1 || height < 1) return;
        const sized = width !== this.W || height !== this.H;
        this.W = width;
        this.H = height;
        const dpr = resolveLyricPixelRatio(Math.min(2, window.devicePixelRatio || 1), this.renderScale);
        this.gl.resize(this.W, this.H, dpr);
        this.mask.resize(this.W, this.H);
        this.snow?.resize(this.W, this.H);
        this.fireflies?.resize(this.W, this.H);
        if (sized) {
            // 雪窗沒有雨窗那些凝結水珠（顛簸也就震不落什麼）
            if (this.condensation) this.condensation.build(this.W, this.H);
            else if (!this.snow) this.motion.buildField(this.W, this.H);
            this.rebuild();
        }
        this.requestFrame();
    }

    // 換歌、改排版相關的設定、換尺寸時重排整首；圖示先載入好（圖示字形要用 lucide 的節點）
    private rebuild() {
        const token = ++this.buildToken;
        const { lines, seed, title, artist } = this.song;
        const themeIcons = resolveLucideIconNames(this.theme.lyricsIcons);
        const doodles = themeIcons.length ? themeIcons : NEBBIA_DEFAULT_DOODLES;
        void loadLucideIcons([...doodles, ...collectEmojiIcons(lines)]).catch(() => undefined).then(() => {
            if (token !== this.buildToken || this.dead || !this.W) return;
            const source = this.showText ? appendNebbiaCredits(buildNebbiaLines(lines, seed, this.tuning.doodle, doodles), this.tuning.credits ? title : null, artist) : [];
            this.source = source;
            // 字体键变了（开关字体笔画、换字体）就换登记；算哪些字归笔画服务。锁住的句子先做好字形，别的排好后分批做
            this.fontLines.beforeBuild(source);
            this.laid = buildNebbiaScene(source, this.glyphs, this.tuning, { W: this.W, H: this.H, fontScale: this.fontScale }, seed);
            this.fontLines.afterBuild();
            this.words = source.map(l => l.words);
            this.hits = new NebbiaHits(hashVisualizerSeed(String(seed)));
            this.rebuildHits();
            this.spot.reset();
            this.requestFrame();
        });
    }

    private rebuildHits() {
        this.hits.buildBig(this.laid, this.words, this.W, this.H, this.vocalEnv);
    }

    // 著色器編好了沒有：沒編好下一幀再問（暫停時也問，編好補畫第一幀）；編不過就和上下文丟了一樣，外殼退回只顯示當前這句
    private shadersReady(): boolean {
        try {
            if (this.gl.ready) {
                if (!this.shadersLogged) {
                    this.shadersLogged = true;
                    console.info(`[Nebbia] shaders ready ${Math.round(performance.now() - this.startedAt)} ms after start`);
                }
                return true;
            }
        } catch (error) {
            console.warn('[Nebbia] shaders failed to build', error);
            this.dead = true;
            this.input.onFailed();
            return false;
        }
        this.raf = requestAnimationFrame(this.frame);
        return false;
    }

    private frame = () => {
        this.raf = 0;
        if (this.dead || this.gl.isContextLost || !this.shadersReady()) return;
        // 宿主還沒尺寸（隱藏、0 大小）時不畫，也不報首幀；有尺寸後 resize 會補一幀
        if (!this.W || !this.H) return;
        const now = performance.now() / 1000;
        const frozen = this.paused || this.still;
        const dt = this.clock.tick(now, this.paused);
        const T = this.input.currentTime.get();
        this.fontLines.tick(T);
        const t = this.tuning;
        // 疏雨轻车：车跟底鼓颠；人声轨包络到了或开关变了，就按它重排整首的雨点，强度每帧乘小雨点密度和大雨点大小
        // 车只在街景里颠（水族箱里不颠），雨只打在雨窗玻璃上（凝露、融雪没有雨打窗）
        // 雪夜街道改读「风雪行车」：同一套底鼓颠簸，落雪强度跟人声；两条街的颠簸不会同时被两个效果推着走
        let vocalStrength = 0;
        let snowStrength = 1;
        if (this.snowScene) {
            this.snowRide.step(this.motion, now, T, frozen, t.bump);
            snowStrength = this.snowRide.strengthAt(T);
        } else {
            const ride = this.drizzleRide;
            const rainGlass = this.input.glass === 'rain';
            if (rainGlass || !this.aquarium) ride.step(this.motion, now, T, frozen, t.bump, !this.aquarium);
            else this.motion.beginFrame(now, frozen, false);
            vocalStrength = rainGlass ? ride.rain : 0;
            if (rainGlass && ride.env !== this.vocalEnv) {
                this.vocalEnv = ride.env;
                this.rebuildHits();
            }
        }
        const e = this.energy.update(this.input.vocal.get(), Math.max(dt, 1 / 60));
        this.hits.advance(T, e, this.still ? 0 : t.rainHit * vocalStrength, NebbiaHits.lifeOf(t.refog, NEBBIA_FIXED.beadHold), this.W, this.H);
        this.mask.draw(this.laid, T, now, t, this.motion, this.hits, t.rainBig * vocalStrength);
        this.spot.update(this.laid, T, dt);
        const aqua = this.aquarium?.step(dt, this.clock.time, this.W / this.H, t, this.aquaBeats()) ?? null;
        if (this.snow) {
            // 车速带的风只在街景里吹雪（水族箱里没有车在开）；风雪街道窗外下雪，玻璃是融雪，贴窗的雪和底边的雪晶都归这一套
            this.snow.step(frozen ? 0 : dt, t, this.mask.sweeps ?? [], this.mask.wet ?? [], this.aquarium ? 0 : t.busSpeed, {
                outside: !this.aquarium, glass: this.glassSnow, strength: snowStrength, bottom: this.snowScene, jolt: this.motion.jolt(),
            });
            if (this.glassSnow) this.snow.drawFog(this.mask.ctx, t);
        }
        // 雪夜街道配凝露玻璃时两样都有：窗外的雪归 snow，玻璃上的水珠照样跟写好的字联动
        if (this.condensation) this.condensation.touchInk(this.mask.sweeps ?? [], this.mask.wet ?? [], t.dewSize);
        const field = this.condensation ? this.condensation.instances(frozen ? 0 : dt, t.dew, t.dewSize)
            : this.glassSnow && this.snow ? this.snow.instances(this.fieldInst) : this.motion.fieldInstances(this.fieldInst, t.busSpeed);
        const u = nebbiaFrameUniforms(t, this.motion.shake(), this.spot, this.W, this.H, this.clock.time, aqua, this.daylight);
        this.gl.render(this.mask.ctx, this.mask.breath.active ? this.mask.breath : null, this.motion.drops, field, u, this.condensation?.changed ?? (this.glassSnow ? this.snow?.changed : undefined) ?? true);
        if (this.snow) this.gl.drawFlakes(...this.snow.flakeInstances(this.mask.ice ?? []), u.glassShift);
        if (this.fireflies) this.gl.drawFireflies(...this.fireflies.step(frozen ? 0 : dt));
        if (!this.firstDrawn) { this.firstDrawn = true; this.input.onFirstFrame(); }
        if (!this.paused) this.raf = requestAnimationFrame(this.frame);
    };
}
