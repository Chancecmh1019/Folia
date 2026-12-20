import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { MEDIA_SHIM_TIMEUPDATE_INTERVAL_MS, MediaShim, type ObservedMedia } from '../mediaShim';

// src/services/hifi/hifiMediaShim.ts
// mpv 發聲時給只讀的觀察者（Media Session、遙控器、聽歌上報、Navidrome scrobble……）一個長得像 <audio> 的物件：
// 屬性只讀，事件按 HTML 媒體元素的順序和節奏派發，狀態由 HiFi 播放橋驅動。
// 另一個引擎在自己的播放器裡發聲時（`externalPlayback`），它同樣有一份 shim，由那條路線註冊進來。

export type { ObservedMedia } from '../mediaShim';

/** 和原生元素一樣約 4 Hz；兩次之間的媒體時間差必須遠小於聽歌統計判定 seek 的 2 秒。 */
export const HIFI_TIMEUPDATE_INTERVAL_MS = MEDIA_SHIM_TIMEUPDATE_INTERVAL_MS;

export class HifiMediaShim extends MediaShim {
    constructor(readClock?: () => number) {
        super('hifi:', readClock);
    }
}

/** 全域性只有一個 shim，觀察者拿到的物件身份不隨換歌變化。 */
export const hifiMediaShim = new HifiMediaShim();

// 別的引擎路線上的 shim，由那條路線自己註冊：讀數時它一定已經裝好。
let otherRouteMedia: (() => ObservedMedia | null) | null = null;

/** 註冊 `external` 路線發聲時觀察者該看的那份 shim。 */
export const setExternalRouteMedia = (reader: (() => ObservedMedia | null) | null) => {
    otherRouteMedia = reader;
};

/** 觀察者該看的媒體：走 HiFi 或外部播放器時是它自己的 shim，否則是傳入的 <audio>。 */
export const getObservedMedia = (fallback: HTMLAudioElement | null): ObservedMedia | null => {
    switch (usePlaybackStore.getState().playbackRoute) {
        case 'hifi': return hifiMediaShim;
        case 'external': return otherRouteMedia?.() ?? null;
        default: return fallback;
    }
};
