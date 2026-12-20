// src/components/visualizer/machi/types.ts
// 町景的 tuning：哪個場景、什麼時間、什麼天氣（三項都可以是“自動”：場景和天氣按歌的 seed 選，時間跟本地時鐘走），
// 鏡頭（預設構圖，或固定在自己調的視角上，每個場景各存一份；可以開著緩慢的運鏡，快慢可調）與景深（光圈、強弱、清晰範圍、移軸、對焦在哪），以及畫質（解析度、抗鋸齒、陰影、
// 倒影、輝光、自動降級；面板上的高 / 平衡 / 低只是幾套細項，不單獨存）。

/** 場景：便利店街角、加油站停車場、城寨酒吧。 */
export const MACHI_SCENE_IDS = ['konbini', 'station', 'kowloon'] as const;
export type MachiSceneId = typeof MACHI_SCENE_IDS[number];

export const MACHI_TIMES_OF_DAY = ['auto', 'day', 'dusk', 'night'] as const;
export type MachiTimeOfDay = typeof MACHI_TIMES_OF_DAY[number];

export const MACHI_WEATHERS = ['auto', 'clear', 'rain', 'snow', 'fog'] as const;
export type MachiWeather = typeof MACHI_WEATHERS[number];

/** 鏡頭：預設構圖（拖動後過一會兒自己回正），或固定在自定義視角上（拖動後就停在那裡並記住，每個場景各一份）。 */
export const MACHI_CAMERA_MODES = ['default', 'custom'] as const;
export type MachiCameraMode = typeof MACHI_CAMERA_MODES[number];

/** 對焦在哪：畫面中心（鏡頭繞著轉的那一點）、場景裡的歌詞屏、手動（畫面中心往前往後挪）。 */
export const MACHI_FOCUS_MODES = ['center', 'lyrics', 'manual'] as const;
export type MachiFocusMode = typeof MACHI_FOCUS_MODES[number];

/**
 * 自定義視角，相對場景的預設構圖：水平轉角與俯仰（度）、遠近（預設縮放的倍數）、沿地面平移（米：左右、前後，
 * 按預設朝向）。每個場景各存一份。
 */
export interface MachiCameraView {
    azimuth: number;
    elevation: number;
    zoom: number;
    panX: number;
    panZ: number;
}

/** 自定義視角各項的範圍（設定面板的滑塊與歸一化共用）。 */
export const MACHI_VIEW_LIMITS = {
    azimuth: { min: -75, max: 75 },
    elevation: { min: -12, max: 40 },
    zoom: { min: 0.5, max: 2.8 },
    panX: { min: -5, max: 5 },
    panZ: { min: -5, max: 5 },
} as const satisfies Record<keyof MachiCameraView, { min: number; max: number }>;

/**
 * 景深各項的範圍：光圈（f 值：越小光圈越大，清晰的那一層越薄、焦外越虛，燈光虛成圓形光斑；f/8 是原來的微縮感）、
 * 強度（0 關，1 是預設，到 2 更虛）、清晰範圍的倍數、移軸、手動對焦的前後（米）。
 */
export const MACHI_DOF_LIMITS = {
    aperture: { min: 1.4, max: 16 },
    dof: { min: 0, max: 2 },
    dofRange: { min: 0.3, max: 3 },
    tiltShift: { min: 0, max: 1 },
    focusOffset: { min: -10, max: 10 },
} as const;

/** 光圈的幾檔（f 值，相鄰兩檔進光量差一倍）：滑塊按檔走，存的是 f 值。 */
export const MACHI_APERTURE_STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16] as const;

/** 運鏡速度的範圍（倍數，1 是原來的快慢）。 */
export const MACHI_MOTION_SPEED_LIMITS = { min: 0.25, max: 3 } as const;

/** 渲染分辨率：屏幕像素的几成（高 DPI 屏上最多按 2 倍 CSS 像素算）。 */
export const MACHI_RENDER_SCALES = [1, 0.75, 0.5] as const;
export type MachiRenderScale = typeof MACHI_RENDER_SCALES[number];

/** 抗鋸齒：關、FXAA（最省）、SMAA（幾何邊緣 MSAA，墨線與雨絲後期 SMAA）、超取樣（按 2 倍解析度畫再縮回來）。 */
export const MACHI_ANTIALIAS_MODES = ['off', 'fxaa', 'smaa', 'ssaa'] as const;
export type MachiAntialias = typeof MACHI_ANTIALIAS_MODES[number];

/** 解析度、抗鋸齒兩項的「跟隨全域性」：用「動畫與效能」裡歌詞畫布的全域性擋位（utils/lyricRenderQuality.ts）。 */
export const MACHI_FOLLOW_GLOBAL = 'global';

