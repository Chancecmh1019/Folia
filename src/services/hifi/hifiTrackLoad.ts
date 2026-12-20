import type { LocalSong } from '../../types';
import type { HifiEngineState, HifiLoadRequest, HifiLoadResult, HifiSourceRequest } from '../../types/hifi';
import type { NavidromeSong } from '../../types/navidrome';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { hifiEngine, isHifiLoadCancelled, useHifiEngineStore } from './hifiEngine';
import { hifiMediaShim } from './hifiMediaShim';
import { applyHifiEngineState } from './hifiTrackDriver';
import { hifiPlaybackClock, isCurrentHifiAttempt, showHifiTrack, useHifiTrackStore, type HifiTrack } from './hifiTrackStore';
import { navidromeSourceSpec, readLocalSourceSpec } from './sourceSpec';

// src/services/hifi/hifiTrackLoad.ts
// 一首 HiFi 曲目怎麼交給主程序載入：拼載入請求、從哪裡開始（結尾附近從頭）、剛離開 Web 引擎時 DEVICE_BUSY 的重試、
// 停著的恢復先不載入（延後到第一次播放），以及被換下的曲目登記的檔案什麼時候撤。判路由、起播和接管在 hifiPlayback；這裡對外的函式和型別經它匯出。

export type HifiTrackSource =
    | { kind: 'local'; localSong: LocalSong; file: Blob }
    /** streamUrl 是 getStreamUrl(config, id, 'raw')，帶著憑據：只交給主程序，不進日誌。 */
    | { kind: 'navidrome'; carrier: NavidromeSong; streamUrl: string };

/** cancelled：載入被 stop 取消，但沒有更新的起播頂替它。deferred：曲目擺好了，載入等第一次播放。 */
export type BeginHifiTrackOutcome = 'ready' | 'adopted' | 'deferred' | 'failed' | 'superseded' | 'cancelled';

/** 一次要發給主程序的載入：哪一次起播的、哪一首、源在哪。延後的載入也是存成這個樣子。 */
export type HifiLoadJob = { attempt: number; track: HifiTrack; source: HifiTrackSource };

// 單曲迴圈在私人 FM 裡也生效，和普通 <audio> 播放一致（#1225）。
const isLoopOne = () => useAudioSettingsStore.getState().loopMode === 'one';

// 離結尾不到這麼多秒的起點從頭放：mpv 暫停著載入在結尾、再開播時會停在結尾，既不出聲也不報放完。
const START_NEAR_END_SEC = 0.5;

/** 歌曲自己記的時長（秒），沒有時為 null。 */
export const songDurationSec = (durationMs: number | null | undefined): number | null => (
    typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0 ? durationMs / 1000 : null
);

/**
 * 載入的起點：不是正數時從頭；離已知時長的結尾不到 0.5 秒時也從頭（放完之後恢復的、交給重建的視窗的那一首，起點就是時長），
 * 和 <audio> 放完之後再按播放一樣。
 */
export const hifiLoadStartSec = (startSec: number, durationSec: number | null): number => {
    if (!Number.isFinite(startSec) || startSec <= 0) return 0;
    if (durationSec !== null && Number.isFinite(durationSec) && startSec >= durationSec - START_NEAR_END_SEC) return 0;
    return startSec;
};

// 被換下的曲目登記的檔案：等下一次載入落定再撤，主程序換源那一下可能還在讀舊的。
const retiredSourceKeys = new Set<string>();

/** 記下被換下的那一首登記的檔案，等下一次載入落定（或延後）時再撤。 */
export const retireHifiSourceKey = (sourceKey: string) => {
    retiredSourceKeys.add(sourceKey);
};

const unregisterRetiredSources = () => {
    const keep = useHifiTrackStore.getState().current?.localSourceKey ?? null;
    retiredSourceKeys.forEach((sourceKey) => {
        if (sourceKey !== keep) hifiEngine.responder.unregister(sourceKey);
    });
    retiredSourceKeys.clear();
};

/** 後臺讀源格式，讀完時這一次起播還算數才寫進 store。 */
export const loadSourceSpec = (attempt: number, source: HifiTrackSource) => {
    if (source.kind === 'navidrome') {
        useHifiTrackStore.setState({ sourceSpec: navidromeSourceSpec(source.carrier.navidromeData) });
        return;
    }
    void readLocalSourceSpec(source.file, source.localSong.fileName).then((sourceSpec) => {
        if (isCurrentHifiAttempt(attempt)) useHifiTrackStore.setState({ sourceSpec });
    });
};

