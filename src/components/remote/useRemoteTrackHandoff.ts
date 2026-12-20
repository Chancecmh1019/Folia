import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MotionValue } from 'framer-motion';
import type { RemoteControlSnapshot } from '../../types/remoteControl';
import { useRemoteHandoffClock } from './useRemoteHandoffClock';
import type { RemoteTrackFace, RemoteTrackHandoffPair } from './remoteTrackTransition';

// src/components/remote/useRemoteTrackHandoff.ts
// 遙控視窗渲染哪幾張「面」：一條 cue 鎖定的 A→B，加上手動切歌的方向性短過渡。
// 走表的部分在 useRemoteHandoffClock，這裡只管內容與在場與否。

/** 手動切歌意圖的有效期：超過這個時間還沒換歌，就當成是自然播完 */
const NAV_INTENT_TTL_MS = 5000;

type NavIntent = { direction: 'prev' | 'next'; at: number };

const IDLE_NAV_INTENT: NavIntent = { direction: 'next', at: 0 };

type UseRemoteTrackHandoffParams = {
    snapshot: RemoteControlSnapshot;
    /** 已經套過佔位符的當前曲目標題與藝術家，兩張面共用同一套回退規則 */
    title: string;
    artist: string;
    isPlaying: boolean;
};

export type RemoteTrackHandoff = {
    trackIdentity: string;
    /** 進場偏移；退場用它的反向，兩張面朝相反方向交錯 */
    trackEnterOffset: number;
    recordNavIntent: (direction: 'prev' | 'next') => void;
    /** 當前曲目的封面，交接完成後繼續用已經解碼好的那一張 */
    currentCoverUrl: string | null;
    faces: RemoteTrackFace[];
    coverFaces: RemoteTrackFace[];
    hasIncomingCoverFace: boolean;
    isHandoffActive: boolean;
    isIncomingDominant: boolean;
    isTransitionGlowActive: boolean;
    /** 淡入那首的標識與封面，用來取預讀好的配色 */
    incomingTrackKey: string | null;
    incomingCoverUrl: string | null;
    handoffIncomingOpacity: MotionValue<number>;
    handoffOutgoingOpacity: MotionValue<number>;
};

