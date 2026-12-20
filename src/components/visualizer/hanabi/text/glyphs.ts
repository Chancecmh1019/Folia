// Copyright (c) 2026 chthollyphile
import type { Texture } from 'pixi.js';
import { resolveHanabiBaseResolution } from '../hanabiTuning';
import type { PixiModule } from '../types';

// src/components/visualizer/hanabi/text/glyphs.ts
// 字形紋理：一行用到的字各畫一格進同一張 Canvas 2D 圖集（白字，著色靠 tint），可選描邊胖字、光暈字、半字切片與亂碼字表。
// 按 renderResolution 畫，圖集超過 GPU 紋理上限時整體降解析度；測量函式可注入（單測在 node 裡沒有 canvas）。

/** 量一個字的寬度（字號的倍數）。 */
export type GlyphMeasure = (char: string) => number;

const UPRIGHT = /[ᄀ-ᇿ⺀-⿿　-〿぀-ヿ㄀-ㇿ㈀-鿿가-힯豈-﫿︰-﹏＀-￯]|[\u{20000}-\u{3134f}]/u;

/** 豎排時直立（中日韓字、全形符號）；否則側轉 90°（拉丁字母、數字）。 */
export const isUprightGlyph = (char: string) => UPRIGHT.test(char);

/** 是否含中日韓字（亂碼字表選片假名還是拉丁字母）。 */
export const hasCjk = (text: string) => UPRIGHT.test(text);

export const glyphFont = (weight: number, px: number, family: string) => `${weight} ${px}px ${family}`;

