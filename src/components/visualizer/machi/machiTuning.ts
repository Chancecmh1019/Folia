import { numberWithin } from '../tuningDefinition';
import { hashVisualizerSeed } from '../visualizerSeedHash';
import {
    DEFAULT_MACHI_QUALITY,
    DEFAULT_MACHI_TUNING,
    DEFAULT_MACHI_VIEW,
    DEFAULT_MACHI_VIEWS,
    MACHI_ANTIALIAS_MODES,
    MACHI_CAMERA_MODES,
    MACHI_DETAIL_LEVELS,
    MACHI_DOF_LIMITS,
    MACHI_FOCUS_MODES,
    MACHI_FOLLOW_GLOBAL,
    MACHI_MOTION_SPEED_LIMITS,
    MACHI_QUALITY_PRESET_IDS,
    MACHI_QUALITY_PRESETS,
    MACHI_QUALITY_REVISION,
    MACHI_RENDER_SCALES,
    MACHI_SCENE_IDS,
    MACHI_TIMES_OF_DAY,
    MACHI_VIEW_LIMITS,
    MACHI_WEATHERS,
    type MachiCameraView,
    type MachiQuality,
    type MachiQualityPresetId,
    type MachiSceneId,
    type MachiTuning,
} from './types';

// src/components/visualizer/machi/machiTuning.ts
// 町景 tuning 的歸一化：存檔、匯入、同步、設定面板都經 normalizeMachiTuning 補齊欄位、認不得的值回預設
// （以後刪掉的場景也回“自動”），數值夾進各自的範圍。“自動”場景按 seed 選也在這裡（純函式，執行時與單測共用）。

const SCENE_CHOICES: MachiTuning['scene'][] = ['auto', ...MACHI_SCENE_IDS];

/** 自定義視角：每項夾進範圍，缺的、壞的回預設。 */
export const normalizeMachiView = (raw: unknown): MachiCameraView => {
    const input = raw && typeof raw === 'object' ? raw as Partial<Record<keyof MachiCameraView, unknown>> : {};
    const field = (key: keyof MachiCameraView) => numberWithin(input[key], DEFAULT_MACHI_VIEW[key], MACHI_VIEW_LIMITS[key].min, MACHI_VIEW_LIMITS[key].max);
    return { azimuth: field('azimuth'), elevation: field('elevation'), zoom: field('zoom'), panX: field('panX'), panZ: field('panZ') };
};

/**
 * 各場景的自定義視角：每個場景按 normalizeMachiView 補齊。以前三個場景共用一份 view：沒有 views 時拿它給每個場景。
 */
export const normalizeMachiViews = (raw: unknown, legacy?: unknown): Record<MachiSceneId, MachiCameraView> => {
    const input = raw && typeof raw === 'object' ? raw as Partial<Record<MachiSceneId, unknown>> : null;
    if (!input && legacy === undefined) return DEFAULT_MACHI_VIEWS;
    return Object.fromEntries(MACHI_SCENE_IDS.map(id => [id, normalizeMachiView(input ? input[id] : legacy)])) as Record<MachiSceneId, MachiCameraView>;
};

/** 畫質：每項認得的值留下，缺的、壞的回預設。 */
export const normalizeMachiQuality = (raw: unknown): MachiQuality => {
    const input = raw && typeof raw === 'object' ? raw as Partial<Record<keyof MachiQuality, unknown>> : {};
    const d = DEFAULT_MACHI_QUALITY;
    const pick = <T>(choices: readonly T[], value: unknown, fallback: T): T => (choices.includes(value as T) ? value as T : fallback);
    // 有「跟隨全域性」之前存的：100% 和 SMAA 是當時的預設值，換成跟隨全域性（全域性擋位預設時畫面一樣）。
    const legacy = input.revision !== MACHI_QUALITY_REVISION;
    return {
        renderScale: legacy && input.renderScale === 1 ? MACHI_FOLLOW_GLOBAL : pick([MACHI_FOLLOW_GLOBAL, ...MACHI_RENDER_SCALES], input.renderScale, d.renderScale),
        antialias: legacy && input.antialias === 'smaa' ? MACHI_FOLLOW_GLOBAL : pick([MACHI_FOLLOW_GLOBAL, ...MACHI_ANTIALIAS_MODES], input.antialias, d.antialias),
        shadows: pick(MACHI_DETAIL_LEVELS, input.shadows, d.shadows),
        reflections: pick(MACHI_DETAIL_LEVELS, input.reflections, d.reflections),
        glow: typeof input.glow === 'boolean' ? input.glow : d.glow,
        adaptive: typeof input.adaptive === 'boolean' ? input.adaptive : d.adaptive,
        revision: MACHI_QUALITY_REVISION,
    };
};

