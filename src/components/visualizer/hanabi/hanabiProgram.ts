// Copyright (c) 2026 chthollyphile
import type { Line } from '../../../types';
import {
    buildStructureLines,
    classifyParagraph,
    draftParagraphs,
    resolveParagraphGapThreshold,
    type ParagraphKind,
    type StructureLine,
} from '../paragraphStructure';
import { resolveHanabiChorusSpans, type HanabiChorusSpan } from './hanabiScreenBloom';
import { chooseHanabiTransition, HANABI_TRANSITIONS, type HanabiTransitionKind } from './hanabiTransitions';
import {
    advanceChain,
    castShot,
    DEFAULT_HANABI_PARAMS,
    planShots,
    type HanabiChain,
    type HanabiParagraph,
    type HanabiParams,
    type HanabiShot,
    type PlannedShot,
} from './program';

// src/components/visualizer/hanabi/hanabiProgram.ts
// 花火在 folia 裡的整首編譯：歌詞 → 段落（分段規則與繪光共用 paragraphStructure）→ 每段切鏡頭、選預設（chain 跨段落）
// → 段落轉場。對應 lumisynth 統一編譯器 + 花火包的 compileParagraph / toNativeParagraph，但沒有編輯器的鎖定、
// 元件槽與跨包，全自動；同樣的歌詞與種子永遠得到同樣的程式（純函式，不碰 Pixi）。
//
// 與 lumisynth 的差別（folia 沒有核心，執行時直接按段落切場景，同繪光）：
//   1. 段落首尾相接鋪滿時間軸：前奏夠長時單獨出一個間奏段，每段延伸到下一段開始，最後一段延伸到歌曲結束。
//      段後的長空隙在本段裡以間奏鏡頭出現（一串スターマイン / 千輪，世界照常上升），而不是讓最後一句一直掛著。
//   2. 長間奏切成幾個約 BRIDGE_SHOT 秒的間奏鏡頭：每個鏡頭邊界世界都再升一次，間奏裡也是一路往上走的煙花秀。
//   3. 純音樂 / 沒有歌詞：不造虛擬歌詞行，在 duration（預設 480 秒）上鋪一串只有間奏鏡頭的段落。

export interface HanabiProgramOptions {
    /** 歌曲總時長（秒）。有歌詞時最後一段延伸到這裡；沒有歌詞時按它鋪純間奏的程式（不給用 480 秒）。 */
    duration?: number;
}

/** 編譯出的一個段落：lumisynth 的原生段落結構 + 段落序號與性質。 */
export interface HanabiProgramParagraph extends HanabiParagraph {
    index: number;
    kind: ParagraphKind;
    /** 最後一行唱完的時刻（純間奏段為段落結束）。 */
    lyricEndTime: number;
    transitionOut: { kind: HanabiTransitionKind; startTime: number; endTime: number } | null;
}

export interface HanabiProgram {
    version: 1;
    seed: string;
    /** 沒有歌詞，整首都是間奏鏡頭。 */
    instrumental: boolean;
    /** 最後一個段落的結束時間（整個程式覆蓋 [0, duration]）。 */
    duration: number;
    /** 最後一行唱完的時刻（片尾卡從這裡開始）；純音樂為 null。 */
    lyricEndTime: number | null;
    paragraphs: HanabiProgramParagraph[];
    /** 副歌時段（按歌詞行的副歌標記，相鄰的並起來）：全屏輝光在這裡亮起來（hanabiScreenBloom.ts）。 */
    chorus: HanabiChorusSpan[];
}

/** 純音樂預設時長、每段時長（秒）。 */
const INSTRUMENTAL_DURATION = 480;
const INSTRUMENTAL_PARAGRAPH = 28;
/** 間奏鏡頭的目標時長；長於 BRIDGE_SPLIT 秒的切成幾個。 */
const BRIDGE_SHOT = 7;
const BRIDGE_SPLIT = 10;
/** 段落最後一行唱完到段後間奏開始留的餘韻（與 program.ts 行間間奏相同）。 */
const BRIDGE_TAIL = 0.6;

interface ParagraphPlan {
    lines: StructureLine[];
    kind: ParagraphKind;
    startTime: number;
    endTime: number;
    lyricEndTime: number;
}

/** 段落最後一個鏡頭後面空隙夠長時，鏡頭在唱完後收住，剩下的交給間奏鏡頭。 */
const closeTail = (shots: PlannedShot[], endTime: number, params: HanabiParams): PlannedShot[] => {
    const last = shots.at(-1);
    if (!last || last.isBridge || endTime - last.lyricEndTime < params.bridgeGap) return shots;
    const end = Math.max(last.startTime + 0.05, last.lyricEndTime + BRIDGE_TAIL);
    return [
        ...shots.slice(0, -1),
        { ...last, endTime: end },
        { slices: [], slot: null, startTime: end, endTime, lyricEndTime: endTime, isBridge: true },
    ];
};

/** 把過長的間奏鏡頭等分成約 BRIDGE_SHOT 秒的幾段。 */
const splitLongBridges = (shots: PlannedShot[]): PlannedShot[] => shots.flatMap(shot => {
    const length = shot.endTime - shot.startTime;
    if (!shot.isBridge || length <= BRIDGE_SPLIT) return [shot];
    const count = Math.max(2, Math.round(length / BRIDGE_SHOT));
    return Array.from({ length: count }, (_, index) => {
        const startTime = shot.startTime + (length * index) / count;
        const endTime = index === count - 1 ? shot.endTime : shot.startTime + (length * (index + 1)) / count;
        return { slices: [], slot: null, startTime, endTime, lyricEndTime: endTime, isBridge: true };
    });
});

