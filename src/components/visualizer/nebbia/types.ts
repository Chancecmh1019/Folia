import type { LyricRenderOverride } from '../../../types';
import type { MotionValue } from 'framer-motion';
import type { Line } from '../../../types';

// src/components/visualizer/nebbia/types.ts
// 霧箋的 tuning：歌詞怎麼出現在霧上、寫完怎麼消失，霧和窗外的幾項，聚光燈、雨點和顛簸的強弱。
// 原型（dev/prototypes/fog-write）裡的其餘引數在這裡寫死成常量（nebbiaConstants.ts）。檔案末尾是執行時的輸入型別。

/**
 * 字怎麼出現，開啟的幾種都會用到：手指一筆一筆寫、整個字從霧裡慢慢透出來、先哈一口氣再在白氣上寫（nebbiaBreath.ts）。
 * 書寫的兩種開著幾種就每句隨機挑一種；慢慢顯現和書寫的一起開時，只用在來不及寫完的句子上（nebbiaScene.ts 的 applyAppear）。
 */
export const NEBBIA_APPEAR_STYLES = ['write', 'fade', 'breath'] as const;
export type NebbiaAppearStyle = typeof NEBBIA_APPEAR_STYLES[number];

/** 寫完怎麼消失：慢慢起霧、兩根手指來回搓掉；兩種都開就每句隨機。 */
export const NEBBIA_FADE_STYLES = ['fog', 'fingers'] as const;
export type NebbiaFadeStyle = typeof NEBBIA_FADE_STYLES[number];

/** 一句的構圖（nebbiaCompositions.ts）：橫條、兩行錯落、三行錯落、十字、豎柱、刊頭、徽章、豎排幾列、環繞。 */
export const NEBBIA_LAYOUTS = ['ribbon', 'lines2', 'lines3', 'cross', 'pillar', 'header', 'badge', 'columns', 'orbit'] as const;
export type NebbiaLayout = typeof NEBBIA_LAYOUTS[number];

/** 窗外畫哪幾樣（每樣一個開關，可以全關）：聚光燈、樓群、霓虹路燈招牌的光斑、車燈、溼路面和倒影。 */
export const NEBBIA_SCENERY = ['spot', 'buildings', 'lights', 'cars', 'road'] as const;
export type NebbiaSceneryPart = typeof NEBBIA_SCENERY[number];

/** 窗外的雨：跟著車速斜著落、豎直落、不下。 */
export const NEBBIA_RAIN = ['slant', 'straight', 'off'] as const;
export type NebbiaRain = typeof NEBBIA_RAIN[number];

/**
 * 窗外是什麼：霧箋自己畫的雨夜街景、水族箱，或者共用背景（霧變成一層半透明的霧、日白夜深，擦開的字透出後面；透明模式下就是桌面）。
 */
export const NEBBIA_BEHIND = ['night', 'snowNight', 'aquarium', 'backdrop'] as const;
export type NebbiaBehind = typeof NEBBIA_BEHIND[number];
/**
 * 前面的霧玻璃上掛的水，和窗外是什麼分開選：雨窗（大大小小的凝結水珠、雨點打窗）、凝露（一層很密的細小冷凝水珠慢慢滲出來，
 * nebbiaCondensation.ts）、雪窗（雪花打在玻璃上粘住、慢慢化成水珠，寫字的手指經過時把雪抹開，nebbiaSnow.ts；街景窗外不下雨）。
 * 換窗外不動玻璃；沒存過玻璃的舊 tuning 讀時按窗外搭配（NEBBIA_GLASS_FOR）。
 */
