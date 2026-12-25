import { clamp, NEBBIA_FIXED, smooth } from './nebbiaConstants';
import { isIconChar, type NebbiaChar, type NebbiaSourceLine } from './nebbiaChars';
import { isWideChar } from './nebbiaBlocks';
import { pointAt, warpGlyph, type NebbiaGlyphCache, type Glyph } from './nebbiaGlyphs';
import { layoutNebbiaSong } from './nebbiaLayout';
import type { NebbiaBreath } from './nebbiaBreath';
import type { NebbiaWipe } from './nebbiaWipe';
import type { NebbiaTuning } from './types';
import { createVisualizerRng, hashVisualizerSeed } from '../visualizerSeedHash';

// src/components/visualizer/nebbia/nebbiaScene.ts
// 一首歌在霧箋上的全部安排：每個字的位置、變形後的字形、擦痕邊的水珠和下淌的水珠、出現方式（手寫或透出）；
// 每句的淡出方式和「讓位」時刻（後面某句要寫到這句的位置、而這句還沒被霧吞掉時，這句提前快速起霧，
// 屏上滿了來不及的就哈一口氣蓋掉，nebbiaBreath.ts）。
// 只由歌詞、tuning 和螢幕尺寸決定；每幀怎麼畫在 nebbiaMask.ts。

export interface Bead { s: number; x: number; y: number; nx: number; ny: number; r: number; j: number }
export interface Drip { delay: number; len: number; dur: number; r: number; seed: number }
export interface LaidChar extends NebbiaChar {
    x: number; y: number; s: number; rot: number;
    /** 手寫變形後的字形；空格、畫不出來的字沒有。 */
    glyph: Glyph | null;
    /** 变形前的字形：重排时已经开写的句子沿用它（字体笔画晚到时不让屏上的字变样）。 */
    base: Glyph | null;
    beads: Bead[][];
    drips: (Drip | null)[];
    ends: { h: number; j: number }[];
    /** 慢慢顯現用幾秒；0 = 手指書寫。 */
    appearDur: number;
    /** 手指書寫的開始時刻和用時（不早於開唱，前一個字寫完才輪到它），見 applyAppear。 */
    wt: number; wd: number;
}
export interface LaidLine {
    chars: LaidChar[];
    t: number; end: number; next: number;
    mode: 'fog' | 'fingers';
    /** 開始起霧（或手指抹除）的時刻：屏上還空著時比 fogStartOf 晚，見 buildNebbiaScene。 */
    fogAt: number;
    yieldAt: number;
    /** 手指抹除的幾何，第一次用到時才建（undefined = 還沒建，null = 沒有可抹的字）。 */
    wipe?: NebbiaWipe | null;
    /**
     * 讓位時還沒消失：屏上滿了、後面那句要寫到這裡，就對著這句哈一口氣把它蓋掉（nebbiaBreath.ts）。
     * breathAt 是開始哈的時刻（Infinity = 不用哈），breathUntil 是白氣開始散的時刻（後面那句唱完再留一會兒）。
     */
    breathAt: number;
    breathUntil: number;
    /** 這口氣鼓開用幾秒：一般是 breathSpread，擠的時候收短（舊句寫完至少留 YIELD_READ 秒、新句開寫前已經鼓開）。 */
    breathDur: number;
    /** 出現方式選到「哈氣後書寫」的：開寫前對著自己的位置哈一口氣（Infinity = 不哈），白氣留到 appearBreathUntil 再散。 */
    appearBreathAt: number;
    appearBreathUntil: number;
    /** 哈氣的白氣，第一次用到時才建（undefined = 還沒建，null = 沒有字）。 */
    breath?: NebbiaBreath | null;
}

