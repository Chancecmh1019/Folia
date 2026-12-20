// Copyright (c) 2026 chthollyphile
import type { Line } from '../../../../types';
import { splitLyricGraphemes } from '../../../../utils/lyrics/graphemeTiming';
import { segmentLyricWords } from '../../../../utils/lyrics/wordSegmentation';
import type { Mood } from '../hanabiKernel';
import { createRng } from '../hanabiRandom';
import { clamp, mixColor } from '../mg/mgMath';
import type { BlockStyle, BurstKind, HanabiPalette } from '../types';

// src/components/visualizer/hanabi/collage/collagePlan.ts
// PV 拼貼的編排（純資料，不碰 Pixi）：每個鏡頭按族、情緒與種子挑一種「拼貼配方」，算出每個拼貼件的位置、顏色與出入場時刻。
// 日系動漫 PV 的手帳感：斜跨畫面的裝飾帶（電影膠片、剪刀剪出的剪下線、蕾絲花邊，都不帶字）、重複的空心字、帶白邊的貼紙、
// 膠帶、格子紙片、小視窗、編號標籤，加上煙花開花時蹦出來的主題圖示貼紙（主題的 lucide 圖示，沒有時用花）與升空時跟著尾跡的小圖示。
// 間奏鏡頭放一條膠片與一路往上飄的貼紙氣球。
// 座標都在鏡頭容器裡（與文字檢視的本地座標一致）；件都擺在字組包圍盒外面或字的後面，不擋字。

export type CollageRecipe = 'scrapbook' | 'strips' | 'echo' | 'window' | 'stickerbomb' | 'quiet' | 'bridge' | 'opening';

export type StickerShape = 'heart' | 'star' | 'sparkle' | 'flower' | 'cloud' | 'ribbon' | 'cat' | 'bubble';
export type TapePattern = 'stripe' | 'dot' | 'check';
export type PatchPattern = 'grid' | 'dots' | 'gingham' | 'plain';
/** 裝飾帶：電影膠片（齒孔 + 一格格粉彩畫面）、剪下線（剪刀剪過去留下虛線）、蕾絲花邊（波浪邊 + 孔眼）。 */
export type StripStyle = 'film' | 'cut' | 'lace';

interface Timed {
    /** 出場（彈出 / 擦出）開始的時刻。 */
    at: number;
    /** 退場開始的時刻與時長。 */
    exitAt: number;
    exitDuration: number;
}

export interface StripItem extends Timed {
    kind: 'strip';
    style: StripStyle;
    x: number;
    y: number;
    length: number;
    thickness: number;
    rotation: number;
    /** 主色：膠片的畫面格、剪下線的虛線、花邊裡穿的緞帶。 */
    color: number;
    /** 圖案沿帶子走的速度（畫素 / 秒，帶方向）：膠片齒孔、虛線、花邊都在走。 */
    speed: number;
    /** 從哪一端擦出（剪下線是剪刀從這一端剪過去）。 */
    from: -1 | 1;
}

export interface EchoItem extends Timed {
    kind: 'echo';
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    text: string;
    color: number;
    /** 字號（畫素）。 */
    size: number;
    /** 重複方向：x 橫排成一行、y 豎著摞成一列。 */
    axis: 'x' | 'y';
    speed: number;
    alpha: number;
}

export interface StickerItem extends Timed {
    kind: 'sticker';
    shape: StickerShape;
    x: number;
    y: number;
    size: number;
    rotation: number;
    color: number;
    /** 對話方塊貼紙裡的字。 */
    label: string | null;
    layer: 'back' | 'front';
}

export interface TapeItem extends Timed {
    kind: 'tape';
    x: number;
    y: number;
    length: number;
    width: number;
    rotation: number;
    color: number;
    pattern: TapePattern;
}

