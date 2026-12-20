// Copyright (c) 2026 chthollyphile
import type { Line, Word } from '../../../types';
import { splitLyricGraphemes } from '../../../utils/lyrics/graphemeTiming';
import { segmentLyricWords } from '../../../utils/lyrics/wordSegmentation';
import type { ParagraphKind, StructureLine } from '../paragraphStructure';
import type { Mood } from './hanabiKernel';
import { createRng } from './hanabiRandom';
import { burstPreset, HANABI_KINDS, profileOf } from './catalog';
import type { BlockStyle, BurstKind, EnterFx, HanabiProfile } from './types';

// src/components/visualizer/hanabi/program.ts
// 花火的編譯：切塊（一行一個鏡頭，太長的行在詞邊界切開；行間長空隙出間奏鏡頭）與選預設。純資料，不碰 Pixi。
// 與 lumisynth 的差別：folia 沒有編輯器，選預設沒有鎖定、風格庫偏好與顯式 energy，全按段落性質自動挑。

export interface HanabiSlice {
    lineIndex: number;
    /** 行內文字偏移（UTF-16），[start, end)。 */
    startOffset: number;
    endOffset: number;
}

export interface HanabiShot {
    id: string;
    kind: string;
    /** 覆蓋的文字（一般一段；別的包轉來的鏡頭可能跨兩行）；間奏鏡頭為空。 */
    slices: HanabiSlice[];
    startTime: number;
    endTime: number;
    lyricEndTime: number;
    isBridge: boolean;
    /** 元件（不寫 = 預設預設）。typography 是借用哪個預設的文書處理（排法、字號、色塊、逐字動畫）。 */
    typography?: string;
    block?: BlockStyle;
    enter?: EnterFx;
    burst?: BurstKind;
    /** 跨包借排版的宿主：這個鏡頭的字由別的包排，自己的字隱去，煙花與裝飾照常。 */
    textHidden?: true;
}

export interface HanabiParagraph {
    id: string;
    startTime: number;
    endTime: number;
    /** 單元涉及的歌詞行（全曲行序號）與行本身。 */
    lineIndices: number[];
    lines: Line[];
    shots: HanabiShot[];
    transitionOut: { kind: string; startTime: number; endTime: number } | null;
}

export interface HanabiChain {
    /** 最近用過的預設（新的在後）。 */
    recent: string[];
    family: string | null;
}

export interface HanabiParams {
    /** 行與行之間空隙不少於這麼多秒出間奏鏡頭。 */
    bridgeGap: number;
    /** 一行超過這麼多個字就在詞邊界切成兩三個鏡頭。 */
    maxChars: number;
    /** 一行長於這麼多秒也切開。 */
    maxLineSeconds: number;
}

export const DEFAULT_HANABI_PARAMS: HanabiParams = {
    bridgeGap: 3,
    maxChars: 18,
    maxLineSeconds: 6,
};

/** 一行裡的一個詞（切鏡頭的邊界）：行內偏移與時間。 */
export interface HanabiSegment {
    startOffset: number;
    endOffset: number;
    startTime: number;
    endTime: number;
}

/** 最近用過的幾個預設不馬上再用。 */
const RECENT = 6;
/** 間奏（スターマイン / 千輪）偏向的族。 */
const BRIDGE_FAMILIES = ['senrin', 'uchiage', 'kiku', 'shakudama'];
/** 行唱完到間奏開始留的餘韻（秒）。 */
const BRIDGE_TAIL = 0.6;
/** 一行最多切成幾個鏡頭。 */
const MAX_PIECES = 3;

const MOODS_BY_KIND: Record<ParagraphKind, Mood[] | null> = {
    chorus: ['loud', 'neutral'],
    lift: ['loud', 'neutral'],
    verse: ['neutral', 'quiet'],
    breath: ['quiet', 'neutral'],
    outro: ['quiet', 'neutral'],
    break: null,
};

// ─── 分詞與切片 ─────────────────────────────────────────────────────────

