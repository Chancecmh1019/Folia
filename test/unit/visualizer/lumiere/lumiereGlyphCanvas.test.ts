import { afterEach, describe, expect, it, vi } from 'vitest';
import * as pixi from 'pixi.js';
import { buildGlyphLine } from '@/components/visualizer/lumiere/text/glyphLine';

// test/unit/visualizer/lumiere/lumiereGlyphCanvas.test.ts
// 特別長的一行，邊長上限把 resolution 壓成非整數倍率；CanvasSource 按 (width / resolution) * resolution 反算畫素尺寸，
// 浮點誤差讓它和 canvas.width 差一點點時會回寫 canvas.width——給畫布賦寬高會清空畫布。
// 某些視窗尺寸下整行字因此成了空白紋理（字不見了，光暈與閃點還在）。字必須畫在紋理源建好之後。

/** 假畫布：按規範，給 width / height 賦值（哪怕同值）就清空內容。 */
class FakeCanvas {
    private w = 300;
    private h = 150;
    drawn = 0;
    get width() { return this.w; }
    set width(value: number) { this.w = Math.floor(value); this.drawn = 0; }
    get height() { return this.h; }
    set height(value: number) { this.h = Math.floor(value); this.drawn = 0; }
    getContext() {
        const canvas = this;
        return {
            font: '10px sans-serif',
            textBaseline: 'alphabetic',
            fillStyle: '',
            strokeStyle: '',
            globalAlpha: 1,
            lineWidth: 1,
            setTransform() {},
            measureText(text: string) {
                const px = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10);
                return { width: Array.from(text).length * px * 0.55 };
            },
            fillText() { canvas.drawn += 1; },
            strokeText() { canvas.drawn += 1; },
        };
    }
}

describe('lumiere glyph canvas', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('keeps the drawn glyphs when the canvas is clamped to a fractional resolution', () => {
        const canvases: FakeCanvas[] = [];
        vi.stubGlobal('document', {
            createElement: () => {
                const canvas = new FakeCanvas();
                canvases.push(canvas);
                return canvas;
            },
        });
        const text = 'Scheming Marv and Harry back, you thought they would have learned';
        // 掃一段字號：行寬 × 2 超過 8192，resolution 被壓到 8192 / 行寬，其中一部分會踩中浮點誤差。
        for (let fontPx = 180; fontPx < 260; fontPx += 0.37) {
            const line = buildGlyphLine(pixi, { text, fontPx, font: 'sans-serif', weight: 300, resolution: 2 });
            const canvas = canvases[canvases.length - 1]!;
            expect(canvas.width).toBeLessThanOrEqual(8192);
            expect(canvas.drawn, `fontPx ${fontPx.toFixed(2)}`).toBeGreaterThan(0);
            line.destroy();
        }
    });
});
