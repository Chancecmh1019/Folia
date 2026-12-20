// Copyright (c) 2026 chthollyphile
import type { Texture } from 'pixi.js';
import { resolveLucideIconNode } from '../../../../services/lucideIconResolver';
import { lucideIconPath2d } from '../../lucidePath2d';
import type { PixiModule } from '../types';
import { CANDY, CANDY_INK, HANABI_FALLBACK_ICON, type PatchPattern, type StickerShape, type StripStyle, type TapePattern } from './collagePlan';

// src/components/visualizer/hanabi/collage/collagePainters.ts
// 拼貼件的紋理：在 Canvas 2D 上畫好（帶白邊、硬陰影、花紋），按渲染倍率畫，按 key 快取在一個場景單元裡，單元銷燬時一起釋放。
// 貼紙是「模切貼紙」的樣子：形狀 + 一圈粗白邊 + 偏移的淺陰影；膠帶半透明、兩端鋸齒；擬聲字用圓體粗字。
// 裝飾帶是可以平鋪的一節：膠片（齒孔挖空、一格格粉彩畫面）、剪下線（一段虛線）、蕾絲花邊（一個波浪 + 孔眼），
// 沿帶子方向重複；剪下線另有一把剪刀。
// 圖示貼紙：主題的 lucide 圖示按 SVG 節點畫進畫布（Path2D 直接吃 path 的 d），一圈粗白邊 + 淺陰影 + 彩色描線。
// 顏色直接畫進紋理（白邊、深色字不能跟著 tint 變），所以 key 裡帶顏色；同一首歌裡重複的組合不多。

/** 裝飾字用的圓體：系統裡有就用，沒有回落到主題字型。 */
export const POP_FONT_FAMILIES = '"M PLUS Rounded 1c", "Zen Maru Gothic", "Kosugi Maru", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", "Yu Gothic UI", "Meiryo UI", "Microsoft YaHei UI"';

type Context2D = CanvasRenderingContext2D;

const css = (color: number, alpha = 1) => `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${alpha})`;

export interface CollageTextureCache {
    sticker: (shape: StickerShape, color: number, label: string | null) => Texture;
    tape: (color: number, pattern: TapePattern) => Texture;
    /** 紙片 / 視窗的花紋小格（白色，靠 tint 上色；平鋪用）。 */
    pattern: (pattern: Exclude<PatchPattern, 'plain'>) => Texture;
    /** 裝飾帶沿長度方向平鋪的一節（紋理的高 = 帶子的粗細）。 */
    strip: (style: StripStyle, color: number, thickness: number) => Texture;
    /** 剪下線的剪刀（尖朝 +x），邊長約是線粗的 2.3 倍。 */
    scissors: (thickness: number) => Texture;
    /** 重複字的一個單元：空心描邊字（或淡的實心字）+ 間隔。 */
    echo: (text: string, color: number, size: number, axis: 'x' | 'y') => Texture;
    /** 粗字貼紙（開場標題卡的曲名）：彩色粗字 + 粗白邊 + 深色硬陰影。 */
    sound: (text: string, color: number, size: number) => Texture;
    /** 圖示貼紙：lucide 圖示（匯出名，須已載入）+ 粗白邊；邊長 size。圖示取不到時退回花。 */
    icon: (name: string, color: number, size: number) => Texture;
    /** 標籤：圓角膠囊裡一行小字。 */
    label: (text: string, color: number, size: number) => Texture;
    destroy: () => void;
}

/** 貼紙紋理的基準邊長（邏輯畫素）；精靈按需要的尺寸縮放。 */
export const STICKER_PX = 112;

const pathHeart = (context: Context2D, c: number, r: number) => {
    context.moveTo(c, c + r * 0.85);
    context.bezierCurveTo(c - r * 1.25, c + r * 0.05, c - r * 0.95, c - r * 0.95, c, c - r * 0.42);
    context.bezierCurveTo(c + r * 0.95, c - r * 0.95, c + r * 1.25, c + r * 0.05, c, c + r * 0.85);
};

