import type { SongResult } from '../../types';
import type { HifiEngineState, PlaybackRoute } from '../../types/hifi';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { setAudioSrc, setPlaybackRoute, usePlaybackStore } from '../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { resolvePlaybackRoute } from './hifiEligibility';
import { hifiEngine, useHifiEngineStore } from './hifiEngine';
import { hifiMediaShim } from './hifiMediaShim';
import { dropHifiNext, promoteHifiNextIfStarted } from './hifiGapless';
import {
    claimHifiTrack,
    forgetUnclaimedUnless,
    installHifiRouteGuard,
    isHifiRoute,
    noteUnclaimedHifiTrack,
    withoutRouteGuard,
} from './hifiRouteGuard';
import { createSourceKey } from './hifiSourceResponder';
import { applyHifiClock, applyHifiEngineState } from './hifiTrackDriver';
import {
    deferHifiLoad,
    dropDeferredHifiLoad,
    hifiLoadStartSec,
    loadSourceSpec,
    noteWebEngineLeft,
    retireHifiSourceKey,
    runHifiLoad,
    songDurationSec,
    type BeginHifiTrackOutcome,
    type HifiLoadJob,
    type HifiTrackSource,
} from './hifiTrackLoad';
import {
    clearHifiTrack,
    hifiPlaybackClock,
    isCurrentHifiAttempt,
    nextHifiAttempt,
    showHifiTrack,
    useHifiTrackStore,
    type HifiTrack,
} from './hifiTrackStore';
import { navidromeSourceSpec } from './sourceSpec';

// src/services/hifi/hifiPlayback.ts
// HiFi 路線的資料流入口：判定一首歌走不走 mpv、起播（或接管視窗重建前還在放的那首，或停著的恢復先不載入）、裝上推送驅動和路由守衛。
// 曲目 store、載入（含延後載入和 DEVICE_BUSY 重試）、無縫接播（hifiGapless）、驅動、守衛和傳輸控制在相鄰檔案裡，經這裡匯出；React 那一側（自動播放、結束換歌、失敗回落）在 useHifiPlaybackBridge。

export { getHifiPosition, hifiPlaybackClock, useHifiTrackStore } from './hifiTrackStore';
export type { HifiLoadState, HifiNextTrack, HifiTrack, HifiTrackStoreState } from './hifiTrackStore';
export { isHifiRoute, leaveHifiRoute, releaseUnclaimedHifiTrack } from './hifiRouteGuard';
export { clearNextHifiTrack, preloadNextHifiTrack } from './hifiGapless';
export { hifiTransport } from './hifiTransport';
export { isHifiTrackWaitingForDevice, loadDeferredHifiTrack, retryBusyHifiTrack } from './hifiTrackLoad';
export type { BeginHifiTrackOutcome, HifiTrackSource } from './hifiTrackLoad';

export type BeginHifiTrackOptions = {
    song: SongResult;
    source: HifiTrackSource;
    startSec: number;
    /** 只給恢復路徑用：主程序裡還在放同一首時接管它，不重新載入。 */
    adoptRunning?: boolean;
    /**
     * 只給恢復路徑用：沒能接管時先不載入（loadState 'deferred'），停著的恢復不去佔輸出裝置；第一次播放、跳轉或自動播放時
     * 由 loadDeferredHifiTrack 從那時的位置載入。
     */
    deferLoad?: boolean;
    /** 起播時 startPlay() 的 onceShown（恢復時 startRestore()）給的答案，記在曲目上，見 HifiTrack.stillWanted。不給時一直答是。 */
    stillWanted?: () => boolean;
};

