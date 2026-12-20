import { useMemo } from 'react';
import type { HifiSignalPath } from '../../types/hifi';
import { useHifiEngineStore } from '../../services/hifi/hifiEngineStore';
import { useHifiTrackStore } from '../../services/hifi/hifiTrackStore';
import { buildSignalPath } from '../../services/hifi/signalPath';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';

// src/components/hifi/useHifiSignalPath.ts
// 播放介面讀 HiFi 訊號鏈路的 hook：現在是不是 HiFi 路線，當前曲目載入了沒有，以及它從原始檔到音效卡的每一級
// （Linux 上經 PipeWire 時還有 PipeWire 報的那一級）。

/** 當前這首歌由 mpv 發聲。 */
export const useIsHifiRoute = () => usePlaybackStore(state => state.playbackRoute === 'hifi');

/** 當前曲目是恢復出來、暫停著、還沒交給 mpv 載入的（loadState 'deferred'）：按下播放才載入，在那之前沒有輸出格式可比。 */
export const useHifiTrackDeferred = () => useHifiTrackStore(state => state.loadState === 'deferred');

/** 桌面版所在的系統（'win32'、'darwin'、'linux'），網頁版為 null。每次現讀，測試可以換。 */
export const readHifiPlatform = (): string | null => (
    typeof window !== 'undefined' ? window.electron?.platform ?? null : null
);

/**
 * 當前曲目的訊號鏈路：源格式 + 主程序的引擎狀態 + HiFi 設定，Linux 上再加 PipeWire 的探測。不在 HiFi 路線上時為 null。
 * 引擎狀態還是上一首的（新曲目在載入）或者這首還沒載入時不拿它比，結論先是 unknown，免得把別的曲目的輸出格式安到這一首上。
 * 探測也一樣只用替這一首探的（無縫換曲之後、新的探測回來之前，結論先按沒有探測算）。
 */
export const useHifiSignalPath = (): HifiSignalPath | null => {
    const isHifiRoute = useIsHifiRoute();
    const trackKey = useHifiTrackStore(state => state.current?.trackKey ?? null);
    const sourceSpec = useHifiTrackStore(state => state.sourceSpec);
    const deferred = useHifiTrackDeferred();
    const engine = useHifiEngineStore(state => state.engine);
    const outputProbe = useHifiEngineStore(state => state.outputProbe);
    const exclusive = useHifiSettingsStore(state => state.exclusive);
    const dsdMode = useHifiSettingsStore(state => state.dsdMode);
    const softwareVolume = useHifiSettingsStore(state => state.softwareVolume);
    // 0–100 的整數。靜音單獨下發給 mpv 的 mute，不算改了取樣值，這裡不折算進音量。
    const volume = useAudioSettingsStore(state => Math.round(state.volume * 100));

    return useMemo(() => {
        if (!isHifiRoute) return null;
        const engineForTrack = !deferred && engine && trackKey !== null && engine.trackKey === trackKey ? engine : null;
        const probe = engineForTrack && outputProbe?.trackKey === trackKey && readHifiPlatform() === 'linux'
            ? outputProbe.probe
            : null;
        return buildSignalPath(sourceSpec, engineForTrack, { exclusive, dsdMode, softwareVolume, volume }, probe);
    }, [isHifiRoute, trackKey, sourceSpec, deferred, engine, outputProbe, exclusive, dsdMode, softwareVolume, volume]);
};
