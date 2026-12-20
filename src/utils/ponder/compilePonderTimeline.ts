import {
    PONDER_DEFAULT_DWELL_MS,
    type PonderKeyframe,
    type PonderSceneScript,
    type PonderStep,
    type PonderTimelineEntry,
    type PonderTimelinePlan,
} from '../../types/ponder';

// src/utils/ponder/compilePonderTimeline.ts
// 把場景指令碼鋪平成一條帶絕對時間的時間線。
//
// 這裡刻意不認識 animejs：編譯是純算術，放在 node 環境下就能單測（vitest 跑 node，見
// vitest.config.ts:17），而把 plan 翻譯成 timeline.add(...) 的那一步留在懶載入 chunk 裡。

/** 一步佔多長。pause 用 dwellMs，其餘用自己的 durationMs。 */
const stepDurationMs = (step: PonderStep): number => (
    step.kind === 'pause' ? (step.dwellMs ?? PONDER_DEFAULT_DWELL_MS) : step.durationMs
);

/**
 * 順序鋪開所有步驟，算出每一步的起始時間、整段總時長和關鍵幀位置。
 *
 * withPrevious 的語義是「和上一個順序步同時開始」，所以它不推進游標 —— 字幕配著動作跑、
 * 卻不把後面的步驟往後擠，靠的就是這條。但它仍然計入總時長：一段比動作長的字幕不該被截斷。
 */
export const compilePonderScene = (scene: PonderSceneScript): PonderTimelinePlan => {
    const entries: PonderTimelineEntry[] = [];
    const keyframes: PonderKeyframe[] = [];

    let cursorMs = 0;
    let previousAtMs = 0;
    let endMs = 0;

    for (const step of scene.steps) {
        const durationMs = stepDurationMs(step);
        const atMs = step.withPrevious ? previousAtMs : cursorMs;

        entries.push({ step, atMs, durationMs });

        if (!step.withPrevious) {
            previousAtMs = atMs;
            cursorMs = atMs + durationMs;
        }
        endMs = Math.max(endMs, atMs + durationMs);

        // pausePoint 必然是關鍵幀 —— 這兩個概念在這套 UX 裡本來就是同一個東西。
        if (step.keyframe || step.kind === 'pause') {
            keyframes.push({ stepId: step.id, atMs });
        }
    }

    // 同一時刻可能被多個步驟同時標成關鍵幀（動作 + 並行字幕），進度條上只該有一根刻度。
    const deduped: PonderKeyframe[] = [];
    for (const keyframe of [...keyframes].sort((a, b) => a.atMs - b.atMs)) {
        if (deduped.length === 0 || deduped[deduped.length - 1].atMs !== keyframe.atMs) {
            deduped.push(keyframe);
        }
    }

    return { totalMs: endMs, entries, keyframes: deduped };
};