/** 一首本地或 Navidrome 歌曲該走哪套引擎，按設定、執行時、熔斷和本次會話的回落記錄判定。 */
export const hifiRouteFor = (kind: 'local' | 'navidrome', songKey: string): PlaybackRoute => {
    const settings = useHifiSettingsStore.getState();
    const engine = useHifiEngineStore.getState();
    return resolvePlaybackRoute(kind, {
        supported: engine.supported,
        enabled: settings.enabled,
        navidromeEnabled: settings.navidrome,
        runtimeAvailable: engine.runtime?.available === true,
        circuitOpen: engine.circuitOpen,
        forcedWeb: hifiEngine.isSongForcedWeb(songKey),
    });
};

let installed = false;
let runtimeKnown: Promise<void> = Promise.resolve();

/**
 * 橋掛載時呼叫，重複呼叫無副作用：訂閱主程序推送、接上時鐘和 shim、裝上路由守衛、取一次執行時狀態，再取一份引擎快照，
 * 記下上一個視窗留下的那一首（沒人接管就由路由守衛停掉）。
 */
export const installHifiPlayback = () => {
    if (installed) return;
    installed = true;
    hifiMediaShim.setClockReader(() => hifiPlaybackClock.read());
    hifiEngine.attach();
    hifiEngine.onState((state) => {
        forgetUnclaimedUnless(state.trackKey);
        // mpv 無縫接上了預載的那一首：先把它換成當前曲目，驅動再按這份狀態給它派發播放。
        promoteHifiNextIfStarted(state);
        applyHifiEngineState(state);
    });
    hifiEngine.onClock(applyHifiClock);
    installHifiRouteGuard();
    runtimeKnown = hifiEngine.refreshRuntime().then(() => undefined);
    void hifiEngine.getSnapshot().then(noteUnclaimedHifiTrack);
};

/** 第一次執行時狀態問到之後 resolve；恢復路徑先等它再判路由，免得啟動時 runtime 還是 null 就判成 web。 */
export const whenHifiRuntimeKnown = () => {
    installHifiPlayback();
    return runtimeKnown;
};

type AdoptableState = HifiEngineState & { trackKey: string };

const canAdopt = (snapshot: HifiEngineState | null, songKey: string, source: HifiTrackSource): snapshot is AdoptableState => (
    snapshot !== null
    && snapshot.processRunning
    && snapshot.trackKey !== null
    && snapshot.songKey === songKey
    && (snapshot.status === 'playing' || snapshot.status === 'paused')
    && snapshot.sourceKind === source.kind
    && (source.kind !== 'local' || snapshot.localSourceKey !== null)
);

/** 接管主程序裡還在放的同一首：把檔案登記回原來的 sourceKey，時鐘和 shim 照快照擺好，不重新載入。 */
const adoptRunningTrack = (
    attempt: number,
    snapshot: AdoptableState,
    { song, source, stillWanted }: { song: SongResult; source: HifiTrackSource; stillWanted: () => boolean },
    songKey: string,
) => {
    const localSourceKey = source.kind === 'local' ? snapshot.localSourceKey : null;
    if (source.kind === 'local' && localSourceKey) hifiEngine.responder.register(localSourceKey, source.file);
    claimHifiTrack(snapshot.trackKey);
    showHifiTrack(
        { trackKey: snapshot.trackKey, songKey, origin: source.kind, song, localSourceKey, stillWanted },
        { positionSec: snapshot.positionSec, paused: snapshot.paused, durationSec: snapshot.durationSec },
        { loadState: 'ready' },
    );
    applyHifiEngineState(snapshot);
    loadSourceSpec(attempt, source);
    // 上一個視窗排在它後面的下一首：那個檔案登記在上一個窗口裡，這個視窗讀不到它。撤掉，這個視窗自己再排。
    if (snapshot.next) void hifiEngine.clearNext();
    console.info('[HiFi] adopted the track mpv is still playing', { trackKey: snapshot.trackKey, status: snapshot.status });
};

type GaplessAdoption = { song: SongResult; source: HifiTrackSource; stillWanted: () => boolean };