/** 一句的消失方式：兩種都開就按種子隨機。 */
const lineModeOf = (fade: NebbiaTuning['fade'], idx: number, seed: number): 'fog' | 'fingers' => (
    fade.length === 1 ? fade[0] : (createVisualizerRng((seed + idx * 977 + 3) >>> 0)() < 0.5 ? 'fog' : 'fingers')
);
/** 寫完後開始起霧的時刻：下一句開始（最多唱完 6 秒）後再保持 hold 秒。 */
export const fogStartOf = (end: number, next: number, hold: number) => Math.min(next, end + 6) + hold;
/** 屏上還空著時，一句最多比 fogStartOf 多留幾秒；也最多留到後面第 LINGER_LINES 句開始後 hold 秒。 */
const LINGER_MAX = 16;
const LINGER_LINES = 3;

/** 一個字挑水珠：每一筆沿邊緣零星凝出小水珠，少數筆畫底部會淌下一顆。 */
const decorate = (c: LaidChar, base: Glyph, rnd: () => number, warp: number) => {
    const g = warpGlyph(base, createVisualizerRng(Math.floor(rnd() * 1e9)), warp);
    c.glyph = g;
    c.beads = g.strokes.map(st => {
        const out: Bead[] = [], step = 7 / c.s;
        for (let s = step * rnd(); s < st.len; s += step * (0.5 + rnd())) {
            if (rnd() > NEBBIA_FIXED.beads) continue;
            const [x, y, nx, ny] = pointAt(st, s), side = rnd() < 0.5 ? -1 : 1;
            out.push({ s, x, y, nx: nx * side, ny: ny * side, r: 1.6 + rnd() ** 2.2 * 3.6, j: rnd() });
        }
        return out;
    });
    c.drips = g.strokes.map(() => (rnd() < NEBBIA_FIXED.drip * 0.22
        ? { delay: 0.3 + rnd() * 1.6, len: 30 + rnd() * 130, dur: 2 + rnd() * 3.5, r: 3.2 + rnd() * 2.6, seed: rnd() * 100 } : null));
    // 收筆水珠的隨機量放在最後取，不打亂前面的隨機序列
    c.ends = g.strokes.map(() => ({ h: rnd(), j: rnd() }));
};

/** 自然書寫一個字要幾秒。 */
export const naturalWriteTime = (g: Glyph, speed: number) => (g.total * 0.28 + (g.strokes.length - 1) * 0.06) / speed;

/** 按速度係數 k（用時 = 自然用時 × k）一個接一個寫，返回每個字的開始時刻和寫完的時刻。 */
const scheduleWrite = (cs: LaidChar[], nat: number[], k: number) => {
    let end = -Infinity;
    const starts = cs.map((c, i) => { const t0 = Math.max(c.t, end); end = t0 + nat[i] * k; return t0; });
    return { starts, end };
};

/**
 * 一句的出現方式和書寫節奏：寫字不必跟著每個字唱的那一點，可以一直寫到下一句開唱（或這句唱完，取晚的）。
 * 字照順序一個接一個寫，不早於開唱；整句統一一個速度係數，正好寫完，最慢是自然速度、最快壓到 0.3 倍。
 * 書寫的兩種（手指書寫、哈氣後書寫）開著幾種就按種子挑一種；慢慢顯現也開著時，壓到 0.3 倍都寫不完的句子改成慢慢顯現，
 * 只開慢慢顯現就句句顯現。
 */
