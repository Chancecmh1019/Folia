import type { MutableRefObject } from 'react';
import { PlayerState } from '../../types';
import type { SongResult } from '../../types';
import type { PlaybackNavigationOptions } from '../../types/appPlayback';
import { currentTime } from '../../stores/motionSignals';
import { setPlayerState, startLoadingToPlay, usePlaybackStore } from '../../stores/usePlaybackStore';
import { hifiMediaShim } from '../../services/hifi/hifiMediaShim';
import {
    getHifiPosition,
    hifiPlaybackClock,
    hifiTransport,
    isHifiRoute,
    isHifiTrackWaitingForDevice,
    loadDeferredHifiTrack,
    retryBusyHifiTrack,
    useHifiTrackStore,
    type HifiTrack,
} from '../../services/hifi/hifiPlayback';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';

// src/components/hifi/hifiRouteTransport.ts
// HiFi 路線上給傳輸控制用的播放和跳轉，以及它們和播放橋共用的兩份模組級狀態：起播時交來的播放意圖、隊尾停掉 mpv 後等著重放的那一首。
// 這一首挪去 Web 引擎（失敗回落、關掉 HiFi）和隊尾之後的重放都經 playSong，也在這裡。

export type HifiPlaySong = (
    song: SongResult,
    queue?: SongResult[],
    isFmCall?: boolean,
    options?: PlaybackNavigationOptions,
) => Promise<void> | void;

// 隊尾停掉 mpv 之後，這一首再按播放要重放（mpv 裡已經沒有它了）：停的時候記下怎麼重放；之後的跳轉只改重放的起點。
let queueEndReplay: { trackKey: string; startAtSec: number; replay: (startAtSec: number) => void } | null = null;
// 橋掛載時交來的播放意圖（和 Web 引擎的自動播放是同一個 ref），以及已經開播過（或恢復時決定停著）的那一首：
// 模組級的 resumeHifiPlayback / seekHifiRoute 也要用掉或補上這份意圖。
const intent: { ref: MutableRefObject<boolean> | null; startedTrackKey: string | null } = { ref: null, startedTrackKey: null };

/** 橋掛載時交來播放意圖的 ref；返回的函式在解除安裝時交還，連同“已經開播過的那一首”一起忘掉。 */
export const bindHifiPlayIntent = (ref: MutableRefObject<boolean>) => {
    intent.ref = ref;
    return () => {
        intent.ref = null;
        intent.startedTrackKey = null;
    };
};

/** 這一首已經開播過，或恢復時已經決定停著：自動播放不再碰它。 */
export const isHifiTrackStarted = (trackKey: string) => intent.startedTrackKey === trackKey;

export const markHifiTrackStarted = (trackKey: string) => {
    intent.startedTrackKey = trackKey;
};

/**
 * 這一首第一次開播了（不管是誰按的）：用掉播放意圖，之後歌詞載完時的自動播放不會再把聽的人按下的暫停頂掉。
 * 已經開播過的那一首再開播不碰意圖：那時的意圖（如果有）是之後一次播放的，比如正在取地址的線上歌曲。
 */
export const spendHifiPlayIntent = (trackKey: string) => {
    if (intent.startedTrackKey === trackKey) return;
    if (intent.ref) intent.ref.current = false;
    intent.startedTrackKey = trackKey;
};

/**
 * mpv 無縫接上的那一首被 playSong 認領了：那次播放的意圖就是讓它接著放，這裡用掉。和 spendHifiPlayIntent 不同，這一首早已
 * 開播（接上時就記成開播過），意圖照樣用掉：它是認領它的那次播放剛交來的。
 */
export const spendAdoptedPlayIntent = (trackKey: string) => {
    if (intent.ref) intent.ref.current = false;
    intent.startedTrackKey = trackKey;
};

/** 隊尾停掉 mpv 後還等著重放的那一首，是當前曲目時才算。 */
const pendingQueueEndReplay = (trackKey: string | null | undefined) => (
    queueEndReplay && queueEndReplay.trackKey === trackKey ? queueEndReplay : null
);

/** 橋解除安裝時呼叫：等著的隊尾重放不再算數。 */
export const clearQueueEndReplay = () => {
    queueEndReplay = null;
};

/** 這首歌在當前 store 裡的那個物件（同一首歌恢復或補全過資訊後是另一個物件），不是當前歌時用起播時的那個。 */
const liveSongOf = (track: HifiTrack): SongResult => {
    const song = usePlaybackStore.getState().currentSong;
    return song && getPlaybackSongKey(song) === track.songKey ? song : track.song;
};

/**
 * 讓 playSong 再放這一首，按當前的佇列和私人 FM，不跳到播放頁。路線由它照常判：失敗回落時這首已記成 forcedWeb、關掉 HiFi 時
 * 設定已經不讓，都會走 Web 引擎；隊尾重放時多半還是 HiFi。
 */
const replayOnPlaySong = (
    playSong: HifiPlaySong,
    track: HifiTrack,
    label: string,
    options: PlaybackNavigationOptions = {},
) => {
    Promise.resolve(playSong(liveSongOf(track), [], usePlaybackStore.getState().isFmMode, { shouldNavigateToPlayer: false, ...options }))
        .catch(error => console.warn(`[HiFi] ${label} failed`, error));
};

