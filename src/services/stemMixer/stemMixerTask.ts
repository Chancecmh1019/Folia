import { movingStemWindow, startStemReader, stemWholeFrom, type StemReader, type StemSource } from '../analysis/stemPass';
import { stemSegmentStarts } from '../analysis/stemRange';
import type { StemTask, StemTrack } from '../analysis/trackStemRun';

// src/services/stemMixer/stemMixerTask.ts
// 分軌調音臺在一首歌的分軌執行（analysis/trackStemRun.ts）上的任務：鼓、貝斯、人聲三條分軌各左右兩個
// 聲道的讀取者，從給定的位置一直讀到歌尾。每段分完，原曲與三軌共八個聲道一起轉成 Int16（在主執行緒分配好），
// 交給 `onChunk`，由播放端轉交 worklet（stemMixer.worklet.ts）。「其他」不讀：worklet 用原曲減三軌得出。
//
// 只分播放頭前面一段：`held` 答 true（已分到的地方離播放頭夠遠）時讀取者被跳過，同一趟裡別的讀取者
// （智慧動感模式的鼓點）照走，只剩它時這一趟等著。離播放頭不到幾秒時讀取者是 urgent 的：和鼓點同在一趟、
// 鼓點落在後面時先分這裡要的（馬上要聽到的），不排在鼓點後面；領先夠了就和鼓點按段號輪著來，慢 GPU 上
// 也不會讓鼓點一直等。讀取者 paces：鼓點不跑到它前面去（它 held 時鼓點也停在它下一段之前），兩邊都要的段
// 只分一次；整首的鼓點因此要等播放快到尾才齊，中途切走的歌下次從斷點接著分。
//
// 超過 STEM_MIXER_MAX_SECONDS 的歌不分（答 'tooLong'）：調音臺開著時整首的解碼要一直留著。sink 出錯只算
// 這個任務的事（停在出錯的地方），不連累同一趟裡別人的分離。
//
// 使用方是 'stemMixer'：智慧動感模式關著、或在看別的畫面時，它照樣讓這首歌分下去。

export const STEM_MIXER_TASK = 'stem mixer';
/** 放進 worklet 的三條分軌，順序同 worklet 的塊（原曲之後：鼓、貝斯、人聲）。 */
const PLAYED: readonly StemSource[] = ['drums', 'bass', 'vocals'];
const CHANNELS = ['left', 'right'] as const;
/** 與 worklet 的 SCALE 對應：按 ±2 滿幅存。 */
const TO_INT16 = 32767 / 2;
/** 調音臺分的最長的歌：解碼（每分鐘約 21 MB）要留到放完。 */
export const STEM_MIXER_MAX_SECONDS = 20 * 60;

export interface StemMixerSink {
    /** 解碼好的整首（44.1 kHz）。 */
    onTrack: (track: StemTrack) => void;
    /** [from, to) 的一塊，順序：原曲 L/R、鼓 L/R、貝斯 L/R、人聲 L/R。答 false：沒收下（不算分到了這裡）。 */
    onChunk: (from: number, to: number, data: Int16Array[]) => boolean;
    /** 已分到第 `reached` 個取樣：此刻先不分（跳過，過一會兒再問）。 */
    held: (reached: number) => boolean;
    /** 已分到第 `reached` 個取樣：此刻要不要排在別人前面。 */
    urgent: (reached: number) => boolean;
}

/** 從第 `at` 個取樣起分軌完整的最靠後的段：它前一段結束處不晚於 `at`。 */
export const segmentWholeAt = (total: number, at: number, starts = stemSegmentStarts(total)): number => {
    let from = 0;
    for (let i = 1; i < starts.length; i += 1) {
        if (stemWholeFrom(total, i) <= at) from = i;
        else break;
    }
    return from;
};

const toInt16 = (samples: Float32Array, from: number, to: number): Int16Array => {
    const out = new Int16Array(to - from);
    for (let i = 0; i < out.length; i += 1) {
        const v = Math.round(samples[from + i] * TO_INT16);
        out[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
    }
    return out;
};

/** 從第 `fromSample` 個取樣讀到歌尾的任務。答案是分到了第幾個取樣（停下時是停在哪），太長的歌答 'tooLong'。 */
export const stemMixerTask = (fromSample: number, sink: StemMixerSink): StemTask<number | 'tooLong'> => ({
    kind: STEM_MIXER_TASK,
    claimant: 'stemMixer',
    open: (track) => {
        const total = track.left.length;
        // 沒有讀取者：下一輪就從 finish 答出。
        if (total > STEM_MIXER_MAX_SECONDS * 44100) return { readers: [], finish: () => Promise.resolve('tooLong' as const), stop: () => Promise.resolve('tooLong' as const) };
        sink.onTrack(track);
        const from = segmentWholeAt(total, fromSample);
        let reached = startStemReader(total, from).divided;
        const chunks: Int16Array[] = [];
        const readers: StemReader[] = [];
        /** 出過錯：都算讀完，任務從 finish 答出停在哪。 */
        let broken = false;
        const guard = <T>(fallback: T, call: () => T): T => {
            if (broken) return fallback;
            try {
                return call();
            } catch (error) {
                console.warn('[StemMixer] task sink failed', error);
                broken = true;
                return fallback;
            }
        };
        const held = () => guard(false, () => sink.held(reached));
        const urgent = () => guard(false, () => sink.urgent(reached));
        PLAYED.forEach((source) => CHANNELS.forEach((channel) => {
            const index = readers.length;
            const reader: StemReader = {
                source,
                channel,
                urgent,
                held,
                paces: true,
                ...startStemReader(total, from),
                window: movingStemWindow(total, from, 0),
                read: (final) => {
                    const { samples, base } = reader.window;
                    const begin = Math.max(reached, base);
                    chunks[index] = toInt16(samples, begin - base, final - base);
                    if (index === readers.length - 1) {
                        const data = [toInt16(track.left, begin, final), toInt16(track.right, begin, final), ...chunks.splice(0)];
                        if (guard(false, () => sink.onChunk(begin, final, data))) reached = final;
                        if (broken) for (const each of readers) each.next = Number.MAX_SAFE_INTEGER;
                    }
                    return final;
                },
            };
            readers.push(reader);
        }));
        return {
            readers,
            finish: () => Promise.resolve(reached),
            stop: () => Promise.resolve(reached),
        };
    },
});
