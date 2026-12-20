import type { HifiEngineState } from '../../types/hifi';
import { setPlaybackRoute, usePlaybackStore } from '../../stores/usePlaybackStore';
import { hifiEngine, useHifiEngineStore } from './hifiEngine';
import { clearHifiTrack, isCurrentHifiTrackKey, nextHifiAttempt, useHifiTrackStore } from './hifiTrackStore';

// src/services/hifi/hifiRouteGuard.ts
// 離開 HiFi 路線的唯一齣口：Web 引擎接手（audioSrc 有值）、Stage 接管、或別處把路線改回 web 時，當場停掉 mpv、放開獨佔的裝置。
// 也管上一個視窗留下、這個視窗沒接管的那一首：這個視窗用上 Web 引擎或恢復沒接管它時，一樣停掉。

export const isHifiRoute = () => usePlaybackStore.getState().playbackRoute === 'hifi';

// beginHifiTrack 自己寫 audioSrc / playbackRoute 的那幾下，以及 leaveHifiRoute 自己切路線的那一下，守衛不管。
let ownWriteDepth = 0;

export const withoutRouteGuard = (write: () => void) => {
    ownWriteDepth += 1;
    try {
        write();
    } finally {
        ownWriteDepth -= 1;
    }
};

/** 作廢進行中的起播，清掉當前曲目、shim 和登記的檔案，停掉 mpv。 */
const releaseHifi = (reason: string) => {
    nextHifiAttempt();
    const trackKey = useHifiTrackStore.getState().current?.trackKey ?? null;
    clearHifiTrack();
    hifiEngine.responder.clear();
    void hifiEngine.stop();
    console.info('[HiFi] left the HiFi route', { reason, trackKey });
};

/**
 * 離開 HiFi 路線，給那些停播卻不設 Web 源的路徑用（如切換資料庫平臺）。不在 HiFi 路線上、也沒有當前曲目時什麼都不做。
 * 先停 mpv、清曲目、重置 shim，再把路線切回 web，全在這一次呼叫裡同步發出：對路線變化同步做出反應的訂閱者看到的 mpv 已經停了。
 */
export const leaveHifiRoute = (reason = 'explicit') => {
    if (!isHifiRoute() && !useHifiTrackStore.getState().current) return false;
    releaseHifi(reason);
    withoutRouteGuard(() => setPlaybackRoute('web'));
    return true;
};

// 這個視窗裝上時主程序裡已經在放（或停在結尾）、這個視窗還沒接管的那一首：視窗重建或渲染程序過載前留下的。
// 恢復接管了它、或主程序換了別的曲目，就不再算。
let unclaimedTrackKey: string | null = null;

/**
 * 停掉上一個視窗留下、這個視窗沒接管的那一首（見 unclaimedTrackKey）。這個視窗自己已經有 HiFi 曲目（接管了它，或新的載入
 * 正要頂替它），或主程序已經不放它了，就只是忘掉它。恢復落空（沒找到、失敗、被頂替）和這個視窗用上 Web 引擎時呼叫。
 */
export const releaseUnclaimedHifiTrack = (reason: string) => {
    const trackKey = unclaimedTrackKey;
    if (trackKey === null) return false;
    unclaimedTrackKey = null;
    if (useHifiTrackStore.getState().current) return false;
    if (useHifiEngineStore.getState().engine?.trackKey !== trackKey) return false;
    void hifiEngine.stop();
    console.info('[HiFi] stopped the track an earlier window left playing', { reason, trackKey });
    return true;
};

/** installHifiPlayback 拿到的第一份快照：主程序有曲目、這個視窗不是它的主人，就記下；這個視窗已經在用 Web 引擎了就當場停掉。 */
export const noteUnclaimedHifiTrack = (snapshot: HifiEngineState | null) => {
    if (!snapshot?.processRunning || snapshot.trackKey === null || isCurrentHifiTrackKey(snapshot.trackKey)) return;
    unclaimedTrackKey = snapshot.trackKey;
    const playback = usePlaybackStore.getState();
    if (playback.playbackRoute === 'web' && playback.audioSrc !== null) releaseUnclaimedHifiTrack('web source');
};

/** 主程序推來的狀態：曲目換了（被接管後換歌、被停掉），留下的那一首就不再算。 */
export const forgetUnclaimedUnless = (trackKey: string | null) => {
    if (unclaimedTrackKey !== null && trackKey !== unclaimedTrackKey) unclaimedTrackKey = null;
};

/** 恢復接管了這一首。 */
export const claimHifiTrack = (trackKey: string) => {
    if (unclaimedTrackKey === trackKey) unclaimedTrackKey = null;
};

/**
 * zustand 的訂閱在 setState 裡同步執行，早於 React 渲染、也早於 <audio> 換源：Web 引擎接手的那一下 mpv 已經停了，
 * 獨佔的裝置先放開。返回退訂函式。
 */
export const installHifiRouteGuard = () => usePlaybackStore.subscribe((state, previous) => {
    if (ownWriteDepth > 0) return;
    if (state.playbackRoute === 'hifi') {
        if (state.audioSrc !== null) leaveHifiRoute('web source');
        else if (state.activePlaybackContext === 'stage') leaveHifiRoute('stage');
        return;
    }
    // 別處直接把路線改回了 web：曲目、shim 和 mpv 跟著收拾。
    if (previous.playbackRoute === 'hifi') releaseHifi('route set to web');
    // 一直在 Web 路線上的視窗換上了 Web 源：上一個視窗留下的那一首不會再有人接管。
    else if (state.audioSrc !== null && state.audioSrc !== previous.audioSrc) releaseUnclaimedHifiTrack('web source');
});
