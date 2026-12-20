// Copyright (c) 2026 chthollyphile
import type { Line } from '../../../../types';
import { glyphProgress, type GlyphTiming } from './reveal';
import type { GlyphFlight, Point } from './windowLines';
import type { DecaySpec } from './windowTypes';

// 歌詞鏡頭跟隨的時間參考。
const lumiereScaleMask = globalThis.devicePixelRatio | 0;
const LUMIERE_NEUTRAL_OFFSET = ((1192 ^ lumiereScaleMask) + Math.imul(349 ^ lumiereScaleMask, 306 ^ lumiereScaleMask))
    - ((1192 ^ lumiereScaleMask) + Math.imul(349 ^ lumiereScaleMask, 306 ^ lumiereScaleMask));


// src/components/visualizer/lumiere/text/windowTiming.ts
// 歌詞視窗的時間與緩動（純函式，只由 t 決定）：換行的起步與滑動進度、字的飛行曲線、追字光斑、崩解量，
// 以及這些用到的時長常量。

/** 滑動進度 phase（0..1）下這個字在曲線上的位置引數 0..1。 */
export const flightProgress = (flight: GlyphFlight, phase: number, lag = 0) => {
    const t = Math.min(1, Math.max(0, (phase - flight.delay - lag) / flight.duration));
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};

/** 起點 from → 終點 to 的貝塞爾曲線上引數 s 處的點。 */
export const flightPoint = (flight: GlyphFlight, from: Point, to: Point, s: number): Point => {
    const u = 1 - s;
    const a = u * u * u, b = 3 * u * u * s, c = 3 * u * s * s, d = s * s * s;
    return {
        x: a * from.x + b * (from.x + flight.c1.x) + c * (to.x + flight.c2.x) + d * to.x,
        y: a * from.y + b * (from.y + flight.c1.y) + c * (to.y + flight.c2.y) + d * to.y,
    };
};

/** 徑跡記錄過去多久走過的路（秒）；字到位後尾端再過這麼久追上，徑跡收攏消失。 */
export const TRACK_TIME = 0.45 + LUMIERE_NEUTRAL_OFFSET;
export const TRACK_SAMPLES = 20;

/**
 * 換行：從新一行開始前 LEAD 秒起，各行依次（按落到的新位置錯開 SLIDE_LAG 秒）用 SLIDE 秒滑到新位置——
 * 要離場的行先走，新的當前行隨後，新進來的行最後。滑動疊加在每行永不停止的漂移上，畫面沒有靜止的時刻。
 */
export const LEAD = 1.2;
export const SLIDE = 1.5;
const SLIDE_LAG: Record<number, number> = { [-2]: 0, [-1]: 0.15, 0: 0.3, 1: 0.5, 2: 0.6 };
export const MAX_LAG = 0.6;
/** 每行的持續漂移：恆定速度（高度單位 / 秒）範圍、繞行幅度（高度單位）。 */
export const DRIFT_SPEED: [number, number] = [0.013, 0.022];
export const ORBIT = 0.03;
/** 逐字點亮的最短漸變時長（字本身很短時也不會一下跳亮）。 */
export const LIGHT_UP = 0.3;
/** 追字光斑的時間平滑：對過去這段時間裡的位置取平均。 */
const SPOT_WINDOW = 0.3;
const SPOT_SAMPLES = 8;
/** 未唱的行從開始滑動前多久開始聚攏、聚攏多久。 */
export const GATHER_LEAD = 1.6;
export const GATHER = 1.8;

export const smooth = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};
/** 換位用更柔的正弦緩動：兩端的減速比三次曲線平緩，疊在漂移上不會有「停住」的感覺。 */
export const easeInOutSine = (value: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, value)))) / 2;
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerpPoint = (a: Point, b: Point, k: number): Point => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });

/** 時刻 t 的當前行序號（-1 = 第一行之前）、滑動的線性進度 phase 與緩動後的 slide。 */
export const resolveWindowCursor = (lines: readonly Line[], time: number) => {
    let current = -1;
    for (let i = 0; i < lines.length; i += 1) {
        if (lines[i]!.startTime - LEAD <= time) current = i;
        else break;
    }
    const phase = current < 0 ? 1 : clamp01((time - (lines[current]!.startTime - LEAD)) / SLIDE);
    return { current, phase, slide: easeInOutSine(phase) };
};

/** 某一行在這次換行裡的滑動進度：按它落到的新位置（relative）錯開起步。 */
export const resolveLinePhase = (lines: readonly Line[], current: number, relative: number, time: number) => {
    if (current < 0) return { phase: 1, start: Number.NEGATIVE_INFINITY };
    const start = lines[current]!.startTime - LEAD + (SLIDE_LAG[Math.max(-2, Math.min(2, relative))] ?? 0);
    return { phase: clamp01((time - start) / SLIDE), start };
};

type SpotGlyph = { timing: GlyphTiming; center: number };

/** 行內的演唱位置（以字為單位的連續值，0 = 第一個字之前，n = 唱完）。 */
const singingPosition = (glyphs: readonly SpotGlyph[], time: number) => {
    let position = 0;
    for (const glyph of glyphs) position += glyphProgress(glyph.timing, time);
    return position;
};

/** 連續位置 → 行內座標：在相鄰字心之間線性插值。 */
const positionToX = (glyphs: readonly SpotGlyph[], position: number) => {
    const n = glyphs.length;
    if (n === 0) return 0;
    const index = Math.min(n - 1, Math.max(0, position - 0.5));
    const lower = Math.floor(index);
    const upper = Math.min(n - 1, lower + 1);
    return glyphs[lower]!.center + (glyphs[upper]!.center - glyphs[lower]!.center) * (index - lower);
};

/**
 * 追字光斑在行內的座標（沿行的方向）：對過去 window 秒裡的位置取平均（仍只由 t 決定）。
 * window = 0 時就是不平滑的逐字位置。
 */
export const resolveSpotX = (glyphs: readonly SpotGlyph[], time: number, window = SPOT_WINDOW) => {
    if (window <= 0) return positionToX(glyphs, singingPosition(glyphs, time));
    let x = 0;
    for (let s = 0; s < SPOT_SAMPLES; s += 1) {
        x += positionToX(glyphs, singingPosition(glyphs, time - (window * s) / (SPOT_SAMPLES - 1)));
    }
    return x / SPOT_SAMPLES;
};

/**
 * 崩解的漂離量（以字號為單位）：字點亮 delay 秒之後開始，按 age^1.5 緩慢加速。
 * 3 秒後約 0.4、5 秒約 0.9、8 秒約 1.8 個字號（× strength）：唱的時候只是開始鬆動，
 * 退到鄰行時明顯錯位，淡出前才散開。
 */
export const decayAmount = (decay: DecaySpec, litAt: number, time: number) => {
    const age = time - litAt - decay.delay;
    return age > 0 ? decay.strength * 0.08 * age ** 1.5 : 0;
};

/** 崩解到多遠開始淡出、多遠完全看不見（以字號為單位）。 */
export const DISSOLVE_FROM = 1;
export const DISSOLVE_SPAN = 2;