export const NEBBIA_GLASS = ['rain', 'dew', 'snow'] as const;
export type NebbiaGlass = typeof NEBBIA_GLASS[number];
/** 窗外的默认搭配（只给没存过玻璃的旧 tuning 用）：雨夜街景配雨窗、雪夜街道配融雪、水族箱配凝露；共用背景不换。 */
export const NEBBIA_GLASS_FOR: Partial<Record<NebbiaBehind, NebbiaGlass>> = { night: 'rain', snowNight: 'snow', aquarium: 'dew' };
/** 雾笺自己画的窗外场景（着色器按它编，nebbiaShaders.ts）：雪夜街道和雨夜共用街景着色器，只把雨换成雪；选了共用背景时水珠里折射的还是街景；透明时选了水族箱就折射水族箱。 */
export type NebbiaWindowScene = 'night' | 'snowNight' | 'aquarium';
/** 水族箱里最多几只水母（着色器里 uniform 数组的长度）。 */
export const NEBBIA_MAX_JELLIES = 24;
/** 著色器裡跟拍冒泡最多同時幾排（nebbiaBubbleGlsl.ts 的 uBurst）。 */
export const NEBBIA_MAX_BURSTS = 12;

export interface NebbiaTuning {
    /** 解析度與抗鋸齒（#929）：預設跟隨「動畫與效能」裡的全域性擋位（utils/lyricRenderQuality.ts）。 */
    render: LyricRenderOverride;
    /** 開啟的出現方式，至少一種。 */
    appear: NebbiaAppearStyle[];
    /** 開啟的消失方式，至少一種。 */
    fade: NebbiaFadeStyle[];
    /** 開啟的構圖，至少一種。 */
    layouts: NebbiaLayout[];
    /** 窗外是街景、水族箱還是共用背景；播放頁透明時總是共用背景（那時背景卸掉，透出桌面）。 */
    behind: NebbiaBehind;
    /** 前面霧玻璃上的水：雨窗還是凝露。著色器按它編，換了要重建執行時。 */
    glass: NebbiaGlass;
    /** 窗外開啟的幾樣，可以一樣都沒有。 */
    scenery: NebbiaSceneryPart[];
    /** 窗外的雨。 */
    rain: NebbiaRain;
    /** 最後一句唱完後在玻璃上寫出曲名和歌手（nebbiaCredits.ts）。 */
    credits: boolean;
    /** 手寫歪斜：整字轉動、上下錯落、整行傾斜。 */
    jitter: number;
    /** 手寫變形：字形斜切胖瘦、筆畫長短偏移、手抖。 */
    warp: number;
    /** 霧氣濃度。 */
    mist: number;
    /** 下一句開始後，寫好的字再保持幾秒才起霧。 */
    hold: number;
    /** 重新起霧用幾秒。 */
    refog: number;
    /** 筆畫粗細（× 字號）。 */
    strokeWidth: number;
    /** 書寫速度（× 自然書寫速度）。 */
    writeSpeed: number;
    /** 句尾順手畫一個主題圖示的機率。 */
    doodle: number;
    /** 車速：窗外移動的快慢，0 是停站。 */
    busSpeed: number;
    /** 主題色霓虹的亮度。 */
    neon: number;
    /** 聚光燈強度，0 關。 */
    spot: number;
    /** 聚光燈光源的橫向位置（× 屏寬），另一盞在左右對稱的位置。 */
    spotX: number;
    /** 雨點打在玻璃上的密度，0 關。 */
    rainHit: number;
    /** 吐字時砸下的大雨點大小，0 不砸。 */
    rainBig: number;
    /** 顛簸強度，0 關。 */
    bump: number;
    /** 渲染解析度（× CSS 畫素，最高 2 倍裝置畫素比）。 */
    /** 水族箱里几只水母。 */
    jellies: number;
    /** 水母大小（× 預設）。 */
    jellySize: number;
    /** 水族箱的氣泡多少：冒泡的泉眼和大泡的多少。 */
    bubbles: number;
    /** 凝露玻璃的冷凝水珠：多少（× 預設，0 沒有）、大小（× 預設）、高光（× 預設）。 */
    dew: number;
    dewSize: number;
    dewGlint: number;
    /** 雪窗：打到玻璃上的雪多少（× 預設，0 沒有）、雪花大小（× 預設）、化得多快（× 預設）。 */
    snow: number;
    snowSize: number;
    snowMelt: number;
    /** 风雪街道地面积雪的融化强度：弱时雪晶长时间堆积、化得慢，强时化得快、积不起来。 */
    snowGroundMelt: number;
    /** 风雪街道雪地的光照强度滑杆 0..1：深色主题映射到 0..0.33（夜里暗），浅色主题映射到 0.67..1（白天亮）。 */
    snowGroundLight: number;
}

