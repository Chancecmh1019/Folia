import type { RemoteTrackTransition } from '../../types/remoteControl';

// src/components/remote/remoteTrackTransition.ts
// 遙控視窗跟隨 AutoMix/Crossfade cue 的進度條提示與內容交接。

type RemoteTransitionTiming = {
    transition: RemoteTrackTransition | null;
    isPlaying: boolean;
    nowMs: number;
};

/**
 * 遙控視窗同時最多渲染兩張"面"：當前曲目，以及自然播完前預讀進來的下一首。
 * 交接期兩張面按 opacity 交叉淡入淡出，切歌真正發生時下一首那張的 key 正好
 * 變成當前曲目的 key，React 複用同一節點，所以不會再抖一下。
 */
export type RemoteTrackFaceContent = {
    key: string;
    title: string;
    artist: string;
    coverUrl: string | null;
};

export type RemoteTrackFace = RemoteTrackFaceContent & {
    /** incoming 是交接淡入的那張；current 在無 cue 時仍走手動切歌的方向性短過渡 */
    mode: 'current' | 'incoming';
};

/**
 * 一條 cue 鎖定的一組 A→B，連同淡入那張面的完整內容。
 * 佇列在混音期間被改（刪掉 B、拖進新曲、FM 追曲）時 next 會變成 C，
 * 但音訊仍在混 B，所以這裡鎖下來的內容才是交接期唯一可信的來源。
 */
export type RemoteTrackHandoffPair = {
    startedAtMs: number;
    durationSec: number;
    outgoingKey: string;
    incoming: RemoteTrackFaceContent;
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

export const resolveTransitionClock = (timing: RemoteTransitionTiming): {
    elapsedSec: number;
    durationSec: number;
    timeProgress: number;
} | null => {
    const transition = timing.transition;
    if (
        !timing.isPlaying
        || !transition
        || !Number.isFinite(timing.nowMs)
        || !Number.isFinite(transition.startedAtMs)
        || !Number.isFinite(transition.durationSec)
        || transition.durationSec <= 0
    ) {
        return null;
    }

    const elapsedSec = (timing.nowMs - transition.startedAtMs) / 1000;
    return {
        elapsedSec,
        durationSec: transition.durationSec,
        timeProgress: clamp01(elapsedSec / transition.durationSec),
    };
};

/**
 * 交接停下時該停在哪一端。
 * - B 已經成為當前曲目：停在終點。
 * - cue 整段已經走完但快照裡還沒換歌：settle 是同步清 cue 的，而 trackKey 要等下一次
 *   React 提交才推進，中間那次 500ms 釋出會送來「沒有 cue 的 A」。這裡同樣停在終點，
 *   否則已經淡完的 A 會滿不透明度閃回一整個釋出間隔。
 * - 其餘情況（暫停、取消、被打斷）才復位到起點，把 A 還回來。
 */
export const resolveStoppedTrackHandoffProgress = (
    pair: RemoteTrackHandoffPair | null,
    currentTrackKey: string,
    nowMs: number,
): number => {
    if (!pair) {
        return 0;
    }
    if (pair.incoming.key === currentTrackKey) {
        return 1;
    }
    return nowMs - pair.startedAtMs >= pair.durationSec * 1000 ? 1 : 0;
};