/** 逐字時間裡的詞在 fullText 裡的位置；對不上返回 null。 */
const locateWords = (line: Line): Array<{ word: Word; start: number; end: number }> | null => {
    const text = line.fullText;
    const located: Array<{ word: Word; start: number; end: number }> = [];
    let cursor = 0;
    for (const word of line.words ?? []) {
        if (!word.text) continue;
        const index = text.indexOf(word.text, cursor);
        if (index < 0) return null;
        located.push({ word, start: index, end: index + word.text.length });
        cursor = index + word.text.length;
    }
    return located.length > 0 ? located : null;
};

const hasLetters = (text: string) => /[\p{L}\p{N}]/u.test(text);

/**
 * 把一行切成詞（切長行的邊界）：有逐字時間就用逐字時間的詞，否則用應用的分詞（手動分詞 → icu-folia →
 * Intl.Segmenter，與文字排版同一份），時間按文字偏移在整行裡線性分配。空白與標點並進前一個詞。
 */
export const segmentHanabiLine = (line: Line): HanabiSegment[] => {
    const text = line.fullText;
    const located = locateWords(line);
    if (located && located.length >= 2) {
        return located.map(({ word, start, end }) => ({ startOffset: start, endOffset: end, startTime: word.startTime, endTime: word.endTime }));
    }
    const pieces = segmentLyricWords(line).map(({ segment, index }) => ({ start: index, end: index + segment.length, text: segment }));
    const merged: Array<{ start: number; end: number }> = [];
    for (const piece of pieces) {
        const last = merged.at(-1);
        if (last && !hasLetters(piece.text)) last.end = piece.end;
        else merged.push({ start: piece.start, end: piece.end });
    }
    const length = Math.max(text.length, 1);
    const timeAt = (offset: number) => line.startTime + (line.endTime - line.startTime) * (offset / length);
    return merged.map(({ start, end }) => ({ startOffset: start, endOffset: end, startTime: timeAt(start), endTime: timeAt(end) }));
};

/** 一行在 [start, end) 這段文字上的切片：詞按偏移裁開，時間按比例分配。整行時原樣返回。 */
export const sliceLine = (line: Line, startOffset: number, endOffset: number): Line => {
    const text = line.fullText;
    const start = Math.max(0, Math.min(startOffset, text.length));
    const end = Math.max(start, Math.min(endOffset, text.length));
    if (start === 0 && end === text.length) return line;
    const located = locateWords(line) ?? [{ word: { text, startTime: line.startTime, endTime: line.endTime }, start: 0, end: text.length }];
    const words: Word[] = [];
    for (const { word, start: ws, end: we } of located) {
        const from = Math.max(ws, start);
        const to = Math.min(we, end);
        if (to <= from) continue;
        const span = Math.max(we - ws, 1);
        const duration = word.endTime - word.startTime;
        words.push({
            text: text.slice(from, to),
            startTime: word.startTime + duration * ((from - ws) / span),
            endTime: word.startTime + duration * ((to - ws) / span),
        });
    }
    const fullText = text.slice(start, end);
    if (words.length === 0) {
        const length = Math.max(text.length, 1);
        const timeAt = (offset: number) => line.startTime + (line.endTime - line.startTime) * (offset / length);
        words.push({ text: fullText, startTime: timeAt(start), endTime: timeAt(end) });
    }
    return {
        ...line,
        fullText,
        words,
        startTime: words[0]!.startTime,
        endTime: words.at(-1)!.endTime,
        translation: undefined,
        romanization: undefined,
    };
};

/** 鏡頭的文字：切片拼成一行（跨行的切片之間加一個空格）。間奏返回 null。 */
export const shotLine = (lines: ReadonlyMap<number, Line>, slices: readonly HanabiSlice[]): Line | null => {
    const parts = slices
        .map(slice => {
            const line = lines.get(slice.lineIndex);
            return line ? sliceLine(line, slice.startOffset, slice.endOffset) : null;
        })
        .filter((line): line is Line => line !== null && line.fullText.trim().length > 0);
    if (parts.length === 0) return null;
    if (parts.length === 1) return parts[0]!;
    const words: Word[] = [];
    parts.forEach((part, index) => {
        if (index > 0) {
            const gapAt = words.at(-1)!.endTime;
            words.push({ text: ' ', startTime: gapAt, endTime: Math.max(gapAt, part.startTime) });
        }
        words.push(...part.words);
    });
    return {
        ...parts[0]!,
        fullText: words.map(word => word.text).join(''),
        words,
        startTime: parts[0]!.startTime,
        endTime: Math.max(...parts.map(part => part.endTime)),
    };
};

