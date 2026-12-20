import type {
    HifiClockUpdate,
    HifiDevice,
    HifiEngineConfig,
    HifiEngineState,
    HifiErrorEvent,
    HifiInstallResult,
    HifiLoadRequest,
    HifiLoadResult,
    HifiOutputProbe,
    HifiRuntimeStatus,
} from '../../types/hifi';
import { createHifiEngineStore, useHifiEngineStore, type HifiEngineStore } from './hifiEngineStore';
import {
    CANCELLED_LOAD_DETAILS,
    RUNTIME_FAILURE_CODES,
    createListeners,
    isHifiLoadCancelled,
    isLoadResult,
    isOutputProbe,
    isSameEngineConfig,
    isSameOutputProbe,
    outputProbeLogFields,
    type HifiApi,
    type HifiEngine,
} from './hifiEngineRules';
import { createHifiSourceResponder } from './hifiSourceResponder';

// src/services/hifi/hifiEngine.ts
// 渲染端的 HiFi 引擎客戶端：包住 window.electron.hifi，把主程序推來的狀態寫進 useHifiEngineStore，把時鐘、錯誤和狀態
// 分發給訂閱者，替源橋讀本地檔案，按需問 PipeWire 探測。網頁版沒有這套介面，每個方法都回安全的預設值，不拋錯。

export { useHifiEngineStore };
export type { HifiEngineStore, HifiEngineStoreState } from './hifiEngineStore';
export { isHifiLoadCancelled };
export type { HifiApi, HifiEngine } from './hifiEngineRules';

const getWindowHifiApi = (): HifiApi | undefined => (
    typeof window === 'undefined' ? undefined : window.electron?.hifi
);