const applyAppear = (line: LaidLine, tuning: NebbiaTuning, idx: number, seed: number) => {
    const kinds = tuning.appear.filter(a => a !== 'fade');
    const canFade = tuning.appear.includes('fade');
    const kind = kinds.length ? kinds[Math.floor(createVisualizerRng((seed + idx * 613 + 11) >>> 0)() * kinds.length)] : null;
    line.appearBreathAt = Infinity; line.appearBreathUntil = Infinity;
    const cs = line.chars.filter(c => c.glyph);
    const nat = cs.map(c => naturalWriteTime(c.glyph!, tuning.writeSpeed));
    const until = Math.max(line.next, line.end);
    let k = 1;
    if (scheduleWrite(cs, nat, 1).end > until) {
        // 寫完的時刻隨 k 單調，二分找正好寫完的 k
        let lo = 0.3, hi = 1;
        for (let n = 0; n < 14; n += 1) { const m = (lo + hi) / 2; if (scheduleWrite(cs, nat, m).end > until) hi = m; else lo = m; }
        k = lo;
    }
    const plan = scheduleWrite(cs, nat, k);
    const fade = !kind || (canFade && cs.length > 0 && plan.end > until + 1e-3);
    cs.forEach((c, i) => { c.wt = plan.starts[i]; c.wd = nat[i] * k; });
    if (kind === 'breath' && !fade && cs.length) {
        line.appearBreathAt = cs[0].wt - NEBBIA_FIXED.breathSpread - 0.3;
        line.appearBreathUntil = line.end + NEBBIA_FIXED.breathHold;
    }
    for (const c of line.chars) c.appearDur = fade ? clamp(c.d * 3, 0.35, 1.2) : 0;
};

/** 片尾的歌手等曲名写完再写：整句的书写时刻往后挪到曲名最后一个字写完后 0.4 秒。 */
const alignCredits = (laid: LaidLine[], source: NebbiaSourceLine[], frozen: (li: number) => boolean = () => false) => {
    const ti = source.findIndex(l => l.credits === 'title'), ai = source.findIndex(l => l.credits === 'artist');
    if (ti < 0 || ai < 0 || frozen(ai)) return;
    const written = laid[ti].chars.filter(c => c.glyph);
    const last = written[written.length - 1];
    if (!last) return;
    const first = laid[ai].chars.find(c => c.glyph);
    const shift = first ? Math.max(0, last.wt + last.wd + 0.4 - first.wt) : 0;
    for (const c of laid[ai].chars) c.wt += shift;
};

export const lineRect = (line: LaidLine) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, S = 0;
    for (const c of line.chars) if (c.glyph) {
        x0 = Math.min(x0, c.x - c.s / 2); x1 = Math.max(x1, c.x + c.s / 2);
        y0 = Math.min(y0, c.y - c.s / 2); y1 = Math.max(y1, c.y + c.s / 2); S = Math.max(S, c.s);
    }
    return { x0, x1, y0, y1, S };
};

/** 每句的消失方式和起雾、留着、消失的时刻：只由歌词和 tuning 决定（排版和结尾的让位都用它）。 */
const timingOf = (source: NebbiaSourceLine[], tuning: NebbiaTuning, seedHash: number) => {
    const modes = source.map((l, i) => (l.credits ? 'fog' : lineModeOf(tuning.fade, i, seedHash)));
    const fadeOf = (i: number) => tuning.refog + (modes[i] === 'fog' ? 0 : 2.5);
    // 片尾（nebbiaCredits.ts）：曲名開寫時前面的句子已經散得差不多（起霧不晚於開寫前 0.6 個起霧用時），片尾兩句不起霧
    const creditsAt = source.find(l => l.credits)?.t ?? Infinity;
    const beforeCredits = (i: number) => Math.max(source[i].end + 0.5, creditsAt - fadeOf(i) * 0.6);
    const fogAt = (i: number) => (source[i].credits ? Infinity
        : Math.min(fogStartOf(source[i].end, source[i].next, tuning.hold), beforeCredits(i)));
    const lingerAt = (i: number) => Math.max(fogAt(i), Math.min(fogAt(i) + LINGER_MAX, (source[i + LINGER_LINES]?.t ?? Infinity) + tuning.hold, beforeCredits(i)));
    const goneAt = (i: number) => fogAt(i) + fadeOf(i);
    return { modes, fadeOf, fogAt, lingerAt, goneAt };
};

/** 给一个字配上字形：随机量只由句号、字号和 warp 决定（整首排版和单句换字形走同一条路，结果一样）。 */
export const dressChar = (c: LaidChar, base: Glyph | null, li: number, i: number, warp: number) => {
    c.glyph = null; c.beads = []; c.drips = []; c.ends = [];
    c.base = base;
    if (base) decorate(c, base, createVisualizerRng((li * 131 + i * 17 + 5) >>> 0), warp);
};

