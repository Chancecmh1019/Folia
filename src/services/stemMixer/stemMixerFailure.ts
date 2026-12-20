import type { StemMixerFailure } from '../../stores/useStemMixerStore';
import type { TrackBytesMissing } from '../beatFx/beatFxSource';

// src/services/stemMixer/stemMixerFailure.ts
// 分軌調音臺的一個任務沒分到歌尾時，歸成哪種原因（音效視窗按它說明，不只說「無法分離」），以及還要不要
// 自動重試。useStemMixer.ts 收集下面這幾樣，歸類在這裡，好單獨測。

export interface StemMixerTaskEnd {
    /** 任務答出的取樣數；null：任務沒開啟就結束了（沒讀到、沒解碼出來，或排著的時候執行先停了）。 */
    reached: number | null;
    /** 讀位元組的那一方記下的沒讀到的原因（beatFxSource.ts `whyNoTrackBytes`；執行可能是智慧動感起的）。 */
    missing: TrackBytesMissing | undefined;
    /** 這首最後一次執行讀到了位元組卻解碼不了（trackStemRun.ts `stemRunUndecodable`）。 */
    undecodable: boolean;
    /** 播放端最後一次沒收下分好的塊（之後又收下過就是 false）。 */
    refused: boolean;
}

/** 這次沒分完的原因。 */
export const stemMixerFailureOf = ({ reached, missing, undecodable, refused }: StemMixerTaskEnd): StemMixerFailure => {
    if (reached === null) {
        if (missing) return missing;
        // 讀到了：解碼不了，或者任務還排著、執行先因某段在 GPU 上分不出來停了（trackStemRun.ts 給排著的任務答 null）。
        return undecodable ? 'decode' : 'gpu';
    }
    return refused ? 'player' : 'gpu';
};

/** 再讀一遍結果也一樣的原因：不自動重試（跳轉時仍會再試一次）。 */
export const stemMixerFailureFinal = (failure: StemMixerFailure): boolean => failure === 'preview' || failure === 'decode';