export const useRemoteTrackHandoff = ({
    snapshot,
    title,
    artist,
    isPlaying,
}: UseRemoteTrackHandoffParams): RemoteTrackHandoff => {
    // 沒有 trackKey 的舊快照（或空閒態）退回用封面/標題拼一個，保證過渡不會漏觸發
    const trackIdentity = snapshot.trackKey ?? snapshot.coverUrl ?? snapshot.title ?? 'no-track';
    const nextTrackIdentity = snapshot.nextTrackKey ?? snapshot.nextTrackCoverUrl ?? snapshot.nextTrackTitle;

    const [navIntent, setNavIntent] = useState<NavIntent>(IDLE_NAV_INTENT);
    // 手動點上一首時整塊內容往回滑；自然播完或點下一首都往前滑。
    // 點選當場就翻方向：AnimatePresence 讓退場的那張面沿用它最後一次在場時的 props，
    // 等快照回來才翻的話，退場的那張會和進場的那張朝同一個方向走。
    // trackIdentity 一併作為依賴，好讓 TTL 在每次換歌時重新判一遍。
    const trackTransitionDirection = useMemo<'prev' | 'next'>(() => (
        navIntent.at > 0 && Date.now() - navIntent.at < NAV_INTENT_TTL_MS ? navIntent.direction : 'next'
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trackIdentity 是有意加的依賴：每次換歌都讓 TTL 重新判一遍
    ), [navIntent, trackIdentity]);

    const recordNavIntent = useCallback((direction: 'prev' | 'next') => {
        setNavIntent({ direction, at: Date.now() });
    }, []);

    const [handoffPair, setHandoffPair] = useState<RemoteTrackHandoffPair | null>(null);
    const handoffPairRef = useRef<RemoteTrackHandoffPair | null>(null);
    const transitionStartedAtMs = snapshot.trackTransition?.startedAtMs ?? null;
    const transitionDurationSec = snapshot.trackTransition?.durationSec ?? null;

    // 一條 cue 只鎖定一組 A→B，連同 B 的標題/藝術家/封面一起鎖：佇列推進後 next 會變成 C，
    // 而音訊仍然在混 B，拿即時的 next 渲染就會淡入一首根本沒在混的歌。
    useEffect(() => {
        if (
            transitionStartedAtMs === null
            || transitionDurationSec === null
            || !nextTrackIdentity
            || nextTrackIdentity === trackIdentity
            || !snapshot.canGoNext
            || handoffPairRef.current?.startedAtMs === transitionStartedAtMs
        ) {
            return;
        }

        const pair: RemoteTrackHandoffPair = {
            startedAtMs: transitionStartedAtMs,
            durationSec: transitionDurationSec,
            outgoingKey: trackIdentity,
            incoming: {
                key: nextTrackIdentity,
                title: snapshot.nextTrackTitle || 'Folia',
                artist: snapshot.nextTrackArtist || 'Unknown artist',
                coverUrl: snapshot.nextTrackCoverUrl,
            },
        };
        handoffPairRef.current = pair;
        setHandoffPair(pair);
    }, [
        nextTrackIdentity,
        trackIdentity,
        transitionStartedAtMs,
        transitionDurationSec,
        snapshot.canGoNext,
        snapshot.nextTrackTitle,
        snapshot.nextTrackArtist,
        snapshot.nextTrackCoverUrl,
    ]);

    const clock = useRemoteHandoffClock({
        transition: snapshot.trackTransition ?? null,
        isPlaying,
        trackIdentity,
        pairRef: handoffPairRef,
    });

    const isHandoffActive = Boolean(
        handoffPair
        && handoffPair.incoming.key !== trackIdentity
        && (
            (isPlaying && clock.startedAtMs !== null && handoffPair.startedAtMs === clock.startedAtMs)
            || clock.isAwaitingPromotion
        ),
    );

    // 交接淡入的那張封面已經預讀解碼過；換歌后釋出側會把同一首歌的封面換成播放器的
    // 即時 URL，跟著換會讓複用的那個節點重新載入一次圖。同一首歌就繼續用手上這張。
    const currentCoverUrl = handoffPair?.incoming.key === trackIdentity && handoffPair?.incoming.coverUrl
        ? handoffPair.incoming.coverUrl
        : snapshot.coverUrl;

    const faces = useMemo<RemoteTrackFace[]>(() => {
        const currentFace: RemoteTrackFace = {
            key: trackIdentity,
            title,
            artist,
            coverUrl: currentCoverUrl,
            mode: 'current',
        };

        return isHandoffActive && handoffPair
            ? [currentFace, { ...handoffPair.incoming, mode: 'incoming' }]
            : [currentFace];
    }, [trackIdentity, title, artist, currentCoverUrl, isHandoffActive, handoffPair]);

    // 下一首沒有封面（本地曲目常見）時別把當前封面淡成佔位符，封面這一層就不參與交接
    const coverFaces = useMemo<RemoteTrackFace[]>(() => faces.filter(face => face.coverUrl), [faces]);

    return {
        trackIdentity,
        trackEnterOffset: trackTransitionDirection === 'next' ? 10 : -10,
        recordNavIntent,
        currentCoverUrl,
        faces,
        coverFaces,
        hasIncomingCoverFace: coverFaces.some(face => face.mode === 'incoming'),
        isHandoffActive,
        isIncomingDominant: clock.isIncomingDominant,
        isTransitionGlowActive: clock.isGlowActive,
        incomingTrackKey: isHandoffActive && handoffPair ? handoffPair.incoming.key : null,
        incomingCoverUrl: isHandoffActive && handoffPair ? handoffPair.incoming.coverUrl : null,
        handoffIncomingOpacity: clock.incomingOpacity,
        handoffOutgoingOpacity: clock.outgoingOpacity,
    };
};
