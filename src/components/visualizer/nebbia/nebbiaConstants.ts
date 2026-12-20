// src/components/visualizer/nebbia/nebbiaConstants.ts
// 原型（feat/fog-write-prototype 分支 dev/prototypes/fog-write/index.html）裡能調、接入後寫死的引數（P），和幾個共用的小工具。
// 值都是原型裡調好的預設值；要開放成設定時挪進 types.ts 的 NebbiaTuning。

export const NEBBIA_FIXED = {
    /** 擦痕邊緣毛糙。 */
    edge: 0.6,
    /** 擦痕邊上凝出的小水珠。 */
    beads: 0.35,
    /** 偶爾往下淌的水珠。 */
    drip: 0.25,
    /** 水珠折射、高光。 */
    refract: 1,
    glint: 1,
    /** 霧上的凝結水珠密度。 */
    fieldDrops: 0.5,
    /** 風把下淌的水珠往後推（0 = 豎直往下）。 */
    wind: 0,
    /** 收筆處堆起的大水珠；字號小於 endBeadMin 畫素的不留。 */
    endBead: 1,
    endBeadMin: 48,
    /** 字被霧吞掉後水珠多掛幾秒。 */
    beadHold: 4,
    /** 讓位時哈氣蓋掉舊句子：白氣從中線鼓開到整片的秒數、新句子唱完後再留幾秒、散掉的秒數、濃度（nebbiaBreath.ts）。 */
    breathSpread: 1.2,
    breathHold: 1,
    breathFade: 8,
    breathThick: 0.7,
    /** 顛簸頻率、顛簸把大水珠震落的機率。 */
    bumpRate: 1,
    bumpFall: 0.5,
} as const;

/** 擦痕遮罩相對 CSS 畫素的解析度。 */
export const MASK_SCALE = 0.5;
/** 霧的預渲染相對畫布的縮小倍數。 */
export const FOG_DIV = 4;

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const smooth = (t: number) => t * t * (3 - 2 * t);