/** 沒有 canvas 時的估算：全形 1、空格 0.3、半形 0.6。 */
export const estimateAdvance: GlyphMeasure = char => {
    if (char.trim().length === 0) return 0.3;
    if (isUprightGlyph(char)) return 1;
    if (/[ilI.,:;'!|]/.test(char)) return 0.34;
    if (/[mwMW@]/.test(char)) return 0.85;
    return 0.6;
};

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const createContext = (): Context2D | null => {
    try {
        if (typeof OffscreenCanvas !== 'undefined') {
            const context = new OffscreenCanvas(8, 8).getContext('2d');
            if (context) return context as OffscreenCanvasRenderingContext2D;
        }
        if (typeof document !== 'undefined') return document.createElement('canvas').getContext('2d');
    } catch {
        // 沒有 canvas 的環境走估算。
    }
    return null;
};

/** 按字型量字寬（帶快取）；環境裡沒有 canvas 時退回估算。 */
export const createGlyphMeasure = (font: string, weight: number): GlyphMeasure => {
    const context = createContext();
    const cache = new Map<string, number>();
    if (context) context.font = glyphFont(weight, 100, font);
    return char => {
        let width = cache.get(char);
        if (width === undefined) {
            width = context ? context.measureText(char).width / 100 : estimateAdvance(char);
            if (!Number.isFinite(width) || width <= 0) width = estimateAdvance(char);
            cache.set(char, width);
        }
        return width;
    };
};

export interface GlyphEntry {
    char: string;
    /** 紋理裡畫字用的字號（邏輯畫素）：精靈縮放 = 顯示字號 / px。 */
    px: number;
    fill: Texture;
    /** 描邊胖字（描邊 + 填充），描邊層與描邊字的硬陰影用。 */
    fat: Texture | null;
    /** 柔邊光暈字（glow 強調）。 */
    glow: Texture | null;
    /** 兩半字：lr = 左 / 右（錨點分別在右緣 / 左緣中點），tb = 上 / 下。 */
    halves: [Texture, Texture] | null;
}

export interface GlyphAtlasOptions {
    font: string;
    weight: number;
    resolution: number;
    /** 每個字與它要畫的字號（邏輯畫素，取這個字出現過的最大顯示字號）。 */
    chars: ReadonlyMap<string, number>;
    /** 亂碼字表（scramble）：這些字按 px 畫。 */
    scramble?: { chars: readonly string[]; px: number } | null;
    /** 描邊寬度（字號的倍數）；0 = 不畫胖字。 */
    outline: number;
    glow: boolean;
    halves: 'lr' | 'tb' | null;
    /** 圖集點陣圖邊長上限（物理畫素）；不給時按 resolveGlyphAtlasLimit。 */
    maxCanvasPx?: number;
}

export interface GlyphAtlas {
    entry: (char: string) => GlyphEntry;
    scramble: GlyphEntry[];
    /**
     * 把字畫進圖集（描邊、光暈的 shadowBlur 都在這裡，是建字最貴的一步）；只畫一次，這次真的畫了返回 true。
     * 紋理與幀在建圖集時就有了，畫之前是透明的：鏡頭快出場時再畫，建場景那一幀不用把整段的字都光柵化。
     */
    paint?: () => boolean;
    destroy: () => void;
}

export type BuildGlyphAtlas = (pixi: PixiModule, options: GlyphAtlasOptions) => GlyphAtlas;

type Variant = 'fill' | 'fat' | 'glow';

interface Cell {
    char: string;
    px: number;
    variant: Variant;
    side: number;
    x: number;
    y: number;
    scramble: boolean;
}

/**
 * 圖集點陣圖邊長的基礎上限（物理畫素，和原來一樣）：使用者選的解析度倍數大於 1（超取樣）時按倍數放大，字才真的按那個密度畫（#929）；
 * 螢幕本身的密度不放大它，倍數為 1 時和原來完全一樣。
 */
const ATLAS_BASE_LIMIT_PX = 4096;
/** 圖集點陣圖邊長的硬上限（物理畫素）：8192² 的 RGBA 已是 256 MB，再大一張就吃掉太多記憶體與視訊記憶體。 */
const ATLAS_HARD_LIMIT_PX = 8192;
/** GPU 單張紋理的邊長上限：執行時建好上下文後報上來；報之前（以及單測裡）按 WebGL 幾乎都滿足的 4096 算。 */
let gpuTextureLimitPx = 4096;

/** 執行時建好 WebGL 上下文後報 MAX_TEXTURE_SIZE（各執行時同一塊 GPU，報的值一樣）。 */
export const setHanabiGlyphTextureLimit = (px: number) => {
    if (Number.isFinite(px) && px >= 2048) gpuTextureLimitPx = Math.floor(px);
};

/**
 * 圖集點陣圖邊長上限（物理畫素）：基礎上限 × 超取樣倍數（渲染倍率 ÷ 花火自己的畫素密度，不小於 1），再和 GPU 紋理上限、
 * 硬上限取小；給了 maxCanvasPx 就用它。
 */
export const resolveGlyphAtlasLimit = (resolution: number, maxCanvasPx?: number, devicePixelRatio = globalThis.devicePixelRatio ?? 1) => {
    if (maxCanvasPx !== undefined) return maxCanvasPx;
    const superscale = Math.max(1, resolution / resolveHanabiBaseResolution(devicePixelRatio));
    return Math.min(ATLAS_BASE_LIMIT_PX * superscale, Math.max(ATLAS_BASE_LIMIT_PX, gpuTextureLimitPx), ATLAS_HARD_LIMIT_PX);
};

/** 一格的邊長（邏輯畫素）：字框 1.3 倍 + 描邊 / 光暈的外擴。 */
const cellSide = (px: number, outline: number, glow: boolean) =>
    Math.ceil(px * 1.3 + 2 * Math.max(outline * px, glow ? px * 0.32 : 0) + 4);

export const buildGlyphAtlas: BuildGlyphAtlas = (pixi, options) => {
    const variants: Variant[] = ['fill'];
    if (options.outline > 0) variants.push('fat');
    if (options.glow) variants.push('glow');
    const cells: Cell[] = [];
    const add = (char: string, px: number, scramble: boolean) => {
        const side = cellSide(px, options.outline, options.glow);
        const kinds: Variant[] = scramble ? variants.filter(v => v !== 'glow') : variants;
        kinds.forEach(variant => cells.push({ char, px, variant, side, x: 0, y: 0, scramble }));
    };
    options.chars.forEach((px, char) => {
        if (char.trim().length > 0) add(char, Math.max(4, px), false);
    });
    options.scramble?.chars.forEach(char => add(char, Math.max(4, options.scramble!.px), true));

    // 按行裝箱（高的在前）。
    const gap = 2;
    const area = cells.reduce((sum, cell) => sum + (cell.side + gap) ** 2, 0);
    const maxSide = cells.reduce((max, cell) => Math.max(max, cell.side), 1);
    const shelfWidth = Math.max(maxSide + gap, Math.ceil(Math.sqrt(area) * 1.15));
    const order = cells.map((_, index) => index).sort((a, b) => cells[b]!.side - cells[a]!.side);
    let x = 0;
    let y = 0;
    let shelf = 0;
    let width = 1;
    order.forEach(index => {
        const cell = cells[index]!;
        if (x + cell.side > shelfWidth && x > 0) {
            x = 0;
            y += shelf + gap;
            shelf = 0;
        }
        cell.x = x;
        cell.y = y;
        x += cell.side + gap;
        shelf = Math.max(shelf, cell.side);
        width = Math.max(width, x);
    });
    const height = Math.max(1, y + shelf);
    // 上限按物理畫素：點陣圖邊長 = 邏輯邊長 × resolution，不超過它。
    const limit = resolveGlyphAtlasLimit(options.resolution, options.maxCanvasPx);
    const resolution = Math.max(0.1, Math.min(options.resolution, limit / width, limit / height));

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width * resolution));
    canvas.height = Math.max(1, Math.ceil(height * resolution));
    const source = new pixi.CanvasSource({ resource: canvas, resolution });
    let painted = false;
    const paint = () => {
        if (painted) return false;
        painted = true;
        const context = canvas.getContext('2d')!;
        context.setTransform(resolution, 0, 0, resolution, 0, 0);
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = '#ffffff';
        context.strokeStyle = '#ffffff';
        context.lineJoin = 'round';
        cells.forEach(cell => {
            context.font = glyphFont(options.weight, cell.px, options.font);
            const cx = cell.x + cell.side / 2;
            const cy = cell.y + cell.side / 2;
            if (cell.variant === 'fat') {
                context.lineWidth = options.outline * cell.px * 2;
                context.strokeText(cell.char, cx, cy);
                context.fillText(cell.char, cx, cy);
            } else if (cell.variant === 'glow') {
                context.save();
                context.shadowColor = '#ffffff';
                // shadowBlur 不受變換縮放，要自己乘解析度。
                context.shadowBlur = cell.px * 0.22 * resolution;
                context.globalAlpha = 0.85;
                context.fillText(cell.char, cx, cy);
                context.fillText(cell.char, cx, cy);
                context.restore();
            } else {
                context.fillText(cell.char, cx, cy);
            }
        });
        // 畫之前若已經上傳過（透明的），這裡讓它下一幀重新上傳。
        source.update();
        return true;
    };

    const textures: Texture[] = [];
    const sub = (fx: number, fy: number, fw: number, fh: number) => {
        const texture = new pixi.Texture({ source, frame: new pixi.Rectangle(fx, fy, fw, fh) });
        textures.push(texture);
        return texture;
    };
    const entries = new Map<string, GlyphEntry>();
    const scrambleEntries = new Map<string, GlyphEntry>();
    cells.forEach(cell => {
        const map = cell.scramble ? scrambleEntries : entries;
        let entry = map.get(cell.char);
        if (!entry) {
            entry = { char: cell.char, px: cell.px, fill: null as unknown as Texture, fat: null, glow: null, halves: null };
            map.set(cell.char, entry);
        }
        const texture = sub(cell.x, cell.y, cell.side, cell.side);
        if (cell.variant === 'fill') {
            entry.fill = texture;
            if (options.halves && !cell.scramble) {
                const half = cell.side / 2;
                entry.halves = options.halves === 'lr'
                    ? [sub(cell.x, cell.y, half, cell.side), sub(cell.x + half, cell.y, half, cell.side)]
                    : [sub(cell.x, cell.y, cell.side, half), sub(cell.x, cell.y + half, cell.side, half)];
            }
        } else if (cell.variant === 'fat') entry.fat = texture;
        else entry.glow = texture;
    });
    const blank: GlyphEntry = { char: ' ', px: 1, fill: pixi.Texture.EMPTY, fat: null, glow: null, halves: null };
    return {
        entry: char => entries.get(char) ?? blank,
        scramble: options.scramble?.chars.map(char => scrambleEntries.get(char)!).filter(Boolean) ?? [],
        paint,
        destroy: () => {
            textures.forEach(texture => texture.destroy(false));
            source.destroy();
        },
    };
};

const SCRAMBLE_KANA = Array.from('アイウエオカキクケコサシスセソタチツテトナニヌネハヒフヘホマミムメモヤユヨラリルレロワヲン＃％＆＊？！◆※');
const SCRAMBLE_LATIN = Array.from('ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*?!<>/+=');

/** 亂碼字表：中日文的行用片假名與符號，拉丁字母的行用字母數字與符號；按隨機數取 count 個。 */
export const pickScrambleChars = (text: string, count: number, random: () => number): string[] => {
    const pool = [...(hasCjk(text) ? SCRAMBLE_KANA : SCRAMBLE_LATIN)];
    const picked: string[] = [];
    while (picked.length < count && pool.length > 0) {
        picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
    }
    return picked;
};
