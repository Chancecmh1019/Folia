import type { PonderTimelinePlan } from '../../types/ponder';

// src/utils/ponder/ponderKeyframes.ts
// 關鍵幀刻度的位置換算，以及 ←/→ 跳轉要落到哪一幀。

/**
 * 死區。沒有它，剛跳到某個關鍵幀後再按一次 ←，會因為「當前時間就等於該幀」而原地不動，
 * 連按兩次只前進一幀。
 */
const SEEK_TOLERANCE_MS = 250;

/** 每根刻度在進度條上的比例位置，0..1。 */
export const keyframeTicks = (plan: PonderTimelinePlan): number[] => {
    if (plan.totalMs <= 0) {
        return [];
    }
    return plan.keyframes.map(keyframe => keyframe.atMs / plan.totalMs);
};

/** 當前時間落在第幾個關鍵幀區間內；一個都沒過則為 -1。 */
export const keyframeIndexAt = (plan: PonderTimelinePlan, nowMs: number): number => {
    let index = -1;
    plan.keyframes.forEach((keyframe, i) => {
        if (keyframe.atMs <= nowMs + 1) {
            index = i;
        }
    });
    return index;
};

/** 下一個關鍵幀的時間；已經在最後一個之後則繞回開頭。 */
export const nextKeyframeAt = (plan: PonderTimelinePlan, nowMs: number): number => {
    const next = plan.keyframes.find(keyframe => keyframe.atMs > nowMs + SEEK_TOLERANCE_MS);
    return next ? next.atMs : 0;
};

/** 上一個關鍵幀的時間；已經在第一個之前則回到開頭。 */
export const prevKeyframeAt = (plan: PonderTimelinePlan, nowMs: number): number => {
    const earlier = plan.keyframes.filter(keyframe => keyframe.atMs < nowMs - SEEK_TOLERANCE_MS);
    return earlier.length > 0 ? earlier[earlier.length - 1].atMs : 0;
};

/**
 * 跳到 atMs 之後，時間線該在哪裡停住。
 *
 * 動作類關鍵幀落在動作開頭：直接停在那裡，畫面是動作之前的樣子，上一段字幕已收、
 * 這一段還沒出來，等於停在一幀空白上。所以先把這一拍播完 —— 動作和結果層做完、
 * 字幕淡入 —— 再停。上限是下一個動作的開頭，不會越過去替使用者多看一拍。
 * pause 類關鍵幀通常就是「這一拍已經講完」的位置，原地停；但並行的結果層可以比它前面
 * 那個順序步長（一段 520ms 的淡入掛在更短的高亮上），落點時還在半途，所以早先開始、
 * 此刻仍在進行的也要等完。
 *
 * captionSettleMs 是一段字幕從開口到「到位」要多久：它淡入、它的聚焦框走到。時長是畫的人
 * 定的（usePonderTimeline），所以由它交進來；停得比這早，就是一幀沒字、或者框還在半路的畫面。
 */
export const keyframeSettleAt = (plan: PonderTimelinePlan, atMs: number, captionSettleMs: number): number => {
    const startsAction = (keyframeAtMs: number) => plan.entries.some(
        entry => entry.atMs === keyframeAtMs && entry.step.kind !== 'pause',
    );
    const limitMs = plan.keyframes.find(keyframe => keyframe.atMs > atMs && startsAction(keyframe.atMs))?.atMs
        ?? plan.totalMs;

    let settleMs = atMs;
    for (const { step, atMs: startMs, durationMs } of plan.entries) {
        if (startMs >= limitMs || step.kind === 'pause') continue;
        // 字幕只等它淡入，不等它讀完：讀字幕正是停下來的目的。
        const endMs = startMs + (step.kind === 'caption' ? captionSettleMs : durationMs);
        // 落點之前就已做完的不用等；落點之後開始的、以及此刻還在進行的都要等。
        if (endMs > atMs) settleMs = Math.max(settleMs, endMs);
    }
    return Math.min(settleMs, limitMs);
};