export interface PatchItem extends Timed {
    kind: 'patch';
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    color: number;
    pattern: PatchPattern;
    /** 深色卡片（字沒有色塊時用，保證白字看得清）。 */
    dark: boolean;
}

export interface WindowItem extends Timed {
    kind: 'window';
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    bar: number;
    title: string;
}

export interface LabelItem extends Timed {
    kind: 'label';
    x: number;
    y: number;
    text: string;
    color: number;
    size: number;
    rotation: number;
}

/** 開場標題卡里的曲名大字：彈出後輕輕上下浮動。 */
export interface HeadlineItem extends Timed {
    kind: 'headline';
    x: number;
    y: number;
    text: string;
    color: number;
    size: number;
    rotation: number;
}

/** 圖示貼紙：開花一瞬蹦出、停一會兒、往上飄著淡出。icon 是 lucide 的匯出名（主題圖示，預設 Flower）。 */
export interface PopItem {
    kind: 'pop';
    x: number;
    y: number;
    icon: string;
    color: number;
    size: number;
    rotation: number;
    at: number;
    duration: number;
}

/** 升空的小圖示：跟著尾跡的頭往上走、一路轉著，到頂淡出。 */
export interface WhooshItem {
    kind: 'whoosh';
    icon: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    at: number;
    duration: number;
    color: number;
    size: number;
}

/** 間奏的貼紙氣球：從畫面下面一路飄上去。 */
export interface FloaterItem {
    kind: 'floater';
    shape: StickerShape;
    x: number;
    y: number;
    rise: number;
    size: number;
    color: number;
    at: number;
    duration: number;
    sway: number;
}

export type CollageItem = StripItem | EchoItem | StickerItem | TapeItem | PatchItem | WindowItem | LabelItem | HeadlineItem | PopItem | WhooshItem | FloaterItem;

export interface CollageRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface CollageBurst {
    x: number;
    y: number;
    at: number;
    kind: BurstKind;
    /** 主煙花（文字入場時那一發、間奏的連發）；被唱到的小花與退場火花不算。 */
    main: boolean;
    radius: number;
}

export interface CollageLaunch {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    at: number;
    duration: number;
}

export interface CollagePlanInput {
    seed: string;
    family: string;
    mood: Mood;
    isBridge: boolean;
    block: BlockStyle;
    /** 鏡頭在單元裡的序號（編號標籤用）。 */
    shotNumber: number;
    /** 字組靜止時的包圍盒；間奏為文字區。 */
    bounds: CollageRect;
    /** 鏡頭定格時畫面在鏡頭容器裡的範圍。 */
    screen: CollageRect;
    /** time 時刻畫面在鏡頭容器裡的範圍（鏡頭邊界前後世界在上升，開花時鏡頭可能還沒落定）；不給按 screen。 */
    screenAt?: (time: number) => CollageRect;
    unit: number;
    palette: HanabiPalette;
    enterAt: number;
    exitAt: number;
    exitDuration: number;
    start: number;
    end: number;
    /** 這一句裡最像關鍵詞的詞（重複字用）；沒有為 null。 */
    keyword: string | null;
    /** 整首歌的字樣（曲名、HANABI…）：沒有關鍵詞時重複字用它。 */
    motifs: readonly string[];
    bursts: readonly CollageBurst[];
    launches: readonly CollageLaunch[];
    /** tuning.collage（0..2）。 */
    amount: number;
    /** 開花時蹦出來的圖示（主題的 lucide 圖示名，已載入）；空時用 HANABI_FALLBACK_ICON。 */
    icons?: readonly string[];
    previous: CollageRecipe | null;
    /** 歌曲開頭的間奏鏡頭：放「now playing」標題卡（曲名 + 藝人）。 */
    opening?: { title: string; artist: string | null } | null;
}

export interface CollagePlan {
    recipe: CollageRecipe | null;
    items: CollageItem[];
}

