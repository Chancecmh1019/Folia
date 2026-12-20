import type { FoliumLabel, FoliumSetting } from '../../mods/folium/contract';
import type { DualTheme, Line } from '../../types';

// src/components/scenes/definition.ts
// 場景的契約：場景作者只依賴這個檔案（和可選的 kit/）。一個場景 = 一份純資料的清單 + 第一次顯示時才載入的執行體。
// 內建、模組、資料包三種來源最後都變成 SceneDefinition，宿主分不出來。
//
// 約定（定了就不改）：
// - 清單是純資料，能原樣寫成 JSON（資料包的 scene.json 和內建場景 entry.ts 裡的清單是同一個形狀）。
// - 座標單位是米，Y 軸朝上，右手座標，和 glTF 一致。
// - 聽者和攝像機分開：ctx.sound 裡沒有任何讀攝像機的地方，聽者只能是一個座位錨點或一個顯式的位置。
// - 場景 id 的三種字首見 src/types/sceneIds.ts：內建 `cinema`，模組 `mod:<模組>:<id>`，資料包 `pkg:<id>`。
// - 契約裡沒有 three.js 和 React：場景拿到一個盒子（ctx.container），怎麼畫都行。

/** 場景介面的版本。清單的 `engine` 寫它能用的範圍，比如 '^1.0'；1.x 之內介面只增不改。 */
export const SCENE_ENGINE_VERSION = '1.0.0';

export type SceneQualityPreset = 'low' | 'medium' | 'high';

/** 米，Y 朝上，右手座標。 */
export type Vec3 = readonly [number, number, number];

export interface Pose {
    position: Vec3;
    /** 看向的點；沒有時朝 -z。 */
    lookAt?: Vec3;
}

/** 盒子裡的一點，CSS 畫素，左上角為原點。 */
export interface ScreenPoint {
    x: number;
    y: number;
    /**
     * 齊次座標的 w：給了時 x、y 是乘過 w 的，螢幕上的點是 (x / w, y / w)，w ≤ 0 的角在鏡頭後面。
     * 四個角都帶 w 時，宿主按這塊平面在 3D 裡的位置貼（角要是 3D 裡的平行四邊形），鏡頭後面的部分由瀏覽器裁掉，
     * 所以只要還看得到一角，表面就照常顯示。kit 的 threeStage.projectQuad 給的就是這種角。
     */
    w?: number;
}

/** 一個表面四個角在盒子裡的位置：左上、右上、右下、左下。 */
export type ScreenQuad = readonly [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];

/** 使用者選的歌詞樣式、背景放到哪裡：不能用、整窗疊在上面（歌詞）或放在後面（背景）、貼到某個表面上。 */
export type SceneLyricPlacement = 'none' | 'overlay' | { surface: string };

/** 表面上場景自己的畫面是暗還是亮（和 DualTheme 的兩個鍵同名）。 */
export type SceneSurfaceTone = 'dark' | 'light';
export type SceneBackgroundPlacement = 'none' | 'behind' | { surface: string };

export interface SceneManifest {
    /** 包的檔案格式版本。宿主讀不懂的格式就拒絕載入。 */
    format: 1;
    /** 要求的場景介面版本範圍，如 '^1.0'。 */
    engine: string;
    id: string;
    /** 場景自己的版本；存下來的設定和快取都帶著它。 */
    version: string;
    name: FoliumLabel;
    description?: FoliumLabel;
    /** 選擇器裡的圖（資料包裡的相對路徑，或內建場景打包後的地址）。 */
    preview?: string;
    order?: number;
    /**
     * 宿主可以貼東西的平面。`occludable`：前面的東西會擋住它（場景要在那裡留透明的洞）。
     * `tone`（1.x 新增）：這個表面上場景自己的畫面是暗還是亮。只貼歌詞、沒貼使用者背景時，宿主按它給歌詞樣式
     * 歌曲主題裡對應的那一個（暗畫面配暗主題），不跟 app 的亮暗模式走；沒寫時歌詞樣式和播放頁一樣。
     */
    surfaces?: { id: string; aspect: number; occludable?: boolean; tone?: SceneSurfaceTone }[];
    /**
     * 歌詞永遠是使用者選的歌詞樣式，場景不自己畫歌詞：`style` 放在哪（'none' 這個場景不顯示歌詞）；
     * `exclude` 放上去不合適的樣式 id：使用者選了（或隨機抽到）這種樣式時，宿主在場景裡改顯示第一個合適的；選擇器不受影響。
     */
    lyrics: { style: SceneLyricPlacement; exclude?: string[] };
    /** 背景永遠是使用者選的背景：`host` 放在哪（'none' 這個場景不用背景，它自己就是畫面）；`exclude` 同上。 */
    background: { host: SceneBackgroundPlacement; exclude?: string[] };
    /** 場景釋出了座位錨點時，宿主給一張座點陣圖。 */
    viewpoints?: 'anchors' | 'none';
    sound?: { acoustics: 'mesh' | 'none'; music: 'speakers' | 'off' };
    /** 低/中/高三檔各自的值；使用者自己選，宿主從不自動調。 */
    quality: { presets: Record<SceneQualityPreset, Record<string, number | boolean>>; default: SceneQualityPreset };
    /** 場景的設定表，格式和 Folium 模組的一樣；宿主畫表單、存值、進匯入匯出。 */
    settings?: FoliumSetting[];
}

