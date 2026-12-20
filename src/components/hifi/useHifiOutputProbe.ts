import { useEffect } from 'react';
import type { HifiMpvAudioParams, HifiPlaybackStatus } from '../../types/hifi';
import { hifiEngine, type HifiEngine } from '../../services/hifi/hifiEngine';
import { isPipewireOutputDriver } from '../../services/hifi/hifiEngineRules';
import { useHifiEngineStore } from '../../services/hifi/hifiEngineStore';
import { useHifiTrackStore } from '../../services/hifi/hifiTrackStore';
import { readHifiPlatform, useIsHifiRoute } from './useHifiSignalPath';

// src/components/hifi/useHifiOutputProbe.ts
// 什麼時候問主程序要一次 PipeWire 的探測（pw-dump），供訊號鏈路的 system 一級和徽標的結論用。
// 只在 Linux、HiFi 路線、mpv 走 pipewire / pulse 輸出、引擎在放的正是當前這首時探：開始放約 1.5 秒後一次（PipeWire 要先
// 把流接上裝置、決定取樣率），mpv 交出的格式變了或無縫換了曲目後再一次；訊號鏈路面板開著時每 2 秒一次。
// 在 HifiSignalPathPanel 裡掛一次，面板關著也在跑。只訂閱幾個離散的值，不逐幀、不往 React state 裡寫探測結果。

/** 開始放（或格式、曲目變了）之後等多久再探：太早時 PipeWire 還沒切好取樣率。 */
export const OUTPUT_PROBE_SETTLE_MS = 1500;

/** 面板開著時多久重探一次：使用者改完 PipeWire 的配置、換了預設裝置，開著面板就能看到。 */
export const OUTPUT_PROBE_PANEL_INTERVAL_MS = 2000;

export type OutputProbeConditions = {
    /** window.electron.platform；網頁版為 null。 */
    platform: string | null;
    isHifiRoute: boolean;
    /** hifiTrackStore 裡當前曲目的 trackKey。 */
    trackKey: string | null;
    /** 主程序的引擎狀態在放哪個 trackKey、什麼狀態、用哪個輸出驅動。 */
    engineTrackKey: string | null;
    status: HifiPlaybackStatus | null;
    ao: string | null;
};

/** 現在該不該探：Linux、HiFi 路線、引擎在放的就是當前這首、mpv 的輸出落在 PipeWire 上（pipewire 或 pulse）。 */
export const shouldProbeOutput = ({ platform, isHifiRoute, trackKey, engineTrackKey, status, ao }: OutputProbeConditions) => (
    platform === 'linux'
    && isHifiRoute
    && trackKey !== null
    && engineTrackKey === trackKey
    && status === 'playing'
    && isPipewireOutputDriver(ao)
);

/** mpv 交出的格式寫成一個比較用的字串：變了就重探。 */
export const audioOutParamsKey = (params: HifiMpvAudioParams | null | undefined): string | null => (
    params ? `${params.samplerate}/${params.format}/${params.channelCount}/${params.channels}` : null
);

/**
 * 按上面的時機調 engine.probeOutput(trackKey)；結果由引擎寫進 useHifiEngineStore 的 outputProbe，
 * 回來時已經不是當前這首的由引擎丟掉。panelOpen：訊號鏈路面板開著，開的那一下先探一次，之後每 2 秒一次。
 */
export const useHifiOutputProbe = (panelOpen: boolean, engine: Pick<HifiEngine, 'probeOutput'> = hifiEngine) => {
    const isHifiRoute = useIsHifiRoute();
    const trackKey = useHifiTrackStore(state => state.current?.trackKey ?? null);
    const engineTrackKey = useHifiEngineStore(state => state.engine?.trackKey ?? null);
    const status = useHifiEngineStore(state => state.engine?.status ?? null);
    const ao = useHifiEngineStore(state => state.engine?.currentAo ?? null);
    const outParams = useHifiEngineStore(state => audioOutParamsKey(state.engine?.audioOutParams));
    const active = shouldProbeOutput({ platform: readHifiPlatform(), isHifiRoute, trackKey, engineTrackKey, status, ao });

    // 開始放、恢復播放、換了格式或曲目：等 PipeWire 定下來再探一次。條件在等的時候變了，就作廢重等。
    useEffect(() => {
        if (!active || trackKey === null) return undefined;
        const timer = window.setTimeout(() => {
            void engine.probeOutput(trackKey);
        }, OUTPUT_PROBE_SETTLE_MS);
        return () => window.clearTimeout(timer);
    }, [active, trackKey, outParams, engine]);

    useEffect(() => {
        if (!active || !panelOpen || trackKey === null) return undefined;
        void engine.probeOutput(trackKey);
        const timer = window.setInterval(() => {
            void engine.probeOutput(trackKey);
        }, OUTPUT_PROBE_PANEL_INTERVAL_MS);
        return () => window.clearInterval(timer);
    }, [active, panelOpen, trackKey, engine]);
};
