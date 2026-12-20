import { resolveLucideIconNode } from '../../../../services/lucideIconResolver';
import { lucideIconPath2d } from '../../lucidePath2d';
import type { WordColorRange } from '../../wordColoring';
import type { MachiBoardLayout, MachiMeasure } from './boardLayout';

// src/components/visualizer/machi/engine/signRaster.ts
// 町景招牌的共用 Canvas 2D 畫法：字型與測量、主題圖示（線稿）、縮字與折行、歌詞屏字面（上半張未唱、下半張已唱，
// 關鍵詞用自己的顏色）、LED 跑馬燈的字條。各場景自己的招牌畫法在場景目錄裡（便利店是 konbiniSignPaint.ts）。
// 字型棧與字重由呼叫方按主題給（resolveThemeFontStack / resolveThemeFontWeight），測量與繪製用同一個字型。
// 圖示先載入好再畫（loadLucideIcons）。

export interface MachiFont {
    stack: string;
    weight: number;
}

/** 量字用的參考字號。 */
export const MACHI_REFERENCE_PX = 100;

export const fontSpec = (font: MachiFont, px: number) => `${font.weight} ${px.toFixed(1)}px ${font.stack}`;

let measureContext: CanvasRenderingContext2D | null = null;

/** 按參考字號量字寬（快取在這一個字型上）。 */
export const createMachiMeasure = (font: MachiFont): MachiMeasure => {
    if (!measureContext) measureContext = document.createElement('canvas').getContext('2d');
    const cache = new Map<string, number>();
    const spec = fontSpec(font, MACHI_REFERENCE_PX);
    return (text: string) => {
        if (!text) return 0;
        let width = cache.get(text);
        if (width === undefined) {
            measureContext!.font = spec;
            width = measureContext!.measureText(text).width;
            if (cache.size > 4000) cache.clear();
            cache.set(text, width);
        }
        return width;
    };
};

export const createCanvas = (width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
};

export const context2d = (canvas: HTMLCanvasElement) => canvas.getContext('2d')!;

/** 一個主題圖示，畫成線稿（stroke），放在 (x, y) 起、邊長 size 的方框裡。 */
export const drawIcon = (
    context: CanvasRenderingContext2D,
    name: string | undefined,
    fallbacks: readonly string[],
    x: number,
    y: number,
    size: number,
    color: string,
    lineWidth = 2.2,
) => {
    const node = [name, ...fallbacks].map(candidate => (candidate ? resolveLucideIconNode(candidate) : null)).find(Boolean);
    context.save();
    context.translate(x, y);
    context.scale(size / 24, size / 24);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    if (node) context.stroke(lucideIconPath2d(node));
    else {
        context.beginPath();
        context.arc(12, 12, 8, 0, Math.PI * 2);
        context.stroke();
    }
    context.restore();
};

/** 霓虹燈管寫字（描邊）：外面一圈光暈（同色），裡面一道近白的芯。 */
export const strokeNeonText = (context: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, glow: number) => {
    context.shadowColor = color;
    context.shadowBlur = glow;
    context.strokeStyle = color;
    context.lineWidth = glow * 0.45;
    context.strokeText(text, x, y);
    context.shadowBlur = glow * 0.4;
    context.strokeStyle = '#ffffff';
    context.lineWidth = glow * 0.14;
    context.strokeText(text, x, y);
    context.shadowBlur = 0;
};

/** 把一段字縮到 maxWidth 以內的字號。 */
export const fitFont = (context: CanvasRenderingContext2D, font: MachiFont, text: string, maxWidth: number, maxPx: number, minPx = 8) => {
    let px = maxPx;
    context.font = fontSpec(font, px);
    const width = context.measureText(text).width;
    if (width > maxWidth) px = Math.max(minPx, (px * maxWidth) / width);
    context.font = fontSpec(font, px);
    return px;
};

/** 按寬度折行（中日韓逐字，拉丁按詞），最多 maxLines 行，超出的末行加省略號。 */
export const wrapText = (context: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) => {
    const units = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+\s*|\s+/gu) ?? [];
    const lines: string[] = [];
    let current = '';
    units.forEach(unit => {
        const next = current + unit;
        if (current && context.measureText(next.trimEnd()).width > maxWidth) {
            lines.push(current.trimEnd());
            current = unit.trimStart();
        } else current = next;
    });
    if (current.trim()) lines.push(current.trimEnd());
    if (lines.length > maxLines) {
        const kept = lines.slice(0, maxLines);
        let last = kept[maxLines - 1]!;
        while (last.length > 1 && context.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
        kept[maxLines - 1] = `${last}…`;
        return kept;
    }
    return lines;
};

export interface MachiBoardPaint {
    layout: MachiBoardLayout;
    font: MachiFont;
    unlit: string;
    lit: string;
    /** 關鍵詞著色的字元範圍（按 fullText 的 UTF-16 下標）。 */
    keywordRanges: readonly WordColorRange[];
    /** 曲名卡：第一行用 lit 色，第二行用 unlit 色，整面都“亮着”。 */
    card?: boolean;
}

/** 廣告屏字面：canvas 上半張是未唱的字，下半張是唱到的字（著色器按點亮位置在兩者之間切）。 */
export const paintMachiBoard = (canvas: HTMLCanvasElement, paint: MachiBoardPaint) => {
    const context = context2d(canvas);
    const half = canvas.height / 2;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.textBaseline = 'middle';
    context.textAlign = 'left';
    const { layout, font } = paint;
    const scaleY = half / layout.height;
    const scaleX = canvas.width / layout.width;
    layout.rows.forEach((row, rowIndex) => {
        const px = row.fontPx;
        context.font = fontSpec(font, px * scaleX);
        row.glyphs.forEach(glyph => {
            const x = glyph.x0 * scaleX;
            const y = row.centerY * scaleY;
            const keyword = paint.keywordRanges.find(range => glyph.offset >= range.startOffset && glyph.offset < range.endOffset);
            // 上半：未唱。
            context.fillStyle = paint.card && rowIndex === 0 ? paint.lit : paint.unlit;
            context.fillText(glyph.text, x, y);
            // 下半：唱到的字。螢幕上的字是乾淨的畫素，不畫光暈（光暈會糊字，也會被 bloom 再放大一圈）。
            const color = paint.card ? (rowIndex === 0 ? paint.lit : paint.unlit) : (keyword?.color ?? paint.lit);
            context.fillStyle = color;
            context.fillText(glyph.text, x, y + half);
        });
    });
};

/** LED 跑馬燈的字條：黑底白字一長條，著色器按點陣取樣、著 LED 色、橫向滾動。返回字條的實際寬度（畫素）。 */
export const paintMachiLedStrip = (canvas: HTMLCanvasElement, font: MachiFont, text: string) => {
    const context = context2d(canvas);
    const { width, height } = canvas;
    context.fillStyle = '#000000';
    context.fillRect(0, 0, width, height);
    context.textBaseline = 'middle';
    context.textAlign = 'left';
    context.fillStyle = '#ffffff';
    const px = fitFont(context, font, text, width * 0.94, height * 0.78, height * 0.4);
    context.font = fontSpec(font, px);
    // 字條按自己的寬度迴圈：末尾留一段空白再接開頭。
    const used = Math.min(width, context.measureText(text).width + height * 3);
    context.fillText(text, height * 1.5, height * 0.54);
    return used;
};
