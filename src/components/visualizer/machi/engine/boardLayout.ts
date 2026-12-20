import type { Line } from '../../../../types';
import { buildLineGraphemeTimeline } from '../../../../utils/lyrics/graphemeTiming';

// src/components/visualizer/machi/engine/boardLayout.ts
// 屋頂廣告塔字面的排版與逐字點亮：把一行歌詞按字面寬高排成 1–3 行（取字最大的那種，行數多了略扣分），
// 記下每個字的 [x0, x1] 和它的唱起、唱完時間；每幀按時間求每一行亮到哪個 x。字的時間來自
// buildLineGraphemeTimeline（parser 的逐詞時間拆到字），不靠字串搜尋猜。測量函式由呼叫方給（Canvas 或測試裡的假測量）。

/** 按參考字號量一段字的寬度（畫素）。 */
export type MachiMeasure = (text: string) => number;

export interface MachiBoardGlyph {
    text: string;
    /** 在 fullText 裡的 UTF-16 起止下標（關鍵詞著色按字元範圍匹配）。 */
    offset: number;
    length: number;
    x0: number;
    x1: number;
    startTime: number;
    endTime: number;
}

export interface MachiBoardRow {
    glyphs: MachiBoardGlyph[];
    /** 這一行的字號（曲名卡的兩行不一樣大）。 */
    fontPx: number;
    /** 這一行的基線中心 y（畫素，字面半張圖裡從上往下）。 */
    centerY: number;
    /** 行的上下界（畫素），著色器按它判斷一個畫素屬於哪一行。 */
    top: number;
    bottom: number;
}

export interface MachiBoardLayout {
    fontPx: number;
    rows: MachiBoardRow[];
    width: number;
    height: number;
}

export interface MachiBoardBox {
    width: number;
    height: number;
    /** 左右留白佔寬度的比例。 */
    paddingX: number;
    /** 測量時用的參考字號。 */
    referencePx: number;
}

const MAX_ROWS = 3;
/** 一行字高佔字面高的上限（單行時字也不會頂滿）。 */
const SINGLE_ROW_FILL = 0.56;
const LINE_GAP = 1.22;
/** 行數多了略扣分：同樣大的字，少一行更好讀。 */
const ROW_PENALTY = [1, 0.94, 0.84];

const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** 不該出現在行首的標點：併到前一個字上。 */
const STICKY_PUNCTUATION = /^[，。、！？；：,.!?;:」』）)\]】〉》…~～ー]+$/u;

interface Token {
    glyphs: { text: string; offset: number; startTime: number; endTime: number }[];
}

/** 一行歌詞 → 斷行單位：中日韓字一個字一個單位，拉丁詞連同後面的空格一個單位，行首禁則標點併到前面。 */
const tokenize = (line: Line): Token[] => {
    const timeline = buildLineGraphemeTimeline(line);
    const tokens: Token[] = [];
    let current: Token | null = null;
    let offset = 0;
    timeline.forEach(entry => {
        const glyph = { text: entry.char, offset, startTime: entry.startTime, endTime: entry.endTime };
        offset += entry.char.length;
        const isSpace = /^\s+$/u.test(entry.char);
        const isCjk = CJK_PATTERN.test(entry.char);
        if (STICKY_PUNCTUATION.test(entry.char) && tokens.length > 0 && !current) {
            tokens[tokens.length - 1]!.glyphs.push(glyph);
            return;
        }
        if (isCjk) {
            if (current) tokens.push(current);
            current = null;
            tokens.push({ glyphs: [glyph] });
            return;
        }
        if (!current) current = { glyphs: [] };
        current.glyphs.push(glyph);
        if (isSpace) {
            tokens.push(current);
            current = null;
        }
    });
    if (current) tokens.push(current);
    return tokens.filter(token => token.glyphs.length > 0);
};

const tokenText = (token: Token) => token.glyphs.map(glyph => glyph.text).join('');

/** 去掉行尾空格後的寬度（行尾空格不佔排版）。 */
const rowWidth = (tokens: Token[], measure: MachiMeasure) => measure(tokens.map(tokenText).join('').trimEnd());

/** 把單位分成 rows 行，儘量等寬（貪心：每行裝到接近總寬 / 行數）。 */
const splitRows = (tokens: Token[], rows: number, measure: MachiMeasure): Token[][] => {
    if (rows <= 1 || tokens.length <= 1) return [tokens];
    const total = rowWidth(tokens, measure);
    const target = total / rows;
    const result: Token[][] = [];
    let current: Token[] = [];
    tokens.forEach((token, index) => {
        const remainingRows = rows - result.length;
        const remainingTokens = tokens.length - index;
        const next = [...current, token];
        if (current.length > 0 && remainingRows > 1 && rowWidth(next, measure) > target * 1.04 && remainingTokens >= remainingRows - 1) {
            // 放進去超了：看放不放這一個更接近目標。
            const without = rowWidth(current, measure);
            const withIt = rowWidth(next, measure);
            if (Math.abs(withIt - target) < Math.abs(without - target) && remainingTokens > remainingRows - 1) {
                result.push(next);
                current = [];
                return;
            }
            result.push(current);
            current = [token];
            return;
        }
        current = next;
    });
    if (current.length > 0) result.push(current);
    return result;
};

