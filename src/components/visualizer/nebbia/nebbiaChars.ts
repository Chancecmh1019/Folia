import type { Line } from '../../../types';
import { buildLineGraphemeTimeline } from '../../../utils/lyrics/graphemeTiming';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import { segmentLyricWords } from '../../../utils/lyrics/wordSegmentation';
import { createVisualizerRng, hashVisualizerSeed } from '../visualizerSeedHash';

// src/components/visualizer/nebbia/nebbiaChars.ts
// 把 Folia 的歌詞行整理成霧箋要寫的逐字序列：每個字 { ch, t, d }，時間來自 Line.words（逐字時間軸），
// 認得的 emoji 換成 lucide 圖示記號 `icon:<名字>`（線稿可以直接當筆畫寫）；詞的分組走共用的分詞
// （使用者儲存的分詞優先），排版據此挑主詞。有的句子寫完順手畫一個主題圖示。

export interface NebbiaChar {
    /** 一個字素，或 `icon:<lucide 名>`。 */
    ch: string;
    t: number;
    d: number;
}

export interface NebbiaSourceLine {
    chars: NebbiaChar[];
    /** 一個詞一組字的下標，按順序；空格不在任何一組裡。 */
    words: number[][];
    t: number;
    end: number;
    /** 下一句開始的時間，最後一句是 Infinity。 */
    next: number;
    /** 片尾的曲名、歌手（nebbiaCredits.ts），歌詞沒有。 */
    credits?: 'title' | 'artist';
}

export const ICON_PREFIX = 'icon:';
export const isIconChar = (ch: string) => ch.startsWith(ICON_PREFIX);

// emoji → lucide 圖示（和商籟同一套線稿圖示）
const EMOJI_ICON: Record<string, string> = {
    '❤': 'Heart', '♥': 'Heart', '💗': 'Heart', '⭐': 'Star', '★': 'Star', '☆': 'Star', '🌙': 'Moon', '☀': 'Sun', '🌞': 'Sun',
    '🎵': 'Music', '♪': 'Music2', '🎶': 'Music', '🌸': 'Flower', '✿': 'Flower2', '🌷': 'Flower2', '✨': 'Sparkles',
    '☁': 'Cloud', '🌧': 'CloudRain', '☂': 'Umbrella', '☔': 'Umbrella', '🐱': 'Cat', '😊': 'Smile', '🙂': 'Smile',
    '❄': 'Snowflake', '🍃': 'Leaf', '🌿': 'Leaf', '🪶': 'Feather',
};
/** 主題沒有給圖示時，句尾隨手畫的圖示從這裡挑。 */
export const NEBBIA_DEFAULT_DOODLES = ['Heart', 'Star', 'Moon', 'Music', 'Flower', 'Sparkles', 'CloudRain', 'Umbrella', 'Smile', 'Leaf'];

/** 歌詞裡出現的 emoji 要用到的圖示名（換歌前先載入好）。 */
export const collectEmojiIcons = (lines: Line[]): string[] => {
    const out = new Set<string>();
    for (const line of lines) for (const ch of line.fullText.replace(/[️‍]/g, '')) if (EMOJI_ICON[ch]) out.add(EMOJI_ICON[ch]);
    return [...out];
};

const toChar = (grapheme: string) => {
    const bare = grapheme.replace(/[️‍]/g, '');
    return EMOJI_ICON[bare] ? ICON_PREFIX + EMOJI_ICON[bare] : bare;
};

// 分詞結果（按 UTF-16 偏移）對到字素下標上；純空白的段不成詞，每個圖示單獨成詞
const groupWords = (line: Line, graphemes: string[], chars: NebbiaChar[]): number[][] => {
    const starts: number[] = [];
    let offset = 0;
    for (const g of graphemes) { starts.push(offset); offset += g.length; }
    const indexAt = (unit: number) => {
        let k = 0;
        while (k + 1 < starts.length && starts[k + 1] <= unit) k += 1;
        return k;
    };
    const words: number[][] = [];
    for (const seg of segmentLyricWords(line)) {
        if (!seg.segment.trim()) continue;
        const from = indexAt(seg.index), to = indexAt(seg.index + seg.segment.length - 1);
        let run: number[] = [];
        for (let k = from; k <= to; k += 1) {
            if (!chars[k].ch.trim()) continue;
            if (isIconChar(chars[k].ch)) { if (run.length) words.push(run); words.push([k]); run = []; } else run.push(k);
        }
        if (run.length) words.push(run);
    }
    return words;
};

/**
 * 整首歌的逐字序列。seed 決定哪些句子句尾畫圖示、畫哪個；doodle 是機率；doodles 是可用的圖示名
 * （主題的，或預設的），空的時候不畫。
 */
export const buildNebbiaLines = (
    lines: Line[],
    seed: string | number,
    doodle: number,
    doodles: string[],
): NebbiaSourceLine[] => {
    const base = hashVisualizerSeed(String(seed));
    return lines.map((line, index) => {
        const timeline = buildLineGraphemeTimeline(line);
        const chars = timeline.map(g => ({ ch: toChar(g.char), t: g.startTime, d: Math.max(0, g.endTime - g.startTime) }));
        const words = groupWords(line, timeline.map(g => g.char), chars);
        const end = Math.max(line.startTime, getLineRenderEndTime(line));
        const next = lines[index + 1]?.startTime ?? Infinity;
        const rng = createVisualizerRng((base + Math.imul(index + 1, 977) + 31) >>> 0);
        const last = chars[chars.length - 1];
        if (last && doodles.length && !chars.some(c => isIconChar(c.ch)) && rng() < doodle) {
            const at = last.t + last.d;
            chars.push({ ch: ' ', t: at, d: 0 }, { ch: ICON_PREFIX + doodles[Math.floor(rng() * doodles.length)], t: at + 0.08, d: 1.1 });
            words.push([chars.length - 1]);
        }
        return { chars, words, t: line.startTime, end, next };
    });
};
