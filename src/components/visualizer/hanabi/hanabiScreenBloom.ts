// Copyright (c) 2026 chthollyphile
import type { Line } from '../../../types';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';

// src/components/visualizer/hanabi/hanabiScreenBloom.ts
// 全屏輝光（純資料）：執行時在整個場景層（所有段落場景，不含夜空底與片尾卡）上掛一個 bloom，強度 =
//   整體輝光（tuning.bloom，全曲常駐）+ 副歌輝光（tuning.chorusBloom）× 副歌權重。
// 副歌權重來自歌詞行的副歌標記（Line.isChorus：歌詞自帶、平臺的副歌區間或按重複歌詞識別，見 utils/lyrics/chorusResolver.ts）：
// 相鄰的副歌行併成一段，段前段後平滑亮起、收回，所以副歌裡一直亮著、行與行之間不閃。

export interface HanabiChorusSpan {
    startTime: number;
    endTime: number;
}

/** 兩段副歌之間空隙短於這麼多秒就併成一段。 */
const CHORUS_MERGE_GAP = 1.5;
/** 副歌開始前多久開始亮、開始後多久亮滿；結束前多久開始收、結束後多久收完（秒）。 */
const RAMP_IN_BEFORE = 0.5;
const RAMP_IN_AFTER = 0.3;
const RAMP_OUT_BEFORE = 0.2;
const RAMP_OUT_AFTER = 0.9;

/** 副歌行 → 副歌時段：一行從開始唱到下一行開始（最後一行到它的視覺結束），相鄰的並起來。 */
export const resolveHanabiChorusSpans = (lines: readonly Line[]): HanabiChorusSpan[] => {
    const spans: HanabiChorusSpan[] = [];
    lines.forEach((line, index) => {
        if (!line.isChorus) return;
        const next = lines[index + 1];
        const endTime = next ? Math.max(line.startTime, next.startTime) : getLineRenderEndTime(line);
        const last = spans.at(-1);
        if (last && line.startTime - last.endTime < CHORUS_MERGE_GAP) last.endTime = Math.max(last.endTime, endTime);
        else spans.push({ startTime: line.startTime, endTime });
    });
    return spans;
};

const smooth = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
};

/** time 時刻的副歌權重 0..1（時段按時間排好）。 */
export const resolveHanabiChorusWeight = (spans: readonly HanabiChorusSpan[], time: number) => {
    let weight = 0;
    for (const span of spans) {
        if (time < span.startTime - RAMP_IN_BEFORE) break;
        if (time > span.endTime + RAMP_OUT_AFTER) continue;
        const rampIn = smooth((time - (span.startTime - RAMP_IN_BEFORE)) / (RAMP_IN_BEFORE + RAMP_IN_AFTER));
        const rampOut = 1 - smooth((time - (span.endTime - RAMP_OUT_BEFORE)) / (RAMP_OUT_BEFORE + RAMP_OUT_AFTER));
        weight = Math.max(weight, Math.min(rampIn, rampOut));
    }
    return weight;
};

/** 整體輝光 1 與副歌輝光 1 時 bloom 的強度（疊加）。 */
export const HANABI_SCREEN_BLOOM = {
    base: 0.45,
    chorus: 0.9,
} as const;

/** 這一幀全屏 bloom 的強度；為 0 時執行時把 filter 摘掉（一個掛著不用的 filter 也要多一次整屏離屏渲染）。 */
export const resolveHanabiScreenBloomStrength = (bloom: number, chorusBloom: number, chorusWeight: number) => (
    Math.max(0, bloom) * HANABI_SCREEN_BLOOM.base + Math.max(0, chorusBloom) * HANABI_SCREEN_BLOOM.chorus * chorusWeight
);