/** 每個族偏好的配方（前面的權重大）。 */
const FAMILY_RECIPES: Record<string, CollageRecipe[]> = {
    uchiage: ['strips', 'scrapbook', 'stickerbomb'],
    kiku: ['echo', 'strips', 'window'],
    botan: ['stickerbomb', 'scrapbook', 'window'],
    yanagi: ['quiet', 'echo'],
    senrin: ['stickerbomb', 'strips', 'scrapbook'],
    hoshikuzu: ['window', 'quiet', 'stickerbomb'],
    obi: ['strips', 'scrapbook', 'echo'],
    senko: ['window', 'echo', 'strips'],
    senkohanabi: ['quiet', 'scrapbook'],
    shakudama: ['echo', 'strips', 'stickerbomb'],
};

/** 日系可愛 PV 的糖果色：貼紙、膠帶、色帶都從這裡和鏡頭調色盤的粉彩版裡取。 */
export const CANDY = [0xffb3d1, 0xb8f2e6, 0xfff1a8, 0xd7c4ff, 0xffc9a8, 0xa8dcff] as const;
/** 標籤上的深色字、膠片片基與深色卡片。 */
export const CANDY_INK = 0x2b1f3d;
export const DEEP_CARD = 0x1d1838;

/** 沒有主題圖示時用的圖示（lucide 的匯出名）。 */
export const HANABI_FALLBACK_ICON = 'Flower';
/** 圖示貼紙的描邊色：比糖果色深一檔，白邊上看得清。 */
export const ICON_INKS = [0xff5fa2, 0x3fb2ff, 0xffa31a, 0x9b6bff, 0x2ec9a0] as const;
const BUBBLE_LABELS = ['♡', '!!', '♪', 'LOVE', 'yay!', '(≧▽≦)', '☆彡'];
const WINDOW_TITLES = ['♡ hanabi.exe', '♪ lyric.txt', '✦ night_sky.png', '☆ summer.mp3', '♡ kirakira.app'];
const SHAPES: StickerShape[] = ['heart', 'star', 'sparkle', 'flower', 'cloud', 'ribbon', 'cat'];
export const STRIP_STYLES: readonly StripStyle[] = ['film', 'cut', 'lace'];
/** 各樣式帶子的粗細（佔畫面短邊）：膠片要放得下齒孔與畫面格，剪下線細。 */
const STRIP_THICKNESS: Record<StripStyle, number> = { film: 0.075, cut: 0.045, lace: 0.06 };

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length) % list.length]!;

/** 調色盤顏色的粉彩版：往白裡混，保持色相。 */
export const pastel = (color: number, amount = 0.45) => mixColor(color, 0xffffff, amount);

