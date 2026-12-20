// Copyright (c) 2026 chthollyphile
import { findHanabiParagraphIndexAtTime, type HanabiProgram } from './hanabiProgram';
import { HANABI_TRANSITIONS, resolveHanabiEnterDuration, type HanabiTransitionFrame } from './hanabiTransitions';

// src/components/visualizer/hanabi/hanabiSceneFrames.ts
// 某一時刻哪些段落場景在畫、各自套什麼幀（透明度 / 縮放 / 模糊 / 縱向位移）。純函式，只由 program 與時間決定。
// 段落首尾相接，所以任何時刻只有「當前段落」一個場景，外加邊界之後的進入窗口裡正在退出的上一段（同繪光）：
//   - 出場視窗（transitionOut.startTime..邊界）：當前段套 resolveFrame('exit')；
//   - 進入視窗（邊界之後 resolveHanabiEnterDuration 秒）：新段套 resolveFrame('enter')，同時與出場接著往下走的
//     上一段交叉漸變，邊界兩側的畫面是連續的，沒有硬切，舊畫面也不在邊界上一下停住。

export interface HanabiLayerFrame extends HanabiTransitionFrame {
    /** 段落序號。 */
    index: number;
}

export interface HanabiSceneFrames {
    /** 當前段落（場景快取以它為中心）。 */
    activeIndex: number;
    /** 從下往上畫的層；通常一個，進入窗口裡兩個（上一段在下）。 */
    layers: HanabiLayerFrame[];
}

const IDLE: HanabiTransitionFrame = { alpha: 1, scale: 1, blur: 0, y: 0, rotation: 0 };

const smooth = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
};

/** beyondBoundary：邊界之後還在淡出的舊段落，出場進度接著走過 1（上升轉場的舊畫面接著滑走，不在邊界上停住）。 */
const exitFrameOf = (program: HanabiProgram, index: number, time: number, beyondBoundary = false): HanabiTransitionFrame => {
    const out = program.paragraphs[index]?.transitionOut;
    if (!out || time < out.startTime) return IDLE;
    const progress = (time - out.startTime) / Math.max(out.endTime - out.startTime, 1e-3);
    return HANABI_TRANSITIONS[out.kind].resolveFrame('exit', beyondBoundary ? progress : Math.min(progress, 1));
};

/** transitionsEnabled 為 false（靜態模式）時段落之間硬切。沒有段落時 layers 為空。 */
export const resolveHanabiSceneFrames = (
    program: HanabiProgram,
    time: number,
    transitionsEnabled: boolean,
): HanabiSceneFrames => {
    if (program.paragraphs.length === 0) return { activeIndex: -1, layers: [] };
    const activeIndex = findHanabiParagraphIndexAtTime(program, time);
    if (!transitionsEnabled) return { activeIndex, layers: [{ index: activeIndex, ...IDLE }] };
    const paragraph = program.paragraphs[activeIndex]!;
    const current = exitFrameOf(program, activeIndex, time);
    const layers: HanabiLayerFrame[] = [];

    const previousOut = activeIndex > 0 ? program.paragraphs[activeIndex - 1]!.transitionOut : null;
    if (previousOut) {
        const enterDuration = resolveHanabiEnterDuration(previousOut.kind, previousOut.startTime, previousOut.endTime);
        const progress = (time - paragraph.startTime) / enterDuration;
        if (progress >= 0 && progress < 1) {
            const enter = HANABI_TRANSITIONS[previousOut.kind].resolveFrame('enter', progress);
            const weight = smooth(progress);
            // 上一段的出場接著走（上升按邊界上的速度繼續滑走、轉走），隨進入進度淡掉。
            const leaving = exitFrameOf(program, activeIndex - 1, time, true);
            if (leaving.alpha * (1 - weight) > 0.002) {
                layers.push({ index: activeIndex - 1, ...leaving, alpha: leaving.alpha * (1 - weight) });
            }
            layers.push({
                index: activeIndex,
                alpha: Math.min(enter.alpha, weight) * current.alpha,
                scale: enter.scale * current.scale,
                blur: Math.max(enter.blur, current.blur),
                y: enter.y + current.y,
                rotation: enter.rotation + current.rotation,
            });
            return { activeIndex, layers };
        }
    }
    layers.push({ index: activeIndex, ...current });
    return { activeIndex, layers };
};