/** 各個數值項的範圍：設定面板的滑塊和歸一化共用。 */
export const NEBBIA_LIMITS = {
    jitter: { min: 0, max: 1.5 },
    warp: { min: 0, max: 1.5 },
    mist: { min: 0.2, max: 1 },
    hold: { min: 0, max: 6 },
    refog: { min: 0.5, max: 12 },
    strokeWidth: { min: 0.04, max: 0.16 },
    writeSpeed: { min: 0.4, max: 2.5 },
    doodle: { min: 0, max: 1 },
    busSpeed: { min: 0, max: 3 },
    neon: { min: 0, max: 2 },
    spot: { min: 0, max: 2 },
    spotX: { min: 0, max: 1 },
    rainHit: { min: 0, max: 3 },
    rainBig: { min: 0, max: 2 },
    bump: { min: 0, max: 2.5 },
    jellies: { min: 0, max: NEBBIA_MAX_JELLIES },
    jellySize: { min: 0.5, max: 1.8 },
    bubbles: { min: 0, max: 1 },
    dew: { min: 0, max: 1.5 },
    dewSize: { min: 0.5, max: 2 },
    dewGlint: { min: 0, max: 2 },
    snow: { min: 0, max: 3 },
    snowSize: { min: 0.5, max: 2 },
    snowMelt: { min: 0.25, max: 3 },
    snowGroundMelt: { min: 0.2, max: 3 },
    snowGroundLight: { min: 0, max: 1 },
} as const satisfies Partial<Record<keyof NebbiaTuning, { min: number; max: number }>>;

export type NebbiaNumberKey = keyof typeof NEBBIA_LIMITS;

export const DEFAULT_NEBBIA_TUNING: NebbiaTuning = {
    render: { scale: 'global', antialias: 'global' },
    appear: ['write', 'fade'],
    fade: ['fog'],
    layouts: [...NEBBIA_LAYOUTS],
    behind: 'night',
    glass: 'rain',
    scenery: [...NEBBIA_SCENERY],
    rain: 'slant',
    credits: true,
    jitter: 0.6,
    warp: 0.6,
    mist: 0.75,
    hold: 1.2,
    refog: 4,
    strokeWidth: 0.09,
    writeSpeed: 1,
    doodle: 0.3,
    busSpeed: 1,
    neon: 1,
    spot: 0.5,
    spotX: 0.8,
    rainHit: 1,
    rainBig: 1,
    bump: 1,
    jellies: 16,
    jellySize: 1,
    bubbles: 0.6,
    dew: 1,
    dewSize: 1,
    dewGlint: 1,
    snow: 1,
    snowSize: 1,
    snowMelt: 1,
    snowGroundMelt: 1,
    snowGroundLight: 0.55,
};

/** 執行時（createNebbiaRuntime.ts）的歌：歌詞、隨機種子，片尾寫的曲名和歌手。 */
export interface NebbiaSong { lines: Line[]; seed: string | number; title?: string | null; artist?: string | null }
/** React 外殼交給執行時的宿主、兩個每幀讀的 MotionValue 和回撥。 */
export interface NebbiaRuntimeInput {
    host: HTMLElement;
    /** 窗外不畫，畫布帶透明通道：霧是半透明的（顏色跟主題日夜），擦開的地方全透明。建好就不變，要換得重建執行時。 */
    seeThrough: boolean;
    /** 窗外畫哪套場景（透出後面時水珠裡折射的那套）。著色器按它編，建好就不變，要換得重建執行時。 */
    scene: NebbiaWindowScene;
    /** 前面霧玻璃上的水（tuning.glass）。著色器按它編，建好就不變，要換得重建執行時。 */
    glass: NebbiaGlass;
    currentTime: MotionValue<number>;
    vocal: MotionValue<number>;
    onFirstFrame: () => void;
    onFailed: () => void;
    /** WebGL 上下文丟了又回來：外殼重建一個執行時。 */
    onRestored: () => void;
}