// ---------------------------------------------------------------- 錨點

/** 場景裡一個有名字、有用途的位置。宿主和聲音引擎只通過錨點理解場景。資料場景用 glTF 空物體的名字：`viewpoint.R7-12`、`speaker.L`、`surface.screen`。 */
export type SceneAnchor =
    | { kind: 'surface'; id: string; corners: readonly [Vec3, Vec3, Vec3, Vec3] }
    | { kind: 'viewpoint'; id: string; ear: Vec3; eye: Vec3; lookAt: Vec3; row?: string; number?: number; occupied?: boolean; preferred?: boolean }
    | { kind: 'speaker'; id: 'L' | 'R' | 'C'; position: Vec3 }
    | { kind: 'emitter'; id: string; position: Vec3 }
    | { kind: 'lyricPlace'; id: string; surface: string; rect: { x: number; y: number; width: number; height: number } }
    | { kind: 'path'; id: string; points: readonly { position: Vec3; lookAt: Vec3; seconds: number }[] }
    /** 可以掛內容的位置（牆上的海報框）：讓模組往別人的場景里加東西。第一期只定型別。 */
    | { kind: 'slot'; id: string; pose: Pose; size?: readonly [number, number]; accepts?: string[] };

export type SceneAnchorKind = SceneAnchor['kind'];

// ---------------------------------------------------------------- 訊號

/** 前奏、唱著、句間、間奏、尾奏、純音樂（沒有歌詞）。宿主統一算，場景不自己掃歌詞。 */
export type LyricPhase = 'intro' | 'singing' | 'between-lines' | 'interlude' | 'outro' | 'instrumental';

export interface SceneSong {
    seed: string | number | null;
    title: string | null;
    artist: string | null;
    album: string | null;
    coverUrl: string | null;
    /**
     * 歌曲的一對主題（亮、暗兩個，帶使用者的歌詞字型）。不跟 app 的亮暗模式走：場景按自己的畫面挑一個
     * （影廳是暗的，用 dark）。app 現在的模式在 ctx.display.isDaylight()。
     */
    theme: DualTheme;
    /** 秒；不知道時為 0。 */
    duration: number;
}

export interface SongSignals {
    current(): SceneSong;
    /** 自動混音交接時下一首和交接進度（0..1），沒在交接時為 null。 */
    handoff(): { song: SceneSong; progress: number } | null;
}

export interface LyricSignals {
    lines(): readonly Line[];
    /** 當前行，沒有時為 -1。 */
    lineIndex(): number;
    phase(): LyricPhase;
    /** 離下一句開始還有幾秒；後面沒有了為 Infinity。 */
    nextLineIn(): number;
}

export interface MusicBands {
    bass: number;
    lowMid: number;
    mid: number;
    vocal: number;
    treble: number;
}

/** 唱片類音效的強度，0..1；場景用它讓畫面跟著「變舊」。 */
export interface MusicCharacter {
    saturation: number;
    bitcrush: number;
    wobble: number;
    vinylNoise: number;
    filter: number;
}

export interface MusicSignals {
    /** 總能量 0..1。 */
    power(): number;
    /** 五個頻段，0..1。 */
    bands(): MusicBands;
    /** 智慧動感模式開著時的拍點包絡 0..1，沒有時為 0。 */
    beat(): number;
    character(): MusicCharacter;
}