/** 排一首歌：source 来自 buildNebbiaLines，glyphs 是按主题字体的字形缓存。 */
export const buildNebbiaScene = (
    source: NebbiaSourceLine[],
    glyphs: Pick<NebbiaGlyphCache, 'get'>,
    tuning: NebbiaTuning,
    size: { W: number; H: number; fontScale: number },
    seed: string | number,
): LaidLine[] => {
    const seedHash = hashVisualizerSeed(String(seed));
    const { modes, fadeOf, fogAt, lingerAt, goneAt } = timingOf(source, tuning, seedHash);
    const pos = layoutNebbiaSong(source, {
        W: size.W, H: size.H, jitter: tuning.jitter, layouts: tuning.layouts, fontScale: size.fontScale, visibleUntil: goneAt, fogAt,
        lingerUntil: i => lingerAt(i) + fadeOf(i),
    });
    const laid: LaidLine[] = source.map((line, li) => ({
        t: line.t, end: line.end, next: line.next, mode: modes[li], fogAt: fogAt(li), yieldAt: Infinity, breathAt: Infinity, breathUntil: Infinity, breathDur: NEBBIA_FIXED.breathSpread,
        appearBreathAt: Infinity, appearBreathUntil: Infinity,
        chars: line.chars.map((c, i) => {
            const p = pos[li][i], wide = isWideChar(c.ch) || isIconChar(c.ch);
            const out: LaidChar = { ...c, x: p.x, y: p.y, s: p.s * (wide ? 1 : 1.15), rot: p.rot, glyph: null, base: null, beads: [], drips: [], ends: [], appearDur: 0, wt: c.t, wd: 0 };
            dressChar(out, glyphs.get(c.ch), li, i, tuning.warp);
            return out;
        }),
    }));
    finishNebbiaScene(laid, source, tuning, seed);
    return laid;
};

/**
 * 字形都配好之后的整首收尾：每句的出现节奏、片尾对齐、让位和哈气。只读字的位置、字形和歌词时间，可以重复跑
 * （先把要写的字段清回初值），所以某几句换了字形（nebbiaSceneUpdate.ts）后重跑一遍，结果和整首重排一样。
 */
export const finishNebbiaScene = (
    laid: LaidLine[], source: NebbiaSourceLine[], tuning: NebbiaTuning, seed: string | number,
    /** 已经开写的句子：时刻全部冻结不重算（重算会让正在淡出的句子跳回去），只把它对后面那句的影响照旧带上。 */
    frozen: (li: number) => boolean = () => false,
) => {
    const seedHash = hashVisualizerSeed(String(seed));
    const { fadeOf, fogAt, lingerAt } = timingOf(source, tuning, seedHash);
    laid.forEach((line, li) => {
        if (frozen(li)) return;
        line.fogAt = fogAt(li); line.yieldAt = Infinity; line.breathAt = Infinity; line.breathUntil = Infinity; line.breathDur = NEBBIA_FIXED.breathSpread;
        applyAppear(line, tuning, li, seedHash);
    });
    alignCredits(laid, source, frozen);
    // 让位：后面第一句和这句重叠、且在这句（多留之后）消失前开始的，记下它开始的时刻。
    // 多留：屏上还空着就晚点起雾，留到让位前 refog 秒（来得及慢慢起雾），不早于原来的时刻。
    // 到让位时还消失不了的（屏上满了），在那句开写前哈一口气把这句盖掉，那句写在白气上
    const rects = laid.map(lineRect);
    const { breathSpread, breathHold } = NEBBIA_FIXED;
    laid.forEach((line, i) => {
        if (source[i].credits) return;
        const gone = lingerAt(i) + fadeOf(i);
        let by = -1;
        for (let j = i + 1; j < laid.length && laid[j].t < gone; j += 1) {
            const a = rects[i], b = rects[j];
            if (Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0)) { if (!frozen(i)) line.yieldAt = yieldMoment(laid[j].t, line); by = j; break; }
        }
        const fixed = frozen(i);
        const fog = fixed ? line.fogAt : Math.max(fogAt(i), Math.min(lingerAt(i), line.yieldAt - fadeOf(i)));
        if (!fixed) line.fogAt = fog;
        // 给片尾让位的不哈气：前面已经在散了，按让位快速起雾就好
        if (by >= 0 && !source[by].credits && line.yieldAt < fog + fadeOf(i)) {
            if (fixed) return;
            // 挤的时候（让位紧跟着写完）不提前那么多：从写完 YIELD_READ 秒后才哈，鼓开收短到让位前 0.3 秒鼓完，最短 0.3 秒
            const from = Math.max(line.yieldAt - breathSpread - 0.3, writtenAt(line) + YIELD_READ);
            line.breathAt = from;
            line.breathDur = Math.max(0.3, line.yieldAt - 0.3 - from);
            line.breathUntil = laid[by].end + breathHold;
        } else if (by >= 0 && line.mode === 'fingers') {
            // 按手指搓掉的：搓開的地方後面那句不再先哈氣（不然剛搓開又哈上白氣，兩個效果打架），直接寫
            laid[by].appearBreathAt = Infinity;
        }
    });
};

