// src/services/hifi/hifiClock.ts
// mpv 的位置只按約 4 Hz 推過來；這裡記下最近一次的基準，逐幀按 performance.now() 外推，和 Stage 的外推時鐘同一做法。

/**
 * 距上一次同步最多外推這麼久（秒），約 4 個 250 ms 的 tick。mpv 在緩衝時主程序會報暫停，但那一下到之前、或者推送
 * 整個停了的時候，位置停在這裡等下一次同步，而不是一路往前跑、等同步到了再往回跳：歌詞和進度條不會跑到沒放出來的地方，
 * 播放統計也不會多記沒放的秒數。
 */
export const MAX_EXTRAPOLATION_SEC = 1;

/**
 * 播放中的 tick 比畫面已經走到的位置早，且差不超過這麼多（秒）時，當成推送晚到：畫面停在原處等 mpv 追上，不往回跳。
 * 主程序忙、渲染程序在給 mpv 讀檔案時，一條 tick 能晚到幾百毫秒；歌詞把這種小幅倒退當成拖動，會重新定位而抽動一下。
 * 真正的往回跳（拖動、單曲迴圈、換歌）走 seek / load，不經過這裡。
 */
export const MAX_HELD_LAG_SEC = MAX_EXTRAPOLATION_SEC;

export type HifiClockState = {
    baseSec: number;
    /** 基準對應的 performance.now()；暫停時為 null。 */
    startedAtMs: number | null;
    paused: boolean;
    /** 未知時為 null，外推就不按時長封頂（仍受 MAX_EXTRAPOLATION_SEC 限制）。 */
    durationSec: number | null;
    /** 推送晚到時畫面已經走到的位置：外推追上之前讀數停在這裡。沒有時為 null。 */
    floorSec: number | null;
};

export type HifiClockSync = {
    positionSec: number;
    paused: boolean;
    /** 省略時沿用上一次的時長，null 表示時長未知。 */
    durationSec?: number | null;
    nowMs?: number;
    /** 播放中的例行 tick：比當前讀數稍早時不往回拉（見 MAX_HELD_LAG_SEC）。 */
    holdBackward?: boolean;
};

export type HifiClock = {
    sync: (update: HifiClockSync) => void;
    read: (nowMs?: number) => number;
    /** 只換時長：基準、起算時刻和停住的位置都不動。 */
    setDuration: (durationSec: number | null) => void;
    state: () => HifiClockState;
};

const normalizeDuration = (durationSec: number | null): number | null => (
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null
);

const clampToDuration = (timeSec: number, durationSec: number | null) => {
    const nonNegative = Math.max(timeSec, 0);
    return durationSec === null ? nonNegative : Math.min(nonNegative, durationSec);
};

export const createHifiClock = (): HifiClock => {
    let clock: HifiClockState = { baseSec: 0, startedAtMs: null, paused: true, durationSec: null, floorSec: null };

    const extrapolate = (nowMs: number) => {
        if (clock.startedAtMs === null) return clock.baseSec;
        const elapsedSec = Math.min(Math.max(0, (nowMs - clock.startedAtMs) / 1000), MAX_EXTRAPOLATION_SEC);
        return clock.baseSec + elapsedSec;
    };

    const read = (nowMs = performance.now()) => {
        const timeSec = extrapolate(nowMs);
        return clampToDuration(clock.floorSec === null ? timeSec : Math.max(timeSec, clock.floorSec), clock.durationSec);
    };

    const sync = ({ positionSec, paused, durationSec, nowMs = performance.now(), holdBackward = false }: HifiClockSync) => {
        const nextDuration = durationSec === undefined ? clock.durationSec : normalizeDuration(durationSec);
        const safePosition = Number.isFinite(positionSec) ? positionSec : 0;
        const baseSec = clampToDuration(safePosition, nextDuration);
        let floorSec: number | null = null;
        if (holdBackward && !paused && !clock.paused) {
            const shownSec = read(nowMs);
            const lagSec = shownSec - baseSec;
            if (lagSec > 0 && lagSec <= MAX_HELD_LAG_SEC) floorSec = shownSec;
        }
        clock = {
            baseSec,
            startedAtMs: paused ? null : nowMs,
            paused,
            durationSec: nextDuration,
            floorSec,
        };
    };

    const setDuration = (durationSec: number | null) => {
        clock = { ...clock, durationSec: normalizeDuration(durationSec) };
    };

    return { sync, read, setDuration, state: () => ({ ...clock }) };
};
