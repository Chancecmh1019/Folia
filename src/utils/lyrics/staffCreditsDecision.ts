import type { Line } from '../../types';
import type { LyricStaffDecision } from './types';
import type { StaffCreditBlock } from './staffCredits';

// src/utils/lyrics/staffCreditsDecision.ts
// 前奏時間預算：這段前奏放不放得下整塊署名。放得下就顯示，放不下就整塊隱藏，沒有中間態。

// 最後一條署名與第一句歌詞之間留出的緩衝，避免貼臉切換。
export const TAIL_MARGIN_SECONDS = 1;

// 原始時間戳過密時才重排；作者本來就排得開的塊保持原樣。
const needsRetime = (staffLines: Line[], windowEnd: number, minDwell: number): boolean => {
    for (let index = 0; index < staffLines.length; index += 1) {
        const nextStart = index + 1 < staffLines.length ? staffLines[index + 1].startTime : windowEnd;
        if (nextStart - staffLines[index].startTime < minDwell) {
            return true;
        }
    }

    return false;
};

export const resolveStaffDecision = (
    lines: Line[],
    block: StaffCreditBlock,
    minDwell: number
): LyricStaffDecision => {
    // 參與顯示的行是署名行加吸收行：吸收行一樣要佔前奏的時間預算，隱藏時也一樣一起走。
    // blockLineCount 仍然只報署名行數，吸收行數另算，UI 上才說得清「哪些是識別出來的」。
    const displayIndexes = [...block.staffIndexes, ...block.absorbedIndexes].sort((a, b) => a - b);
    const displayLines = displayIndexes.map(index => lines[index]);
    const blockLineCount = block.staffIndexes.length;
    const windowStart = lines[block.memberIndexes[0]].startTime;
    const firstLyric = block.firstLyricIndex === null ? null : lines[block.firstLyricIndex];

    const base = {
        blockLineCount,
        requiredSeconds: displayLines.length * minDwell + TAIL_MARGIN_SECONDS,
        staffIndexes: block.staffIndexes,
        memberIndexes: block.memberIndexes,
        absorbedLineCount: block.absorbedIndexes.length,
        absorbedIndexes: block.absorbedIndexes,
    };

    // 整首都是署名資訊時沒有“前奏”可言，也沒有別的內容可顯示，直接保留。
    if (!firstLyric) {
        const lastLine = lines[lines.length - 1];
        return {
            ...base,
            verdict: 'keep',
            windowSeconds: Math.max(0, lastLine.endTime - windowStart),
        };
    }

    const windowSeconds = Math.max(0, firstLyric.startTime - windowStart);

    if (windowSeconds >= base.requiredSeconds) {
        return {
            ...base,
            verdict: needsRetime(displayLines, firstLyric.startTime - TAIL_MARGIN_SECONDS, minDwell) ? 'retime' : 'keep',
            windowSeconds,
        };
    }

    return { ...base, verdict: 'hide', windowSeconds };
};