const visibleLength = (text: string) => splitLyricGraphemes(text).filter(grapheme => grapheme.trim().length > 0).length;

export interface LinePiece {
    slice: HanabiSlice;
    startTime: number;
    lyricEndTime: number;
}

/** 一行 → 1–3 段：超過 maxChars 個字或 maxLineSeconds 秒時，在最接近等分處的詞邊界切開。 */
export const splitLine = (unified: StructureLine, params: HanabiParams): LinePiece[] => {
    const { line } = unified;
    const text = line.fullText;
    const whole: LinePiece[] = [{
        slice: { lineIndex: unified.sourceIndex, startOffset: 0, endOffset: text.length },
        startTime: line.startTime,
        lyricEndTime: unified.renderEndTime,
    }];
    const count = visibleLength(text);
    const duration = line.endTime - line.startTime;
    const maxChars = Math.max(4, params.maxChars);
    const maxSeconds = Math.max(1, params.maxLineSeconds);
    if (count <= maxChars && duration <= maxSeconds) return whole;
    const segments = segmentHanabiLine(line);
    const pieces = Math.min(MAX_PIECES, segments.length, Math.max(2, Math.ceil(Math.max(count / maxChars, duration / maxSeconds))));
    if (pieces < 2) return whole;
    // 可切的位置：第 j 個詞之後（下一個詞的起點）。
    const cuts: number[] = [];
    let after = -1;
    for (let k = 1; k < pieces; k += 1) {
        const target = (text.length * k) / pieces;
        let best = -1;
        // 給後面的切口留位置。
        for (let j = after + 1; j <= segments.length - 1 - (pieces - k); j += 1) {
            const offset = segments[j + 1]!.startOffset;
            if (best < 0 || Math.abs(offset - target) < Math.abs(segments[best + 1]!.startOffset - target)) best = j;
        }
        if (best < 0) break;
        cuts.push(best);
        after = best;
    }
    if (cuts.length === 0) return whole;
    const bounds = [-1, ...cuts, segments.length - 1];
    const result: LinePiece[] = [];
    for (let k = 0; k < bounds.length - 1; k += 1) {
        const first = segments[bounds[k]! + 1]!;
        const last = segments[bounds[k + 1]!]!;
        const isFirst = k === 0;
        const isLast = k === bounds.length - 2;
        result.push({
            slice: {
                lineIndex: unified.sourceIndex,
                startOffset: isFirst ? 0 : first.startOffset,
                endOffset: isLast ? text.length : segments[bounds[k + 1]! + 1]!.startOffset,
            },
            startTime: isFirst ? line.startTime : first.startTime,
            lyricEndTime: isLast ? unified.renderEndTime : last.endTime,
        });
    }
    return result;
};

export interface PlannedShot {
    slices: HanabiSlice[];
    /** 該行上的第幾個鏡頭（`s<n>`）；間奏為 null。 */
    slot: string | null;
    startTime: number;
    endTime: number;
    lyricEndTime: number;
    isBridge: boolean;
}

/**
 * 鏡頭的時間：一段一個鏡頭，從它的第一個字開始（段首鏡頭從段落開始），到下一個鏡頭開始為止，首尾相接；
 * 行後的空隙不少於 bridgeGap 時，鏡頭在唱完後 0.6 秒收住，空隙交給間奏鏡頭。
 */