/** 一行歌詞在字面上的排版：1–3 行裡挑字最大的（行數多扣分）。 */
export const layoutMachiBoardLine = (line: Line, box: MachiBoardBox, measure: MachiMeasure): MachiBoardLayout => {
    const tokens = tokenize(line);
    const usableWidth = box.width * (1 - box.paddingX * 2);
    let best: { rows: Token[][]; fontPx: number; score: number } | null = null;
    for (let rows = 1; rows <= MAX_ROWS; rows += 1) {
        if (rows > tokens.length) break;
        const split = splitRows(tokens, rows, measure);
        const widest = Math.max(1, ...split.map(row => rowWidth(row, measure)));
        const byWidth = (usableWidth / widest) * box.referencePx;
        const byHeight = rows === 1 ? box.height * SINGLE_ROW_FILL : box.height * 0.86 / (split.length * LINE_GAP);
        const fontPx = Math.min(byWidth, byHeight);
        const score = fontPx * ROW_PENALTY[split.length - 1]!;
        if (!best || score > best.score) best = { rows: split, fontPx, score };
    }
    if (!best) return { fontPx: box.height * 0.4, rows: [], width: box.width, height: box.height };
    return placeRows(best.rows, best.fontPx, box, measure);
};

/** 按字號把各行居中擺好，量出每個字的 x 區間。 */
const placeRows = (rows: Token[][], fontPx: number, box: MachiBoardBox, measure: MachiMeasure): MachiBoardLayout => {
    const scale = fontPx / box.referencePx;
    const lineHeight = fontPx * LINE_GAP;
    const blockHeight = lineHeight * rows.length;
    const firstCenter = box.height / 2 - blockHeight / 2 + lineHeight / 2;
    return {
        fontPx,
        width: box.width,
        height: box.height,
        rows: rows.map((tokens, rowIndex) => {
            const glyphs = tokens.flatMap(token => token.glyphs);
            const text = glyphs.map(glyph => glyph.text).join('');
            const width = measure(text.trimEnd()) * scale;
            const left = (box.width - width) / 2;
            let prefix = '';
            const placed = glyphs.map(glyph => {
                const x0 = left + measure(prefix) * scale;
                prefix += glyph.text;
                const x1 = left + measure(prefix) * scale;
                return { ...glyph, length: glyph.text.length, x0, x1 };
            });
            const centerY = firstCenter + rowIndex * lineHeight;
            return { glyphs: placed, fontPx, centerY, top: centerY - lineHeight / 2, bottom: centerY + lineHeight / 2 };
        }),
    };
};

/** 曲名卡（間奏、純音樂、沒開顯示歌詞時）：主標題一行（放不下縮字），副標題小一號。 */
export const layoutMachiBoardCard = (
    title: string,
    subtitle: string,
    box: MachiBoardBox,
    measure: MachiMeasure,
): MachiBoardLayout => {
    const usableWidth = box.width * (1 - box.paddingX * 2);
    const titleFont = Math.min(box.height * (subtitle ? 0.4 : 0.5), (usableWidth / Math.max(1, measure(title))) * box.referencePx);
    const subtitleFont = subtitle ? Math.min(titleFont * 0.52, (usableWidth / Math.max(1, measure(subtitle))) * box.referencePx) : 0;
    const rows: MachiBoardRow[] = [];
    const totalHeight = titleFont * 1.15 + (subtitle ? subtitleFont * 1.4 : 0);
    let y = box.height / 2 - totalHeight / 2;
    const row = (text: string, fontPx: number) => {
        const scale = fontPx / box.referencePx;
        const width = measure(text) * scale;
        const left = (box.width - width) / 2;
        const height = fontPx * (rows.length === 0 ? 1.15 : 1.4);
        const centerY = y + height / 2;
        rows.push({
            glyphs: [{ text, offset: 0, length: text.length, x0: left, x1: left + width, startTime: -Infinity, endTime: -Infinity }],
            fontPx,
            centerY,
            top: y,
            bottom: y + height,
        });
        y += height;
    };
    row(title, titleFont);
    if (subtitle) row(subtitle, subtitleFont);
    return { fontPx: titleFont, rows, width: box.width, height: box.height };
};

/**
 * 時刻 time 每一行亮到的 x（畫素）。字在 [startTime, endTime] 裡從左往右掃亮，唱完的字全亮；
 * 一行裡按字的順序走，遇到還沒開始的字就停。結果對時間單調不減。
 */
export const resolveMachiBoardReveal = (layout: MachiBoardLayout, time: number): number[] => layout.rows.map(row => {
    let lit = row.glyphs[0]?.x0 ?? 0;
    for (const glyph of row.glyphs) {
        if (time >= glyph.endTime) {
            lit = glyph.x1;
            continue;
        }
        if (time > glyph.startTime) {
            const span = Math.max(1e-3, glyph.endTime - glyph.startTime);
            lit = glyph.x0 + (glyph.x1 - glyph.x0) * Math.min(1, (time - glyph.startTime) / span);
        }
        break;
    }
    return lit;
});
