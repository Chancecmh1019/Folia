import type { HifiSignalPath } from '../../types/hifi';
import type { webAudioSignal } from './webAudioSignal';

// 訊號鏈路入口和 Web 面板上的一詞概括：原生直通 / 原生處理 / 原生（未確認）/ 轉碼播放 / Web 引擎；沒有音訊時為 null。

export type PlaybackRouteSummary = 'nativePassthrough' | 'nativeProcessed' | 'nativeUnconfirmed' | 'transcoded' | 'webEngine';

/** HiFi 路線按結論分直通和處理（經 PipeWire 的取樣率直通也算處理）；Web 路線按當前源是不是 Folia 的轉碼副本分。 */
export const playbackRouteSummary = (
    hifiPath: HifiSignalPath | null,
    web: ReturnType<typeof webAudioSignal>,
): PlaybackRouteSummary | null => {
    if (hifiPath) {
        if (hifiPath.verdict === 'bit-perfect' || hifiPath.verdict === 'dop') return 'nativePassthrough';
        return hifiPath.verdict === 'unknown' ? 'nativeUnconfirmed' : 'nativeProcessed';
    }
    if (web.transcode === 'transcoded') return 'transcoded';
    return web.transcode === 'notTranscoded' ? 'webEngine' : null;
};
