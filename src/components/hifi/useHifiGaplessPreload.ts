import { useEffect, useMemo, useRef } from 'react';
import { PlayerState } from '../../types';
import type { SongResult, StageLoopMode } from '../../types';
import type { NextTrackOptions } from '../../types/appPlayback';
import type { HifiPlaybackStatus, PlaybackRoute } from '../../types/hifi';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { setPlayerState, usePlaybackStore } from '../../stores/usePlaybackStore';
import { hifiEngine, useHifiEngineStore } from '../../services/hifi/hifiEngine';
import { hifiMediaShim } from '../../services/hifi/hifiMediaShim';
import { playbackKindOfSong } from '../../services/hifi/hifiEligibility';
import {
    clearNextHifiTrack,
    hifiRouteFor,
    hifiTransport,
    isHifiRoute,
    preloadNextHifiTrack,
    useHifiTrackStore,
    type HifiLoadState,
    type HifiTrack,
} from '../../services/hifi/hifiPlayback';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { nextQueueIndex, queueIndexOf, queueLoopMode } from '../../utils/playbackNeighbors';
import { loadQueuedSongHifiSource } from '../app/playback/source/songAudioSource';
import { armQueueEndReplay, spendAdoptedPlayIntent, type HifiPlaySong } from './hifiRouteTransport';

// src/components/hifi/useHifiGaplessPreload.ts
// 無縫接播在 React 這一側：按佇列、迴圈和私人 FM 算出下一首（和 handleNextTrack 同一套下標規則），當前這首在 HiFi 上載入好、
// 放著或停著滿 2 秒，下一首也走 HiFi，就讀它的源交給 hifiGapless 預載；下一首變了（改佇列、打亂、換迴圈、進出私人 FM、換歌、
// 離開 HiFi）就撤掉。mpv 接上它時讓 handleNextTrack 照常換到它，playSong 認領之後把播放器擺回在放。

/** 當前這首滿足條件多久之後才預載下一首：剛換歌、剛改佇列時不急著讀檔案。 */
export const GAPLESS_PRELOAD_DELAY_MS = 2000;

type RouteFor = (kind: 'local' | 'navidrome', songKey: string) => PlaybackRoute;

export type HifiGaplessInput = {
    playbackRoute: PlaybackRoute;
    current: Pick<HifiTrack, 'trackKey' | 'songKey' | 'promotedByGapless'> | null;
    loadState: HifiLoadState;
    /** 主程序最新狀態裡的當前曲目和狀態。 */
    engineTrackKey: string | null;
    engineStatus: HifiPlaybackStatus | null;
    playQueue: SongResult[];
    currentSong: SongResult | null;
    loopMode: StageLoopMode;
    isFmMode: boolean;
};

/**
 * 現在該排在 mpv 裡的下一首，不該排時為 null：HiFi 路線上的當前這首已經載入好、mpv 正放著或停著它、不是剛接上還沒被認領的那首，
 * 播放器那一側也已經是這首歌；單曲迴圈（私人 FM 裡也算，和 loop-file 同一條規則）時 mpv 自己迴圈，不排。下一首按 handleNextTrack
 * 的下標規則取，要走 HiFi，且不是同一首歌（只有一首的列表迴圈是重播，不是接播）。
 */
export const hifiGaplessNextSong = (
    { playbackRoute, current, loadState, engineTrackKey, engineStatus, playQueue, currentSong, loopMode, isFmMode }: HifiGaplessInput,
    routeFor: RouteFor = hifiRouteFor,
): SongResult | null => {
    if (playbackRoute !== 'hifi' || !current || current.promotedByGapless || loadState !== 'ready') return null;
    if (engineTrackKey !== current.trackKey || (engineStatus !== 'playing' && engineStatus !== 'paused')) return null;
    if (loopMode === 'one') return null;
    if (!currentSong || getPlaybackSongKey(currentSong) !== current.songKey) return null;
    const nextIndex = nextQueueIndex(playQueue.length, queueIndexOf(playQueue, currentSong), queueLoopMode(loopMode, isFmMode));
    const next = nextIndex >= 0 ? playQueue[nextIndex] : null;
    if (!next) return null;
    const songKey = getPlaybackSongKey(next);
    if (songKey === current.songKey) return null;
    const kind = playbackKindOfSong(next);
    if (kind !== 'local' && kind !== 'navidrome') return null;
    return routeFor(kind, songKey) === 'hifi' ? next : null;
};

