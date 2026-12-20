import { hifiEngine } from './hifiEngine';
import { hifiMediaShim } from './hifiMediaShim';
import { isHifiRoute } from './hifiRouteGuard';
import { hifiPlaybackClock, useHifiTrackStore } from './hifiTrackStore';

// src/services/hifi/hifiTransport.ts
// HiFi 路線的播放、暫停、跳轉：發 IPC，同時先把 shim 和時鐘改成預期的樣子，主程序的推送隨後校正。不在 HiFi 路線上時什麼都不做。

const hasHifiTrack = () => isHifiRoute() && useHifiTrackStore.getState().current !== null;

export const hifiTransport = {
    resume: () => {
        if (!hasHifiTrack()) return Promise.resolve();
        // 時鐘不先走：等主程序的 resume 推送帶著真實位置再走，歌詞不會搶在聲音前面。
        if (hifiMediaShim.paused) hifiMediaShim.markPlaying();
        return hifiEngine.play();
    },
    pause: () => {
        if (!hasHifiTrack()) return Promise.resolve();
        hifiPlaybackClock.sync({ positionSec: hifiPlaybackClock.read(), paused: true });
        hifiMediaShim.markPaused();
        return hifiEngine.pause();
    },
    /** 時鐘先停在目標位置，等主程序跳完推 resume 再走；進度條的 motion value 由呼叫方自己設。 */
    seek: (positionSec: number) => {
        if (!hasHifiTrack() || !Number.isFinite(positionSec)) return Promise.resolve();
        const target = Math.max(0, positionSec);
        hifiPlaybackClock.sync({ positionSec: target, paused: true });
        return hifiEngine.seek(target);
    },
    /** 沒有當前曲目、暫停著或已放完時為 true。 */
    isPaused: () => !useHifiTrackStore.getState().current || hifiMediaShim.paused,
};
