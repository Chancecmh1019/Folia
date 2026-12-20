import { useMemo } from 'react';
import type { PlaybackRoute } from '../../types/hifi';
import type { SongResult, StageLoopMode } from '../../types';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { useHifiEngineStore } from '../../services/hifi/hifiEngine';
import { playbackKindOfSong } from '../../services/hifi/hifiEligibility';
import { hifiRouteFor } from '../../services/hifi/hifiPlayback';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { nextQueueIndex, queueIndexOf, queueLoopMode } from '../../utils/playbackNeighbors';

// src/components/hifi/useHifiAutomixGate.ts
// 智慧過渡（automix / 交叉淡入淡出）要兩個 <audio> deck 同時出聲，mpv 不在這兩個 deck 裡：當前或下一首走 HiFi 時關掉它。

type RouteFor = (kind: 'local' | 'navidrome', songKey: string) => PlaybackRoute;

/** 這首歌按現在的設定會不會走 HiFi。線上歌曲和 Stage 推來的歌一律不會。 */
const routesHifi = (song: SongResult | null | undefined, routeFor: RouteFor): boolean => {
    if (!song) return false;
    const kind = playbackKindOfSong(song);
    if (kind !== 'local' && kind !== 'navidrome') return false;
    return routeFor(kind, getPlaybackSongKey(song)) === 'hifi';
};

export type HifiAutomixGateInput = {
    playbackRoute: PlaybackRoute;
    playQueue: SongResult[];
    currentSong: SongResult | null;
    loopMode: StageLoopMode;
    isFmMode: boolean;
};

/**
 * HiFi 是否擋住智慧過渡：正在 HiFi 上放，或者當前這首、或下一首（和 handleNextTrack 同一套下標規則，私人 FM 按不迴圈）會走 HiFi。
 * 當前這首也算：它在載入、路線還沒切過去的那一下，智慧過渡不該趁機去混它。
 */
export const hifiBlocksAutomix = (
    { playbackRoute, playQueue, currentSong, loopMode, isFmMode }: HifiAutomixGateInput,
    routeFor: RouteFor = hifiRouteFor,
): boolean => {
    if (playbackRoute === 'hifi') return true;
    if (routesHifi(currentSong, routeFor)) return true;
    const nextIndex = nextQueueIndex(playQueue.length, queueIndexOf(playQueue, currentSong), queueLoopMode(loopMode, isFmMode));
    return nextIndex >= 0 && routesHifi(playQueue[nextIndex], routeFor);
};

// App 把它並進 useAutomixDecks 的 isEnabled。
export function useHifiAutomixGate(): boolean {
    const playbackRoute = usePlaybackStore(state => state.playbackRoute);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    const loopMode = useAudioSettingsStore(state => state.loopMode);
    // hifiRouteFor 自己讀這些 store；訂閱它們只是為了在設定、執行時或熔斷變了時重新判一次。
    const enabled = useHifiSettingsStore(state => state.enabled);
    const navidrome = useHifiSettingsStore(state => state.navidrome);
    const supported = useHifiEngineStore(state => state.supported);
    const runtimeAvailable = useHifiEngineStore(state => state.runtime?.available === true);
    const circuitOpen = useHifiEngineStore(state => state.circuitOpen);

    return useMemo(() => {
        // 這幾項擋住時 hifiRouteFor 一律答 web，不必逐首去問。
        if (playbackRoute !== 'hifi' && (!supported || !enabled || !runtimeAvailable || circuitOpen)) return false;
        return hifiBlocksAutomix({ playbackRoute, playQueue, currentSong, loopMode, isFmMode });
        // navidrome 不在函式體裡，是 hifiRouteFor 讀的。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [circuitOpen, currentSong, enabled, isFmMode, loopMode, navidrome, playQueue, playbackRoute, runtimeAvailable, supported]);
}