type GaplessFollowParams = {
    handleNextTrack: (options?: NextTrackOptions) => Promise<void> | void;
    playSong: HifiPlaySong;
};

/**
 * mpv 無縫接上了預載的那一首：讓 handleNextTrack 照常換到下一首（佇列、歌詞、封面、上報都走 playSong 那條路），playSong 落到
 * 這首歌時 beginHifiTrack 認領它。接上之前已經又開始了一次播放（按了下一首、點了別的歌）就不換：那次播放落地時，是這首歌就認領，
 * 不是就照常載入頂掉它。佇列在這一下改過、上一首後面沒有歌了：停掉 mpv 放開裝置，再按播放從頭重放上一首。
 */
const followGaplessSwitch = async (track: HifiTrack, previous: HifiTrack | null, latest: () => GaplessFollowParams) => {
    if (useHifiTrackStore.getState().current !== track) return;
    // 接上的這一首一開頭就出錯了：橋的回落讓它在 Web 引擎上重放（也經 playSong），這裡不再換下一首。
    const engine = useHifiEngineStore.getState().engine;
    if (engine?.trackKey === track.trackKey && engine.status === 'error') return;
    if (track.stillWanted?.() === false) {
        console.info('[HiFi] mpv switched gaplessly while a newer play was on its way, leaving the song to it', { trackKey: track.trackKey });
        return;
    }
    await latest().handleNextTrack({ allowStopOnMissing: true, playedToEnd: true, shouldNavigateToPlayer: false });
    const now = useHifiTrackStore.getState().current;
    if (!isHifiRoute() || now?.trackKey !== track.trackKey || !now.promotedByGapless) return;
    if (usePlaybackStore.getState().playerState !== PlayerState.IDLE) return;
    if (previous) armQueueEndReplay({ ...previous, trackKey: track.trackKey }, () => latest().playSong);
    console.info('[HiFi] the queue ended at the gapless switch, mpv stopped to release the output device', { trackKey: track.trackKey });
    void hifiEngine.stop();
};

/**
 * playSong 認領了無縫接上的那一首：onPlay* 剛把播放器寫成“載入中”，按 mpv 實際的樣子擺回在放（或停著），用掉這次播放的意圖。
 * 在放時 shim 再報一次開播：mpv 接上時的那次 play / playing 派發在播放器換歌之前，換歌時才開始的上報會話沒聽到。
 */
const settleAdoptedTrack = (trackKey: string) => {
    if (!isHifiRoute() || useHifiTrackStore.getState().current?.trackKey !== trackKey) return;
    // 認領之前它已經放完或出錯了：那歸橋的放完和回落。
    const engine = useHifiEngineStore.getState().engine;
    if (engine?.trackKey === trackKey && engine.status !== 'playing' && engine.status !== 'paused') return;
    spendAdoptedPlayIntent(trackKey);
    const paused = hifiTransport.isPaused();
    setPlayerState(paused ? PlayerState.PAUSED : PlayerState.PLAYING);
    if (!paused) hifiMediaShim.announceStart();
};

type UseHifiGaplessPreloadParams = GaplessFollowParams & {
    loopMode: StageLoopMode;
    isFmMode: boolean;
};