const pathStar = (context: Context2D, c: number, r: number, points: number, inner: number, rotation = -Math.PI / 2) => {
    for (let i = 0; i < points * 2; i += 1) {
        const radius = i % 2 === 0 ? r : r * inner;
        const angle = rotation + (i * Math.PI) / points;
        const x = c + Math.cos(angle) * radius;
        const y = c + Math.sin(angle) * radius;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
    }
    context.closePath();
};

const pathSparkle = (context: Context2D, c: number, r: number) => {
    const pinch = r * 0.16;
    context.moveTo(c, c - r);
    context.quadraticCurveTo(c + pinch, c - pinch, c + r, c);
    context.quadraticCurveTo(c + pinch, c + pinch, c, c + r);
    context.quadraticCurveTo(c - pinch, c + pinch, c - r, c);
    context.quadraticCurveTo(c - pinch, c - pinch, c, c - r);
    context.closePath();
};

const pathFlower = (context: Context2D, c: number, r: number) => {
    for (let i = 0; i < 5; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        context.moveTo(c + Math.cos(angle) * r * 0.55 + r * 0.42, c + Math.sin(angle) * r * 0.55);
        context.arc(c + Math.cos(angle) * r * 0.55, c + Math.sin(angle) * r * 0.55, r * 0.42, 0, Math.PI * 2);
    }
};

const pathCloud = (context: Context2D, c: number, r: number) => {
    const bumps: Array<[number, number, number]> = [[-0.5, 0.15, 0.38], [-0.12, -0.18, 0.48], [0.38, -0.02, 0.42], [0.62, 0.25, 0.28], [0.05, 0.3, 0.4]];
    bumps.forEach(([dx, dy, k]) => {
        context.moveTo(c + dx * r + k * r, c + dy * r);
        context.arc(c + dx * r, c + dy * r, k * r, 0, Math.PI * 2);
    });
};

const pathRibbon = (context: Context2D, c: number, r: number) => {
    // 蝴蝶結：兩片圓角三角 + 中間的結。
    context.moveTo(c, c);
    context.bezierCurveTo(c - r * 0.5, c - r * 0.75, c - r * 1.05, c - r * 0.55, c - r * 0.95, c);
    context.bezierCurveTo(c - r * 1.05, c + r * 0.55, c - r * 0.5, c + r * 0.75, c, c);
    context.bezierCurveTo(c + r * 0.5, c - r * 0.75, c + r * 1.05, c - r * 0.55, c + r * 0.95, c);
    context.bezierCurveTo(c + r * 1.05, c + r * 0.55, c + r * 0.5, c + r * 0.75, c, c);
    context.moveTo(c + r * 0.24, c);
    context.arc(c, c, r * 0.24, 0, Math.PI * 2);
};

const pathCat = (context: Context2D, c: number, r: number) => {
    // 貓臉：圓臉 + 兩隻三角耳。
    context.moveTo(c + r * 0.78, c + r * 0.12);
    context.arc(c, c + r * 0.12, r * 0.78, 0, Math.PI * 2);
    context.moveTo(c - r * 0.72, c - r * 0.2);
    context.lineTo(c - r * 0.62, c - r * 0.95);
    context.lineTo(c - r * 0.12, c - r * 0.6);
    context.closePath();
    context.moveTo(c + r * 0.72, c - r * 0.2);
    context.lineTo(c + r * 0.62, c - r * 0.95);
    context.lineTo(c + r * 0.12, c - r * 0.6);
    context.closePath();
};

const pathBubble = (context: Context2D, c: number, r: number) => {
    const w = r * 1.0;
    const h = r * 0.72;
    const top = c - h * 0.95;
    const radius = h * 0.55;
    context.roundRect(c - w, top, w * 2, h * 1.6, radius);
    context.moveTo(c - w * 0.35, top + h * 1.55);
    context.lineTo(c - w * 0.62, top + h * 2.15);
    context.lineTo(c - w * 0.02, top + h * 1.55);
    context.closePath();
};