/**
 * 影片匯出時町景用的畫質（渲染質量被釘住時，VisualizerMachi.tsx）：解析度、抗鋸齒都按跟隨全域性算（釘住的是 1×、自動，
 * 也就是 1 倍 + SMAA），町景自己選的倍數和抗鋸齒（含超取樣）都不算；自動降級關掉，免得匯出到一半被壓低解析度。
 * 陰影、倒影、輝光照使用者選的。
 */
export const pinMachiQualityForExport = (quality: MachiQuality): MachiQuality => (
    quality.renderScale === MACHI_FOLLOW_GLOBAL && quality.antialias === MACHI_FOLLOW_GLOBAL && !quality.adaptive
        ? quality
        : { ...quality, renderScale: MACHI_FOLLOW_GLOBAL, antialias: MACHI_FOLLOW_GLOBAL, adaptive: false }
);

/** 這套畫質是哪一檔預設（細項和某一檔完全一樣才算），不是就是自定義。 */
export const resolveMachiQualityPreset = (quality: MachiQuality): MachiQualityPresetId | 'custom' => (
    MACHI_QUALITY_PRESET_IDS.find(id => {
        const preset = MACHI_QUALITY_PRESETS[id];
        return (Object.keys(preset) as (keyof typeof preset)[]).every(key => preset[key] === quality[key]);
    }) ?? 'custom'
);

/** 任何存下來的值 → 完整、合法的 tuning。 */
export const normalizeMachiTuning = (raw: unknown): MachiTuning => {
    const stored = raw && typeof raw === 'object' ? raw as Partial<MachiTuning> & { view?: unknown } : {};
    const input = { ...DEFAULT_MACHI_TUNING, ...stored };
    const d = DEFAULT_MACHI_TUNING;
    const within = (key: keyof typeof MACHI_DOF_LIMITS) => numberWithin(input[key], d[key], MACHI_DOF_LIMITS[key].min, MACHI_DOF_LIMITS[key].max);
    return {
        scene: SCENE_CHOICES.includes(input.scene) ? input.scene : d.scene,
        timeOfDay: MACHI_TIMES_OF_DAY.includes(input.timeOfDay) ? input.timeOfDay : d.timeOfDay,
        weather: MACHI_WEATHERS.includes(input.weather) ? input.weather : d.weather,
        camera: MACHI_CAMERA_MODES.includes(input.camera) ? input.camera : d.camera,
        views: normalizeMachiViews(stored.views, stored.view),
        motion: typeof input.motion === 'boolean' ? input.motion : d.motion,
        motionSpeed: numberWithin(input.motionSpeed, d.motionSpeed, MACHI_MOTION_SPEED_LIMITS.min, MACHI_MOTION_SPEED_LIMITS.max),
        aperture: within('aperture'),
        dof: within('dof'),
        dofRange: within('dofRange'),
        tiltShift: within('tiltShift'),
        focus: MACHI_FOCUS_MODES.includes(input.focus) ? input.focus : d.focus,
        focusOffset: within('focusOffset'),
        simulatedBeat: typeof input.simulatedBeat === 'boolean' ? input.simulatedBeat : d.simulatedBeat,
        quality: normalizeMachiQuality(input.quality),
    };
};

/** 這首歌畫哪個場景：選了就用選的，“自動”按 seed 在所有場景裡挑一個（同一首歌總是同一個）。 */
export const resolveMachiSceneId = (tuning: Pick<MachiTuning, 'scene'>, seed: string | number): MachiSceneId => {
    if (tuning.scene !== 'auto') return tuning.scene;
    return MACHI_SCENE_IDS[hashVisualizerSeed(`machi-scene:${seed}`) % MACHI_SCENE_IDS.length]!;
};
