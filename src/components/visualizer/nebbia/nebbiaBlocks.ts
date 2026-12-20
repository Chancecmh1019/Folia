import { clamp } from './nebbiaConstants';
import { isIconChar, type NebbiaChar } from './nebbiaChars';
import { getNebbiaStrokeMedians } from './nebbiaStrokes';

// src/components/visualizer/nebbia/nebbiaBlocks.ts
// 霧箋排版的前半段，照商籟的思路（sonnetTypographyRoles.ts）：按「字數 + 時長」給詞打分，分最高的是主詞（hero）
// 放大，次高的副主詞（semi）略大，單字虛詞縮小；詞多的句子把相鄰的詞併成幾塊。塊可以橫排或豎排量尺寸
// （豎排時中日文逐字往下，拉丁詞整個轉 90°）。座標單位都是基準字號 1。

const CJK = /[぀-ヿ㐀-鿿豈-﫿가-힯]/;
const PUNCT = /^[，。、！？!?,.・…]$/;
// 豎排時要轉 90° 的字（長音、破折號、省略號）
const TURN_IN_VERTICAL = /^[ー—～〜…-]$/;
const PARTICLES = new Set([...'的了着过吗呢吧啊呀嘛之与和是也都就还又被把给のがをにはへとでやもねよなかしてたっ']);

export type Role = 'hero' | 'semi' | 'support' | 'particle';
export const ROLE_SCALE: Record<Role, number> = { hero: 2.0, semi: 1.35, support: 1, particle: 0.78 };
/** 快歌的主次差小一點，讀起來更穩。 */
export const ROLE_SCALE_FAST: Record<Role, number> = { hero: 1.55, semi: 1.18, support: 1, particle: 0.85 };
/** 同一行（列）裡詞和詞之間、行和行之間的空。 */
export const FLOW_GAP = 0.3;
export const STACK_GAP = 0.32;

export const isWideChar = (ch: string) => /[　-鿿＀-￯]/.test(ch);

