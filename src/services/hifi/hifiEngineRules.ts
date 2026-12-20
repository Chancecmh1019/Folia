import type {
    HifiClockUpdate,
    HifiDevice,
    HifiEngineConfig,
    HifiEngineState,
    HifiErrorCode,
    HifiErrorEvent,
    HifiInstallResult,
    HifiLoadRequest,
    HifiLoadResult,
    HifiOutputProbe,
    HifiRuntimeStatus,
} from '../../types/hifi';
import type { HifiEngineStore } from './hifiEngineStore';
import type { HifiSourceResponder } from './hifiSourceResponder';

// src/services/hifi/hifiEngineRules.ts
// HiFi 引擎客戶端（hifiEngine.ts）的對外形狀和它用的純規則：主程序的載入結果怎麼分（成功、取消、失敗）、哪些失敗說明
// mpv 本身不能用、兩份配置對主程序算不算一樣、PipeWire 探測結果收不收，以及向訂閱者逐個分發。不碰 window，不存狀態。

export type HifiApi = NonNullable<NonNullable<Window['electron']>['hifi']>;

export type HifiEngine = {
    /** 這個客戶端寫的 store；單例寫的就是 useHifiEngineStore。 */
    store: HifiEngineStore;
    /** 本地歌曲的 sourceKey → File；起播前在這裡登記。 */
    responder: HifiSourceResponder;
    /** 訂閱主程序的推送；重複呼叫不重複訂閱。沒有介面時返回 false。 */
    attach: () => boolean;
    /** 退訂主程序的推送並忘掉已見過的 seq，測試用。 */
    detach: () => void;
    refreshRuntime: () => Promise<HifiRuntimeStatus | null>;
    detect: () => Promise<HifiRuntimeStatus | null>;
    install: () => Promise<HifiInstallResult | null>;
    cancelInstall: () => Promise<void>;
    pickRuntimePath: () => Promise<string | null>;
    /** 和上一次發出的配置相同就不發；手動 mpv 路徑變了，主程序收下後重新取執行時狀態。 */
    configure: (config: HifiEngineConfig) => Promise<void>;
    listDevices: () => Promise<HifiDevice[]>;
    /** 取消的載入（見 isHifiLoadCancelled）不記 lastError；mpv 找不到、起不來或太舊時順帶重新整理執行時狀態。 */
    load: (request: HifiLoadRequest) => Promise<HifiLoadResult>;
    play: () => Promise<void>;
    pause: () => Promise<void>;
    seek: (positionSec: number) => Promise<void>;
    stop: () => Promise<void>;
    setLoopFile: (loop: boolean) => Promise<void>;
    preloadNext: (request: HifiLoadRequest) => Promise<boolean>;
    clearNext: () => Promise<void>;
    /** 主動拉一次引擎狀態；seq 和已收下的相同也收（主程序拼快照不加 seq），更舊時返回已收下的那份。 */
    getSnapshot: () => Promise<HifiEngineState | null>;
    /**
     * Linux：問主程序要一次 mpv 那路流在 PipeWire 裡的去向（pw-dump）。結果連同 trackKey 寫進 store 的 outputProbe，
     * 但回來時 mpv 放的已經不是這個 trackKey、或者更晚發出的一次已經先回來了，就丟掉不寫，返回 null。
     * 沒有介面、主程序回的不是探測結果、呼叫拋錯時也是 null（拋錯時 store 裡記成沒有探測結果，不留舊的）。
     */
    probeOutput: (trackKey: string | null) => Promise<HifiOutputProbe | null>;
    onState: (listener: (state: HifiEngineState) => void) => () => void;
    onClock: (listener: (update: HifiClockUpdate) => void) => () => void;
    onError: (listener: (event: HifiErrorEvent) => void) => () => void;
    /** 這首歌本次會話裡 HiFi 起播失敗過，之後都走 Web 引擎。 */
    isSongForcedWeb: (songKey: string) => boolean;
    markSongForcedWeb: (songKey: string) => void;
    clearForcedWeb: () => void;
};

export type Listener<T> = (value: T) => void;

/** 一組訂閱者：add 返回退訂函式；notify 逐個通知，一個拋錯不耽誤其餘的。 */
export const createListeners = <T>(label: string) => {
    const listeners = new Set<Listener<T>>();
    return {
        add: (listener: Listener<T>) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        notify: (value: T) => {
            listeners.forEach((listener) => {
                try {
                    listener(value);
                } catch (error) {
                    console.warn(`[HiFi] ${label} listener failed`, error);
                }
            });
        },
    };
};

