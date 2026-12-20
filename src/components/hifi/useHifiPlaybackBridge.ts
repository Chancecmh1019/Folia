import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { PlayerState } from '../../types';
import type { StageLoopMode } from '../../types';
import type { NextTrackOptions } from '../../types/appPlayback';
import type { HifiErrorCode, HifiPlaybackStatus } from '../../types/hifi';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { selectHifiEngineConfig, useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { setDuration, setPlayerState, usePlaybackStore } from '../../stores/usePlaybackStore';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { hifiEngine, useHifiEngineStore } from '../../services/hifi/hifiEngine';
import {
    hifiPlaybackClock,
    hifiTransport,
    installHifiPlayback,
    isHifiRoute,
    isHifiTrackWaitingForDevice,
    loadDeferredHifiTrack,
    useHifiTrackStore,
    type HifiTrack,
} from '../../services/hifi/hifiPlayback';
import {
    armQueueEndReplay,
    bindHifiPlayIntent,
    clearQueueEndReplay,
    holdHifiTrackForDevice,
    isHifiTrackStarted,
    markHifiTrackStarted,
    moveHifiTrackToWeb,
    spendHifiPlayIntent,
    type HifiPlaySong,
} from './hifiRouteTransport';
import { useHifiGaplessPreload } from './useHifiGaplessPreload';

// src/components/hifi/useHifiPlaybackBridge.ts
// HiFi 路線在 React 這一側的接線：裝上推送驅動、把設定和迴圈推給主程序、載入就緒後自動播放、引擎狀態寫回播放 store、
// 放完換下一首（隊尾放開裝置）、失敗或關掉 HiFi 時讓這首在 Web 引擎上接著放。
// 傳輸控制和跳轉用的兩個函式（resumeHifiPlayback、seekHifiRoute），連同播放意圖和隊尾重放，在 hifiRouteTransport，呼叫方直接從那裡匯入。
// 無縫接播（預載下一首、mpv 接上後換過去）在 useHifiGaplessPreload，由這裡掛上。

type UseHifiPlaybackBridgeParams = {
    handleNextTrack: (options?: NextTrackOptions) => Promise<void> | void;
    playSong: HifiPlaySong;
    /** 起播時記下的“載入好就播”；自動播放用掉它，和 Web 引擎的自動播放是同一個 ref。 */
    shouldAutoPlayRef: MutableRefObject<boolean>;
    isLyricsLoading: boolean;
    effectiveLoopMode: StageLoopMode;
    isFmMode: boolean;
};

// 熔斷的提示整個會話只彈一次：之後的歌都走 Web 引擎，不會再有 HiFi 的失敗。
let circuitToastShown = false;

const showCircuitOpenToast = (t: TFunction) => {
    if (circuitToastShown) return;
    circuitToastShown = true;
    setStatusMessage({ type: 'error', text: t('hifi.errors.CIRCUIT_OPEN') });
};

const isValidDuration = (durationSec: number | null): durationSec is number => (
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
);

/** 裝置忙時停住等重試的系統：別的程式在那裡能獨佔裝置，Web 引擎在同一臺裝置上也出不了聲。不知道平臺時照舊回落。 */
const holdsForBusyDevice = () => {
    const platform = typeof window !== 'undefined' ? window.electron?.platform ?? null : null;
    return platform === 'win32' || platform === 'darwin';
};

// 掛在 App 裡一次。每幀的值不經這裡：時鐘由 hifiPlayback 驅動，視覺化橋逐幀讀它。
export function useHifiPlaybackBridge({
    handleNextTrack,
    playSong,
    shouldAutoPlayRef,
    isLyricsLoading,
    effectiveLoopMode,
    isFmMode,
}: UseHifiPlaybackBridgeParams) {
    // Read here rather than passed in: store fields or i18n.
    const { t } = useTranslation();
    const playbackRoute = usePlaybackStore(state => state.playbackRoute);
    const trackKey = useHifiTrackStore(state => state.current?.trackKey ?? null);
    const loadState = useHifiTrackStore(state => state.loadState);
    const promotedByGapless = useHifiTrackStore(state => state.current?.promotedByGapless === true);
    const volume = useAudioSettingsStore(state => state.volume);
    const isMuted = useAudioSettingsStore(state => state.isMuted);
    const mpvPath = useHifiSettingsStore(state => state.mpvPath);
    const audioDevice = useHifiSettingsStore(state => state.audioDevice);
    const exclusive = useHifiSettingsStore(state => state.exclusive);
    const dsdMode = useHifiSettingsStore(state => state.dsdMode);
    const softwareVolume = useHifiSettingsStore(state => state.softwareVolume);
    const loopFile = effectiveLoopMode === 'one';

    // 推送回調裡用的最新版本；渲染期不寫 ref，放進 effect。
    const latestRef = useRef({ handleNextTrack, playSong, t, loopFile });
    useEffect(() => {
        latestRef.current = { handleNextTrack, playSong, t, loopFile };
    });

    // 排在自動播放之前：同一次提交裡它先拿到意圖的 ref。
    useEffect(() => bindHifiPlayIntent(shouldAutoPlayRef), [shouldAutoPlayRef]);

    useEffect(() => {
        installHifiPlayback();
    }, []);

    useHifiGaplessPreload({ handleNextTrack, playSong, loopMode: effectiveLoopMode, isFmMode });

    // 應用音量原樣交給選擇器（它換成 mpv 的音量曲線），靜音單獨下發。和上一次一樣的配置 hifiEngine.configure 自己會跳過，
    // 音量拖動時不會每一下都走 IPC。
    useEffect(() => {
        const settings = { mpvPath, audioDevice, exclusive, dsdMode, softwareVolume };
        void hifiEngine.configure(selectHifiEngineConfig(settings, volume, isMuted));
    }, [audioDevice, dsdMode, exclusive, isMuted, mpvPath, softwareVolume, volume]);

    // 換到 HiFi 的那一首隨載入帶上了 loop-file；這裡只管在 HiFi 上改了迴圈（含進出私人 FM），以及接管時對齊一次。
    useEffect(() => {
        if (playbackRoute !== 'hifi') return;
        void hifiEngine.setLoopFile(loopFile);
    }, [loopFile, playbackRoute]);

    // 載入落定時再對一次：mpv 還在拉起時發的 setLoopFile 主程序只記下，隨後被載入請求裡的 loop-file 蓋掉。
    useEffect(() => {
        if (playbackRoute !== 'hifi' || loadState !== 'ready' || !trackKey) return;
        const engine = useHifiEngineStore.getState().engine;
        const wanted = latestRef.current.loopFile;
        if (engine?.trackKey === trackKey && engine.loopFile !== wanted) void hifiEngine.setLoopFile(wanted);
    }, [loadState, playbackRoute, trackKey]);

    // 自動播放：和 usePlaybackAudioBridge 對 <audio> 的規則一樣，歌詞還在載入時先不用掉意圖。沒有意圖就是恢復成暫停的樣子。
    // 恢復時延後載入的那一首：有意圖就現在載入（載入好了再走這裡開播），沒有就擺成停著的樣子，等第一次播放或跳轉。
    useEffect(() => {
        if (playbackRoute !== 'hifi' || !trackKey) return;
        // mpv 無縫接上的那一首已經在放：意圖歸之後認領它的那次 playSong（見 useHifiGaplessPreload），這裡只記成開播過。
        if (promotedByGapless) {
            markHifiTrackStarted(trackKey);
            return;
        }
        if (loadState === 'deferred') {
            if (shouldAutoPlayRef.current) {
                void loadDeferredHifiTrack();
                return;
            }
            if (isHifiTrackStarted(trackKey)) return;
            markHifiTrackStarted(trackKey);
            const durationSec = hifiPlaybackClock.state().durationSec;
            if (isValidDuration(durationSec) && usePlaybackStore.getState().duration !== durationSec) setDuration(durationSec);
            setPlayerState(PlayerState.PAUSED);
            return;
        }
        if (loadState !== 'ready' || isHifiTrackStarted(trackKey)) return;
        if (shouldAutoPlayRef.current) {
            if (isLyricsLoading) return;
            spendHifiPlayIntent(trackKey);
            void hifiTransport.resume();
            setPlayerState(PlayerState.PLAYING);
            return;
        }
        markHifiTrackStarted(trackKey);
        // 接管視窗重建前還在放的那首時，它可能本來就在放。
        setPlayerState(hifiTransport.isPaused() ? PlayerState.PAUSED : PlayerState.PLAYING);
    }, [isLyricsLoading, loadState, playbackRoute, promotedByGapless, shouldAutoPlayRef, trackKey]);

    // 引擎狀態 → 播放 store、放完、失敗。只在當前曲目的狀態翻轉時動作，同一狀態的重複推送（音訊引數變了之類）不動。
    useEffect(() => {
        let lastSeen: { trackKey: string; status: HifiPlaybackStatus } | null = null;
        // 已經交給 Web 引擎的那一首（失敗回落，或關掉了 HiFi）：只交一次，只提示一次。
        let handedOverTrackKey: string | null = null;
        // 已經換過下一首的那一首：同一次放完只換一次。它又放起來或停在中途（下一首沒起播，聽的人按了播放、跳了一下）就放開，
        // 再放完時照樣換。
        let endedTrackKey: string | null = null;

        // 挪到 Web 引擎時用的是那一刻最新的 playSong。
        const moveToWeb = (track: HifiTrack, label: string) => moveHifiTrackToWeb(latestRef.current.playSong, track, label);

        /**
         * 回落：提示一次、記下這首本次會話走 Web，再讓它在 Web 引擎上接著放。那之後又開始了一次播放（點了別的歌、換了下一首）
         * 就不重放：重放會把那次更新的播放頂掉。
         */
        const fail = (track: HifiTrack, code: HifiErrorCode) => {
            if (handedOverTrackKey === track.trackKey) return;
            // 別的程式獨佔著裝置（Windows、macOS）：停在這裡等它放開，不交給 Web 引擎，見 holdHifiTrackForDevice。
            // 每次重試再忙都會到這裡，所以不記 handedOverTrackKey。Linux 上忙多半是 PipeWire 佔著音效卡，Web 引擎經 PipeWire 照樣出聲，照舊回落。
            if (code === 'DEVICE_BUSY' && holdsForBusyDevice() && isHifiTrackWaitingForDevice(track.trackKey)) {
                setStatusMessage({ type: 'error', text: latestRef.current.t('hifi.notice.deviceBusyHeld') });
                console.warn('[HiFi] the output device is held by another app, the song waits for a retry', { trackKey: track.trackKey });
                holdHifiTrackForDevice(track.trackKey);
                return;
            }
            handedOverTrackKey = track.trackKey;
            const { t: translate } = latestRef.current;
            if (code === 'CIRCUIT_OPEN' || useHifiEngineStore.getState().circuitOpen) showCircuitOpenToast(translate);
            else setStatusMessage({ type: 'error', text: translate(`hifi.errors.${code}`) });
            hifiEngine.markSongForcedWeb(track.songKey);
            if (track.stillWanted?.() === false) {
                console.warn('[HiFi] playback failed after a newer play started, the song is not replayed', { trackKey: track.trackKey, code });
                return;
            }
            console.warn('[HiFi] playback failed, the song plays on the Web engine', { trackKey: track.trackKey, code });
            moveToWeb(track, 'replay on the Web engine');
        };

        /** 放完：和 <audio> 的 onEnded 一樣換下一首；隊尾沒有下一首時停掉 mpv，獨佔的裝置當場放開。 */
        const end = async (track: HifiTrack) => {
            if (endedTrackKey === track.trackKey) return;
            endedTrackKey = track.trackKey;
            await latestRef.current.handleNextTrack({ allowStopOnMissing: true, playedToEnd: true, shouldNavigateToPlayer: false });
            // 有下一首時 handleNextTrack 不等它載入就返回，那時曲目還是這一首；隊尾的 stopAtQueueEnd 才把狀態寫成 IDLE。
            if (!isHifiRoute() || useHifiTrackStore.getState().current?.trackKey !== track.trackKey) return;
            if (usePlaybackStore.getState().playerState !== PlayerState.IDLE) return;
            armQueueEndReplay(track, () => latestRef.current.playSong);
            console.info('[HiFi] queue ended, mpv stopped to release the output device', { trackKey: track.trackKey });
            void hifiEngine.stop();
        };

        const sync = () => {
            const track = useHifiTrackStore.getState().current;
            const engine = useHifiEngineStore.getState().engine;
            if (!isHifiRoute() || !track || !engine || engine.trackKey !== track.trackKey) return;
            const playback = usePlaybackStore.getState();
            if (isValidDuration(engine.durationSec) && playback.duration !== engine.durationSec) {
                setDuration(engine.durationSec);
            }
            if (lastSeen?.trackKey === track.trackKey && lastSeen.status === engine.status) return;
            lastSeen = { trackKey: track.trackKey, status: engine.status };
            if (endedTrackKey === track.trackKey && (engine.status === 'playing' || engine.status === 'paused')) endedTrackKey = null;
            if (engine.status === 'error') {
                // 還在載入時的 'error' 歸載入的結果管（剛離開 Web 引擎時的 DEVICE_BUSY 還在重試）；落定是失敗時走 loadState。
                if (useHifiTrackStore.getState().loadState !== 'loading') fail(track, engine.errorCode ?? 'UNKNOWN');
            } else if (engine.status === 'ended') {
                end(track).catch(error => console.warn('[HiFi] moving on after the end failed', error));
            } else if (engine.status === 'playing') {
                // 無縫接上的那一首：播放意圖（如果有）是正在落地的那次播放的，留給認領它的時候。
                if (track.promotedByGapless) markHifiTrackStarted(track.trackKey);
                else spendHifiPlayIntent(track.trackKey);
                if (playback.playerState !== PlayerState.PLAYING || playback.isLoadingToPlay) setPlayerState(PlayerState.PLAYING);
            } else if (engine.status === 'paused' && isHifiTrackStarted(track.trackKey)) {
                if (playback.playerState === PlayerState.PLAYING) setPlayerState(PlayerState.PAUSED);
            }
        };

        const unsubscribeEngine = useHifiEngineStore.subscribe((state, previous) => {
            if (state.circuitOpen && !previous.circuitOpen) showCircuitOpenToast(latestRef.current.t);
            if (state.engine !== previous.engine) sync();
        });
        const unsubscribeTrack = useHifiTrackStore.subscribe((state, previous) => {
            if (state.current !== previous.current) sync();
            if (state.loadState === 'failed' && previous.loadState !== 'failed' && state.current && isHifiRoute()) {
                fail(state.current, state.loadError ?? 'LOAD_FAILED');
            }
        });
        // 載入失敗只走上面的 loadState；這裡是開播之後的致命錯誤（mpv 崩了、裝置沒了），沒帶 trackKey 的算當前這首。
        const unsubscribeError = hifiEngine.onError((event) => {
            const track = useHifiTrackStore.getState().current;
            if (!event.fatal || !track || !isHifiRoute()) return;
            if (event.trackKey !== null && event.trackKey !== track.trackKey) return;
            fail(track, event.code);
        });
        // 關掉 HiFi（或 Navidrome 不再走 HiFi）當場生效：這一首挪到 Web 引擎上接著放，路由守衛隨之停掉 mpv、放開裝置。
        // 不記 forcedWeb：再開啟 HiFi，這首歌下次照樣走 mpv。
        const unsubscribeSettings = useHifiSettingsStore.subscribe((state, previous) => {
            const track = useHifiTrackStore.getState().current;
            if (!track || !isHifiRoute() || handedOverTrackKey === track.trackKey) return;
            const switchedOff = (previous.enabled && !state.enabled)
                || (track.origin === 'navidrome' && previous.navidrome && !state.navidrome);
            if (!switchedOff || track.stillWanted?.() === false) return;
            handedOverTrackKey = track.trackKey;
            console.info('[HiFi] HiFi was switched off, the song moves to the Web engine', { trackKey: track.trackKey });
            moveToWeb(track, 'move to the Web engine');
        });
        return () => {
            unsubscribeEngine();
            unsubscribeTrack();
            unsubscribeError();
            unsubscribeSettings();
            clearQueueEndReplay();
        };
    }, []);
}