export const planShots = (
    lines: readonly StructureLine[],
    paragraphStart: number,
    paragraphEnd: number,
    params: HanabiParams,
): PlannedShot[] => {
    const pieces = lines.flatMap(line => splitLine(line, params).map((piece, index) => ({ ...piece, slot: `s${index}` })));
    const shots: PlannedShot[] = [];
    let cursor = pieces.length > 0 ? Math.min(paragraphStart, pieces[0]!.startTime) : paragraphStart;
    pieces.forEach((piece, index) => {
        const start = cursor;
        const nextStart = Math.max(pieces[index + 1]?.startTime ?? paragraphEnd, start + 0.05);
        const lyricEnd = piece.lyricEndTime;
        if (index < pieces.length - 1 && nextStart - lyricEnd >= params.bridgeGap) {
            const end = Math.max(start + 0.05, lyricEnd + BRIDGE_TAIL);
            shots.push({ slices: [piece.slice], slot: piece.slot, startTime: start, endTime: end, lyricEndTime: lyricEnd, isBridge: false });
            shots.push({ slices: [], slot: null, startTime: end, endTime: nextStart, lyricEndTime: nextStart, isBridge: true });
        } else {
            const end = index < pieces.length - 1 ? nextStart : Math.max(nextStart, lyricEnd);
            shots.push({ slices: [piece.slice], slot: piece.slot, startTime: start, endTime: end, lyricEndTime: Math.min(lyricEnd, end), isBridge: false });
        }
        cursor = shots.at(-1)!.endTime;
    });
    if (pieces.length === 0 && paragraphEnd > paragraphStart) {
        shots.push({ slices: [], slot: null, startTime: paragraphStart, endTime: paragraphEnd, lyricEndTime: paragraphEnd, isBridge: true });
    }
    return shots;
};

// ─── 選預設 ─────────────────────────────────────────────────────────────

/**
 * 選預設：全部預設 → 間奏偏向的族 → 段落性質對應的 mood → 避開最近用過的與上一個的族；每一步篩空了就不收。
 */
export const castShot = (options: {
    seed: string;
    paragraphIndex: number;
    shotIndex: number;
    kind: ParagraphKind;
    isBridge: boolean;
    chain: HanabiChain;
}): string => {
    const { chain } = options;
    let candidates: readonly string[] = HANABI_KINDS;
    const narrow = (keep: (kind: string) => boolean) => {
        const next = candidates.filter(keep);
        if (next.length > 0) candidates = next;
    };
    const moods = MOODS_BY_KIND[options.kind];
    if (options.isBridge) narrow(kind => BRIDGE_FAMILIES.includes(profileOf(kind).family));
    if (moods) narrow(kind => moods.includes(profileOf(kind).mood));
    narrow(kind => !chain.recent.includes(kind));
    if (chain.family) narrow(kind => profileOf(kind).family !== chain.family);
    const random = createRng(`${options.seed}:${options.paragraphIndex}:${options.shotIndex}:hanabi-cast`);
    return candidates[Math.floor(random() * candidates.length)]!;
};

/** 選定之後更新 chain（跨段落保留）。 */
export const advanceChain = (chain: HanabiChain, kind: string) => {
    chain.recent = [...chain.recent, kind].slice(-RECENT);
    chain.family = profileOf(kind).family;
};

/** 鏡頭的預設套上逐鏡頭的元件（色塊、入場、主煙花種類）。 */
/** 鏡頭的文書處理：排版元件指向的預設的 text，再套上色塊與入場元件。 */
export const shotText = (shot: Pick<HanabiShot, 'kind' | 'typography' | 'block' | 'enter'>) => {
    const text = profileOf(shot.typography ?? shot.kind).text;
    const block = shot.block ?? text.block;
    const enter = shot.enter ?? text.enter;
    return block === text.block && enter === text.enter ? text : { ...text, block, enter };
};

export const resolveShotProfile = (shot: Pick<HanabiShot, 'kind' | 'typography' | 'block' | 'enter' | 'burst'>): HanabiProfile => {
    const base = profileOf(shot.kind);
    const text = shotText(shot);
    const burst = shot.burst && shot.burst !== base.burst?.kind ? burstPreset(shot.burst, base.burst?.colors) : base.burst;
    if (text === base.text && burst === base.burst) return base;
    return { ...base, text, burst };
};
