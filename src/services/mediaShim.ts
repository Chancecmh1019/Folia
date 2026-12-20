// src/services/mediaShim.ts
// A read-only stand-in for an <audio> element for an engine outside the app's decks (mpv, or a
// companion player): Media Session, listening reports, scrobbling and the recent-plays recorder
// read the same members and events they read from a real element. The values come from the
// engine's clock; `currentTime` is read-only on purpose, so a caller that should have steered the
// engine fails loudly instead of writing a local value.

/** What observers read from a media element. */
export type ObservedMedia = Pick<
    HTMLMediaElement,
    'currentTime' | 'duration' | 'paused' | 'ended' | 'playbackRate' | 'readyState' | 'currentSrc' | 'src' | 'addEventListener' | 'removeEventListener'
>;

/** As often as a native element, about 4 Hz; two ticks must be far under the 2 s a listening report takes for a seek. */
export const MEDIA_SHIM_TIMEUPDATE_INTERVAL_MS = 250;

export class MediaShim extends EventTarget {
    private readClock: () => number;
    private readonly sourcePrefix: string;
    private trackKey: string | null = null;
    private durationSec = Number.NaN;
    private pausedFlag = true;
    private endedFlag = false;
    private metadataLoaded = false;
    /** The engine stops reporting a position after the end; the last position is kept here. */
    private endedAtSec: number | null = null;
    private timeupdateTimer: ReturnType<typeof setInterval> | null = null;

    constructor(sourcePrefix: string, readClock: () => number = () => 0) {
        super();
        this.sourcePrefix = sourcePrefix;
        this.readClock = readClock;
    }

    // 只有 getter：漏改的 `media.currentTime = x` 在嚴格模式下直接拋 TypeError，不會悄悄只改掉本地值。
    get currentTime(): number {
        if (this.trackKey === null) return 0;
        if (this.endedAtSec !== null) return this.endedAtSec;
        const timeSec = this.readClock();
        if (!Number.isFinite(timeSec) || timeSec <= 0) return 0;
        return Number.isFinite(this.durationSec) ? Math.min(timeSec, this.durationSec) : timeSec;
    }

    get duration(): number {
        return this.durationSec;
    }

    get paused(): boolean {
        return this.pausedFlag;
    }

    get ended(): boolean {
        return this.endedFlag;
    }

    get playbackRate(): number {
        return 1;
    }

    get readyState(): number {
        return this.metadataLoaded ? 1 : 0;
    }

    get currentSrc(): string {
        return this.trackKey === null ? '' : `${this.sourcePrefix}${this.trackKey}`;
    }

    get src(): string {
        return this.currentSrc;
    }

    /** 引擎的播放橋把它的時鐘接進來。 */
    setClockReader(readClock: () => number) {
        this.readClock = readClock;
    }

    /** 換到一首新歌：和原生換源一樣，先回到未就緒、暫停、時長未知。 */
    beginTrack(trackKey: string) {
        this.stopTimeupdates();
        this.trackKey = trackKey;
        this.durationSec = Number.NaN;
        this.metadataLoaded = false;
        this.pausedFlag = true;
        this.endedFlag = false;
        this.endedAtSec = null;
    }

    /** 時長第一次可用時派發 durationchange 和 loadedmetadata；之後只有值變了才再派發 durationchange。 */
    setDuration(durationSec: number) {
        if (this.trackKey === null || !Number.isFinite(durationSec) || durationSec <= 0) return;
        if (this.metadataLoaded && durationSec === this.durationSec) return;
        this.durationSec = durationSec;
        this.fire('durationchange');
        if (!this.metadataLoaded) {
            this.metadataLoaded = true;
            this.fire('loadedmetadata');
        }
    }

    /** 按 HTML 的播放步驟：paused 置假，派發 play 和 playing，開始約 4 Hz 的 timeupdate；重新開始時清掉結束位置。 */
    markPlaying() {
        if (this.trackKey === null) return;
        const wasPaused = this.pausedFlag;
        this.pausedFlag = false;
        this.endedFlag = false;
        this.endedAtSec = null;
        if (wasPaused) this.fire('play');
        this.fire('playing');
        this.startTimeupdates();
    }

    /**
     * 播放器那一側換到了一首引擎早已在放的歌（無縫接上的那首被 playSong 認領）：像新源開播那樣再派發一次 play 和 playing。
     * 換歌時才開始的觀察者會話（Navidrome 的 now-playing）由此知道新歌在放；引擎接上時那一次派發，播放器還停在上一首。停著時不派發。
     */
    announceStart() {
        if (this.trackKey === null || this.pausedFlag) return;
        this.fire('play');
        this.fire('playing');
    }

    /** 按 HTML 的暫停步驟：paused 置真，補一次 timeupdate，再派發 pause。 */
    markPaused() {
        if (this.pausedFlag) return;
        this.stopTimeupdates();
        this.pausedFlag = true;
        this.fire('timeupdate');
        this.fire('pause');
    }

    /**
     * 跳轉落定：timeupdate、seeked；還在放時再補一次 playing，和 <audio> 跳完的 seeking → waiting → seeked → canplay → playing
     * 一樣。Media Session 在 playing 上重報位置，少了它系統的媒體面板會一直從跳轉前的位置往前外推。
     */
    markSeeked() {
        if (this.trackKey === null) return;
        this.endedFlag = false;
        this.endedAtSec = null;
        this.fire('timeupdate');
        this.fire('seeked');
        if (!this.pausedFlag) this.fire('playing');
    }

    /** 按 HTML 的結束順序：最後一次 timeupdate，然後 paused / ended 置真，再派發 pause 和 ended。 */
    markEnded() {
        if (this.trackKey === null || this.endedFlag) return;
        this.stopTimeupdates();
        this.endedAtSec = Number.isFinite(this.durationSec) ? this.durationSec : this.currentTime;
        this.fire('timeupdate');
        const wasPaused = this.pausedFlag;
        this.pausedFlag = true;
        this.endedFlag = true;
        if (!wasPaused) this.fire('pause');
        this.fire('ended');
    }

    /** 離開引擎的路線或停掉播放：回到沒有源的樣子，不派發事件。 */
    reset() {
        this.stopTimeupdates();
        this.trackKey = null;
        this.durationSec = Number.NaN;
        this.metadataLoaded = false;
        this.pausedFlag = true;
        this.endedFlag = false;
        this.endedAtSec = null;
    }

    private fire(type: string) {
        this.dispatchEvent(new Event(type));
    }

    private startTimeupdates() {
        if (this.timeupdateTimer !== null) return;
        this.timeupdateTimer = setInterval(() => this.fire('timeupdate'), MEDIA_SHIM_TIMEUPDATE_INTERVAL_MS);
    }

    private stopTimeupdates() {
        if (this.timeupdateTimer === null) return;
        clearInterval(this.timeupdateTimer);
        this.timeupdateTimer = null;
    }
}