/** 無縫接上的那一首（promotedByGapless）就是這次要放的歌：認領它，不重新載入。歌換成這次播放給的物件，曲目記下這次播放的 stillWanted。 */
const adoptGaplessTrack = (track: HifiTrack, { song, source, stillWanted }: GaplessAdoption): BeginHifiTrackOutcome => {
    dropDeferredHifiLoad();
    useHifiTrackStore.setState({ current: { ...track, song, stillWanted, promotedByGapless: false } });
    // Navidrome：這次播放剛把伺服器記的原檔案格式寫到歌上。本地檔案的格式在接上時就開始讀了。
    if (source.kind === 'navidrome') useHifiTrackStore.setState({ sourceSpec: navidromeSourceSpec(source.carrier.navidromeData) });
    console.info('[HiFi] took over the song mpv switched to gaplessly', { trackKey: track.trackKey });
    return 'adopted';
};

/**
 * 在 HiFi 路線上起播一首：Web 源清空、路線切到 hifi、登記本地檔案、後臺讀源格式，然後一律暫停著載入——開始播放歸橋的
 * 自動播放。被更新的起播或離開路線頂替時，await 回來什麼都不寫。
 * mpv 無縫接上的那一首（還等著認領）正是這首歌時直接認領它（'adopted'），不載入；排著的下一首隨新的載入一起丟掉。
 */
export const beginHifiTrack = async ({
    song,
    source,
    startSec,
    adoptRunning = false,
    deferLoad = false,
    stillWanted = () => true,
}: BeginHifiTrackOptions): Promise<BeginHifiTrackOutcome> => {
    const songKey = getPlaybackSongKey(song);
    // 認領在第一個 await 之前同步落定：onPlay* 緊接著寫播放器狀態，橋據此把它擺回“在放”。
    const promoted = useHifiTrackStore.getState().current;
    if (promoted?.promotedByGapless && promoted.songKey === songKey && promoted.origin === source.kind && isHifiRoute()) {
        return adoptGaplessTrack(promoted, { song, source, stillWanted });
    }
    const attempt = nextHifiAttempt();
    dropDeferredHifiLoad();
    dropHifiNext();
    const previousSourceKey = useHifiTrackStore.getState().current?.localSourceKey;
    if (previousSourceKey) retireHifiSourceKey(previousSourceKey);
    const before = usePlaybackStore.getState();
    if (before.playbackRoute === 'web' && before.audioSrc !== null) noteWebEngineLeft();
    withoutRouteGuard(() => {
        setAudioSrc(null);
        setPlaybackRoute('hifi');
    });

    let snapshot: HifiEngineState | null = null;
    if (adoptRunning) {
        clearHifiTrack({ loadState: 'loading' });
        snapshot = await hifiEngine.getSnapshot();
        if (!isCurrentHifiAttempt(attempt)) return 'superseded';
        if (canAdopt(snapshot, songKey, source)) {
            adoptRunningTrack(attempt, snapshot, { song, source, stillWanted }, songKey);
            return 'adopted';
        }
    }

    const trackKey = `${songKey}#${createSourceKey().slice(0, 12)}`;
    const localSourceKey = source.kind === 'local' ? createSourceKey() : null;
    if (source.kind === 'local' && localSourceKey) hifiEngine.responder.register(localSourceKey, source.file);
    // 停在結尾的那一首（放完之後恢復）從頭載入，見 hifiLoadStartSec。
    const safeStartSec = hifiLoadStartSec(startSec, songDurationSec(song.durationMs));
    const job: HifiLoadJob = { attempt, track: { trackKey, songKey, origin: source.kind, song, localSourceKey, stillWanted }, source };
    if (deferLoad) {
        deferHifiLoad(job, safeStartSec, snapshot ?? useHifiEngineStore.getState().engine);
        return 'deferred';
    }
    showHifiTrack(job.track, { positionSec: safeStartSec, paused: true, durationSec: null });
    loadSourceSpec(attempt, source);
    return runHifiLoad(job, safeStartSec);
};