const SHAPE_PATHS: Record<StickerShape, (context: Context2D, c: number, r: number) => void> = {
    heart: pathHeart,
    star: (context, c, r) => pathStar(context, c, r, 5, 0.48),
    sparkle: pathSparkle,
    flower: pathFlower,
    cloud: pathCloud,
    ribbon: pathRibbon,
    cat: pathCat,
    bubble: pathBubble,
};

/** 圓體粗字的 font 串。 */
const popFont = (px: number, fallback: string) => `800 ${px}px ${POP_FONT_FAMILIES}, ${fallback}`;

export const createCollageTextureCache = (pixi: PixiModule, resolution: number, fallbackFont: string): CollageTextureCache => {
    const scale = Math.max(1, Math.min(2, resolution || 1));
    const cache = new Map<string, Texture>();
    const measureContext = document.createElement('canvas').getContext('2d')!;

    /** 按邏輯尺寸開一張畫布，返回已經按倍率縮放好的 context。 */
    const canvasOf = (width: number, height: number) => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(width * scale));
        canvas.height = Math.max(1, Math.ceil(height * scale));
        const context = canvas.getContext('2d')!;
        context.setTransform(scale, 0, 0, scale, 0, 0);
        return { canvas, context };
    };

    const finish = (key: string, canvas: HTMLCanvasElement) => {
        const source = new pixi.CanvasSource({ resource: canvas, resolution: scale });
        const texture = new pixi.Texture({ source });
        cache.set(key, texture);
        return texture;
    };

    const cached = (key: string, paint: () => HTMLCanvasElement) => cache.get(key) ?? finish(key, paint());

    const measure = (text: string, font: string) => {
        measureContext.font = font;
        return measureContext.measureText(text).width;
    };

    const sticker = (shape: StickerShape, color: number, label: string | null) => cached(`sticker:${shape}:${color}:${label ?? ''}`, () => {
        const side = STICKER_PX;
        const { canvas, context } = canvasOf(side, side);
        const c = side / 2;
        const r = side * 0.34;
        const path = SHAPE_PATHS[shape];
        context.lineJoin = 'round';
        context.lineCap = 'round';
        // 陰影：整個貼紙（含白邊）往右下偏一點的半透明深色。
        context.save();
        context.translate(side * 0.035, side * 0.05);
        context.beginPath();
        path(context, c, r);
        context.lineWidth = side * 0.13;
        context.strokeStyle = 'rgba(30,16,48,0.28)';
        context.fillStyle = 'rgba(30,16,48,0.28)';
        context.stroke();
        context.fill();
        context.restore();
        // 白邊：描粗邊再填充。
        context.beginPath();
        path(context, c, r);
        context.lineWidth = side * 0.13;
        context.strokeStyle = '#ffffff';
        context.fillStyle = '#ffffff';
        context.stroke();
        context.fill();
        // 本體。
        context.beginPath();
        path(context, c, r);
        context.fillStyle = css(color);
        context.fill();
        // 高光：左上一小塊白。
        context.save();
        context.beginPath();
        path(context, c, r);
        context.clip();
        context.fillStyle = 'rgba(255,255,255,0.4)';
        context.beginPath();
        context.ellipse(c - r * 0.35, c - r * 0.4, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2);
        context.fill();
        context.restore();
        if (shape === 'cat') {
            // 眼睛與嘴。
            context.fillStyle = css(0x2b1f3d);
            context.beginPath();
            context.arc(c - r * 0.3, c + r * 0.08, r * 0.08, 0, Math.PI * 2);
            context.arc(c + r * 0.3, c + r * 0.08, r * 0.08, 0, Math.PI * 2);
            context.fill();
            context.strokeStyle = css(0x2b1f3d);
            context.lineWidth = r * 0.07;
            context.beginPath();
            context.arc(c - r * 0.09, c + r * 0.28, r * 0.09, 0.1, Math.PI - 0.1);
            context.arc(c + r * 0.09, c + r * 0.28, r * 0.09, 0.1, Math.PI - 0.1);
            context.stroke();
            context.fillStyle = 'rgba(255,120,160,0.55)';
            context.beginPath();
            context.ellipse(c - r * 0.5, c + r * 0.3, r * 0.12, r * 0.07, 0, 0, Math.PI * 2);
            context.ellipse(c + r * 0.5, c + r * 0.3, r * 0.12, r * 0.07, 0, 0, Math.PI * 2);
            context.fill();
        }
        if (label) {
            let px = r * 0.62;
            const font = () => popFont(px, fallbackFont);
            while (px > 8 && measure(label, font()) > r * 1.7) px -= 1;
            context.font = font();
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillStyle = css(0x2b1f3d);
            context.fillText(label, c, c - r * 0.08);
        }
        return canvas;
    });

    const tape = (color: number, pattern: TapePattern) => cached(`tape:${color}:${pattern}`, () => {
        const length = 160;
        const width = 48;
        const { canvas, context } = canvasOf(length, width);
        const tooth = 6;
        // 兩端鋸齒的膠帶外形。
        context.beginPath();
        context.moveTo(0, 0);
        for (let y = 0; y <= width; y += tooth) context.lineTo(y % (tooth * 2) === 0 ? 0 : tooth * 0.7, y);
        context.lineTo(length, width);
        for (let y = width; y >= 0; y -= tooth) context.lineTo(y % (tooth * 2) === 0 ? length : length - tooth * 0.7, y);
        context.closePath();
        context.fillStyle = css(color, 0.78);
        context.fill();
        context.save();
        context.clip();
        if (pattern === 'stripe') {
            context.strokeStyle = 'rgba(255,255,255,0.55)';
            context.lineWidth = 7;
            for (let x = -width; x < length + width; x += 18) {
                context.beginPath();
                context.moveTo(x, width);
                context.lineTo(x + width, 0);
                context.stroke();
            }
        } else if (pattern === 'dot') {
            context.fillStyle = 'rgba(255,255,255,0.65)';
            for (let y = 8; y < width; y += 16) {
                for (let x = (y / 16) % 2 === 0 ? 8 : 16; x < length; x += 16) {
                    context.beginPath();
                    context.arc(x, y, 3.2, 0, Math.PI * 2);
                    context.fill();
                }
            }
        } else {
            context.fillStyle = 'rgba(255,255,255,0.38)';
            for (let y = 0; y < width; y += 12) {
                for (let x = (y / 12) % 2 === 0 ? 0 : 12; x < length; x += 24) context.fillRect(x, y, 12, 12);
            }
        }
        context.restore();
        return canvas;
    });

    const pattern = (kind: Exclude<PatchPattern, 'plain'>) => cached(`pattern:${kind}`, () => {
        const tile = 24;
        const { canvas, context } = canvasOf(tile, tile);
        context.fillStyle = '#ffffff';
        context.strokeStyle = '#ffffff';
        if (kind === 'grid') {
            context.lineWidth = 1.2;
            context.beginPath();
            context.moveTo(0, 0.6);
            context.lineTo(tile, 0.6);
            context.moveTo(0.6, 0);
            context.lineTo(0.6, tile);
            context.stroke();
        } else if (kind === 'dots') {
            context.beginPath();
            context.arc(tile / 4, tile / 4, 2.4, 0, Math.PI * 2);
            context.arc((tile * 3) / 4, (tile * 3) / 4, 2.4, 0, Math.PI * 2);
            context.fill();
        } else {
            context.globalAlpha = 0.55;
            context.fillRect(0, 0, tile / 2, tile);
            context.fillRect(0, 0, tile, tile / 2);
        }
        return canvas;
    });

    /** 膠片：深色片基，上下兩排齒孔挖空透出後面，中間三格畫面（三種粉彩，各有一個白色小圖案）。 */
    const paintFilm = (color: number, height: number) => {
        const frame = height * 1.18;
        const width = Math.round(frame * 3);
        const { canvas, context } = canvasOf(width, height);
        context.fillStyle = css(CANDY_INK, 0.92);
        context.fillRect(0, 0, width, height);
        // 齒孔：每格四個，圓角小方孔，挖空（destination-out）。
        const pitch = frame / 4;
        const holeW = pitch * 0.48;
        const holeH = height * 0.11;
        context.save();
        context.globalCompositeOperation = 'destination-out';
        for (let k = 0; k < 12; k += 1) {
            const x = k * pitch + (pitch - holeW) / 2;
            [height * 0.07, height * 0.93 - holeH].forEach(y => {
                context.beginPath();
                context.roundRect(x, y, holeW, holeH, holeH * 0.3);
                context.fill();
            });
        }
        context.restore();
        // 畫面格：主色與兩種糖果色輪著，左上一道淺色高光，中間一個白色小圖案。
        const base = Math.max(0, (CANDY as readonly number[]).indexOf(color));
        const colors = [color, CANDY[(base + 2) % CANDY.length]!, CANDY[(base + 4) % CANDY.length]!];
        const icons: StickerShape[] = ['heart', 'star', 'sparkle'];
        for (let k = 0; k < 3; k += 1) {
            const x = k * frame + frame * 0.07;
            const y = height * 0.25;
            const w = frame * 0.86;
            const h = height * 0.5;
            context.fillStyle = css(colors[k]!, 0.92);
            context.beginPath();
            context.roundRect(x, y, w, h, h * 0.12);
            context.fill();
            context.fillStyle = 'rgba(255,255,255,0.28)';
            context.beginPath();
            context.roundRect(x + w * 0.06, y + h * 0.1, w * 0.4, h * 0.16, h * 0.08);
            context.fill();
            context.fillStyle = 'rgba(255,255,255,0.9)';
            context.save();
            context.beginPath();
            context.translate(x + w / 2, y + h / 2);
            SHAPE_PATHS[icons[k]!](context, 0, h * 0.24);
            context.fill();
            context.restore();
        }
        return canvas;
    };

    /** 剪下線：一段虛線（圓頭）+ 底下一道淺陰影，線上下留白給剪刀。 */
    const paintCut = (color: number, height: number) => {
        const period = Math.max(10, height * 0.9);
        const { canvas, context } = canvasOf(period, height);
        const line = Math.max(2, height * 0.11);
        const dash = period * 0.55;
        context.lineCap = 'round';
        context.lineWidth = line;
        context.strokeStyle = 'rgba(30,16,48,0.35)';
        context.beginPath();
        context.moveTo(line, height / 2 + line * 0.6);
        context.lineTo(line + dash - line, height / 2 + line * 0.6);
        context.stroke();
        context.strokeStyle = css(color);
        context.beginPath();
        context.moveTo(line, height / 2);
        context.lineTo(line + dash - line, height / 2);
        context.stroke();
        return canvas;
    };

    /**
     * 蕾絲花邊：白色蕾絲帶身，上下兩排細密的小波浪邊（每個波浪裡鏤一個小孔），帶身靠邊各一排孔眼，
     * 中間穿一條糖果色緞帶（帶一道高光）。一節兩個波浪。
     */
    const paintLace = (color: number, height: number) => {
        const scallop = Math.max(3, height * 0.21);
        const width = scallop * 4;
        const { canvas, context } = canvasOf(width, height);
        const top = height * 0.25;
        const bottom = height * 0.75;
        const centers = [scallop, scallop * 3];
        const shape = (dy: number) => {
            context.beginPath();
            context.rect(0, top + dy, width, bottom - top);
            centers.forEach(cx => {
                context.moveTo(cx + scallop, top + dy);
                context.arc(cx, top + dy, scallop, 0, Math.PI, true);
                context.moveTo(cx - scallop, bottom + dy);
                context.arc(cx, bottom + dy, scallop, Math.PI, 0, true);
            });
        };
        context.fillStyle = 'rgba(30,16,48,0.22)';
        shape(height * 0.05);
        context.fill();
        context.fillStyle = 'rgba(255,255,255,0.96)';
        shape(0);
        context.fill();
        // 鏤空：波浪裡的小孔、帶身邊上的孔眼（透出後面）。
        context.save();
        context.globalCompositeOperation = 'destination-out';
        centers.forEach(cx => {
            [[top - scallop * 0.45, scallop * 0.3], [bottom + scallop * 0.45, scallop * 0.3], [top + height * 0.075, height * 0.035], [bottom - height * 0.075, height * 0.035]]
                .forEach(([y, radius]) => {
                    context.beginPath();
                    context.arc(cx, y!, Math.max(0.8, radius!), 0, Math.PI * 2);
                    context.fill();
                });
        });
        context.restore();
        // 緞帶。
        const ribbonTop = height * 0.4;
        const ribbonHeight = height * 0.2;
        context.fillStyle = css(color);
        context.fillRect(0, ribbonTop, width, ribbonHeight);
        context.fillStyle = 'rgba(255,255,255,0.45)';
        context.fillRect(0, ribbonTop + ribbonHeight * 0.18, width, Math.max(1, ribbonHeight * 0.16));
        context.fillStyle = 'rgba(43,31,61,0.16)';
        context.fillRect(0, ribbonTop + ribbonHeight * 0.86, width, Math.max(1, ribbonHeight * 0.14));
        return canvas;
    };

    const strip = (style: StripStyle, color: number, thickness: number) => {
        const height = Math.max(10, Math.round(thickness));
        return cached(`strip:${style}:${color}:${height}`, () => (
            style === 'film' ? paintFilm(color, height) : style === 'cut' ? paintCut(color, height) : paintLace(color, height)
        ));
    };

    /** 剪刀：兩個指環 + 兩片在軸心交叉的刀刃，白身深色描邊（像貼紙），尖朝 +x。 */
    const scissors = (thickness: number) => {
        const side = Math.max(20, Math.round(thickness * 2.3));
        return cached(`scissors:${side}`, () => {
            const { canvas, context } = canvasOf(side, side);
            const c = side / 2;
            const ring = side * 0.15;
            context.lineJoin = 'round';
            context.lineCap = 'round';
            const outline = (path: () => void, fill: string) => {
                context.beginPath();
                path();
                context.lineWidth = side * 0.09;
                context.strokeStyle = css(CANDY_INK);
                context.stroke();
                context.fillStyle = fill;
                context.fill();
            };
            // 兩片刀刃：從軸心往右上 / 右下伸出的細長尖葉。
            [-1, 1].forEach(dir => outline(() => {
                context.moveTo(c - side * 0.12, c + dir * side * 0.1);
                context.quadraticCurveTo(c + side * 0.15, c - dir * side * 0.02, c + side * 0.46, c - dir * side * 0.06);
                context.quadraticCurveTo(c + side * 0.12, c + dir * side * 0.08, c - side * 0.12, c + dir * side * 0.16);
                context.closePath();
            }, '#ffffff'));
            // 兩個指環（粉色）。
            [-1, 1].forEach(dir => {
                context.beginPath();
                context.arc(c - side * 0.28, c + dir * side * 0.2, ring, 0, Math.PI * 2);
                context.lineWidth = side * 0.1;
                context.strokeStyle = css(CANDY_INK);
                context.stroke();
                context.lineWidth = side * 0.06;
                context.strokeStyle = css(CANDY[0]);
                context.stroke();
            });
            // 軸釘。
            context.beginPath();
            context.arc(c - side * 0.06, c, side * 0.04, 0, Math.PI * 2);
            context.fillStyle = css(CANDY_INK);
            context.fill();
            return canvas;
        });
    };

    const echo = (text: string, color: number, size: number, axis: 'x' | 'y') => {
        const px = Math.max(10, Math.round(size));
        return cached(`echo:${text}:${color}:${px}:${axis}`, () => {
            const font = popFont(px, fallbackFont);
            const textWidth = measure(text, font);
            const gapX = axis === 'x' ? px * 0.6 : px * 0.2;
            const width = Math.ceil(textWidth + gapX * 2);
            const height = Math.ceil(px * (axis === 'x' ? 1.25 : 1.3));
            const { canvas, context } = canvasOf(width, height);
            context.font = font;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.lineJoin = 'round';
            context.lineWidth = Math.max(1.5, px * 0.045);
            context.strokeStyle = css(color);
            context.strokeText(text, width / 2, height * 0.52);
            return canvas;
        });
    };

    const icon = (name: string, color: number, size: number) => {
        const node = resolveLucideIconNode(name) ?? resolveLucideIconNode(HANABI_FALLBACK_ICON);
        const side = Math.max(16, Math.round(size));
        return cached(`icon:${node ? name : '-'}:${color}:${side}`, () => {
            const { canvas, context } = canvasOf(side, side);
            // 24 單位的圖示放進邊長 side、四周留出白邊與陰影的餘量。
            const pad = side * 0.16;
            const scale = (side - pad * 2) / 24;
            context.translate(pad, pad);
            context.scale(scale, scale);
            context.lineJoin = 'round';
            context.lineCap = 'round';
            const path = node ? lucideIconPath2d(node) : null;
            const draw = (stroke: string, width: number, dx = 0, dy = 0) => {
                context.save();
                context.translate(dx, dy);
                context.strokeStyle = stroke;
                context.lineWidth = width;
                if (path) context.stroke(path);
                else {
                    // lucide 沒載入上：畫一朵五瓣小花（與貼紙的花同形）。
                    context.beginPath();
                    SHAPE_PATHS.flower(context, 12, 8);
                    context.stroke();
                }
                context.restore();
            };
            draw('rgba(30,16,48,0.3)', 7.2, 0.7, 1);
            draw('#ffffff', 7.2);
            draw(css(color), 2.8);
            return canvas;
        });
    };

    const sound = (text: string, color: number, size: number) => {
        const px = Math.max(12, Math.round(size));
        return cached(`sound:${text}:${color}:${px}`, () => {
            const font = popFont(px, fallbackFont);
            const stroke = px * 0.2;
            const shadow = px * 0.09;
            const width = Math.ceil(measure(text, font) + stroke * 2 + shadow + px * 0.2);
            const height = Math.ceil(px * 1.35 + stroke * 2 + shadow);
            const { canvas, context } = canvasOf(width, height);
            const x = width / 2 - shadow / 2;
            const y = height / 2 - shadow / 2;
            context.font = font;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.lineJoin = 'round';
            // 硬陰影 → 白邊 → 彩色字 → 字裡一道淺色高光邊。
            context.lineWidth = stroke * 2;
            context.strokeStyle = 'rgba(43,31,61,0.9)';
            context.strokeText(text, x + shadow, y + shadow);
            context.strokeStyle = '#ffffff';
            context.strokeText(text, x, y);
            context.fillStyle = css(color);
            context.fillText(text, x, y);
            context.lineWidth = Math.max(1, px * 0.04);
            context.strokeStyle = 'rgba(43,31,61,0.85)';
            context.strokeText(text, x, y);
            return canvas;
        });
    };

    const label = (text: string, color: number, size: number) => {
        const px = Math.max(10, Math.round(size));
        return cached(`label:${text}:${color}:${px}`, () => {
            const font = popFont(px, fallbackFont);
            const padX = px * 0.7;
            const height = Math.ceil(px * 1.7);
            const width = Math.ceil(measure(text, font) + padX * 2);
            const { canvas, context } = canvasOf(width + 4, height + 4);
            context.fillStyle = 'rgba(43,31,61,0.85)';
            context.beginPath();
            context.roundRect(3, 3, width, height, height / 2);
            context.fill();
            context.fillStyle = '#ffffff';
            context.beginPath();
            context.roundRect(0, 0, width, height, height / 2);
            context.fill();
            context.fillStyle = css(color);
            context.beginPath();
            context.roundRect(2, 2, width - 4, height - 4, (height - 4) / 2);
            context.fill();
            context.font = font;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillStyle = css(0x2b1f3d);
            context.fillText(text, width / 2, height * 0.54);
            return canvas;
        });
    };

    return {
        sticker,
        tape,
        pattern,
        strip,
        scissors,
        echo,
        sound,
        icon,
        label,
        destroy: () => {
            cache.forEach(texture => texture.destroy(true));
            cache.clear();
        },
    };
};
