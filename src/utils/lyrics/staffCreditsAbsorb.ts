import type { Line } from '../../types';
import { isFillerLine } from './staffCredits';
import type { StaffCreditBlock } from './staffCredits';
import type { LyricStaffAbsorbMode } from './types';

// src/utils/lyrics/staffCreditsAbsorb.ts
// 把前奏塊相鄰的持續時間短的行併入塊。

export interface StaffAbsorbOptions {
    mode: LyricStaffAbsorbMode;
    /** 單行耗時的上限（秒），取自「每行最少停留」。低於它才算過短。 */
    maxDuration: number;
}

const isShortLine = (line: Line, maxDuration: number): boolean =>
    !isFillerLine(line) && line.endTime - line.startTime < maxDuration;

const sortAscending = (values: number[]): number[] => [...values].sort((a, b) => a - b);

// 從 start 起按 step 方向連續取耗時過短的行，遇到塊內行、分隔符行或耗時達標的行就停。
// 不設行數上限：邊界只由「耗時過短」這一個判據決定，多一道行數上限只會讓使用者看不出為什麼第 N+1 行沒被帶走。
const collectShortRun = (
    lines: Line[],
    start: number,
    step: number,
    memberSet: Set<number>,
    maxDuration: number
): number[] => {
    const taken: number[] = [];

    for (let index = start; index >= 0 && index < lines.length; index += step) {
        if (memberSet.has(index) || !isShortLine(lines[index], maxDuration)) {
            break;
        }

        taken.push(index);
    }

    return taken;
};

/**
 * 把前奏塊相鄰的行併入塊：before 只向前（索引更小）掃，both 前後都掃。
 */
export const absorbAdjacentLines = (
    lines: Line[],
    block: StaffCreditBlock,
    options: StaffAbsorbOptions
): StaffCreditBlock => {
    if (options.mode === 'off' || block.staffIndexes.length === 0) {
        return block;
    }

    const memberSet = new Set(block.memberIndexes);
    const blockStart = block.memberIndexes[0];
    const lastMember = block.memberIndexes[block.memberIndexes.length - 1];

    const absorbed = collectShortRun(lines, blockStart - 1, -1, memberSet, options.maxDuration);

    if (options.mode === 'both') {
        // 留最後一行：把整首都吸進去之後沒有「第一句歌詞」可言，判定會退化成原樣顯示。
        const lastIndex = lines.length - 1;
        const backward = collectShortRun(
            lines,
            Math.min(lastMember + 1, lastIndex),
            1,
            memberSet,
            options.maxDuration
        ).filter(index => index < lastIndex);

        absorbed.push(...backward);
    }

    if (absorbed.length === 0) {
        return block;
    }

    const absorbedIndexes = sortAscending(absorbed);
    const memberIndexes = sortAscending([...block.memberIndexes, ...absorbedIndexes]);

    for (let index = memberIndexes[memberIndexes.length - 1] + 1; index < lines.length; index += 1) {
        if (!isFillerLine(lines[index])) {
            break;
        }

        memberIndexes.push(index);
    }

    // 收走塊尾 filler 之後，緊鄰塊尾的就是實詞行，第一句歌詞直接取下一位。
    // 塊吃到陣列末尾時取不到，判定退化成原樣顯示，與檢測器自身的處理一致。
    const nextIndex = memberIndexes[memberIndexes.length - 1] + 1;
    const firstLyricIndex = nextIndex < lines.length ? nextIndex : null;

    return {
        ...block,
        memberIndexes,
        firstLyricIndex,
        absorbedIndexes,
    };
};
