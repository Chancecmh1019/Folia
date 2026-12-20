import type { Line, LyricData } from '../../../types';
import { isMidSongLine, matchLyricLines, type CompiledLyricLineRule, type LyricLineRule } from '../../../utils/lyrics/lyricLineRules';
import { isInterludeLine } from '../../../utils/lyrics/parserCore';
import { applyLyricStaffPolicy, buildLyricStaffPreview } from '../../../utils/lyrics/staffCreditsPolicy';
import type { LyricStaffDecision, LyricStaffPolicyOptions } from '../../../utils/lyrics/staffCreditsPolicy';

// src/components/modal/lyric-filter/buildLyricFilterPreviewModel.ts
// 把兩套機制合成一份預覽：通用逐行過濾先跑，staff 策略只看它沒刪掉的行，
// 順序與 createLyricsSetter 保持一致，預覽才不會騙人。

// 預覽裡的時間只顯示到 0.1 秒，差不到半格的不算挪過。
const MOVED_TIME_THRESHOLD_SECONDS = 0.05;

export interface LyricFilterPreviewRow {
    line: Line;
    index: number;
    removedByFilter: boolean;
    /** 刪掉這一行的那條規則（第一條命中的）。 */
    rule: LyricLineRule | null;
    /** 這一行在歌曲中段（isMidSongLine）。 */
    midSong: boolean;
    /** 在開頭署名塊裡：署名行、署名之間的分隔符行，或吸收進來的相鄰行。 */
    inStaffBlock: boolean;
    removedByStaff: boolean;
    /** 兩套規則都跑完之後這一行的開始時間（秒）；被刪掉的行保留原來的時間。 */
    startTime: number;
    /** staff 策略把這一行挪到了別的時間上。 */
    timeMoved: boolean;
}

export interface LyricFilterPreviewModel {
    rows: LyricFilterPreviewRow[];
    totalCount: number;
    removedCount: number;
    staff: LyricStaffDecision;
}

/**
 * 攤開（retime）之後每條留下來的塊內行的新開始時間，按它在 lyrics.lines 裡的下標給出。
 * 時間直接取自播放用的那份結果（applyLyricStaffPolicy），預覽不另算一遍：
 * 它把攤開的行放在塊首的位置上、塊之前的行原樣留在前面，所以第 k 條攤開行就是結果裡第「塊首下標 + k」條。
 */
const readRetimedStartTimes = (
    lyrics: LyricData,
    staffOptions: LyricStaffPolicyOptions,
    decision: LyricStaffDecision
): Map<number, number> => {
    const appliedLines = (applyLyricStaffPolicy(lyrics, staffOptions)?.lines ?? []).filter(line => !isInterludeLine(line));
    const spreadIndexes = [...decision.staffIndexes, ...decision.absorbedIndexes].sort((left, right) => left - right);
    const startTimes = new Map<number, number>();

    spreadIndexes.forEach((lineIndex, order) => {
        const appliedLine = appliedLines[decision.memberIndexes[0] + order];
        startTimes.set(lineIndex, appliedLine ? appliedLine.startTime : lyrics.lines[lineIndex].startTime);
    });

    return startTimes;
};

export const buildLyricFilterPreviewModel = (
    lyrics: LyricData | null | undefined,
    lineRules: readonly CompiledLyricLineRule[],
    staffOptions: LyricStaffPolicyOptions
): LyricFilterPreviewModel => {
    const baseLines = lyrics ? lyrics.lines.filter(line => !isInterludeLine(line)) : [];
    const hits = matchLyricLines(baseLines, lineRules);
    const removedByFilter = hits.map(Boolean);
    const survivors = baseLines.filter((_, index) => !removedByFilter[index]);
    const survivorLyrics = lyrics ? { ...lyrics, lines: survivors } : null;
    const staffPreview = buildLyricStaffPreview(survivorLyrics, staffOptions);
    const memberIndexes = new Set(staffPreview.decision.memberIndexes);
    const retimedStartTimes = survivorLyrics && staffPreview.decision.verdict === 'retime'
        ? readRetimedStartTimes(survivorLyrics, staffOptions, staffPreview.decision)
        : null;

    let survivorCursor = 0;
    const rows = baseLines.map((line, index): LyricFilterPreviewRow => {
        if (removedByFilter[index]) {
            return {
                line,
                index,
                removedByFilter: true,
                rule: hits[index]?.rule ?? null,
                midSong: isMidSongLine(index, baseLines.length),
                inStaffBlock: false,
                removedByStaff: false,
                startTime: line.startTime,
                timeMoved: false,
            };
        }

        const survivorIndex = survivorCursor;
        survivorCursor += 1;
        const inStaffBlock = memberIndexes.has(survivorIndex);
        const startTime = retimedStartTimes?.get(survivorIndex) ?? line.startTime;

        return {
            line,
            index,
            removedByFilter: false,
            rule: null,
            midSong: isMidSongLine(index, baseLines.length),
            inStaffBlock,
            // 攤開時塊裡只留署名行和吸收行，分隔符行和整塊隱藏時一樣被拿掉。
            removedByStaff: Boolean(staffPreview.lines[survivorIndex]?.removed)
                || (retimedStartTimes !== null && inStaffBlock && !retimedStartTimes.has(survivorIndex)),
            startTime,
            timeMoved: Math.abs(startTime - line.startTime) >= MOVED_TIME_THRESHOLD_SECONDS,
        };
    });

    return {
        rows,
        totalCount: rows.length,
        removedCount: rows.filter(row => row.removedByFilter || row.removedByStaff).length,
        staff: staffPreview.decision,
    };
};
