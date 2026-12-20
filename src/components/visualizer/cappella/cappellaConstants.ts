import { type PrepareOptions } from '@chenglou/pretext';
import { type VisualizerPreheatWindow } from '../runtime';

// src/components/visualizer/cappella/cappellaConstants.ts
// Cappella 的佈局與時序常量：可見訊息上限、頭像網格、預熱視窗、氣泡測量引數、逐字淡入時長。

export const SHORT_LINE_CHAR_LIMIT = 12;
export const MAX_VISIBLE_MESSAGES = 20;
export const AVATAR_GRID_SIZE = 3;
export const LEFT_AVATAR_INDICES = [0, 3, 6, 1, 4];
export const RIGHT_AVATAR_INDEX = 8;
export const CAPPELLA_PREHEAT_WINDOW: VisualizerPreheatWindow = {
    minLead: 0.18,
    maxLead: 1.1,
};
export const CAPPELLA_LAYOUT_CACHE_LIMIT = 32;
// 氣泡寬度動畫約 0.2s。氣泡尺寸使用提前後的時間軸，
// 讓橫向擴充套件先於字元出現啟動，避免臨界換行時字元短暫掉到下一行。
export const CAPPELLA_WIDTH_LOOKAHEAD_SECONDS = 0.2;
export const CAPPELLA_BUBBLE_TEXT_OPTIONS = { whiteSpace: 'pre-wrap' } satisfies PrepareOptions;
export const CAPPELLA_BUBBLE_FONT_WEIGHT = 400;
export const INTERLUDE_TEXT = '......';
export const DEFAULT_CHAR_FADE_MS = 220;
export const MIN_CHAR_FADE_MS = 40;
