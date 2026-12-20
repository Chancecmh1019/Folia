import { useEffect, useState, type MutableRefObject } from 'react';
import { animate, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import type { RemoteTrackTransition } from '../../types/remoteControl';
import { mapTrackHandoffProgress } from '../../services/automix/handoffProgress';
import {
    resolveStoppedTrackHandoffProgress,
    resolveTransitionClock,
    type RemoteTrackHandoffPair,
} from './remoteTrackTransition';

// src/components/remote/useRemoteHandoffClock.ts
// 交接的本地時間軸：快照只負責起表，走表交給 MotionValue，避免 500ms 一格的階梯感。

/**
 * cue 結束到顯示曲目推進之間允許的空檔。settle 是同步清 cue 的，而顯示曲目來自 React
 * state，要等下一次提交才換；夾在中間的那次 500ms 釋出會送來「沒有 cue 的上一首」。
 * 這段時間繼續按完成態掛住交接，超出則認為推進沒來，放手回到常規渲染。
 */
const HANDOFF_PROMOTION_GRACE_MS = 1500;

/** 交接停下（提前結束、被取消、暫停）時回到端點的最長時間，按離端點的遠近縮短。 */
export const HANDOFF_RETURN_SECONDS = 0.5;

type UseRemoteHandoffClockParams = {
    transition: RemoteTrackTransition | null;
    isPlaying: boolean;
    trackIdentity: string;
    /** 本條 cue 鎖定的 A→B；停表時要靠它判斷是走完了還是被取消了 */
    pairRef: MutableRefObject<RemoteTrackHandoffPair | null>;
};

export type RemoteHandoffClock = {
    incomingOpacity: MotionValue<number>;
    outgoingOpacity: MotionValue<number>;
    /** cue 時間窗內點亮進度條 */
    isGlowActive: boolean;
    /** 越過 crossover：背景該換成下一首的配色了 */
    isIncomingDominant: boolean;
    /** cue 已走完、顯示曲目還沒跟上的那段空檔 */
    isAwaitingPromotion: boolean;
    startedAtMs: number | null;
};

export const useRemoteHandoffClock = ({
    transition,
    isPlaying,
    trackIdentity,
    pairRef,
}: UseRemoteHandoffClockParams): RemoteHandoffClock => {
    const startedAtMs = transition?.startedAtMs ?? null;
    const durationSec = transition?.durationSec ?? null;
    const crossover = Math.max(0, Math.min(1, transition?.crossover ?? 0.5));

    const timeProgress = useMotionValue(0);
    // crossover 也走 MotionValue：放進 ref 的話 useTransform 只在時間進度變化時重算，
    // 新 cue 換了 crossover 而進度恰好落回同一個數值時會繼續用上一條 cue 的對映。
    const crossoverValue = useMotionValue(crossover);
    useEffect(() => {
        crossoverValue.set(crossover);
    }, [crossoverValue, crossover]);

    const incomingOpacity = useTransform(
        [timeProgress, crossoverValue],
        ([progress, activeCrossover]: number[]) => mapTrackHandoffProgress(progress, activeCrossover),
    );
    const outgoingOpacity = useTransform(incomingOpacity, (progress: number) => 1 - progress);

    const [isGlowActive, setIsGlowActive] = useState(false);
    const [isIncomingDominant, setIsIncomingDominant] = useState(false);
    const [isAwaitingPromotion, setIsAwaitingPromotion] = useState(false);

    useEffect(() => {
        timeProgress.stop();
        let endTimer: number | null = null;
        let dominanceTimer: number | null = null;
        let promotionTimer: number | null = null;
        let playback: ReturnType<typeof animate> | null = null;

        if (
            !isPlaying
            || startedAtMs === null
            || durationSec === null
            || !Number.isFinite(startedAtMs)
            || !Number.isFinite(durationSec)
            || durationSec <= 0
        ) {
            const nowMs = Date.now();
            const pair = pairRef.current;
            // 從停下的位置緩回端點，不一下跳過去：退場中的那張面還跟著這條時間軸，跳過去它就一下沒了。
            const stoppedAt = resolveStoppedTrackHandoffProgress(pair, trackIdentity, nowMs);
            playback = animate(timeProgress, stoppedAt, {
                duration: HANDOFF_RETURN_SECONDS * Math.abs(stoppedAt - timeProgress.get()),
                ease: 'easeOut',
            });
            setIsGlowActive(false);

            // 整段 cue 都走完了、當前曲目卻還停在交接的上一首：這是 settle 與 React 提交
            // 之間的空檔，繼續按完成態掛住。真正被中途取消的（cue 沒走完）不會落進這裡。
            const sinceCueEndMs = pair ? nowMs - (pair.startedAtMs + pair.durationSec * 1000) : Number.NaN;
            const isAwaiting = Boolean(
                pair
                && pair.outgoingKey === trackIdentity
                && sinceCueEndMs >= 0
                && sinceCueEndMs < HANDOFF_PROMOTION_GRACE_MS,
            );
            setIsAwaitingPromotion(isAwaiting);
            setIsIncomingDominant(isAwaiting);
            if (isAwaiting) {
                promotionTimer = window.setTimeout(
                    () => setIsAwaitingPromotion(false),
                    HANDOFF_PROMOTION_GRACE_MS - sinceCueEndMs,
                );
            }

            return () => {
                playback?.stop();
                if (promotionTimer !== null) window.clearTimeout(promotionTimer);
            };
        }

        setIsAwaitingPromotion(false);

        const clock = resolveTransitionClock({
            transition: { startedAtMs, durationSec, crossover },
            isPlaying: true,
            nowMs: Date.now(),
        });
        if (!clock || clock.timeProgress >= 1) {
            timeProgress.set(1);
            setIsGlowActive(false);
            setIsIncomingDominant(true);
            return;
        }

        timeProgress.set(clock.timeProgress);
        setIsGlowActive(true);

        const remainingSec = Math.max(0, durationSec - Math.max(0, clock.elapsedSec));
        playback = animate(timeProgress, 1, { duration: remainingSec, ease: 'linear' });
        endTimer = window.setTimeout(() => setIsGlowActive(false), remainingSec * 1000);

        // 背景主導權只在 crossover 那一個時刻翻一次，按時間排一個 timeout 就夠；
        // 訂閱 MotionValue 會在整條 cue 上每幀調一次 setState。
        const untilCrossoverMs = (durationSec * crossover - clock.elapsedSec) * 1000;
        setIsIncomingDominant(untilCrossoverMs <= 0);
        if (untilCrossoverMs > 0) {
            dominanceTimer = window.setTimeout(() => setIsIncomingDominant(true), untilCrossoverMs);
        }

        return () => {
            playback?.stop();
            if (endTimer !== null) window.clearTimeout(endTimer);
            if (dominanceTimer !== null) window.clearTimeout(dominanceTimer);
        };
    }, [timeProgress, pairRef, isPlaying, trackIdentity, crossover, durationSec, startedAtMs]);

    return {
        incomingOpacity,
        outgoingOpacity,
        isGlowActive,
        isIncomingDominant,
        isAwaitingPromotion,
        startedAtMs,
    };
};
