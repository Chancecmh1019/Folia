import { useEffect, useRef, type RefObject } from 'react';
import { createTimeline, cubicBezier, type Timeline } from 'animejs';
import { readReducedMotion } from '../../stores/useMotionSettingsStore';
import { anchorPointToPx } from '../../utils/ponder/resolvePonderAnchors';
import { captionWindows, focusBeats, focusFrameBox } from '../../utils/ponder/ponderFocus';
import { keyframeIndexAt, keyframeSettleAt, nextKeyframeAt, prevKeyframeAt } from '../../utils/ponder/ponderKeyframes';
import { PONDER_HIGHLIGHT_MAX_OPACITY, type PonderRect, type PonderTimelinePlan } from '../../types/ponder';
import { PONDER_EASE, PONDER_MOTION, PONDER_RISE_PX, ponderMs, type PonderDuration } from './ponderMotion';
import { PONDER_SURFACE_BASE_STATE } from './surfaces/PonderSurfaceStateLayer';
import { seekPonderTimeline } from './ponderTimelineSeek';
import type { PonderStageNodes, PonderSurfaceStateNode } from './ponderStageNodes';

// src/components/ponder/usePonderTimeline.ts
// 把編譯好的 plan 翻譯成 anime.js v4 的 timeline，並提供播放控制。
//
// 這是整個功能裡唯一 import animejs 的檔案，且只被懶載入的 PonderStage 引用 —— animejs
// 約 38KB gz，不能進 bootstrap chunk（同 App.tsx:20-22 對 AutomixTransitionAnimation 的處理）。
//
// 進度條和當前關鍵幀都由 onUpdate 直接寫 DOM，不經過 React：它們是每幀值。
//
// 時長和緩動只有兩個來源：介面自己的那些（字幕換字、聚焦框、按鍵膠片出入）讀 ponderMotion
// 的詞彙；一個步驟要演多久（durationMs）是課程自己的，原樣用。

type UsePonderTimelineParams = {
    plan: PonderTimelinePlan;
    rects: Record<string, PonderRect>;
    nodesRef: RefObject<PonderStageNodes>;
    /** 建時間線的那一刻使用者是不是停著的。停著的就不自己播起來（視窗變了會重建時間線）。 */
    readPaused: () => boolean;
    /** 一段跑完時通知外面把「下一章」放出來。 */
    onComplete: () => void;
    /** 時間線回到了前面（重建、重播、跳關鍵幀、播完後再按播放）：這一章不再是「播完了」。 */
    onRewind: () => void;
};

export type PonderTimelineControls = {
    toggle: () => boolean;
    restart: () => void;
    isCompleted: () => boolean;
    /** 三個 seek 都會把落點那一拍播完後停住；呼叫方負責把 store 的 isPaused 同步成 true。 */
    seekPrevKeyframe: () => void;
    seekNextKeyframe: () => void;
    seekToTick: (index: number) => void;
};

/** 游標步驟的落點；錨點解析不出來時退回視口中心，寧可演得不準也不要飛到左上角。 */
const pointOrCenter = (
    point: Parameters<typeof anchorPointToPx>[0] | undefined,
    rects: Record<string, PonderRect>,
) => (point ? anchorPointToPx(point, rects) : null)
    ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };

