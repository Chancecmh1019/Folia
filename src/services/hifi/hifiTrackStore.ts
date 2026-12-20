import { create } from 'zustand';
import type { SongResult } from '../../types';
import type { HifiErrorCode, HifiSourceSpec } from '../../types/hifi';
import { createHifiClock, type HifiClockSync } from './hifiClock';
import { hifiMediaShim } from './hifiMediaShim';
import type { HifiTrackSource } from './hifiTrackLoad';

// src/services/hifi/hifiTrackStore.ts
// HiFi 路線上的當前曲目：是哪一首、載入到哪一步、源是什麼格式，以及按 mpv 推來的位置外推的播放時鐘。寫它的只有 services/hifi 裡的
// 幾處：hifiPlayback（起播、接管、認領無縫接上的那首）、hifiTrackLoad（載入結果、延後載入、源格式）、hifiGapless（排著的下一首、
// 接上時換成當前曲目）和 hifiRouteGuard（離開路線時清空），都經下面的 showHifiTrack / clearHifiTrack 或直接 setState。

export type HifiTrack = {
    /** 這一次起播的鍵（songKey + 隨機字尾）；接管視窗重建前的播放時是主程序那份的鍵。 */
    trackKey: string;
    songKey: string;
    origin: 'local' | 'navidrome';
    song: SongResult;
    /** 本地歌曲登記在 hifiEngine.responder 的鍵；Navidrome 為 null。 */
    localSourceKey: string | null;
    /**
     * 起播（或恢復）拿到的“還要不要這一首”：之後又有一次播放開始了、還在路上就答否；那次播放沒放成、放棄了，就又答是
     * （起播給的是 startPlay() 的 onceShown，見 currentSong.ts）。失敗回落、關掉 HiFi 和無縫接上時先問它，答否就不動，
     * 免得把那次更新的播放頂掉。沒有時算一直要。
     */
    stillWanted?: () => boolean;
    /**
     * mpv 無縫接上了預載的這一首，播放器那一側（佇列、歌詞、封面）還停在上一首：橋讓 playSong 換過去，beginHifiTrack 認領它
     * （不重新載入）時清掉。
     */
    promotedByGapless?: boolean;
};

/** 用 loadfile append 交給 mpv 預載、等著無縫接上的下一首，帶著它的源（接上時讀源格式要用）。 */
export type HifiNextTrack = HifiTrack & { source: HifiTrackSource };

/**
 * deferred：恢復時沒有播放意圖，先不載入、不開輸出裝置；曲目照樣顯示，位置和時長取自恢復的資料。第一次播放、跳轉或自動播放時
 * 才真正載入（loadDeferredHifiTrack）。
 */
export type HifiLoadState = 'idle' | 'deferred' | 'loading' | 'ready' | 'failed';

export type HifiTrackStoreState = {
    current: HifiTrack | null;
    loadState: HifiLoadState;
    /** loadState 為 'failed' 時的錯誤碼。 */
    loadError: HifiErrorCode | null;
    /** 後臺讀出的源格式；還沒讀完或讀不出時為 null。 */
    sourceSpec: HifiSourceSpec | null;
    /** 預載在 mpv 裡、排在當前曲目後面的下一首（hifiGapless）；換上任何一首新的當前曲目時清掉。 */
    next: HifiNextTrack | null;
};

const EMPTY_TRACK_STATE: HifiTrackStoreState = { current: null, loadState: 'idle', loadError: null, sourceSpec: null, next: null };

export const useHifiTrackStore = create<HifiTrackStoreState>(() => ({ ...EMPTY_TRACK_STATE }));

/** mpv 位置的外推時鐘：視覺化、歌詞和 shim 的 currentTime 都讀它。 */
export const hifiPlaybackClock = createHifiClock();

export const getHifiPosition = () => hifiPlaybackClock.read();

// 每次起播或離開 HiFi 路線都換一個號；await 回來時號已不是自己的，說明被頂替了，什麼都不寫。
let attemptId = 0;

export const nextHifiAttempt = () => {
    attemptId += 1;
    return attemptId;
};

export const isCurrentHifiAttempt = (id: number) => id === attemptId;

/** 換上一首：時鐘、shim 和 store 一起換，觀察者不會在新歌上看到上一首殘留的播放狀態。 */
export const showHifiTrack = (
    track: HifiTrack,
    clock: HifiClockSync,
    patch: Partial<Omit<HifiTrackStoreState, 'current'>> = {},
) => {
    hifiPlaybackClock.sync(clock);
    hifiMediaShim.beginTrack(track.trackKey);
    useHifiTrackStore.setState({ ...EMPTY_TRACK_STATE, loadState: 'loading', ...patch, current: track });
};

/** 沒有當前曲目了：時鐘歸零停住，shim 回到沒有源的樣子，store 清空。 */
export const clearHifiTrack = (patch: Partial<Omit<HifiTrackStoreState, 'current'>> = {}) => {
    hifiPlaybackClock.sync({ positionSec: 0, paused: true, durationSec: null });
    hifiMediaShim.reset();
    useHifiTrackStore.setState({ ...EMPTY_TRACK_STATE, ...patch });
};

export const isCurrentHifiTrackKey = (trackKey: string | null) => (
    trackKey !== null && trackKey === useHifiTrackStore.getState().current?.trackKey
);