/** 有歌詞時的段落計劃：可選的前奏段 + 分段結果，首尾相接鋪到 programEnd。 */
const planLyricParagraphs = (lines: readonly Line[], params: HanabiParams, duration: number | undefined) => {
    const structure = buildStructureLines(lines);
    const drafts = draftParagraphs(structure, resolveParagraphGapThreshold(lines));
    const lyricEndTime = Math.max(...structure.map(line => line.renderEndTime));
    const programEnd = Math.max(lyricEndTime, duration ?? 0);
    const firstStart = structure[0]!.line.startTime;
    const plans: ParagraphPlan[] = [];
    // 前奏夠長時單獨成一個間奏段：開頭就有煙花一路升空，第一句不從空畫面開始。
    const intro = firstStart >= params.bridgeGap;
    if (intro) plans.push({ lines: [], kind: 'break', startTime: 0, endTime: firstStart, lyricEndTime: firstStart });
    drafts.forEach((draft, index) => {
        const next = drafts[index + 1];
        plans.push({
            lines: draft.lines,
            kind: classifyParagraph(draft.lines, index, drafts.length),
            startTime: index === 0 && !intro ? Math.min(0, firstStart) : draft.lines[0]!.line.startTime,
            endTime: next ? next.lines[0]!.line.startTime : programEnd,
            lyricEndTime: draft.lines.at(-1)!.renderEndTime,
        });
    });
    return { plans, lyricEndTime, programEnd };
};

/** 純音樂的段落計劃：duration 等分成約 INSTRUMENTAL_PARAGRAPH 秒的段落。 */
const planInstrumentalParagraphs = (duration: number): ParagraphPlan[] => {
    const count = Math.max(1, Math.round(duration / INSTRUMENTAL_PARAGRAPH));
    return Array.from({ length: count }, (_, index) => {
        const startTime = (duration * index) / count;
        const endTime = index === count - 1 ? duration : (duration * (index + 1)) / count;
        return { lines: [], kind: 'break' as const, startTime, endTime, lyricEndTime: endTime };
    });
};

/**
 * 編譯整首歌。lines 是按時間排序的歌詞，seed 預設為 'hanabi'；params 覆蓋切塊引數。
 * 純函式：同樣的輸入得到逐欄位相同的程式。
 */
export const compileHanabiProgram = (
    lines: readonly Line[],
    seed: string | number | undefined,
    params: Partial<HanabiParams> = {},
    options: HanabiProgramOptions = {},
): HanabiProgram => {
    const resolvedParams: HanabiParams = { ...DEFAULT_HANABI_PARAMS, ...params };
    const resolvedSeed = String(seed ?? 'hanabi');
    const instrumental = lines.length === 0;
    const lyric = instrumental ? null : planLyricParagraphs(lines, resolvedParams, options.duration);
    const instrumentalDuration = Math.max(1, options.duration && options.duration > 0 ? options.duration : INSTRUMENTAL_DURATION);
    const plans = lyric ? lyric.plans : planInstrumentalParagraphs(instrumentalDuration);

    const chain: HanabiChain = { recent: [], family: null };
    let previousTransition: HanabiTransitionKind | null = null;
    const paragraphs = plans.map((plan, index): HanabiProgramParagraph => {
        const planned = splitLongBridges(closeTail(
            planShots(plan.lines, plan.startTime, plan.endTime, resolvedParams),
            plan.endTime,
            resolvedParams,
        ));
        const shots: HanabiShot[] = planned.map((shot, shotIndex) => {
            const kind = castShot({
                seed: resolvedSeed,
                paragraphIndex: index,
                shotIndex,
                kind: plan.kind,
                isBridge: shot.isBridge,
                chain,
            });
            advanceChain(chain, kind);
            return {
                id: `p${index}-hb${shotIndex}`,
                kind,
                slices: shot.slices,
                startTime: shot.startTime,
                endTime: shot.endTime,
                lyricEndTime: shot.lyricEndTime,
                isBridge: shot.isBridge,
            };
        });

        // 段落轉場：結束在下一段開始（= 本段 endTime），時長按與下一段之間的空隙定。
        const next = plans[index + 1];
        let transitionOut: HanabiProgramParagraph['transitionOut'] = null;
        if (next) {
            const kind = chooseHanabiTransition(resolvedSeed, index, previousTransition);
            previousTransition = kind;
            const gap = next.startTime - plan.lyricEndTime;
            transitionOut = {
                kind,
                startTime: Math.max(plan.startTime, plan.endTime - HANABI_TRANSITIONS[kind].duration(gap)),
                endTime: plan.endTime,
            };
        }

        const lineIndices = [...new Set(shots.flatMap(shot => shot.slices.map(slice => slice.lineIndex)))].sort((a, b) => a - b);
        return {
            id: `hanabi-p${index}`,
            index,
            kind: plan.kind,
            startTime: plan.startTime,
            endTime: plan.endTime,
            lyricEndTime: plan.lyricEndTime,
            lineIndices,
            lines: lineIndices.map(lineIndex => lines[lineIndex]!),
            shots,
            transitionOut,
        };
    });

    return {
        version: 1,
        seed: resolvedSeed,
        instrumental,
        duration: lyric ? lyric.programEnd : instrumentalDuration,
        lyricEndTime: lyric ? lyric.lyricEndTime : null,
        paragraphs,
        chorus: resolveHanabiChorusSpans(lines),
    };
};

/** 時刻 time 所在的段落序號（第一段之前算第一段，最後一段之後算最後一段）。 */
export const findHanabiParagraphIndexAtTime = (program: HanabiProgram, time: number) => {
    for (let index = program.paragraphs.length - 1; index >= 0; index -= 1) {
        if (time >= program.paragraphs[index]!.startTime) return index;
    }
    return 0;
};
