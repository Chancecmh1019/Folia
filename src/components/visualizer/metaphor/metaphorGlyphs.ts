import type { MetaphorMeasure } from './metaphorLayout';

// src/components/visualizer/metaphor/metaphorGlyphs.ts
// 隱喻的字形來源：每個字在 2D 畫布上畫一次，取它的透明度做兩遍模糊，存成一格兩個通道——
// 緊的（輕微模糊：放大後切閾值，邊緣仍然是乾淨的，和 SDF 一個道理，所以大特寫不用更大的貼圖）
// 和寬的（大模糊：字周圍的一團，開唱時字從這一團裡凝出來，也讓字和旁邊的融球連得上）。
// 筆畫密的字（漢字、假名、諺文）用輕一檔的字重畫、寬的那團也淡一些：墨是切閾值切出來的，本來就比字形胖一圈，
// 粗體的密字一胖筆畫就糊到一起，讀不出來。
// 註記（線稿上的公式和標籤）是另一種字型：襯線的斜體，像手邊的演算紙。要它的字時在字前面加 METAPHOR_NOTE_PREFIX。
// 模糊自己算（三遍盒式模糊），不用 ctx.filter：WebKit 沒有它。一句的字拼成一張圖集（buildMetaphorAtlas）。

/** 字高在格子裡佔多少畫素、四周留多少（寬模糊要的地方）、一格多大。 */
export const METAPHOR_GLYPH_EM = 72;
const PAD = 28;
export const METAPHOR_GLYPH_CELL = METAPHOR_GLYPH_EM + PAD * 2;
/** 一格在世界裡的邊長：字高的多少倍。 */
export const METAPHOR_GLYPH_WORLD = METAPHOR_GLYPH_CELL / METAPHOR_GLYPH_EM;

