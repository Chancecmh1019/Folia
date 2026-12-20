import type { Theme } from '../../../types';
import { parseColorChannels } from '../../../utils/colorMix';

// src/components/visualizer/metaphor/metaphorPalette.ts
// 隱喻的配色（純函式）：主題 → 紙、墨、強調色、網點四個顏色（0..1 的 sRGB，著色器裡直接混）。
// 紙是主題的背景色，墨是主色（「畫面反相」開著時兩個對調，網點和強調色跟著新的紙重新算）；網點用次色，和紙太接近時往墨那邊拉，免得網點看不見；強調色和紙分不開時同樣處理，和墨分不開時換成一檔灰。

export type MetaphorRgb = [number, number, number];

export interface MetaphorPalette {
    paper: MetaphorRgb;
    ink: MetaphorRgb;
    accent: MetaphorRgb;
    tone: MetaphorRgb;
}

const FALLBACK: MetaphorPalette = { paper: [0.06, 0.06, 0.07], ink: [0.95, 0.94, 0.9], accent: [0.9, 0.3, 0.2], tone: [0.5, 0.5, 0.52] };

const read = (color: string, fallback: MetaphorRgb): MetaphorRgb => {
    const channels = parseColorChannels(color);
    return channels ? [channels.r / 255, channels.g / 255, channels.b / 255] : fallback;
};

const luma = (color: MetaphorRgb) => 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
const mix = (from: MetaphorRgb, to: MetaphorRgb, amount: number): MetaphorRgb => [
    from[0] + (to[0] - from[0]) * amount, from[1] + (to[1] - from[1]) * amount, from[2] + (to[2] - from[2]) * amount,
];
const distance = (a: MetaphorRgb, b: MetaphorRgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** 往墨那邊拉，直到和紙拉開 min 這麼遠（最多拉到七成）。 */
const awayFromPaper = (color: MetaphorRgb, paper: MetaphorRgb, ink: MetaphorRgb, min: number): MetaphorRgb => {
    let out = color;
    for (let amount = 0.2; distance(out, paper) < min && amount <= 0.7; amount += 0.1) out = mix(color, ink, amount);
    return out;
};

/** 關鍵字的顏色：和紙分不開時往墨那邊拉，讀不出來的顏色（壞的色值）用強調色。 */
export const resolveMetaphorKeywordColor = (color: string, palette: MetaphorPalette): MetaphorRgb => {
    const channels = parseColorChannels(color);
    if (!channels) return palette.accent;
    return awayFromPaper([channels.r / 255, channels.g / 255, channels.b / 255], palette.paper, palette.ink, 0.25);
};

export const resolveMetaphorPalette = (theme: Theme, flip = false): MetaphorPalette => {
    let paper = read(theme.backgroundColor, FALLBACK.paper);
    let ink = read(theme.primaryColor, FALLBACK.ink);
    // 主色和背景分不開（壞主題）：墨換成紙的反面
    if (Math.abs(luma(ink) - luma(paper)) < 0.18) ink = luma(paper) > 0.5 ? [0.08, 0.08, 0.09] : [0.95, 0.94, 0.9];
    if (flip) [paper, ink] = [ink, paper];
    const tone = awayFromPaper(read(theme.secondaryColor, FALLBACK.tone), paper, ink, 0.22);
    let accent = awayFromPaper(read(theme.accentColor, FALLBACK.accent), paper, ink, 0.25);
    // 強調色和墨是同一個顏色（預設主題就是）：壓在字上的融球會和字糊成一片，換成紙墨之間的一檔灰
    if (distance(accent, ink) < 0.25) accent = mix(paper, ink, 0.42);
    return { paper, ink, accent, tone };
};
