import { create } from 'zustand';
import type {
    HifiDevice,
    HifiEngineState,
    HifiErrorEvent,
    HifiInstallProgress,
    HifiOutputProbe,
    HifiRuntimeStatus,
} from '../../types/hifi';

// src/services/hifi/hifiEngineStore.ts
// 渲染端看到的 HiFi 主程序：支不支援、mpv 執行時、引擎狀態、安裝進度、裝置、最近的錯誤、熔斷和 PipeWire 探測。只有 hifiEngine 寫它。

export type HifiEngineStoreState = {
    /** preload 暴露了 window.electron.hifi，即桌面版。 */
    supported: boolean;
    /** 最近一次問到的 mpv 檢測結果；還沒問過時為 null。 */
    runtime: HifiRuntimeStatus | null;
    /** 主程序最新的引擎狀態，亂序到達的舊 seq 已丟掉。 */
    engine: HifiEngineState | null;
    installProgress: HifiInstallProgress | null;
    /** 最近一次成功列出的輸出裝置。 */
    devices: HifiDevice[];
    /** 主程序推來的錯誤，或起播失敗的錯誤碼。 */
    lastError: HifiErrorEvent | null;
    /** mpv 短時間內反覆當機、主程序熔斷後為 true，本次會話不再回到 false：之後的歌都走 Web 引擎。 */
    circuitOpen: boolean;
    /**
     * 最近一次收下的 PipeWire 探測（Linux，hifiEngine.probeOutput）和它是替哪個 trackKey 探的；還沒探過時為 null。
     * probe 為 null 表示探過了但沒有結果（沒有 pw-dump、找不到流、呼叫失敗）。讀的一方要核對 trackKey 是不是當前這首。
     */
    outputProbe: { probe: HifiOutputProbe | null; trackKey: string | null } | null;
};

export const createHifiEngineStore = () => create<HifiEngineStoreState>(() => ({
    supported: false,
    runtime: null,
    engine: null,
    installProgress: null,
    devices: [],
    lastError: null,
    circuitOpen: false,
    outputProbe: null,
}));

export type HifiEngineStore = ReturnType<typeof createHifiEngineStore>;

export const useHifiEngineStore = createHifiEngineStore();