const LATIN = /^[\p{Script=Latin}\p{N}'’\- ]+$/u;

/**
 * 一句裡最像關鍵詞的詞（重複空心字、色帶用）：很短的句子（≤ 5 個字）整句；否則取最長的詞（2–10 個字），
 * 拉丁字母轉大寫（PV 裡的英文裝飾字都是大寫）。沒有合適的返回 null。
 */
export const pickCollageKeyword = (line: Line | null): string | null => {
    if (!line) return null;
    const text = line.fullText.trim();
    const graphemes = splitLyricGraphemes(text).filter(grapheme => grapheme.trim().length > 0);
    const shout = (word: string) => (LATIN.test(word) ? word.toLocaleUpperCase() : word);
    if (graphemes.length >= 2 && graphemes.length <= 5) return shout(text);
    let best: string | null = null;
    let bestLength = 0;
    segmentLyricWords(line).forEach(part => {
        const word = part.segment.trim();
        const length = splitLyricGraphemes(word).length;
        if (!part.isWordLike || length < 2 || length > 10) return;
        if (length > bestLength) {
            best = word;
            bestLength = length;
        }
    });
    return best ? shout(best) : null;
};

/** 挑配方：族偏好裡避開上一個鏡頭的配方；間奏固定 bridge；數量為 0 時沒有。 */
export const chooseCollageRecipe = (family: string, isBridge: boolean, previous: CollageRecipe | null, random: () => number): CollageRecipe => {
    if (isBridge) return 'bridge';
    const preferred = FAMILY_RECIPES[family] ?? ['scrapbook', 'strips', 'stickerbomb'];
    const choices = preferred.filter(recipe => recipe !== previous);
    const list = choices.length > 0 ? choices : preferred;
    // 越靠前權重越大：權重 n, n-1, …, 1。
    const total = (list.length * (list.length + 1)) / 2;
    let roll = random() * total;
    for (let index = 0; index < list.length; index += 1) {
        roll -= list.length - index;
        if (roll < 0) return list[index]!;
    }
    return list[0]!;
};

/** 數量倍率下的件數：0 時 0，其餘至少 min。 */
const countOf = (base: number, amount: number, min = 1) => (amount <= 0 ? 0 : Math.max(min, Math.round(base * amount)));

/**
 * 一個鏡頭的拼貼。確定性：同樣的輸入（含 seed）永遠同樣的件。
 */
export const planShotCollage = (input: CollagePlanInput): CollagePlan => {
    if (input.amount <= 0) return { recipe: null, items: [] };
    const random = createRng(`${input.seed}:collage`);
    const recipe: CollageRecipe = input.isBridge && input.opening ? 'opening' : chooseCollageRecipe(input.family, input.isBridge, input.previous, random);
    const { bounds, screen, unit, amount } = input;
    const items: CollageItem[] = [];
    const exit = { exitAt: input.exitAt, exitDuration: input.exitDuration };
    const candy = [...CANDY, pastel(input.palette.accent), pastel(input.palette.sparks[1] ?? input.palette.accent)];
    const candyColor = () => pick(candy, random);
    /** 畫面左緣留給豎排跑馬燈（unitCollage）與畫框朱印的寬度。 */
    const railGap = unit * 0.14;
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    const sx = screen.x + screen.width / 2;
    const clampX = (x: number, pad: number) => clamp(x, screen.x + railGap * 0.5 + pad, screen.x + screen.width - pad);
    const clampY = (y: number, pad: number) => clamp(y, screen.y + pad, screen.y + screen.height - pad);
    const signed = () => (random() < 0.5 ? -1 : 1);

    const motifs = input.motifs.length > 0 ? input.motifs : ['HANABI', '花火'];
    const motif = () => pick(motifs, random);

    const sticker = (shape: StickerShape, x: number, y: number, size: number, delay: number, layer: 'back' | 'front' = 'front', label: string | null = null): StickerItem => ({
        kind: 'sticker',
        shape,
        x: clampX(x, size * 0.6),
        y: clampY(y, size * 0.6),
        size,
        rotation: (random() - 0.5) * 0.7,
        color: candyColor(),
        label,
        layer,
        at: input.enterAt + delay,
        ...exit,
    });

    /** 包圍盒四角往外的落點（corner 0..3 = 左上、右上、右下、左下）。 */
    const corner = (index: number, out: number) => {
        const dx = index === 0 || index === 3 ? -1 : 1;
        const dy = index < 2 ? -1 : 1;
        return {
            x: (dx < 0 ? bounds.x : bounds.x + bounds.width) + dx * out,
            y: (dy < 0 ? bounds.y : bounds.y + bounds.height) + dy * out * 0.6,
        };
    };

    /** 一條斜跨畫面的裝飾帶，擺在字組上方或下方（在字後面）。 */
    const strip = (style: StripStyle, side: -1 | 1, delay: number): StripItem => {
        const thickness = Math.max(style === 'cut' ? 14 : 18, unit * STRIP_THICKNESS[style]);
        const gap = unit * 0.05 + thickness / 2;
        let y = side < 0 ? bounds.y - gap : bounds.y + bounds.height + gap;
        // 放不下就壓回畫面裡（帶子在字後面，壓到字也不擋）。
        y = clampY(y, thickness);
        return {
            kind: 'strip',
            style,
            x: sx,
            y,
            length: Math.hypot(screen.width, screen.height) * 1.25,
            thickness,
            rotation: side * (0.06 + random() * 0.1),
            color: candyColor(),
            speed: signed() * unit * (style === 'film' ? 0.12 : 0.05) * (0.8 + random() * 0.4),
            from: signed(),
            at: input.enterAt + delay,
            ...exit,
        };
    };

    const echo = (axis: 'x' | 'y', side: -1 | 1, alpha: number): EchoItem | null => {
        const text = input.keyword ?? motif();
        if (!text.trim()) return null;
        const size = unit * (axis === 'x' ? 0.13 : 0.11);
        if (axis === 'x') {
            const y = side < 0 ? bounds.y - size * 0.75 : bounds.y + bounds.height + size * 0.75;
            return {
                kind: 'echo', axis, text, size, alpha,
                x: sx, y: clampY(y, size * 0.5), width: screen.width * 1.3, height: size * 1.25,
                rotation: (random() - 0.5) * 0.08,
                color: random() < 0.5 ? input.palette.paper : candyColor(),
                speed: side * unit * 0.07,
                at: input.enterAt - 0.15,
                ...exit,
            };
        }
        const width = size * Math.max(1, Array.from(text).length) * 0.9 + size * 0.4;
        const free = (screen.width - bounds.width) / 2;
        const x = side < 0 ? bounds.x - width * 0.55 : bounds.x + bounds.width + width * 0.55;
        return {
            kind: 'echo', axis, text, size, alpha,
            // 兩側放不下就貼在畫面邊上（在字後面，淡）；左邊讓開豎排跑馬燈與畫框的朱印。
            x: clamp(free > width * 0.6 ? x : (side < 0 ? -Infinity : Infinity), screen.x + railGap + width * 0.5, screen.x + screen.width - unit * 0.06 - width * 0.5),
            y: cy,
            width,
            height: screen.height * 1.3,
            rotation: 0,
            color: random() < 0.5 ? input.palette.paper : candyColor(),
            speed: side * unit * 0.06,
            at: input.enterAt - 0.15,
            ...exit,
        };
    };

    const patch = (pad: number, offset: number, pattern: PatchPattern, delay: number): PatchItem => {
        const dark = input.block === 'none' || input.block === 'outline' || input.block === 'marker';
        return {
            kind: 'patch',
            x: cx + offset * signed(),
            y: cy + offset * signed() * 0.6,
            width: bounds.width + pad * 2,
            height: bounds.height + pad * 2,
            rotation: (random() - 0.5) * 0.09,
            color: dark ? DEEP_CARD : candyColor(),
            pattern,
            dark,
            at: input.enterAt + delay,
            ...exit,
        };
    };

    const tape = (index: number, delay: number, around: CollageRect): TapeItem => {
        const length = unit * (0.12 + random() * 0.04);
        const x = index === 0 || index === 3 ? around.x : around.x + around.width;
        const y = index < 2 ? around.y : around.y + around.height;
        const diagonal = index === 0 || index === 2 ? -1 : 1;
        return {
            kind: 'tape',
            x,
            y,
            length,
            width: length * 0.3,
            rotation: diagonal * (0.62 + random() * 0.2),
            color: candyColor(),
            pattern: pick(['stripe', 'dot', 'check'] as const, random),
            at: input.enterAt + delay,
            ...exit,
        };
    };

    const label = (delay: number): LabelItem => {
        const size = Math.max(12, unit * 0.026);
        const text = random() < 0.5 ? `No.${String(input.shotNumber + 1).padStart(2, '0')}` : `#${String(input.shotNumber + 1).padStart(2, '0')} ${pick(['♪', '♡', '✦'], random)}`;
        const at = corner(3, size * 0.4);
        return {
            kind: 'label',
            x: clampX(at.x + size * 2.2, size * 3),
            y: clampY(at.y + size * 0.9, size),
            text,
            color: candyColor(),
            size,
            rotation: (random() - 0.5) * 0.2,
            at: input.enterAt + delay,
            ...exit,
        };
    };

    const stickerSize = () => unit * (0.065 + random() * 0.04);

    switch (recipe) {
        case 'scrapbook': {
            const pad = unit * 0.045;
            const card = patch(pad, unit * 0.012, pick(['grid', 'dots', 'gingham'] as const, random), -0.12);
            items.push(patch(pad * 0.6, unit * 0.04, 'plain', -0.2), card);
            const around = { x: card.x - card.width / 2, y: card.y - card.height / 2, width: card.width, height: card.height };
            const first = Math.floor(random() * 2);
            items.push(tape(first, 0.05, around), tape(first + 2, 0.12, around));
            for (let k = 0; k < countOf(1.5, amount); k += 1) {
                const at = corner((first + 1 + k * 2) % 4, unit * 0.03);
                items.push(sticker(pick(SHAPES, random), at.x, at.y, stickerSize(), 0.25 + k * 0.1));
            }
            items.push(label(0.3));
            break;
        }
        case 'strips': {
            const side: -1 | 1 = random() < 0.5 ? -1 : 1;
            // 兩條不同樣式的帶子：一條在字上方、一條在字下方。
            const first = pick(STRIP_STYLES, random);
            items.push(strip(first, side, -0.1));
            if (amount >= 0.75) items.push(strip(pick(STRIP_STYLES.filter(style => style !== first), random), side === -1 ? 1 : -1, 0.05));
            for (let k = 0; k < countOf(2, amount); k += 1) {
                const at = corner((k * 2 + (side < 0 ? 1 : 0)) % 4, unit * 0.04);
                items.push(sticker(k % 2 === 0 ? 'sparkle' : 'star', at.x, at.y, stickerSize() * 0.85, 0.2 + k * 0.12));
            }
            break;
        }
        case 'echo': {
            const vertical = screen.width - bounds.width > unit * 0.5;
            const first = echo(vertical ? 'y' : 'x', -1, 0.3);
            const second = echo(vertical ? 'y' : 'x', 1, 0.3);
            if (first) items.push(first);
            if (second && amount >= 0.75) items.push(second);
            const at = corner(1, unit * 0.04);
            items.push(sticker('bubble', at.x, at.y, stickerSize() * 1.6, 0.3, 'front', pick(BUBBLE_LABELS, random)));
            break;
        }
        case 'window': {
            const pad = unit * 0.05;
            const bar = Math.max(16, unit * 0.04);
            const width = bounds.width + pad * 2;
            const height = bounds.height + pad * 2 + bar;
            const win: WindowItem = {
                kind: 'window',
                x: cx,
                y: cy - bar / 2,
                width,
                height,
                rotation: (random() - 0.5) * 0.05,
                bar,
                title: pick(WINDOW_TITLES, random),
                at: input.enterAt - 0.18,
                ...exit,
            };
            items.push(win);
            for (let k = 0; k < countOf(2, amount); k += 1) {
                const at = corner(k === 0 ? 0 : 2, unit * 0.035);
                items.push(sticker(pick(SHAPES, random), at.x, at.y, stickerSize(), 0.25 + k * 0.12));
            }
            break;
        }
        case 'stickerbomb': {
            const count = countOf(4, amount, 2);
            for (let k = 0; k < count; k += 1) {
                const at = corner(k % 4, unit * (0.03 + 0.03 * Math.floor(k / 4)));
                const jitter = unit * 0.03;
                items.push(sticker(pick(SHAPES, random), at.x + (random() - 0.5) * jitter, at.y + (random() - 0.5) * jitter, stickerSize(), 0.15 + k * 0.08));
            }
            const at = corner(Math.floor(random() * 4), unit * 0.09);
            items.push(sticker('bubble', at.x, at.y, stickerSize() * 1.5, 0.4, 'front', pick(BUBBLE_LABELS, random)));
            break;
        }
        case 'quiet': {
            const row = echo('x', random() < 0.5 ? -1 : 1, 0.16);
            if (row) items.push(row);
            const at = corner(Math.floor(random() * 4), unit * 0.03);
            items.push(sticker('sparkle', at.x, at.y, stickerSize() * 0.7, 0.35));
            break;
        }
        case 'opening': {
            // 歌曲開頭的標題卡：一個糖果色小視窗，裡面是曲名大字，下面掛藝人標籤，四周貼紙；鏡頭結束前收起。
            const opening = input.opening!;
            const leave = { exitAt: Math.max(input.start + 1.2, input.end - 0.7), exitDuration: 0.5 };
            const titleSize = Math.min(unit * 0.11, (screen.width * 0.5) / Math.max(4, Array.from(opening.title).length * 0.62));
            const width = Math.min(screen.width * 0.72, Math.max(unit * 0.6, titleSize * Array.from(opening.title).length * 0.7 + unit * 0.2));
            const bar = Math.max(16, unit * 0.045);
            const height = titleSize * 1.9 + bar + (opening.artist ? unit * 0.06 : 0);
            const y = screen.y + screen.height * 0.42;
            const at = input.start + 0.25;
            items.push({
                kind: 'window', x: sx, y, width, height, rotation: -0.02, bar,
                title: '♪ now playing', at, ...leave,
            }, {
                kind: 'headline', x: sx, y: y + bar / 2 - (opening.artist ? unit * 0.02 : 0), text: opening.title,
                color: candyColor(), size: titleSize, rotation: -0.03, at: at + 0.18, ...leave,
            });
            if (opening.artist) {
                items.push({
                    kind: 'label', x: sx, y: y + height / 2 - unit * 0.045, text: opening.artist,
                    color: candyColor(), size: Math.max(12, unit * 0.028), rotation: 0.02, at: at + 0.4, ...leave,
                });
            }
            const card = { x: sx - width / 2, y: y - height / 2, width, height };
            [0, 1, 2, 3].forEach(k => {
                const x = k === 0 || k === 3 ? card.x : card.x + card.width;
                const cornerY = k < 2 ? card.y : card.y + card.height;
                items.push({ ...sticker(pick(['heart', 'star', 'ribbon', 'sparkle'] as const, random), x, cornerY, unit * 0.075, 0), at: at + 0.3 + k * 0.08, ...leave });
            });
            const floaters = countOf(5, amount, 2);
            for (let k = 0; k < floaters; k += 1) {
                items.push({
                    kind: 'floater',
                    shape: pick(['heart', 'star', 'sparkle'] as const, random),
                    x: screen.x + screen.width * (0.1 + random() * 0.8),
                    y: screen.y + screen.height * 1.08,
                    rise: screen.height * (1.25 + random() * 0.3),
                    size: unit * (0.045 + random() * 0.04),
                    color: candyColor(),
                    at: input.start + 0.6 + (k / floaters) * Math.max(0.5, input.end - input.start - 1.5),
                    duration: 3.4 + random() * 1.4,
                    sway: unit * (0.02 + random() * 0.03),
                });
            }
            break;
        }
        case 'bridge': {
            const film = strip('film', 1, 0);
            film.y = screen.y + screen.height * (0.62 + random() * 0.12);
            film.at = input.start + 0.1;
            items.push(film);
            const floaters = countOf(7, amount, 3);
            const span = Math.max(0.5, input.end - input.start);
            for (let k = 0; k < floaters; k += 1) {
                const at = input.start + (k / floaters) * span * 0.8 + random() * 0.3;
                items.push({
                    kind: 'floater',
                    shape: pick(['heart', 'star', 'sparkle', 'flower'] as const, random),
                    x: screen.x + screen.width * (0.08 + random() * 0.84),
                    y: screen.y + screen.height * 1.08,
                    rise: screen.height * (1.25 + random() * 0.3),
                    size: unit * (0.05 + random() * 0.05),
                    color: candyColor(),
                    at,
                    duration: 3.2 + random() * 1.6,
                    sway: unit * (0.02 + random() * 0.03),
                });
            }
            break;
        }
    }

    // 圖示貼紙：主煙花開花的一瞬（間奏的連發隔一發一個，最多 5 個）。幾個主題圖示按鏡頭輪著用。
    const icons = input.icons && input.icons.length > 0 ? input.icons : [HANABI_FALLBACK_ICON];
    let iconTurn = Math.floor(random() * icons.length);
    const nextIcon = () => icons[iconTurn++ % icons.length]!;
    const mains = input.bursts.filter(burst => burst.main);
    // 開場標題卡佔著畫面中間，那個鏡頭不放。
    const popped = recipe === 'opening' ? [] : input.isBridge ? mains.filter((_, index) => index % 2 === 0).slice(0, 5) : mains.slice(0, 1);
    popped.forEach(burst => {
        if (random() > Math.min(1, 0.55 + 0.35 * amount)) return;
        const size = unit * (input.isBridge ? 0.1 : 0.115) * (0.9 + random() * 0.25);
        // 按圖示彈出之後那一刻的畫面算：鏡頭還在落下時，按定格畫面算的位置可能還在畫面上方。
        const view = input.screenAt?.(burst.at + 0.35) ?? screen;
        const halfWidth = size * 0.6;
        const left = view.x + railGap * 0.5 + halfWidth;
        const right = view.x + view.width - halfWidth - size * 0.3;
        const top = view.y + size * 0.8;
        const bottom = view.y + view.height * 0.8;
        // 不壓字：先試字組左右兩側（靠煙花那一邊優先）、齊字組上緣，再試字組正上方；都放不下才夾回畫面裡。
        const preferRight = input.isBridge ? burst.x > sx : burst.x >= cx;
        const beside = (dir: number) => ({ x: dir > 0 ? bounds.x + bounds.width + halfWidth + size * 0.3 : bounds.x - halfWidth - size * 0.3, y: bounds.y + size * 0.2 });
        const candidates = input.isBridge
            ? [{ x: burst.x + (preferRight ? 1 : -1) * burst.radius * 0.45, y: burst.y - burst.radius * 0.35 }]
            : [beside(preferRight ? 1 : -1), beside(preferRight ? -1 : 1), { x: cx + (random() - 0.5) * bounds.width * 0.3, y: bounds.y - size * 0.75 }];
        const fits = (p: { x: number; y: number }) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;
        const spot = candidates.find(fits) ?? candidates[0]!;
        items.push({
            kind: 'pop',
            icon: nextIcon(),
            x: clamp(spot.x, left, Math.max(left, right)),
            y: clamp(spot.y, top, Math.max(top, bottom)),
            color: pick(ICON_INKS, random),
            size,
            rotation: (preferRight ? 1 : -1) * (0.08 + random() * 0.18),
            at: burst.at + 0.04,
            duration: 1.3,
        });
    });

    // 升空的小圖示：只跟主煙花的尾跡，最多兩條。
    input.launches.slice(0, 2).forEach(launch => {
        if (random() > 0.45 + 0.25 * amount) return;
        items.push({
            kind: 'whoosh',
            icon: nextIcon(),
            fromX: launch.fromX,
            fromY: launch.fromY,
            toX: launch.toX,
            toY: launch.toY,
            at: launch.at,
            duration: launch.duration,
            color: pick(ICON_INKS, random),
            size: Math.max(18, unit * 0.055),
        });
    });

    return { recipe, items };
};