/** 隊尾停掉了 mpv：記下這一首之後按播放時怎麼重放。playSong 到重放那一刻才取，用的是橋那時的最新版本。 */
export const armQueueEndReplay = (track: HifiTrack, getPlaySong: () => HifiPlaySong) => {
    queueEndReplay = {
        trackKey: track.trackKey,
        startAtSec: 0,
        replay: startAtSec => replayOnPlaySong(
            getPlaySong(),
            track,
            'replay after the queue end',
            startAtSec > 0 ? { startAtSec } : {},
        ),
    };
};

/**
 * 把這一首挪到 Web 引擎上接著放：從 HiFi 現在的位置開始（隊尾停下之後是重放的起點），在放或正要開播就接著放，
 * 停著就停著；不再彈“已載入”，挪走的原因那條提示留著。
 */
export const moveHifiTrackToWeb = (playSong: HifiPlaySong, track: HifiTrack, label: string) => {
    const pending = pendingQueueEndReplay(track.trackKey);
    if (pending) queueEndReplay = null;
    const playing = usePlaybackStore.getState().playerState === PlayerState.PLAYING || !hifiMediaShim.paused;
    replayOnPlaySong(playSong, track, label, {
        startAtSec: pending ? pending.startAtSec : getHifiPosition(),
        autoplay: !pending && (intent.ref?.current === true || playing),
        quietLoadedToast: true,
    });
};

/**
 * 載入一直報 DEVICE_BUSY（別的程式獨佔著裝置）：這一首留在 HiFi 路線上停著，不交給 Web 引擎。Windows、macOS 上 Web 引擎
 * 在同一臺裝置上也出不了聲：實測 Chromium 要麼改從系統預設裝置出聲，要麼卡在 0:00，裝置放開後也不會自己恢復。
 * 意圖用掉，狀態寫成暫停；之後按播放由 resumeHifiPlayback 再載一次。
 */
export const holdHifiTrackForDevice = (trackKey: string) => {
    spendHifiPlayIntent(trackKey);
    if (!hifiMediaShim.paused) hifiMediaShim.markPaused();
    setPlayerState(PlayerState.PAUSED);
};

/**
 * HiFi 路線上的“播放”。平常是讓 mpv 接著放。隊尾停掉 mpv 之後再按，交給 playSong 重放這一首：從頭，或從停下後跳到的位置
 * （Web 引擎放完再按也是這樣）。恢復時還沒載入的那一首，這時才載入，載入好由自動播放開播。
 * 返回 true 表示接著放了，呼叫方照常把狀態寫成 PLAYING；false 表示狀態由別處寫（playSong，或載入好之後的自動播放）。
 */
export const resumeHifiPlayback = (): boolean => {
    const { current, loadState } = useHifiTrackStore.getState();
    const pending = pendingQueueEndReplay(current?.trackKey);
    if (pending) {
        queueEndReplay = null;
        pending.replay(pending.startAtSec);
        return false;
    }
    if (current && loadState === 'deferred') {
        if (intent.ref) intent.ref.current = true;
        intent.startedTrackKey = null;
        startLoadingToPlay();
        void loadDeferredHifiTrack();
        return false;
    }
    // 停在“裝置被別的程式佔著”上：再載一次，載入好由自動播放開播；還忙就又停回來，再提示一次。
    if (current && isHifiTrackWaitingForDevice(current.trackKey)) {
        if (intent.ref) intent.ref.current = true;
        intent.startedTrackKey = null;
        startLoadingToPlay();
        void retryBusyHifiTrack();
        return false;
    }
    if (current) spendHifiPlayIntent(current.trackKey);
    void hifiTransport.resume();
    return true;
};

/**
 * HiFi 路線上的跳轉；不在 HiFi 路線上時返回 false，呼叫方走原來的路。進度條的 motion value 當場設好。
 * resume 為 true 時（進度條、歌詞行點按，即 seekMainAudio）停著的歌順帶開始播，和它對 <audio> 的做法一樣；方向鍵和遙控器的跳轉不帶它。
 * mpv 裡沒有這一首時（隊尾停掉了，或恢復時還沒載入）不發給 mpv：時鐘停到目標，重放或載入從那裡開始；沒載入的那一首跳一下就載入。
 */
export const seekHifiRoute = (timeSec: number, { resume = false }: { resume?: boolean } = {}): boolean => {
    if (!isHifiRoute()) return false;
    if (!Number.isFinite(timeSec)) return true;
    const target = Math.max(0, timeSec);
    const { current, loadState } = useHifiTrackStore.getState();
    const pending = pendingQueueEndReplay(current?.trackKey);
    // 等裝置的那一首 mpv 裡沒有：只挪時鐘，再按播放時從這裡載入。
    const waitingForDevice = isHifiTrackWaitingForDevice(current?.trackKey);
    if (pending || loadState === 'deferred' || waitingForDevice) {
        hifiPlaybackClock.sync({ positionSec: target, paused: true });
        hifiMediaShim.markSeeked();
        if (pending) pending.startAtSec = target;
        else if (!resume && !waitingForDevice) void loadDeferredHifiTrack();
    } else {
        void hifiTransport.seek(target);
    }
    currentTime.set(target);
    if (resume && hifiTransport.isPaused() && resumeHifiPlayback()) setPlayerState(PlayerState.PLAYING);
    return true;
};
