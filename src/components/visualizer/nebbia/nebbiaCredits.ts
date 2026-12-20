import type { NebbiaChar, NebbiaSourceLine } from './nebbiaChars';

// src/components/visualizer/nebbia/nebbiaCredits.ts
// 霧箋的片尾：最後一句唱完一會兒，前面的句子都起霧散掉，在玻璃正中手寫出曲名，下面小一點寫歌手，
// 寫完一直留著。這裡把曲名、歌手做成兩句額外的歌詞（`credits` 標記），排版（nebbiaLayout.ts 的
// creditsCandidate）、書寫節奏和不起霧（nebbiaScene.ts）各自按這個標記處理。

/** 最後一句唱完後多久開寫曲名。 */
export const CREDITS_DELAY = 2.5;

const graphemes = (text: string): string[] => {
    const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
    return seg ? [...seg.segment(text)].map(s => s.segment) : [...text];
};

/**
 * 一段文字的詞：按 Intl 分詞（中日文曲名中間沒有空格，只按空格切會只有一塊，排版就沒法分兩行），
 * 沒有分詞器時按空格切。返回每個詞的字素下標。
 */
const wordsOf = (text: string, chars: string[]): number[][] => {
    const starts: number[] = [];
    let offset = 0;
    for (const g of chars) { starts.push(offset); offset += g.length; }
    const words: number[][] = [];
    const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
    const pieces = seg ? [...seg.segment(text)].map(p => ({ at: p.index, text: p.segment }))
        : [...text.matchAll(/\S+/g)].map(m => ({ at: m.index ?? 0, text: m[0] }));
    for (const p of pieces) {
        if (!p.text.trim()) continue;
        const run = starts.flatMap((u, i) => (u >= p.at && u < p.at + p.text.length && chars[i].trim() ? [i] : []));
        if (run.length) words.push(run);
    }
    return words;
};

/** 一段文字做成一句：字間隔開一點時間（真正的書寫節奏由場景排）。 */
const creditLine = (text: string, t: number, credits: 'title' | 'artist'): NebbiaSourceLine => {
    const gs = graphemes(text);
    const chars: NebbiaChar[] = gs.map((ch, i) => ({ ch, t: t + i * 0.1, d: 0.5 }));
    const last = chars[chars.length - 1];
    return { chars, words: wordsOf(text, gs), t, end: last ? last.t + last.d : t, next: Infinity, credits };
};

/** 在整首歌詞後面接上片尾兩句（沒有歌詞或沒有曲名時不加）。歌手寫在曲名寫完之後，由場景對齊。 */
export const appendNebbiaCredits = (source: NebbiaSourceLine[], title?: string | null, artist?: string | null): NebbiaSourceLine[] => {
    const name = title?.trim();
    if (!source.length || !name) return source;
    const at = Math.max(...source.map(l => l.end)) + CREDITS_DELAY;
    const out = source.map((l, i) => (i === source.length - 1 ? { ...l, next: Math.min(l.next, at) } : l));
    const titleLine = creditLine(name, at, 'title');
    out.push(titleLine);
    const by = artist?.trim();
    if (by) {
        // 兩句的 next 都留 Infinity：書寫不趕時間，按自然速度寫
        out.push(creditLine(by, titleLine.end + 0.2, 'artist'));
    }
    return out;
};