export const isLoadResult = (value: unknown): value is HifiLoadResult => (
    typeof value === 'object' && value !== null && typeof (value as { ok?: unknown }).ok === 'boolean'
);

/**
 * HifiLoadResult 失敗時 detail 有兩個值不算失敗，是這次載入被取消了（errorCode 仍是 LOAD_FAILED）：
 * - 'superseded'：一次更新的 load 頂替了它；
 * - 'stopped'：還在載入時被 stop() 取消，比如路由守衛切去 Web 引擎。
 * 這兩種不提示、不記 lastError、不讓這首歌回落 Web。
 */
export const CANCELLED_LOAD_DETAILS: Record<string, string> = {
    superseded: 'superseded by a newer one',
    stopped: 'cancelled by stop',
};

export type CancelledLoadResult = Extract<HifiLoadResult, { ok: false }> & { detail: string };

export const isHifiLoadCancelled = (result: HifiLoadResult): result is CancelledLoadResult => (
    !result.ok && typeof result.detail === 'string' && Object.hasOwn(CANCELLED_LOAD_DETAILS, result.detail)
);

/** 這幾種失敗說明 mpv 本身不能用了（沒找到、拉不起來、版本太舊）：執行時狀態要重新取，路由才會及時改走 Web。 */
export const RUNTIME_FAILURE_CODES: ReadonlySet<HifiErrorCode> = new Set<HifiErrorCode>(['MPV_NOT_FOUND', 'MPV_SPAWN_FAILED', 'MPV_TOO_OLD']);

/** 兩份配置對主程序是否一樣；不開軟體音量時 mpv 固定 100，音量不同也算一樣。靜音總要比：它不看軟體音量開沒開。 */
export const isSameEngineConfig = (a: HifiEngineConfig, b: HifiEngineConfig) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)] as Array<keyof HifiEngineConfig>);
    return [...keys].every(key => (
        Object.is(a[key], b[key]) || (key === 'volume' && !a.softwareVolume && !b.softwareVolume)
    ));
};

/** mpv 的這幾種輸出驅動最後落在 PipeWire 上，可以用 pw-dump 看它的去向：pipewire 本身，和經 pipewire-pulse 的 pulse。 */
const PIPEWIRE_OUTPUT_DRIVERS: ReadonlySet<string> = new Set(['pipewire', 'pulse']);

export const isPipewireOutputDriver = (ao: string | null | undefined) => PIPEWIRE_OUTPUT_DRIVERS.has((ao ?? '').trim().toLowerCase());

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * 主程序回的是不是一份探測結果：backend 為 'pipewire'，帶著流、圖的時鐘設定和兩張表。只核對外形，欄位的值照收；
 * 別的（舊的 preload、沒找到流時的 null、寫壞了的物件）都當沒有探測結果。
 */
export const isOutputProbe = (value: unknown): value is HifiOutputProbe => (
    isRecord(value)
    && value.backend === 'pipewire'
    && isRecord(value.stream)
    && isRecord(value.stream.format)
    && isRecord(value.graph)
    && Array.isArray(value.graph.allowedRates)
    && Array.isArray(value.filters)
    && Array.isArray(value.otherStreams)
    && (value.device === null || (isRecord(value.device) && isRecord(value.device.format)))
);

/** 兩份探測除了讀取時刻（at）都一樣：不用再寫 store，徽標和麵板也就不用重畫。 */
export const isSameOutputProbe = (a: HifiOutputProbe | null, b: HifiOutputProbe | null) => {
    if (a === null || b === null) return a === b;
    return JSON.stringify({ ...a, at: 0 }) === JSON.stringify({ ...b, at: 0 });
};

/** 寫進日誌的那幾項：mpv 交出的、裝置上的取樣率，允許的取樣率，經過的濾波節點和同裝置上別的流。 */
export const outputProbeLogFields = (probe: HifiOutputProbe | null) => (probe
    ? {
        streamRate: probe.stream.format.rate,
        device: probe.device?.name ?? null,
        deviceRate: probe.device?.format.rate ?? null,
        allowedRates: probe.graph.allowedRates,
        filters: probe.filters.map(filter => filter.name),
        otherStreams: probe.otherStreams.map(stream => (stream.own ? `${stream.name} (own)` : stream.name)),
    }
    : null);
