import { FLIP_MAX_TILES, type FlipSlotChange } from '../../../components/wall/flipPlan';
import { getPitch, overlaps, type Bounds, type WallMetrics } from '../../../components/wall/layout';

// src/library/suites/bravais/bravaisWallWave.ts
// 整牆出場 → 入場（設計稿 §7 轉場表：換首頁頁籤、切換來源；沿用 Lattice 的 lift wave，PosterWall / LatticePoster）。
// 與從起點開始的翻牌不同，整面牆先按「離視口左上角越遠越先走」的反向對角線波次抬起淡出（磁貼往上抬一段、縮小），
// 全部走完之後再按「離左上角越近越先到」的對角線波次落回原位。純計劃：每張變了內容的磁貼一個出場延遲與一個入場延遲
// （都從這次轉場開始算），視口加 overscan 以外、或超出 400 張上限的直接換。動畫由磁貼的內容層做（外框不動，透光檔下
// 露出的是實色底板，見設計稿 §11.3）。降低動態效果時呼叫方不跑它（磁貼直接換）。

/** 磁貼出場時往上抬的距離（世界單位，與 Lattice 的 ENTRANCE_LIFT 相同）。 */
export const WALL_WAVE_LIFT = 90;
/** 每隔一格（沿對角線）錯開的毫秒數、錯開的上限（Lattice：0.03s / 0.34s）。 */
export const WALL_WAVE_STAGGER_MS_PER_CELL = 30;
export const WALL_WAVE_MAX_DELAY_MS = 340;
/** 單張出場（抬起淡出）與入場（落回）的時長。 */
export const WALL_WAVE_OUT_MS = 280;
export const WALL_WAVE_IN_MS = 420;
/** 出場波次整體放完的時刻：入場從這之後開始。 */
export const WALL_WAVE_EXIT_TOTAL_MS = WALL_WAVE_MAX_DELAY_MS + WALL_WAVE_OUT_MS;

export type WallWaveStep = {
    key: string;
    to: string | null;
    /** 出場開始（毫秒，從轉場開始算）。 */
    outDelay: number;
    /** 入場開始（毫秒，從轉場開始算），總在這張磁貼出場放完之後。 */
    inDelay: number;
};

export type WallWavePlan = {
    steps: WallWaveStep[];
    swaps: Array<{ key: string; to: string | null }>;
    /** 最後一張落定的時刻；沒有磁貼要動時為 0。 */
    durationMs: number;
};

/** 離視口左上角的對角線距離換成的錯開（入場延遲的基礎；出場按它反過來）。 */
export const getWaveStagger = (rect: { x: number; y: number }, corner: { left: number; top: number }, metrics: WallMetrics) => {
    const steps = Math.max(0, rect.x - corner.left) + Math.max(0, rect.y - corner.top);
    return Math.min(WALL_WAVE_MAX_DELAY_MS, (steps / getPitch(metrics)) * WALL_WAVE_STAGGER_MS_PER_CELL);
};

/**
 * 整牆出場 / 入場的計劃。`viewport` 是此刻視口的世界矩形（波次從它的左上角量），`visible` 是可以動的範圍（視口加
 * overscan）。只有前後顯示不同的 slot 參與（兩邊都是牆面的不動）；超出上限時保留離左上角最近的那些。
 */
export const planWallWave = ({
    changes,
    viewport,
    visible,
    metrics,
    maxTiles = FLIP_MAX_TILES,
}: {
    changes: readonly FlipSlotChange[];
    viewport: Bounds;
    visible: Bounds;
    metrics: WallMetrics;
    maxTiles?: number;
}): WallWavePlan => {
    const candidates: Array<{ change: FlipSlotChange; stagger: number }> = [];
    const swaps: WallWavePlan['swaps'] = [];
    for (const change of changes) {
        if (change.from === change.to) continue;
        const { slot } = change;
        const rect = { left: slot.x, right: slot.x + slot.width, top: slot.y, bottom: slot.y + slot.height };
        if (!overlaps(rect, visible)) {
            swaps.push({ key: slot.key, to: change.to });
            continue;
        }
        candidates.push({ change, stagger: getWaveStagger(slot, viewport, metrics) });
    }
    candidates.sort((a, b) => a.stagger - b.stagger);
    const animated = candidates.slice(0, maxTiles);
    candidates.slice(maxTiles).forEach(({ change }) => swaps.push({ key: change.slot.key, to: change.to }));
    const steps = animated.map(({ change, stagger }) => ({
        key: change.slot.key,
        to: change.to,
        outDelay: Math.round(WALL_WAVE_MAX_DELAY_MS - stagger),
        inDelay: Math.round(WALL_WAVE_EXIT_TOTAL_MS + stagger),
    }));
    const durationMs = steps.reduce((latest, step) => Math.max(latest, step.inDelay + WALL_WAVE_IN_MS), 0);
    return { steps, swaps, durationMs };
};