export interface PlayerSignals {
    paused(): boolean;
    /** 歌詞時間（秒，含歌詞偏移），歌詞和畫面按它走。 */
    lyricTime(): number;
}

export interface SceneEvents {
    songChange: { song: SceneSong };
    blendStart: { next: SceneSong };
    lineChange: { index: number; line: Line | null };
    phaseChange: { phase: LyricPhase; previous: LyricPhase };
    play: Record<string, never>;
    pause: Record<string, never>;
    seek: { time: number };
    /** 歌單放完了，播放停在最後一首的結尾。 */
    queueEnd: Record<string, never>;
}

export type Disposer = () => void;

// ---------------------------------------------------------------- 聲音（介面先定好，第二期接上）

/** 房間的形狀和材質（米）。 */
export interface AcousticWorld {
    meshes: {
        id: string;
        positions: Float32Array;
        indices: Uint32Array;
        triangleMaterials: Uint16Array;
        /** 聲學材質 id。 */
        materials: string[];
        /** 會動的（門、幕簾），只能整體移動。 */
        dynamic?: boolean;
    }[];
}

export type SceneSoundAudible = 'always' | 'noVocals' | 'paused';

export interface SoundHandle {
    stop(): void;
}

/** 場景看到的聲音一面。第一期是什麼都不做的實現（tier 'off'）；房間聲在第二期接到這裡，場景程式碼不用改。 */
export interface SceneSound {
    /** 房間的形狀和材質；載入時交一次，房間變了再交。 */
    setAcoustics(world: AcousticWorld): void;
    moveObject(id: string, matrix: ArrayLike<number>): void;
    /** 聽者；宿主預設放在使用者選的座位上。不跟攝像機。 */
    setListener(pose: Pose | { viewpoint: string }): void;
    play(clip: string, at: Pose | { emitter: string }, options?: { loop?: boolean; gainDb?: number; audible?: SceneSoundAudible }): SoundHandle;
    readonly tier: 'realtime' | 'cached' | 'baked' | 'estimated' | 'off';
}

// ---------------------------------------------------------------- 上下文和執行體

export interface SceneContext {
    /** 場景的盒子；畫布由場景自己放進去，或用 kit/threeStage。 */
    readonly container: HTMLElement;
    readonly manifest: SceneManifest;
    /**
     * 宿主的情況。staticMode、reducedMotion（「減少動態效果」的 uiMicroMotion 一面）每次讀都是當下的值，
     * 場景每幀讀，使用者改了設定不用過載場景。影廳在 reducedMotion 時不隨音樂律動、暫停不演幕間。
     */
    readonly host: { readonly kind: 'player' | 'preview' | 'obs'; readonly staticMode: boolean; readonly reducedMotion: boolean };
    readonly song: SongSignals;
    readonly lyrics: LyricSignals;
    readonly music: MusicSignals;
    readonly player: PlayerSignals;
    /**
     * 按住拖動轉頭：上次呼叫以來拖過的角度（弧度，向左、向上為正），拿走就清零。
     * 按下不動就鬆開是點選，照常落到歌詞上；拖過之後的那次點選宿主吞掉。
     */
    readonly input: { look(): { yaw: number; pitch: number } };
    readonly display: { isDaylight(): boolean; showText(): boolean; lyricsFontScale(): number };
    readonly settings: { get(): Record<string, unknown>; onChange(fn: () => void): Disposer };
    /** 使用者換畫質時場景不過載：onChange 裡就地用新值（kit 的 threeStage 換解析度）。 */
    readonly quality: { preset(): SceneQualityPreset; get(key: string): number | boolean | undefined; onChange(fn: () => void): Disposer };
    readonly anchors: { add(anchor: SceneAnchor): void; list<K extends SceneAnchorKind>(kind: K): Extract<SceneAnchor, { kind: K }>[] };
    /**
     * 每幀告訴宿主一個表面的四個角在盒子裡的位置，宿主把借來的歌詞樣式、背景貼上去（清單寫了貼什麼；
     * 貼著背景的表面，場景要在那裡留透明的洞）。傳 null 時盒子藏起來，也不接點選。
     * opacity（1.x 新增，預設 1）：貼上去的東西有多亮，比如放映機遮光板關上時熒幕上什麼都沒有。
     */
    readonly surfaces: {
        place(id: string, cornersOnScreen: ScreenQuad | null, look?: { opacity?: number }): void;
        /**
         * 這個表面現在顯示的畫面（使用者的歌詞樣式和背景，看到的樣子），縮成 width × height（每邊最多 64）。
         * 拿不到時為 null：網頁版、表面沒放上或在視窗外、視窗最小化。要截視窗，一秒幾次就夠。
         */
        sample(id: string, width: number, height: number): Promise<ImageBitmap | null>;
    };
    /** 使用者在座點陣圖上選的座位錨點 id，沒選時為 null（場景用自己的 preferred 座位）。 */
    readonly viewpoints: { chosen(): string | null };
    readonly sound: SceneSound;
    on<K extends keyof SceneEvents>(type: K, fn: (event: SceneEvents[K]) => void): Disposer;
    /** 第一幀畫好了；宿主這時才把場景露出來。 */
    ready(): void;
    log: { info(message: string, ...rest: unknown[]): void; warn(message: string, ...rest: unknown[]): void };
}