/** 交給主程序的源：本地檔案只交 sourceKey 和檔案資訊（位元組由主程序向渲染端拉），Navidrome 交帶憑據的地址。 */
export const toSourceRequest = (source: HifiTrackSource, localSourceKey: string | null): HifiSourceRequest => {
    if (source.kind === 'local') {
        return {
            kind: 'local',
            sourceKey: localSourceKey ?? '',
            size: source.file.size,
            mimeType: source.file.type || source.localSong.mimeType || '',
            fileName: source.localSong.fileName,
        };
    }
    const { id, suffix } = source.carrier.navidromeData;
    return { kind: 'navidrome', url: source.streamUrl, fileName: suffix ? `${id}.${suffix}` : id };
};

// 延後著的那一次載入（見 BeginHifiTrackOptions.deferLoad）；新的起播或真正載入時清掉。
let deferredJob: HifiLoadJob | null = null;

/** 新的起播開始了：之前延後著的那次載入作廢。 */
export const dropDeferredHifiLoad = () => {
    deferredJob = null;
};

// 剛從 Web 引擎換過來的那幾秒，輸出裝置可能還沒被放開（AudioContext 掛起後，系統要過一會兒才關掉那條輸出流）：
// 這段時間裡載入報 DEVICE_BUSY 是暫時的，隔一會兒再試幾次，再算失敗。
const WEB_HANDOVER_WINDOW_MS = 6000;
const BUSY_RETRY_COUNT = 3;
const BUSY_RETRY_DELAY_MS = 1500;
// 上一次從有 Web 源的 Web 路線換到 HiFi 的時刻。
let webEngineLeftAt = Number.NEGATIVE_INFINITY;

/** 起播從一條有 Web 源的 Web 路線換過來：從這一刻起算 DEVICE_BUSY 的重試視窗。 */
export const noteWebEngineLeft = () => {
    webEngineLeftAt = Date.now();
};

const isDeviceBusy = (result: HifiLoadResult) => !result.ok && result.errorCode === 'DEVICE_BUSY';

const waitMs = (ms: number) => new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
});

/**
 * 把一次載入發給主程序，一律暫停著載入；剛離開 Web 引擎時的 DEVICE_BUSY 隔 1.5 秒再試，最多三次。結果按這次起播還算不算數
 * 寫進 store：被頂替的什麼都不寫。
 */
export const runHifiLoad = async (job: HifiLoadJob, startSec: number): Promise<BeginHifiTrackOutcome> => {
    const { attempt, track, source } = job;
    const request = (): HifiLoadRequest => ({
        trackKey: track.trackKey,
        songKey: track.songKey,
        source: toSourceRequest(source, track.localSourceKey),
        startSec,
        paused: true,
        loopFile: isLoopOne(),
    });
    let result = await hifiEngine.load(request());
    let retriesLeft = Date.now() - webEngineLeftAt <= WEB_HANDOVER_WINDOW_MS ? BUSY_RETRY_COUNT : 0;
    while (retriesLeft > 0 && isDeviceBusy(result) && isCurrentHifiAttempt(attempt)) {
        retriesLeft -= 1;
        await waitMs(BUSY_RETRY_DELAY_MS);
        if (!isCurrentHifiAttempt(attempt)) break;
        console.info('[HiFi] output device still busy right after the Web engine, loading again', {
            trackKey: track.trackKey,
            retry: BUSY_RETRY_COUNT - retriesLeft,
        });
        result = await hifiEngine.load(request());
    }
    if (!isCurrentHifiAttempt(attempt)) return 'superseded';
    unregisterRetiredSources();
    if (result.ok) {
        useHifiTrackStore.setState({ loadState: 'ready', loadError: null });
        // 載入結果裡的狀態和已推來的 seq 相同時不會再通知訂閱者：這裡補一次。
        const engine = useHifiEngineStore.getState().engine;
        if (engine) applyHifiEngineState(engine);
        return 'ready';
    }
    if (isHifiLoadCancelled(result)) {
        useHifiTrackStore.setState({ loadState: 'idle' });
        return 'cancelled';
    }
    // 裝置忙到最後：記下這次載入，裝置放開後按播放可以原樣再載一次（retryBusyHifiTrack）。
    busyJob = isDeviceBusy(result) ? job : null;
    useHifiTrackStore.setState({ loadState: 'failed', loadError: result.errorCode });
    return 'failed';
};