/** store 預設是新建的一份，測試互不干擾；單例傳入 useHifiEngineStore。 */
export const createHifiEngine = (
    getApi: () => HifiApi | undefined = getWindowHifiApi,
    store: HifiEngineStore = createHifiEngineStore(),
): HifiEngine => {
    const stateListeners = createListeners<HifiEngineState>('state');
    const clockListeners = createListeners<HifiClockUpdate>('clock');
    const errorListeners = createListeners<HifiErrorEvent>('error');
    const forcedWebSongs = new Set<string>();
    let unsubscribers: Array<() => void> | null = null;
    let lastSeq = Number.NEGATIVE_INFINITY;
    // 剛發出 load / preloadNext 時主程序的狀態還沒跟上，而起播那一下的時鐘先到：這兩首的時鐘也放行。
    let requestedTrackKey: string | null = null;
    let requestedNextTrackKey: string | null = null;
    // 最近一次發出（或正在發）的配置：橋在音量變化時也會推，一樣的就不再走 IPC。
    let sentConfig: HifiEngineConfig | null = null;
    // 主程序現在按哪個手動 mpv 路徑檢測；undefined 表示不知道（還沒發過，或上一次傳送失敗）。
    let sentMpvPath: string | null | undefined;
    // PipeWire 探測：發出的次序和最近收下的那次，晚發的先回來時早發的那次丟掉。
    let probeSeq = 0;
    let acceptedProbeSeq = 0;
    // 連著失敗只記第一次；面板開著時每 2 秒探一次，主程序一直失敗就會刷屏。
    let probeFailing = false;
    // 上一次記進日誌的探測摘要：同一首、PipeWire 那邊沒變時不再記。
    let loggedProbe: string | null = null;

    const responder = createHifiSourceResponder({
        respond: async (readId, response) => {
            await getApi()?.respondRead(readId, response);
        },
    });

    store.setState({ supported: Boolean(getApi()) });

    const openCircuit = () => {
        if (store.getState().circuitOpen) return;
        console.warn('[HiFi] circuit open: mpv kept failing, the rest of this session plays on the Web engine');
        store.setState({ circuitOpen: true });
    };

    /** 收下一份引擎狀態；seq 不比上一份新的是亂序或重發，丟掉。 */
    const acceptState = (state: HifiEngineState) => {
        if (state.seq <= lastSeq) return;
        lastSeq = state.seq;
        if (state.circuitOpen) openCircuit();
        store.setState({ engine: state });
        stateListeners.notify(state);
    };

    /**
     * 收下主動拉來的快照。主程序拼快照時 seq 不加一，和已收下的相同是常態，而快照是更新的那份（比如暫停時 seek 過）：
     * 寫進 store，但不再通知訂閱者，同一個 seq 只通知一次（免得 'ended' 之類被處理兩遍）。
     */
    const acceptSnapshot = (snapshot: HifiEngineState) => {
        if (snapshot.seq !== lastSeq) {
            acceptState(snapshot);
            return;
        }
        if (snapshot.circuitOpen) openCircuit();
        store.setState({ engine: snapshot });
    };

    const isClockForKnownTrack = ({ trackKey }: HifiClockUpdate) => {
        if (trackKey === null) return true;
        const engine = store.getState().engine;
        return trackKey === engine?.trackKey
            || trackKey === engine?.next?.trackKey
            || trackKey === requestedTrackKey
            || trackKey === requestedNextTrackKey;
    };

    const handleError = (event: HifiErrorEvent) => {
        console.warn('[HiFi] engine error', event);
        store.setState({ lastError: event });
        if (event.code === 'CIRCUIT_OPEN') openCircuit();
        errorListeners.notify(event);
    };

    /** 調一個主程序方法；沒有介面或呼叫拋錯時回 fallback，不往外拋。 */
    const invoke = async <T>(label: string, fallback: T, call: (api: HifiApi) => Promise<T>): Promise<T> => {
        const api = getApi();
        if (!api) return fallback;
        try {
            return await call(api);
        } catch (error) {
            console.warn(`[HiFi] ${label} failed`, error);
            return fallback;
        }
    };

    const keepRuntime = (runtime: HifiRuntimeStatus | null) => {
        if (runtime) store.setState({ runtime });
        return runtime;
    };

    const refreshRuntime = async () => keepRuntime(await invoke('runtime status', null, api => api.getRuntimeStatus()));

    /**
     * 把設定推給主程序。和上一次發出的一樣就跳過；手動 mpv 路徑變了，等主程序收下後重新取執行時狀態，
     * 否則 runtime.available 還停在舊路徑的檢測結果上，路由會一直按它走。
     */
    const configure = async (config: HifiEngineConfig) => {
        const api = getApi();
        if (!api) return;
        if (sentConfig && isSameEngineConfig(sentConfig, config)) return;
        const previousMpvPath = sentMpvPath;
        const sending = { ...config };
        sentConfig = sending;
        sentMpvPath = config.mpvPath;
        try {
            await api.configure(config);
        } catch (error) {
            console.warn('[HiFi] configure failed', error);
            // 主程序沒收下：忘掉這份，下次同樣的配置還會再發。
            if (sentConfig === sending) {
                sentConfig = null;
                sentMpvPath = undefined;
            }
            return;
        }
        if (config.mpvPath !== previousMpvPath) await refreshRuntime();
    };

    const load = async (request: HifiLoadRequest): Promise<HifiLoadResult> => {
        const api = getApi();
        if (!api) return { ok: false, errorCode: 'UNSUPPORTED_PLATFORM' };
        requestedTrackKey = request.trackKey;
        let result: HifiLoadResult;
        try {
            const answer: unknown = await api.load(request);
            result = isLoadResult(answer) ? answer : { ok: false, errorCode: 'UNKNOWN' };
        } catch (error) {
            console.warn('[HiFi] load failed', error);
            result = { ok: false, errorCode: 'UNKNOWN' };
        }
        // 只記 trackKey 和來源種類：Navidrome 的 url 裡帶著憑據。
        const fields = { trackKey: request.trackKey, sourceKind: request.source.kind };
        if (result.ok) {
            acceptState(result.state);
            console.info('[HiFi] load ready', fields);
            return result;
        }
        if (isHifiLoadCancelled(result)) {
            console.info(`[HiFi] load ${CANCELLED_LOAD_DETAILS[result.detail]}`, fields);
            return result;
        }
        console.warn('[HiFi] load failed', { ...fields, errorCode: result.errorCode, detail: result.detail });
        if (result.errorCode === 'CIRCUIT_OPEN') openCircuit();
        store.setState({
            lastError: { code: result.errorCode, trackKey: request.trackKey, detail: result.detail, fatal: true },
        });
        if (RUNTIME_FAILURE_CODES.has(result.errorCode)) await refreshRuntime();
        return result;
    };

    /** 收下一次探測：不是當前這首的、比已收下的更早發出的丟掉；和 store 裡的一樣就不寫。 */
    const acceptProbe = (seq: number, trackKey: string | null, probe: HifiOutputProbe | null): boolean => {
        if (seq < acceptedProbeSeq) return false;
        if (store.getState().engine?.trackKey !== trackKey) return false;
        acceptedProbeSeq = seq;
        const current = store.getState().outputProbe;
        if (current && current.trackKey === trackKey && isSameOutputProbe(current.probe, probe)) return true;
        store.setState({ outputProbe: { probe, trackKey } });
        const fields = { trackKey, ...(outputProbeLogFields(probe) ?? { probe: null }) };
        const summary = JSON.stringify(fields);
        if (summary !== loggedProbe) {
            loggedProbe = summary;
            console.info('[HiFi] PipeWire reports', fields);
        }
        return true;
    };

    const probeOutput = async (trackKey: string | null): Promise<HifiOutputProbe | null> => {
        const api = getApi();
        // 沒接上探測的 preload（舊版本）沒有這個方法：當作沒有 PipeWire 可看，不報錯。
        if (!api || typeof api.probeOutput !== 'function') return null;
        probeSeq += 1;
        const seq = probeSeq;
        let probe: HifiOutputProbe | null = null;
        try {
            const answer: unknown = await api.probeOutput();
            probe = isOutputProbe(answer) ? answer : null;
            probeFailing = false;
        } catch (error) {
            if (!probeFailing) console.warn('[HiFi] output probe failed', error);
            probeFailing = true;
        }
        return acceptProbe(seq, trackKey, probe) ? probe : null;
    };

    return {
        store,
        responder,
        attach: () => {
            if (unsubscribers) return true;
            const api = getApi();
            store.setState({ supported: Boolean(api) });
            if (!api) return false;
            unsubscribers = [
                api.onState(acceptState),
                api.onClock((update) => {
                    if (isClockForKnownTrack(update)) clockListeners.notify(update);
                }),
                api.onError(handleError),
                api.onInstallProgress((installProgress) => {
                    store.setState({ installProgress });
                }),
                api.onReadRequest((request) => {
                    void responder.handleRead(request);
                }),
            ];
            return true;
        },
        detach: () => {
            unsubscribers?.forEach(unsubscribe => unsubscribe());
            unsubscribers = null;
            lastSeq = Number.NEGATIVE_INFINITY;
        },
        refreshRuntime,
        detect: async () => keepRuntime(await invoke('runtime detect', null, api => api.detectRuntime())),
        install: async () => {
            const result = await invoke<HifiInstallResult | null>('runtime install', null, api => api.installRuntime());
            // 不管裝沒裝成都換上新的執行時狀態：主程序裝完會重新檢測並隨結果帶回；呼叫本身失敗了就另外問一次。
            if (result?.status) keepRuntime(result.status);
            else await refreshRuntime();
            return result;
        },
        cancelInstall: () => invoke('cancel install', undefined, api => api.cancelInstall()),
        pickRuntimePath: async () => (await invoke('pick runtime path', null, api => api.pickRuntimePath())) ?? null,
        configure,
        listDevices: async () => {
            const devices = await invoke<HifiDevice[] | null>('list devices', null, api => api.listDevices());
            if (!Array.isArray(devices)) return [];
            store.setState({ devices });
            return devices;
        },
        load,
        play: () => invoke('play', undefined, api => api.play()),
        pause: () => invoke('pause', undefined, api => api.pause()),
        seek: positionSec => invoke('seek', undefined, api => api.seek(positionSec)),
        stop: () => {
            requestedTrackKey = null;
            requestedNextTrackKey = null;
            return invoke('stop', undefined, api => api.stop());
        },
        setLoopFile: loop => invoke('set loop-file', undefined, api => api.setLoopFile(loop)),
        preloadNext: async (request) => {
            if (getApi()) requestedNextTrackKey = request.trackKey;
            return (await invoke('preload next', false, api => api.preloadNext(request))) === true;
        },
        clearNext: () => {
            requestedNextTrackKey = null;
            return invoke('clear next', undefined, api => api.clearNext());
        },
        getSnapshot: async () => {
            const snapshot = await invoke<HifiEngineState | null>('snapshot', null, api => api.getSnapshot());
            if (!snapshot) return null;
            acceptSnapshot(snapshot);
            return store.getState().engine ?? snapshot;
        },
        probeOutput,
        onState: stateListeners.add,
        onClock: clockListeners.add,
        onError: errorListeners.add,
        isSongForcedWeb: songKey => forcedWebSongs.has(songKey),
        markSongForcedWeb: (songKey) => {
            if (forcedWebSongs.has(songKey)) return;
            forcedWebSongs.add(songKey);
            console.info('[HiFi] song falls back to the Web engine for this session', { songKey });
        },
        clearForcedWeb: () => {
            forcedWebSongs.clear();
        },
    };
};

export const hifiEngine = createHifiEngine(getWindowHifiApi, useHifiEngineStore);