/** 橫排時一個字佔的寬度（× 字號）。 */
export const advanceOf = (ch: string) => {
    if (isIconChar(ch)) return 1.1;
    if (ch === ' ') return 0.32;
    if (/[，。、・．]/.test(ch)) return 0.5;
    if (isWideChar(ch)) return 1;
    if (/[il.,'!|:;]/.test(ch)) return 0.3;
    if (/[mwMW]/.test(ch)) return 0.72;
    return 0.5;
};

/** 標點粘到前一個詞上；分詞器把一串片假名切開的（パ｜ラジクロロ）再並回去。 */
export const mergeWords = (chars: NebbiaChar[], words: number[][]): number[][] => {
    const out: number[][] = [];
    const kata = (w: number[]) => w.every(k => /^[゠-ヿ]$/.test(chars[k].ch));
    for (const w of words) {
        const last = out[out.length - 1];
        if (last && (w.every(k => PUNCT.test(chars[k].ch)) || (kata(w) && kata(last) && w[0] === last[last.length - 1] + 1))) last.push(...w);
        else out.push([...w]);
    }
    return out;
};

// 商籟同款打分：字數（最多 8）× 14 + 時長（最多 2.5 秒）× 18
const scoreWord = (chars: NebbiaChar[], w: number[]) => {
    const len = w.filter(k => chars[k].ch.trim()).length;
    const t0 = chars[w[0]].t, last = chars[w[w.length - 1]];
    return Math.min(len, 8) * 14 + clamp(last.t + last.d - t0, 0, 2.5) * 18;
};

/** 每個詞的角色：主詞一個；詞數 ≥ 4 時挑一個離主詞至少隔一個詞、分數 ≥ 主詞 35% 的副主詞；單字虛詞縮小。 */
export const assignRoles = (chars: NebbiaChar[], words: number[][]): Role[] => {
    const scores = words.map(w => scoreWord(chars, w));
    let hero = 0;
    scores.forEach((s, i) => { if (s > scores[hero]) hero = i; });
    let semi = -1;
    if (words.length >= 4) {
        words.forEach((w, i) => {
            if (i === hero || Math.abs(i - hero) < 2 || w.length < 2 || scores[i] < scores[hero] * 0.35) return;
            if (semi < 0 || scores[i] > scores[semi]) semi = i;
        });
    }
    return words.map((w, i) => {
        if (i === hero && words.length > 1) return 'hero';
        if (i === semi) return 'semi';
        if (w.length === 1 && PARTICLES.has(chars[w[0]].ch)) return 'particle';
        return 'support';
    });
};

export interface BlockWord { idx: number[]; scale: number; cjk: boolean }
export interface Block { role: Role; words: BlockWord[] }

const isCjkWord = (chars: NebbiaChar[], w: number[]) => w.every(k => CJK.test(chars[k].ch) || PUNCT.test(chars[k].ch));

/** 把詞併成至多 maxBlocks 塊：虛詞先併到前一塊；還多就把相鄰、都不是主次詞、合起來最短的兩塊並起來。 */
export const makeBlocks = (chars: NebbiaChar[], words: number[][], roles: Role[], scales: Record<Role, number>, maxBlocks: number): Block[] => {
    const blocks: Block[] = [];
    words.forEach((w, i) => {
        const role = roles[i], word = { idx: w, scale: scales[role], cjk: isCjkWord(chars, w) };
        const last = blocks[blocks.length - 1];
        if (role === 'particle' && last && last.role !== 'hero' && last.role !== 'semi') last.words.push(word);
        else blocks.push({ role, words: [word] });
    });
    const len = (b: Block) => b.words.reduce((s, w) => s + w.idx.length, 0);
    const strong = (b: Block) => b.role === 'hero' || b.role === 'semi';
    while (blocks.length > maxBlocks) {
        let bi = -1, bl = Infinity;
        for (let i = 0; i < blocks.length - 1; i += 1) {
            if (strong(blocks[i]) || strong(blocks[i + 1])) continue;
            if (len(blocks[i]) + len(blocks[i + 1]) < bl) { bl = len(blocks[i]) + len(blocks[i + 1]); bi = i; }
        }
        if (bi < 0) break;
        blocks[bi] = { role: 'support', words: [...blocks[bi].words, ...blocks[bi + 1].words] };
        blocks.splice(bi + 1, 1);
    }
    return blocks;
};

export interface MeasureItem { k: number; off: number; s: number; rot: number; punct: boolean }
export interface Measured { dir: 'h' | 'v'; items: MeasureItem[]; w: number; h: number }
export interface PlacedItem { k: number; x: number; y: number; s: number; rot: number }

const gapOf = (a: BlockWord, b: BlockWord) => (a.cjk && b.cjk ? 0.04 : 0.24);

/**
 * 筆畫多的字單獨放大（10 筆起，19 筆以上到 1.25 倍），字號小也看得清；本來就大的詞（主詞）放大得少。
 * 只看筆順資料裡的筆數：沒有資料的字（拉丁字母、資料還沒載入）不放大。
 */
const complexScale = (ch: string, scale: number) => {
    const n = getNebbiaStrokeMedians(ch)?.length ?? 0;
    return 1 + 0.25 * clamp((n - 9) / 10) / Math.max(1, scale);
};

/** 量一塊：'h' 橫排，'v' 豎排。items 是沿排列方向各字的偏移。 */
export const measureBlock = (block: Block, chars: NebbiaChar[], dir: 'h' | 'v'): Measured => {
    const items: MeasureItem[] = [];
    let pen = 0, thick = 0;
    block.words.forEach((w, wi) => {
        if (wi > 0) pen += gapOf(block.words[wi - 1], w) * (dir === 'v' && w.cjk ? 0 : 1);
        for (const k of w.idx) {
            const ch = chars[k].ch;
            const vertCjk = dir === 'v' && w.cjk;
            const a = vertCjk ? (PUNCT.test(ch) ? 0.55 : 1.02) : advanceOf(ch);
            const rot = dir === 'v' && (!w.cjk || TURN_IN_VERTICAL.test(ch)) ? Math.PI / 2 : 0;
            const s = w.scale * (w.cjk ? complexScale(ch, w.scale) : 1);
            items.push({ k, off: pen + a * s / 2, s, rot, punct: vertCjk && PUNCT.test(ch) });
            pen += a * s;
            thick = Math.max(thick, s);
        }
    });
    return dir === 'h' ? { dir, items, w: pen, h: thick } : { dir, items, w: thick, h: pen };
};

/** 量好的塊放到中心 (cx, cy)：橫排底邊對齊，豎排中線對齊，豎排的句讀點放在格子右上。 */
export const emitBlock = (m: Measured, cx: number, cy: number, out: PlacedItem[]) => {
    for (const it of m.items) {
        if (m.dir === 'h') out.push({ k: it.k, x: cx - m.w / 2 + it.off, y: cy + m.h / 2 - it.s / 2, s: it.s, rot: 0 });
        else out.push({ k: it.k, x: cx + (it.punct ? it.s * 0.3 : 0), y: cy - m.h / 2 + it.off - (it.punct ? it.s * 0.2 : 0), s: it.s, rot: it.rot });
    }
};

export const hasTurned = (m: Measured) => (m.items.some(it => it.rot) ? 1 : 0);
