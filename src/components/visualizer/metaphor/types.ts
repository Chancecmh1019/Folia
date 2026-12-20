import type { LyricRenderOverride } from '../../../types';
import { DEFAULT_LYRIC_RENDER_OVERRIDE } from '../../../utils/lyricRenderQuality';

// src/components/visualizer/metaphor/types.ts
// 隱喻（Metaphor）的 tuning：型別、預設值、每個數值項的範圍。

export interface MetaphorTuning {
    /** 解析度（全屏著色器沒有 MSAA，只看倍數）。 */
    render: LyricRenderOverride;
    /** 鏡頭切換的快慢，倍數：越大一句裡切得越多。 */
    cutPace: number;
    /** 運鏡幅度（推拉、手持晃動、傾斜角度），0 是每個鏡頭都鎖死。 */
    cameraMotion: number;
    /** 流體：墨的邊緣被流場推著晃的幅度。 */
    flow: number;
    /** 融球和裝飾圖形的多少。 */
    blobs: number;
    /** 半調網點的大小，倍數。 */
    halftone: number;
    /** 砂紙顆粒的強度。 */
    grain: number;
    /** 反相鏡頭：一部分鏡頭紙和墨對調。 */
    negative: boolean;
    /** 畫面反相：紙和墨整個對調，等於把對主題明暗的反應翻過來（深色主題出白紙黑墨，淺色主題出黑紙白墨）。 */
    flip: boolean;
    /** 關鍵字著色：主題的關鍵字（wordColors）各用自己的顏色；關著（預設）就和別的字一樣是墨色。 */
    keywordColors: boolean;
    /** 句與句之間的轉場（漫墨、衝鏡）；關掉就全是硬切。 */
    transitions: boolean;
}

export type MetaphorNumberKey = { [K in keyof MetaphorTuning]: MetaphorTuning[K] extends number ? K : never }[keyof MetaphorTuning];
export type MetaphorBooleanKey = { [K in keyof MetaphorTuning]: MetaphorTuning[K] extends boolean ? K : never }[keyof MetaphorTuning];

export const METAPHOR_LIMITS: Record<MetaphorNumberKey, { min: number; max: number }> = {
    cutPace: { min: 0.4, max: 2 },
    cameraMotion: { min: 0, max: 2 },
    flow: { min: 0, max: 2 },
    blobs: { min: 0, max: 2 },
    halftone: { min: 0.5, max: 2.5 },
    grain: { min: 0, max: 2 },
};

export const METAPHOR_BOOLEAN_KEYS: readonly MetaphorBooleanKey[] = ['negative', 'flip', 'keywordColors', 'transitions'];

export const DEFAULT_METAPHOR_TUNING: MetaphorTuning = {
    render: DEFAULT_LYRIC_RENDER_OVERRIDE,
    cutPace: 1,
    cameraMotion: 1,
    flow: 1,
    blobs: 1,
    halftone: 1,
    grain: 1,
    negative: true,
    flip: false,
    keywordColors: false,
    transitions: true,
};