export const usePonderTimeline = ({
    plan,
    rects,
    nodesRef,
    readPaused,
    onComplete,
    onRewind,
}: UsePonderTimelineParams): RefObject<PonderTimelineControls | null> => {
    const controlsRef = useRef<PonderTimelineControls | null>(null);

    useEffect(() => {
        const nodes = nodesRef.current;
        if (!nodes || plan.totalMs <= 0) {
            return;
        }

        const calm = readReducedMotion('uiMicroMotion');
        const ms = (duration: PonderDuration) => ponderMs(duration, calm);
        const arrive = calm ? 'linear' : cubicBezier(...PONDER_EASE.arrive);
        const travel = calm ? 'linear' : cubicBezier(...PONDER_EASE.travel);
        const startsPaused = readPaused();
        // 刻意不迴圈。無限迴圈既看不出「這一章講完了」，也就無從提示還有下一章；
        // 跑完停在末幀，由 PonderStage 放出下一章卡片。
        const timeline: Timeline = createTimeline({
            defaults: { ease: arrive },
            autoplay: !startsPaused,
        });

        // 游標先擺到第一個 cursor/drag 步驟的起點，免得第一幀從左上角竄出來。
        const firstMove = plan.entries.find(entry => entry.step.kind === 'cursor' || entry.step.kind === 'drag');
        if (nodes.cursor && firstMove) {
            const step = firstMove.step;
            const origin = step.kind === 'cursor' ? pointOrCenter(step.from ?? step.to, rects)
                : step.kind === 'drag' ? pointOrCenter(step.from, rects)
                : null;
            if (origin) {
                nodes.cursor.style.transform = `translate(${origin.x}px, ${origin.y}px)`;
            }
        }

        // 每段字幕在場的那段時間：最遲在下一段開口時收聲，本章最後一段留到章末。
        // 字幕都畫在同一處，兩段並存就是兩行字疊在一起，誰也讀不出來。
        const windows = captionWindows(plan);
        for (const { id, atMs, endMs, stays } of windows) {
            const node = nodes.captions.get(id);
            if (!node) continue;
            timeline.add(node, calm
                ? { opacity: [0, 1], duration: ms('enter') }
                : { opacity: [0, 1], y: [PONDER_RISE_PX, 0], duration: ms('enter') }, atMs);
            if (!stays) {
                timeline.add(node, calm
                    ? { opacity: 0, duration: ms('quick') }
                    : { opacity: 0, y: -4, duration: ms('quick') }, Math.max(atMs, endMs - ms('quick')));
            }
        }

        // 聚焦框：字幕在講誰，框就落在誰身上。每一站的起止值都寫全；往回跳時這些值能不能寫到
        // DOM 上，靠的是 seekPonderTimeline 從頭撥一遍。
        const frame = nodes.frame;
        if (frame) {
            for (const beat of focusBeats(windows, anchor => Boolean(rects[anchor]), ms('base'))) {
                const to = focusFrameBox(rects[beat.anchor]);
                const from = beat.from ? focusFrameBox(rects[beat.from]) : to;
                const shape = {
                    x: [from.left, to.left],
                    y: [from.top, to.top],
                    width: [`${from.width}px`, `${to.width}px`],
                    height: [`${from.height}px`, `${to.height}px`],
                    borderRadius: [`${from.radius}px`, `${to.radius}px`],
                };
                const tag = beat.from === beat.anchor ? undefined : nodes.frameTags.get(beat.anchor);
                if (beat.from === null) {
                    // 第一次出現：就地淡入，從略大一點收到位。
                    timeline.add(frame, calm
                        ? { ...shape, opacity: [0, 1], duration: ms('enter') }
                        : { ...shape, opacity: [0, 1], scale: [1.04, 1], duration: ms('enter') }, beat.atMs);
                } else if (beat.from !== beat.anchor) {
                    // 從上一個目標走過來，位置、大小、圓角一起變。
                    timeline.add(frame, { ...shape, duration: calm ? 1 : ms('move'), ease: travel }, beat.atMs);
                    const leftTag = nodes.frameTags.get(beat.from);
                    if (leftTag) timeline.add(leftTag, { opacity: [1, 0], duration: ms('quick') }, beat.atMs);
                }
                if (tag) timeline.add(tag, { opacity: [0, 1], duration: ms('base') }, beat.atMs);
                if (beat.hideAtMs !== null) {
                    timeline.add(frame, { opacity: [1, 0], duration: ms('base') }, beat.hideAtMs);
                    const shownTag = nodes.frameTags.get(beat.anchor);
                    if (shownTag) timeline.add(shownTag, { opacity: [1, 0], duration: ms('base') }, beat.hideAtMs);
                }
            }
        }

        // 每個「錨點 + 被替換的層」槽位上，當前露在最上面的是誰。疊加層（工具面板、命令面板）
        // 不進這張表，因為它們不該把底下那屏帶走。
        const visibleLayers = new Map<string, PonderSurfaceStateNode>();

        for (const { step, atMs, durationMs } of plan.entries) {
            if (step.kind === 'caption') {
                // 字幕和聚焦框在上面按「在場時間」排好了。
                continue;
            } else if (step.kind === 'cursor' || step.kind === 'drag') {
                if (!nodes.cursor) continue;
                const to = pointOrCenter(step.to, rects);
                const from = step.kind === 'cursor'
                    ? (step.from ? pointOrCenter(step.from, rects) : null)
                    : pointOrCenter(step.from, rects);
                timeline.add(nodes.cursor, {
                    x: from ? [from.x, to.x] : to.x,
                    y: from ? [from.y, to.y] : to.y,
                    duration: calm ? 1 : durationMs,
                    ease: step.ease ?? travel,
                }, atMs);

                if (step.kind === 'cursor' && step.press && nodes.cursorRing) {
                    // 擴散圈說的是「這裡按了一下」，關了微動效也照常演。
                    timeline.add(nodes.cursorRing, {
                        scale: [0.7, 1.6],
                        opacity: [0.9, 0],
                        duration: PONDER_MOTION.move,
                    }, atMs);
                }
            } else if (step.kind === 'keypress') {
                const node = nodes.keyChips.get(step.id);
                if (!node) continue;
                timeline.add(node, calm
                    ? { opacity: [0, 1], duration: ms('base') }
                    : { opacity: [0, 1], scale: [0.82, 1], duration: ms('base') }, atMs);
                timeline.add(node, { opacity: 0, duration: ms('quick') }, atMs + Math.max(durationMs - ms('quick'), 0));
            } else if (step.kind === 'highlight') {
                const node = nodes.highlights.get(step.anchor);
                if (!node) continue;
                // intensity 是 0..1 的「有多亮」，乘上限才落到畫面 —— 直接畫 1.0 會是一整塊純色。
                const [from, to] = step.intensity ?? [0, 1];
                timeline.add(node, {
                    opacity: [from * PONDER_HIGHLIGHT_MAX_OPACITY, to * PONDER_HIGHLIGHT_MAX_OPACITY],
                    duration: durationMs,
                }, atMs);
            } else if (step.kind === 'reveal') {
                // 這個框此前根本不在場。
                const box = nodes.boxes.get(step.anchor);
                if (!box) continue;
                const animation = { opacity: [0, 1], duration: calm ? 1 : durationMs };
                if (step.transition === 'slide-up') {
                    timeline.add(box, { ...animation, y: [14, 0] }, atMs);
                } else if (step.transition === 'zoom' || step.transition === undefined) {
                    timeline.add(box, { ...animation, scale: [0.92, 1] }, atMs);
                } else {
                    timeline.add(box, animation, atMs);
                }
            } else if (step.kind === 'surfaceState') {
                const layers = nodes.surfaceStates.get(step.anchor);
                const entry = layers?.get(step.state);
                if (!layers || !entry) continue;
                const animation = { opacity: [0, 1], duration: calm ? 1 : durationMs };
                if (step.transition === 'slide-up') {
                    timeline.add(entry.node, { ...animation, y: [18, 0] }, atMs);
                } else if (step.transition === 'zoom') {
                    timeline.add(entry.node, { ...animation, scale: [0.88, 1] }, atMs);
                } else {
                    timeline.add(entry.node, animation, atMs);
                }

                // 替換型的結果層要把它頂掉的那一層同時淡出。少了這一步，重畫一遍的海報牆
                // 和底下那面原牆會同時在螢幕上，差著一點位移 —— 看起來就是骨架和介面對不上。
                if (entry.replaces) {
                    const replacedState = typeof entry.replaces === 'string'
                        ? entry.replaces
                        : PONDER_SURFACE_BASE_STATE;
                    // 同一個槽位可以被接連替換（平移之後再聚焦），所以記住的是「這個槽位現在是誰」。
                    const slot = `${step.anchor}:${replacedState}`;
                    const covered = visibleLayers.get(slot) ?? layers.get(replacedState);
                    if (covered && covered.node !== entry.node) {
                        timeline.add(covered.node, { opacity: [1, 0], duration: calm ? 1 : durationMs }, atMs);
                    }
                    visibleLayers.set(slot, entry);
                }
            } else {
                // pausePoint：時間線上的一段空隙。用裸 timer 佔位，不動任何節點。
                timeline.add({ duration: durationMs }, atMs);
            }
        }

        // 時間線和 plan 一樣長。章末那段字幕不收聲，它的閱讀時間在動畫庫眼裡就不存在：不佔住的話，
        // 最後一個動作做完時間線就報章末，下一章的讀條在字幕剛出來時就開始走，進度條的填充也比
        // 按 plan.totalMs 擺的刻度跑得快。
        timeline.add({ duration: plan.totalMs }, 0);

        // 時間線的填充與關鍵幀的點：每幀直接寫 DOM，所以「現在在第幾幀」從頭到尾不需要是 React 狀態。
        // 走過的點標上 data-done，畫成實心。null 是還沒畫過，頭一次必寫：
        // 重建的時間線才不會留著上一條標過的點。
        const keyframeIndexRef: { current: number | null } = { current: null };

        /**
         * 把當前進度刷到 DOM 上。
         *
         * 單獨抽出來是因為 seek 必須顯式調它：seek 的第二個引數 muteCallbacks 連 onUpdate
         * 一起靜音了（這正是我們要的 —— 捲過 marker 不該觸發它），於是暫停狀態下按 ←/→
         * 時間線確實跳了，進度條卻停在原處。
         */
        const paintProgress = () => {
            const nodes = nodesRef.current;
            if (!nodes) return;
            if (nodes.progressFill) {
                nodes.progressFill.style.transform = `scaleX(${timeline.iterationProgress})`;
            }
            const index = keyframeIndexAt(plan, timeline.iterationCurrentTime);
            if (index !== keyframeIndexRef.current) {
                keyframeIndexRef.current = index;
                nodes.ticks.forEach((tick, i) => {
                    if (tick) tick.toggleAttribute('data-done', i <= index);
                });
            }
        };

        // 跳關鍵幀後要停住的時間點。非 null 時時間線在播，但只是在把這一拍播完。
        let settleAtMs: number | null = null;

        timeline.onUpdate = () => {
            if (settleAtMs !== null && timeline.iterationCurrentTime >= settleAtMs) {
                const stopAtMs = settleAtMs;
                settleAtMs = null;
                // 停點就是章末時不攔：後面沒有動作要擋，時間線自己走完、自己報章末。在這裡撥過去
                // 是不觸發回撥的，時間線會先被標成播完，章末就沒人報了。
                if (stopAtMs < timeline.duration) {
                    timeline.pause();
                    // 按幀檢測會多走一點，拉回到準確的停點，免得把下一個動作的第一幀露出來。
                    seekPonderTimeline(timeline, stopAtMs);
                }
            }
            paintProgress();
        };

        timeline.onComplete = () => onComplete();

        /**
         * 跳到某個關鍵幀，把這一拍播完後停住。
         *
         * 跳關鍵幀是「我要看這一幀」：一直播下去的話字幕剛出來就被下一段頂掉，等於白跳；
         * 停在關鍵幀開頭又是一幀空白。停點由 keyframeSettleAt 算。
         * muteCallbacks，理由和 AutomixTransitionAnimation 裡那次 seek 一樣：
         * 捲過一個 marker 不該把它觸發一遍。
         */
        const seekKeyframe = (atMs: number) => {
            timeline.pause();
            seekPonderTimeline(timeline, atMs);
            // 一段字幕算「到位」，要等它淡入、也等它的聚焦框走到。
            const stopAtMs = keyframeSettleAt(plan, atMs, Math.max(ms('enter'), ms('move')));
            settleAtMs = stopAtMs > atMs ? stopAtMs : null;
            if (settleAtMs !== null) {
                timeline.play();
            }
            paintProgress();
            onRewind();
        };

        const restart = () => {
            settleAtMs = null;
            timeline.restart();
            paintProgress();
            onRewind();
        };

        controlsRef.current = {
            toggle: () => {
                // 播完了再按播放，是從頭再看一遍這一章。
                if (timeline.completed) {
                    restart();
                    return false;
                }
                // 正在把一拍播完時，外面顯示的是暫停態；這時按播放就是「接著播」，不是再暫停一次。
                if (settleAtMs !== null) {
                    settleAtMs = null;
                    return false;
                }
                if (timeline.paused) {
                    timeline.play();
                    return false;
                }
                timeline.pause();
                paintProgress();
                return true;
            },
            restart,
            isCompleted: () => timeline.completed,
            seekPrevKeyframe: () => seekKeyframe(prevKeyframeAt(plan, timeline.iterationCurrentTime)),
            seekNextKeyframe: () => seekKeyframe(nextKeyframeAt(plan, timeline.iterationCurrentTime)),
            seekToTick: index => {
                const keyframe = plan.keyframes[index];
                if (!keyframe) return;
                seekKeyframe(keyframe.atMs);
            },
        };

        // 新的時間線在開頭：這一章不算播完。停著建的那一條不會自己走第一幀，開頭的樣子和進度在這裡畫。
        if (startsPaused) {
            timeline.seek(0, true);
            paintProgress();
        }
        onRewind();

        // 無限迴圈開著就一直有 rAF，切到後臺必須停 —— 否則在別的窗口裡持續燒 CPU。
        // 回來時只接著播切走那一刻正在播的：使用者停下的、已經播完的（否則會把「下一章」卡片頂掉）都不動。
        let resumeWhenVisible = false;
        const handleVisibility = () => {
            if (document.hidden) {
                resumeWhenVisible = !timeline.paused;
                timeline.pause();
            } else if (resumeWhenVisible) {
                resumeWhenVisible = false;
                timeline.play();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            timeline.revert();
            controlsRef.current = null;
        };
    }, [plan, rects, nodesRef, readPaused, onComplete, onRewind]);

    return controlsRef;
};

export default usePonderTimeline;