// 最後一次載入報 DEVICE_BUSY 的那一首：別的程式獨佔著裝置，等它放開再載入。
let busyJob: HifiLoadJob | null = null;

/** 當前曲目是不是停在“裝置被別的程式佔著”上，等按播放再載入。換了歌、重新起播過就不算。 */
export const isHifiTrackWaitingForDevice = (trackKey: string | null | undefined): boolean => {
    const { current, loadState, loadError } = useHifiTrackStore.getState();
    return Boolean(busyJob && trackKey && current?.trackKey === trackKey && busyJob.track.trackKey === trackKey
        && loadState === 'failed' && loadError === 'DEVICE_BUSY' && isCurrentHifiAttempt(busyJob.attempt));
};

/**
 * 裝置放開後再載一次停在 DEVICE_BUSY 上的當前曲目：從時鐘現在的位置（失敗時的位置，或之後跳到的位置）暫停著載入，
 * 開不開播歸橋的自動播放。當前曲目沒在等裝置時什麼都不做，返回 null。
 */
export const retryBusyHifiTrack = async (): Promise<BeginHifiTrackOutcome | null> => {
    const job = busyJob;
    if (!job || !isHifiTrackWaitingForDevice(job.track.trackKey)) return null;
    busyJob = null;
    useHifiTrackStore.setState({ loadState: 'loading', loadError: null });
    const startSec = hifiLoadStartSec(hifiPlaybackClock.read(), hifiPlaybackClock.state().durationSec);
    console.info('[HiFi] loading again after the output device was busy', { trackKey: job.track.trackKey, startSec });
    return runHifiLoad(job, startSec);
};

/**
 * 擺好一首延後載入的曲目：時鐘停在恢復的位置，時長先取歌曲自己的，store 標成 'deferred'。主程序裡還佔著裝置的別的曲目
 * （上一個視窗留下、沒接管成的，或停在結尾的）一併停掉：這首停著的恢復不該讓裝置繼續被佔著。
 */
export const deferHifiLoad = (job: HifiLoadJob, startSec: number, held: HifiEngineState | null) => {
    const durationSec = songDurationSec(job.track.song.durationMs);
    showHifiTrack(job.track, { positionSec: startSec, paused: true, durationSec }, { loadState: 'deferred' });
    if (durationSec !== null) hifiMediaShim.setDuration(durationSec);
    loadSourceSpec(job.attempt, job.source);
    unregisterRetiredSources();
    deferredJob = job;
    // 'starting'、'loading' 也算：被這次恢復頂替的上一次載入還在主程序裡跑，落定了一樣會佔著裝置。
    if (held && held.status !== 'idle' && held.status !== 'stopped') void hifiEngine.stop();
    console.info('[HiFi] restored paused, loading on the first play', { trackKey: job.track.trackKey, startSec });
};

/**
 * 發出延後著的那次載入：從時鐘現在的位置（恢復的位置，或之後跳到的位置）暫停著載入；開不開播歸橋的自動播放。
 * 當前曲目不是延後著的（已經在載入、換了歌、離開了路線）時什麼都不做，返回 null。
 */
export const loadDeferredHifiTrack = async (): Promise<BeginHifiTrackOutcome | null> => {
    const job = deferredJob;
    const { current, loadState } = useHifiTrackStore.getState();
    if (!job || loadState !== 'deferred' || current?.trackKey !== job.track.trackKey || !isCurrentHifiAttempt(job.attempt)) return null;
    deferredJob = null;
    useHifiTrackStore.setState({ loadState: 'loading' });
    // 跳到結尾附近再按播放，也從頭載入（見 hifiLoadStartSec）。
    const startSec = hifiLoadStartSec(hifiPlaybackClock.read(), hifiPlaybackClock.state().durationSec);
    console.info('[HiFi] loading the restored track', { trackKey: job.track.trackKey, startSec });
    return runHifiLoad(job, startSec);
};