/** 讓位前多少秒開始收（快速起霧從讓位前 0.6 秒起，哈氣從 breathSpread + 0.3 秒起），和寫完後至少留著看清的秒數。 */
const YIELD_LEAD = 0.6, YIELD_READ = 0.3;
/**
 * 這句最早什麼時候讓位：後面那句開寫的時刻，但不早於這句最後一個字寫完（慢慢顯現的顯出一半）再留 YIELD_READ 秒。
 * 不然唱得快、屏上又擠時，後面那句一壓上來，這句寫到一半就被哈氣蓋掉了（比如一句只唱一秒多，後半句沒寫就沒了）。
 */
export const yieldMoment = (nextT: number, line: Pick<LaidLine, 'chars' | 't'>) => Math.max(nextT, writtenAt(line) + YIELD_READ + YIELD_LEAD);

/** 這句最後一個字寫完（慢慢顯現的顯出一半）的時刻。 */
const writtenAt = (line: Pick<LaidLine, 'chars' | 't'>) => {
    let done = line.t;
    for (const c of line.chars) if (c.glyph) done = Math.max(done, c.wd > 0 ? c.wt + c.wd : c.t + Math.min(c.appearDur, 0.5));
    return done;
};

/** 讓位的句子在後面那句開寫前 0.6 秒起用 1 秒快速起霧；屏上滿了要哈氣蓋掉的，在白氣鼓開的這一下里沒了。 */
export const yieldFactor = (line: LaidLine, T: number) => (line.breathAt < Infinity
    // 哈氣蓋掉的：白氣鼓開的這一陣裡先糊開（著色器按白氣遮罩的 B 通道糊），晚一點起淡進霧裡，鼓開到 85% 時沒了
    ? 1 - smooth(clamp(((T - line.breathAt) / line.breathDur - 0.15) / 0.7))
    : 1 - smooth(clamp((T - line.yieldAt + YIELD_LEAD) / 1)));

/** 哈氣蓋掉的舊字在擦痕遮罩上留到多少：比起霧的閾值低，不再透出窗外，只讓白氣在那兒薄一點（著色器），留個淺淺的印子。 */
export const BREATH_GHOST = 0.08;
/** 擦痕遮罩用的讓位係數：哈氣蓋掉的不降到 0，留 BREATH_GHOST 的印子，跟著這句自己慢慢起霧一起淡掉。水珠還是用 yieldFactor。 */
export const yieldMask = (line: LaidLine, T: number) => {
    const yf = yieldFactor(line, T);
    return line.breathAt < Infinity ? Math.max(yf, BREATH_GHOST) : yf;
};
