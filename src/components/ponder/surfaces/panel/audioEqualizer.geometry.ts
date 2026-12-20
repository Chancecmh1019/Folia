import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/panel/audioEqualizer.geometry.ts
// audioEqualizer.surface.tsx 畫的那張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/** 十根推子裡每一根佔 bands 的幾成寬。十根等寬，中間沒有縫。 */
const BAND_WIDTH = 0.1;

/**
 * 音訊效果器視窗（十段均衡加效果鏈），座標系是那個視窗。
 *
 * 從上到下：標題和右上角的總開關；一排預設（六個內建、兩個自定義槽，右端復位）；
 * 「頻段增益」一張卡，裡面十根推子；「效果鏈」一張卡，裡面三列三排九項。
 *
 * 推子那一排要能指著其中一根講：拖任何一根都會把當前預設**靜默**換成自定義槽
 * 並把值寫進去，而這件事只有對著一根推子和預設排同時說才成立。
 */
export const AUDIO_EQUALIZER_GEOMETRY = {
    title: { left: 0.027, top: 0.03, width: 0.3, height: 0.06 },
    /** 右上角：一行寫著開沒開的字，加一顆開關。它右邊是關閉視窗的叉。 */
    enable: { right: 0.068, top: 0.024, width: 0.17, height: 0.042 },
    close: { right: 0.024, top: 0.03, width: 0.022, square: true },
    /** 六個內建預設。 */
    presets: { left: 0.027, top: 0.105, width: 0.422, height: 0.04 },
    /** 同一排裡緊跟著的兩個自定義槽，和排尾那顆復位。 */
    customSlots: { left: 0.456, top: 0.105, width: 0.175, height: 0.04 },
    reset: { right: 0.03, top: 0.105, width: 0.03, square: true },
    /** 「頻段增益」那張卡，和卡里十根推子佔的那一塊。 */
    bandsCard: { left: 0.026, right: 0.026, top: 0.22, height: 0.43 },
    bands: { left: 0.1045, top: 0.235, width: 0.818, height: 0.39 },
    /** 相對 bands：第四根推子，教程拖的就是它。 */
    bandFader: { left: BAND_WIDTH * 3, top: 0, width: BAND_WIDTH, height: 1 },
    /** 「效果鏈」那張卡。 */
    effects: { left: 0.026, right: 0.026, top: 0.72, bottom: 0.028 },
    /** 相對 effects：會加噪的那兩項（位元降質、黑膠噪聲）名字旁邊的小徽章。教程指的是第一枚。 */
    noiseBadge: { left: 0.092, top: 0.43, width: 0.04, height: 0.085 },
    noiseBadgeSecond: { left: 0.754, top: 0.43, width: 0.04, height: 0.085 },
} satisfies Record<string, PonderRelativeRect>;
