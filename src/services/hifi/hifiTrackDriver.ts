import type { HifiClockUpdate, HifiEngineState } from '../../types/hifi';
import { MAX_EXTRAPOLATION_SEC } from './hifiClock';
import { hifiMediaShim } from './hifiMediaShim';
import { hifiPlaybackClock, isCurrentHifiTrackKey } from './hifiTrackStore';

// src/services/hifi/hifiTrackDriver.ts
// 主程序推來的引擎狀態和時鐘 → 播放時鐘和 shim。只認當前曲目的推送，別的 trackKey（被頂替的、預載的）一律不理。

const isValidDuration = (durationSec: number | null): durationSec is number => (
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
);

/** 只換時鐘的時長：基準位置和起算時刻原樣保留，外推的上限也就不會被一次狀態推送續上。 */
const syncClockDuration = (durationSec: number) => {
    if (hifiPlaybackClock.state().durationSec === durationSec) return;
    hifiPlaybackClock.setDuration(durationSec);
};

/**
 * 推送從主程序讀到位置到這裡處理掉過了多久（毫秒）。兩邊用同一個牆鍾；主程序忙或渲染程序卡一下，這段能有幾百毫秒，
 * 播放中按它把位置補到現在，不補就等於把畫面往回拉這麼多。負數（時鐘被調過）當 0，太大的不補滿，跟外推同一個上限。
 */
const clockUpdateAgeSec = (update: HifiClockUpdate, nowWallMs: number) => {
    if (typeof update.sampledAtMs !== 'number' || !Number.isFinite(update.sampledAtMs)) return 0;
    return Math.min(Math.max(0, (nowWallMs - update.sampledAtMs) / 1000), MAX_EXTRAPOLATION_SEC);
};

/**
 * 當前曲目的引擎狀態 → 時長、shim 的播放 / 暫停 / 結束。只在狀態翻轉時派發，傳輸控制樂觀改過的不會再派發一遍。
 * 播放 / 暫停看狀態不看時鐘：時鐘的 paused 還包括緩衝和跳轉中，<audio> 那時的 paused 並不變。
 */
export const applyHifiEngineState = (state: HifiEngineState) => {
    if (!isCurrentHifiTrackKey(state.trackKey)) return;
    if (isValidDuration(state.durationSec)) {
        syncClockDuration(state.durationSec);
        hifiMediaShim.setDuration(state.durationSec);
    }
    if (state.status === 'ended') {
        if (hifiMediaShim.ended) return;
        const endSec = isValidDuration(state.durationSec) ? state.durationSec : hifiPlaybackClock.read();
        hifiPlaybackClock.sync({ positionSec: endSec, paused: true });
        hifiMediaShim.markEnded();
        return;
    }
    if (state.status === 'playing') {
        if (hifiMediaShim.paused) hifiMediaShim.markPlaying();
        return;
    }
    if (state.paused && !hifiMediaShim.paused) hifiMediaShim.markPaused();
};

/** 當前曲目的時鐘推送 → 外推時鐘（補上推送路上耽擱的時間，晚到的 tick 不往回拉）；跳轉（含單曲迴圈繞回開頭）補一次 seeked。 */
export const applyHifiClock = (update: HifiClockUpdate, nowWallMs = Date.now()) => {
    if (!isCurrentHifiTrackKey(update.trackKey)) return;
    const ageSec = update.paused ? 0 : clockUpdateAgeSec(update, nowWallMs);
    hifiPlaybackClock.sync({
        positionSec: update.positionSec + ageSec,
        paused: update.paused,
        // 只有例行 tick 不許往回拉：跳轉、暫停、恢復、載入報的位置就是要顯示的位置。
        holdBackward: update.reason === 'tick',
    });
    if (update.reason === 'seek') hifiMediaShim.markSeeked();
};