export interface SceneRuntime {
    /** 每幀一次；暫停時 dt 為 0。秒。 */
    frame: (frame: { dt: number; now: number }) => void;
    resize?: (size: { width: number; height: number; dpr: number }) => void;
    dispose: () => void;
}

export type SceneFactory = (ctx: SceneContext) => SceneRuntime | Promise<SceneRuntime>;

export interface SceneDefinition {
    manifest: SceneManifest;
    /** 第一次顯示時才調；返回建執行體的函式。 */
    load: () => Promise<SceneFactory>;
}

export interface SceneEntryModule {
    default: SceneDefinition;
}

export const defineScene = (definition: SceneDefinition) => definition;

// ---------------------------------------------------------------- 清單校驗

const isPlacement = (value: unknown, words: readonly string[]) => (
    (typeof value === 'string' && words.includes(value))
    || (typeof value === 'object' && value !== null && typeof (value as { surface?: unknown }).surface === 'string')
);

/** 宿主讀得懂的 engine 範圍：主版本是 1。 */
const engineRangeFits = (range: unknown) => typeof range === 'string' && /^[\^~]?1(\.\d+){0,2}$/.test(range.trim());

/**
 * What is wrong with a manifest, as plain sentences; empty when the host can use it. Built-in scenes,
 * mod scenes and data packages are checked by this same function.
 */
export const checkSceneManifest = (manifest: unknown): string[] => {
    if (typeof manifest !== 'object' || manifest === null) return ['manifest is not an object'];
    const m = manifest as Partial<SceneManifest>;
    const problems: string[] = [];
    if (m.format !== 1) problems.push(`format ${String(m.format)} is not 1`);
    if (!engineRangeFits(m.engine)) problems.push(`engine "${String(m.engine)}" does not fit ${SCENE_ENGINE_VERSION}`);
    if (typeof m.id !== 'string' || m.id === '') problems.push('id is missing');
    if (typeof m.version !== 'string' || m.version === '') problems.push('version is missing');
    if (typeof m.name !== 'object' || m.name === null) problems.push('name is missing');
    if (!m.lyrics || !isPlacement(m.lyrics.style, ['none', 'overlay'])) problems.push('lyrics is not { style }');
    if (!m.background || !isPlacement(m.background.host, ['none', 'behind'])) problems.push('background is not { host }');
    const surfaceIds = new Set((m.surfaces ?? []).map(surface => surface.id));
    for (const surface of m.surfaces ?? []) {
        if (surface.tone !== undefined && surface.tone !== 'dark' && surface.tone !== 'light') problems.push(`surface "${surface.id}" tone is not 'dark' or 'light'`);
    }
    for (const placement of [m.lyrics?.style, m.background?.host]) {
        if (typeof placement === 'object' && placement !== null && !surfaceIds.has(placement.surface)) {
            problems.push(`surface "${placement.surface}" is not in surfaces`);
        }
    }
    const presets = m.quality?.presets;
    if (!presets || !presets.low || !presets.medium || !presets.high || !m.quality || !presets[m.quality.default]) {
        problems.push('quality needs low, medium and high presets and a default among them');
    }
    return problems;
};
