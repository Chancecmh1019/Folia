import { FLIP_MAX_DELAY_MS, FLIP_STAGGER_MS_PER_CELL } from './flipPlan';
import { getPitch, type WallMetrics } from './layout';

// src/components/wall/wallHandoff.ts
// 兩面牆的「翻牌交接」（資料庫牆 bravais ↔ Lattice，設計稿 §7「進入佇列」）的時間表與對齊幾何，純計算、兩邊共用。
// 交接期間兩面牆同時掛著、疊在同一個視口裡：每個視口位置上先是離開的那面牆翻出半圈（0 → 90°），再是進來的那面牆
// 翻進半圈（−90° → 0），像同一面牆換了內容。兩面牆的格子不一定對齊（各自的相機），所以錯開按「到起點的螢幕距離」算，
// 而不是按 slot：同一個螢幕位置在兩面牆上拿到同一個延遲，翻出與翻進首尾相接。
// 半圈的時長與緩動與 bravais 磁貼的翻牌相同（bravaisConstants 的 150 / 210ms），錯開沿用 flipPlan（18ms/格，上限 420ms）。

/** 離開的那面牆翻出半圈（0 → 90°）。 */
export const WALL_HANDOFF_FLIP_OUT_MS = 150;
/** 進來的那面牆翻進半圈（−90° → 0）。 */
export const WALL_HANDOFF_FLIP_IN_MS = 210;
export const WALL_HANDOFF_STAGGER_MS_PER_CELL = FLIP_STAGGER_MS_PER_CELL;
export const WALL_HANDOFF_MAX_DELAY_MS = FLIP_MAX_DELAY_MS;
/** 一整波：最遠的位置開始翻出，到它翻進落定。 */
export const WALL_HANDOFF_WAVE_MS = WALL_HANDOFF_MAX_DELAY_MS + WALL_HANDOFF_FLIP_OUT_MS + WALL_HANDOFF_FLIP_IN_MS;
/** 降低動態效果：整面短淡入淡出交叉，不翻牌。 */
export const WALL_HANDOFF_FADE_MS = 180;
/** 回到資料庫牆時翻完之後，縫張開、窗開啟的那一段（縫的開口補間 0.36s 加一點餘量）。 */
export const WALL_HANDOFF_OPEN_MS = 400;
/** 進 Lattice：等兩邊都準備好（縫合上、窗關上；Lattice 量好尺寸）最多這麼久，到點照樣開翻。 */
export const WALL_HANDOFF_CLOSE_TIMEOUT_MS = 1200;
/** 回資料庫牆：等它掛上並畫好最多這麼久，到點放棄交接，Lattice 照舊淡出。 */
export const WALL_HANDOFF_WAIT_TIMEOUT_MS = 1600;
/** 半圈翻牌的透視（與 bravais 磁貼的 rotation() 相同）。 */
export const WALL_HANDOFF_PERSPECTIVE_PX = 1400;
/** 翻出 / 翻進的緩動（與 BravaisTile 的翻牌相同）。 */
export type WallHandoffEase = readonly [number, number, number, number];
export const WALL_HANDOFF_OUT_EASE: WallHandoffEase = [0.55, 0, 0.9, 0.45];
export const WALL_HANDOFF_IN_EASE: WallHandoffEase = [0.2, 0.7, 0.25, 1];

export const cubicBezierCss = (ease: WallHandoffEase) => (
    `cubic-bezier(${ease.join(',')})`
);

export type WallHandoffPoint = { x: number; y: number };
export type WallHandoffRect = { x: number; y: number; width: number; height: number };

/** 格距在螢幕上的長度（世界單位的格距 × 相機縮放）：錯開按「隔了幾格」算。 */
export const getWallHandoffPitchPx = (metrics: WallMetrics, scale: number) => getPitch(metrics) * scale;

/** 某個螢幕位置（客戶區座標）從開翻起要等多久才翻出（毫秒）。翻進 = 這個值 + 翻出半圈。 */
export const getWallHandoffDelay = (point: WallHandoffPoint, origin: WallHandoffPoint, pitchPx: number) => {
    const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
    return Math.min(WALL_HANDOFF_MAX_DELAY_MS, (distance / Math.max(pitchPx, 1)) * WALL_HANDOFF_STAGGER_MS_PER_CELL);
};

/** 往哪邊轉：起點左邊的往左翻（−1），其餘往右（與 flipPlan 的 direction 相同）。 */
export const getWallHandoffDirection = (point: WallHandoffPoint, origin: WallHandoffPoint): -1 | 1 => (
    point.x < origin.x ? -1 : 1
);

export const rectCenter = (rect: WallHandoffRect): WallHandoffPoint => ({
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
});

/** 一個位置的排期：翻出在 outAt 開始，翻進在 inAt 開始（都相對開翻時刻，毫秒）。 */
export const getWallHandoffSpot = (rect: WallHandoffRect, origin: WallHandoffPoint, pitchPx: number) => {
    const center = rectCenter(rect);
    const outAt = getWallHandoffDelay(center, origin, pitchPx);
    return { outAt, inAt: outAt + WALL_HANDOFF_FLIP_OUT_MS, direction: getWallHandoffDirection(center, origin) };
};

/** 兩個矩形在客戶區裡相交（只翻視口裡看得見的那些）。 */
export const rectsIntersect = (a: WallHandoffRect, b: WallHandoffRect) => (
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
);

/**
 * 把 `from` 挪到與 `to` 同一套間距為 `pitch` 的網格線上要挪多少：結果在 [−pitch/2, pitch/2) 裡，取最小的那一步。
 * 交接時 Lattice 用它讓自己的格線與資料庫牆的格線重合（兩面牆的格距與縮放相同，只差相機的餘數）。
 */
export const alignToPitch = (from: number, to: number, pitch: number) => {
    if (!(pitch > 0)) return 0;
    let delta = (to - from) % pitch;
    if (delta >= pitch / 2) delta -= pitch;
    if (delta < -pitch / 2) delta += pitch;
    return delta;
};

/**
 * Lattice 進場時相機要挪多少才和資料庫牆對齊（客戶區畫素）：兩邊都有展開的聚焦卡時讓兩張卡重合（同為 6×6 檔、
 * 同一縮放，尺寸相同——起點那張卡原地換成 Lattice 的展開海報）；否則只對齊格線（挪動不超過半個格距）。
 */
export const resolveWallHandoffAlignment = ({
    homeCard,
    latticeCard,
    homeGridPoint,
    latticeGridPoint,
    pitchPx,
}: {
    homeCard: WallHandoffRect | null;
    latticeCard: WallHandoffRect | null;
    homeGridPoint: WallHandoffPoint;
    latticeGridPoint: WallHandoffPoint;
    pitchPx: number;
}): WallHandoffPoint => {
    if (homeCard && latticeCard) {
        return { x: homeCard.x - latticeCard.x, y: homeCard.y - latticeCard.y };
    }
    return {
        x: alignToPitch(latticeGridPoint.x, homeGridPoint.x, pitchPx),
        y: alignToPitch(latticeGridPoint.y, homeGridPoint.y, pitchPx),
    };
};

/** 交接各段的時長（director 交給 store）。 */
export const WALL_HANDOFF_TIMING = {
    waveMs: WALL_HANDOFF_WAVE_MS,
    fadeMs: WALL_HANDOFF_FADE_MS,
    openMs: WALL_HANDOFF_OPEN_MS,
    closeTimeoutMs: WALL_HANDOFF_CLOSE_TIMEOUT_MS,
    waitTimeoutMs: WALL_HANDOFF_WAIT_TIMEOUT_MS,
} as const;