// 由 useHifiPlaybackBridge 挂一次。
export function useHifiGaplessPreload({ handleNextTrack, playSong, loopMode, isFmMode }: UseHifiGaplessPreloadParams) {
    const playbackRoute = usePlaybackStore(state => state.playbackRoute);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const current = useHifiTrackStore(state => state.current);
    const loadState = useHifiTrackStore(state => state.loadState);
    const nextSongKey = useHifiTrackStore(state => state.next?.songKey ?? null);
    const engineTrackKey = useHifiEngineStore(state => state.engine?.trackKey ?? null);
    const engineStatus = useHifiEngineStore(state => state.engine?.status ?? null);
    // hifiRouteFor 自己讀這些 store；訂閱它們只是為了在設定、執行時或熔斷變了時重新判一次。
    const enabled = useHifiSettingsStore(state => state.enabled);
    const navidrome = useHifiSettingsStore(state => state.navidrome);
    const runtimeAvailable = useHifiEngineStore(state => state.runtime?.available === true);
    const circuitOpen = useHifiEngineStore(state => state.circuitOpen);

    const latestRef = useRef<GaplessFollowParams>({ handleNextTrack, playSong });
    useEffect(() => {
        latestRef.current = { handleNextTrack, playSong };
    });

    const desired = useMemo(() => hifiGaplessNextSong({
        playbackRoute, current, loadState, engineTrackKey, engineStatus, playQueue, currentSong, loopMode, isFmMode,
    }),
    // enabled、navidrome、runtimeAvailable、circuitOpen 不在函式體裡，是 hifiRouteFor 讀的。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [circuitOpen, current, currentSong, enabled, engineStatus, engineTrackKey, isFmMode, loadState, loopMode, navidrome, playQueue, playbackRoute, runtimeAvailable]);
    const desiredKey = desired ? getPlaybackSongKey(desired) : null;
    const desiredRef = useRef<SongResult | null>(desired);
    useEffect(() => {
        desiredRef.current = desired;
    });
    const trackKey = current?.trackKey ?? null;

    // 排著的不是現在該排的那首（或者現在什麼都不該排）：撤掉。
    useEffect(() => {
        if (nextSongKey !== null && nextSongKey !== desiredKey) void clearNextHifiTrack();
    }, [desiredKey, nextSongKey]);

    // 該排的那首還沒排上：條件持續滿 GAPLESS_PRELOAD_DELAY_MS 再讀它的源、交給 mpv。中途任何一項變了就重新計時。
    useEffect(() => {
        if (desiredKey === null || trackKey === null || nextSongKey === desiredKey) return undefined;
        let cancelled = false;
        const timer = setTimeout(() => {
            const song = desiredRef.current;
            if (!song || getPlaybackSongKey(song) !== desiredKey) return;
            loadQueuedSongHifiSource(song)
                .then((source) => {
                    if (cancelled) return undefined;
                    if (!source) {
                        console.info('[HiFi] the next song cannot be read ahead, it loads when this one ends', { songKey: desiredKey });
                        return undefined;
                    }
                    return preloadNextHifiTrack({ song, source });
                })
                .catch(error => console.warn('[HiFi] preloading the next song failed', error));
        }, GAPLESS_PRELOAD_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [desiredKey, nextSongKey, trackKey]);

    // mpv 接上了預載的那一首（hifiGapless 把它換成了當前曲目），以及 playSong 認領了它。
    useEffect(() => useHifiTrackStore.subscribe((state, previous) => {
        const track = state.current;
        const before = previous.current;
        if (!track || track === before) return;
        if (track.promotedByGapless && track.trackKey !== before?.trackKey) {
            // 等這次推送的同步反應（橋把引擎狀態寫回播放 store、驅動派發 shim 事件）都做完再換歌：handleNextTrack 在隊尾時同步寫
            // IDLE，寫在它們中間會被橋的“在放”蓋掉。
            queueMicrotask(() => {
                followGaplessSwitch(track, before, () => latestRef.current)
                    .catch(error => console.warn('[HiFi] moving on after the gapless switch failed', error));
            });
        } else if (before?.promotedByGapless && !track.promotedByGapless && track.trackKey === before.trackKey) {
            // 認領在 beginHifiTrack 裡同步落定，onPlay* 緊接著才寫播放器狀態（startLoadingToPlay）：等它寫完再擺。
            const adopted = track.trackKey;
            queueMicrotask(() => settleAdoptedTrack(adopted));
        }
    }), []);
}