/** 陰影、倒影的檔：關、低、高。 */
export const MACHI_DETAIL_LEVELS = ['off', 'low', 'high'] as const;
export type MachiDetailLevel = typeof MACHI_DETAIL_LEVELS[number];

export interface MachiQuality {
    /** global：全域性擋位的倍數（大於 1 時按超取樣畫）。 */
    renderScale: MachiRenderScale | typeof MACHI_FOLLOW_GLOBAL;
    /** global：全域性擋位的抗鋸齒開就是 SMAA（町景原來的預設），關就是關。 */
    antialias: MachiAntialias | typeof MACHI_FOLLOW_GLOBAL;
    /** 月光 / 太陽的陰影圖：關、1024、2048。 */
    shadows: MachiDetailLevel;
    /** 溼路面的倒影貼圖：關、0.3、0.5 倍解析度。 */
    reflections: MachiDetailLevel;
    /** bloom 與橫向鏡頭光條。 */
    glow: boolean;
    /** 幀時長期偏高時在這套設定之下逐步降低（不會高過這套設定）。 */
    adaptive: boolean;
    /**
     * 存檔的版本。沒有它的是有「跟隨全域性」之前存的：那時解析度 100%、SMAA 就是預設值（沒人動過也會存下來），
     * 讀的時候換成跟隨全域性（normalizeMachiQuality），之後存的都帶著它。
     */
    revision?: typeof MACHI_QUALITY_REVISION;
}

export const MACHI_QUALITY_REVISION = 2;

export const MACHI_QUALITY_PRESET_IDS = ['high', 'balanced', 'low'] as const;
export type MachiQualityPresetId = typeof MACHI_QUALITY_PRESET_IDS[number];

/**
 * 面板上的三檔：每檔是一套細項（自動降級不歸預設管）。高檔的解析度和抗鋸齒跟隨全域性：全域性擋位是預設值時就是 1 倍 + SMAA
 * （MSAA×4 加 SMAA，高 DPI 屏最多按 2 倍算），和原來的高檔一樣。
 */
export const MACHI_QUALITY_PRESETS: Record<MachiQualityPresetId, Omit<MachiQuality, 'adaptive'>> = {
    high: { renderScale: MACHI_FOLLOW_GLOBAL, antialias: MACHI_FOLLOW_GLOBAL, shadows: 'high', reflections: 'high', glow: true },
    balanced: { renderScale: MACHI_FOLLOW_GLOBAL, antialias: 'fxaa', shadows: 'low', reflections: 'low', glow: true },
    low: { renderScale: 0.75, antialias: 'off', shadows: 'off', reflections: 'off', glow: false },
};

export const DEFAULT_MACHI_QUALITY: MachiQuality = { ...MACHI_QUALITY_PRESETS.high, adaptive: true, revision: MACHI_QUALITY_REVISION };

export interface MachiTuning {
    scene: 'auto' | MachiSceneId;
    timeOfDay: MachiTimeOfDay;
    weather: MachiWeather;
    camera: MachiCameraMode;
    /** 各場景的自定義視角。 */
    views: Record<MachiSceneId, MachiCameraView>;
    /** 運鏡：鏡頭在靜止位置附近緩慢地轉、推拉、平移（隨歌曲暫停）。 */
    motion: boolean;
    /** 運鏡的快慢（倍數）。 */
    motionSpeed: number;
    /** 光圈（f 值）。 */
    aperture: number;
    dof: number;
    dofRange: number;
    tiltShift: number;
    focus: MachiFocusMode;
    focusOffset: number;
    /** 模擬節拍：沒開智慧動感模式時，霓虹隨拍和大屏閃拍按固定節拍走（engine/beatFx.ts 的 MACHI_BEAT.steady）。 */
    simulatedBeat: boolean;
    quality: MachiQuality;
}

export const DEFAULT_MACHI_VIEW: MachiCameraView = { azimuth: 0, elevation: 0, zoom: 1, panX: 0, panZ: 0 };

export const DEFAULT_MACHI_VIEWS: Record<MachiSceneId, MachiCameraView> = {
    konbini: DEFAULT_MACHI_VIEW,
    station: DEFAULT_MACHI_VIEW,
    kowloon: DEFAULT_MACHI_VIEW,
};

export const DEFAULT_MACHI_TUNING: MachiTuning = {
    scene: 'auto',
    timeOfDay: 'auto',
    weather: 'auto',
    camera: 'default',
    views: DEFAULT_MACHI_VIEWS,
    motion: false,
    motionSpeed: 1,
    aperture: 8,
    dof: 1,
    dofRange: 1,
    tiltShift: 0.3,
    focus: 'center',
    focusOffset: 0,
    simulatedBeat: true,
    quality: DEFAULT_MACHI_QUALITY,
};