const CELL = METAPHOR_GLYPH_CELL;
const BASELINE = 0.86;
const TIGHT_RADIUS = 1;
const WIDE_RADIUS = 6;
const WIDE_GAIN = 1.5;
/** 筆畫密的字：字重最多到這一檔，寬通道乘這麼多。 */
const DENSE_WEIGHT = 500;
const DENSE_WIDE = 0.6;
const DENSE_CHAR = /[\u2E80-\u2FDF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/u;
const CACHE_LIMIT = 400;
/** 字前面帶這個就是註記的字。 */
export const METAPHOR_NOTE_PREFIX = '\u0001';
const NOTE_FONT = `italic 500 ${METAPHOR_GLYPH_EM}px "Cambria Math", "STIX Two Math", Cambria, Georgia, "Times New Roman", serif`;
const ATLAS_COLUMNS = 8;

/** 一個方向上的盒式模糊（滑動視窗求和，邊界外當 0）。 */
const blurLines = (source: Float32Array, target: Float32Array, radius: number, step: number, lineStep: number) => {
    const window = radius * 2 + 1;
    for (let line = 0; line < CELL; line += 1) {
        const base = line * lineStep;
        let sum = 0;
        for (let index = 0; index <= radius; index += 1) sum += source[base + index * step];
        for (let index = 0; index < CELL; index += 1) {
            target[base + index * step] = sum / window;
            const add = index + radius + 1;
            const drop = index - radius;
            if (add < CELL) sum += source[base + add * step];
            if (drop >= 0) sum -= source[base + drop * step];
        }
    }
};

/** 三遍盒式模糊，近似高斯；結果留在 buffer 裡，scratch 是工作區。 */
const blur = (buffer: Float32Array, scratch: Float32Array, radius: number) => {
    for (let pass = 0; pass < 3; pass += 1) {
        blurLines(buffer, scratch, radius, 1, CELL);
        blurLines(scratch, buffer, radius, CELL, 1);
    }
};

export interface MetaphorAtlas {
    data: Uint8Array<ArrayBuffer>;
    width: number;
    height: number;
    /** 每個字在圖集裡的那一格：左、上、右、下（0..1，上是資料的第一行）。 */
    rects: Map<string, [number, number, number, number]>;
}

export class MetaphorGlyphSource {
    private readonly canvas = document.createElement('canvas');
    private readonly context: CanvasRenderingContext2D;
    private readonly cells = new Map<string, Uint8Array>();
    private readonly advances = new Map<string, number>();
    private readonly work = new Float32Array(CELL * CELL);
    private readonly wide = new Float32Array(CELL * CELL);
    private readonly scratch = new Float32Array(CELL * CELL);
    private font = '';
    private denseFont = '';

    constructor(stack: string, weight: number) {
        this.canvas.width = CELL;
        this.canvas.height = CELL;
        const context = this.canvas.getContext('2d', { willReadFrequently: true });
        if (!context) throw new Error('2D canvas is unavailable');
        this.context = context;
        this.setFont(stack, weight);
    }

    /** 換字型或字重：變了返回 true，快取作廢。 */
    setFont(stack: string, weight: number): boolean {
        const font = `${weight} ${METAPHOR_GLYPH_EM}px ${stack}`;
        if (font === this.font) return false;
        this.font = font;
        this.denseFont = `${Math.min(weight, DENSE_WEIGHT)} ${METAPHOR_GLYPH_EM}px ${stack}`;
        this.clear();
        return true;
    }

    clear() {
        this.cells.clear();
        this.advances.clear();
    }

    /** 主題字型載入好了沒有（沒好時畫的是回退字型）。 */
    fontReady(): boolean {
        try {
            return document.fonts.check(this.font);
        } catch {
            return true;
        }
    }

    /** 一個字的步進寬度，字高的倍數。 */
    readonly measure: MetaphorMeasure = char => this.advance(char, char, this.font);

    /** 註記的一個字的步進寬度。 */
    readonly measureNote: MetaphorMeasure = char => this.advance(METAPHOR_NOTE_PREFIX + char, char, NOTE_FONT);

    private advance(key: string, char: string, font: string) {
        let advance = this.advances.get(key);
        if (advance === undefined) {
            this.context.font = font;
            advance = Math.max(0.2, this.context.measureText(char).width / METAPHOR_GLYPH_EM);
            if (this.advances.size >= CACHE_LIMIT * 2) this.advances.clear();
            this.advances.set(key, advance);
        }
        return advance;
    }

    /** 一個字的一格：CELL × CELL，每畫素兩個位元組（緊、寬）。key 是字本身，或者 METAPHOR_NOTE_PREFIX 加字。 */
    cell(key: string): Uint8Array {
        const cached = this.cells.get(key);
        if (cached) return cached;
        const { context, work, wide, scratch } = this;
        const note = key.startsWith(METAPHOR_NOTE_PREFIX);
        const char = note ? key.slice(METAPHOR_NOTE_PREFIX.length) : key;
        const dense = !note && DENSE_CHAR.test(char);
        const wideGain = dense ? WIDE_GAIN * DENSE_WIDE : WIDE_GAIN;
        context.clearRect(0, 0, CELL, CELL);
        context.font = note ? NOTE_FONT : dense ? this.denseFont : this.font;
        context.textAlign = 'center';
        context.textBaseline = 'alphabetic';
        context.fillStyle = '#fff';
        context.fillText(char, CELL / 2, PAD + METAPHOR_GLYPH_EM * BASELINE);
        const pixels = context.getImageData(0, 0, CELL, CELL).data;
        for (let index = 0; index < work.length; index += 1) {
            work[index] = pixels[index * 4 + 3] / 255;
            wide[index] = work[index];
        }
        blur(work, scratch, TIGHT_RADIUS);
        blur(wide, scratch, WIDE_RADIUS);
        const cell = new Uint8Array(CELL * CELL * 2);
        for (let index = 0; index < work.length; index += 1) {
            cell[index * 2] = Math.round(Math.min(1, work[index]) * 255);
            cell[index * 2 + 1] = Math.round(Math.min(1, wide[index] * wideGain) * 255);
        }
        if (this.cells.size >= CACHE_LIMIT) this.cells.clear();
        this.cells.set(key, cell);
        return cell;
    }
}

/** 把幾個字的格子拼成一張 RGBA 圖集（R 緊、G 寬）；同一個字只佔一格。 */
export const buildMetaphorAtlas = (source: MetaphorGlyphSource, chars: readonly string[]): MetaphorAtlas => {
    const unique = Array.from(new Set(chars));
    const columns = Math.max(1, Math.min(ATLAS_COLUMNS, unique.length));
    const rows = Math.max(1, Math.ceil(unique.length / columns));
    const width = columns * CELL;
    const height = rows * CELL;
    const data = new Uint8Array(width * height * 4);
    const rects: MetaphorAtlas['rects'] = new Map();
    unique.forEach((char, order) => {
        const column = order % columns;
        const row = Math.floor(order / columns);
        const cell = source.cell(char);
        for (let y = 0; y < CELL; y += 1) {
            let to = ((row * CELL + y) * width + column * CELL) * 4;
            let from = y * CELL * 2;
            for (let x = 0; x < CELL; x += 1) {
                data[to] = cell[from];
                data[to + 1] = cell[from + 1];
                data[to + 3] = 255;
                to += 4;
                from += 2;
            }
        }
        rects.set(char, [column / columns, row / rows, (column + 1) / columns, (row + 1) / rows]);
    });
    return { data, width, height, rects };
};
