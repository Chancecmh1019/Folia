// src/services/automix/handoffProgress.ts
// The one curve a song hand-off is drawn on, wherever it is drawn: the remote window's cover and
// title, and the main window's visualizer. Both follow the same cue, so both must cross on the same
// curve - two copies of it drift the moment one is tuned.

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/**
 * How far `value` has come from `start` towards 1, 0..1: what follows the hand-off from partway along
 * it (a cover that decodes late, a colour that changes mid-blend) still plays its whole course rather
 * than jumping to where the hand-off is. A start at 1 has nothing left to follow, and is done.
 */
export const progressSince = (value: number, start: number): number => (
    start >= 1 ? 1 : clamp01((value - start) / (1 - start))
);

/** Maps cue time through a peaked-speed curve while keeping 50% on the audio crossover. */
export const mapTrackHandoffProgress = (timeProgress: number, crossover: number): number => {
    const safeProgress = clamp01(timeProgress);
    const safeCrossover = clamp01(crossover);

    // crossover 落在端點時「50% 對齊 crossover」無解：硬套會讓第一幀（或最後一幀）
    // 直接跳掉半個不透明度。此時退回線性，曲線兩端仍然連續。
    const crossoverAlignedProgress = safeCrossover <= 0 || safeCrossover >= 1
        ? safeProgress
        : safeProgress <= safeCrossover
            ? 0.5 * safeProgress / safeCrossover
            : 0.5 + 0.5 * (safeProgress - safeCrossover) / (1 - safeCrossover);

    // smoothstep 的速度是一座中間高、兩端低的拋物線：快速穿過雙標題都明顯可見的區域。
    return crossoverAlignedProgress * crossoverAlignedProgress * (3 - 2 * crossoverAlignedProgress);
};
