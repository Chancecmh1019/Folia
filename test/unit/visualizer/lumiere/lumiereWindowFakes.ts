import type { LightSprites } from '@/components/visualizer/lumiere/light/sprites';

// test/unit/visualizer/lumiere/lumiereWindowFakes.ts
// 歌詞視窗單測共用的假 Pixi 與假字形條：只實現視窗用到的那一點（容器樹、精靈屬性、Graphics 的鏈式畫線），
// 字形條按「中日文一個字號、拉丁字母 0.55 個字號、空格 0.3 個字號」排，與 installFakeTextMeasure 的寬度模型一致。

type GlyphLineModule = typeof import('@/components/visualizer/lumiere/text/glyphLine');

/** 給 vi.mock 用：替換 buildGlyphLine，其餘照舊。 */
export const fakeGlyphLineModule = (actual: GlyphLineModule): GlyphLineModule => ({
    ...actual,
    buildGlyphLine: ((_pixi: unknown, options: { text: string; fontPx: number; letterSpacing?: number }) => {
        const chars = Array.from(options.text);
        let x = 0;
        const glyphs = chars.map(char => {
            const upright = actual.isUprightGlyph(char);
            const width = options.fontPx * (char.trim() === '' ? 0.3 : upright ? 1 : 0.55) + options.fontPx * (options.letterSpacing ?? 0);
            const slice = { char, x, width, charX: x, charWidth: width, anchorX: 0.5, anchorY: 0.5, texture: {}, blank: char.trim() === '', upright };
            x += width;
            return slice;
        });
        return { text: options.text, fontPx: options.fontPx, width: x, height: options.fontPx * 1.5, glyphs, destroy: () => undefined };
    }) as unknown as GlyphLineModule['buildGlyphLine'],
});

export class FakeContainer {
    children: unknown[] = [];
    visible = true;
    alpha = 1;
    rotation = 0;
    tint = 0xffffff;
    width = 0;
    height = 0;
    position = { x: 0, y: 0, set: (x: number, y: number) => { this.position.x = x; this.position.y = y; } };
    scale = { x: 1, y: 1, set: (x: number, y = x) => { this.scale.x = x; this.scale.y = y; } };
    anchor = { set: () => undefined };
    label = '';
    parent: FakeContainer | null = null;
    addChild(...items: unknown[]) { items.forEach(item => { (item as FakeContainer).parent = this; }); this.children.push(...items); return items[0]; }
    addChildAt(item: unknown, index: number) { (item as FakeContainer).parent = this; this.children.splice(index, 0, item); return item; }
    removeChild(item: unknown) { const index = this.children.indexOf(item); if (index >= 0) this.children.splice(index, 1); (item as FakeContainer).parent = null; return item; }
    /** 與 Pixi 一樣：帶 children 時把同一份選項傳給每個子節點。 */
    destroy(options?: boolean | { children?: boolean; context?: boolean }) {
        if (options === true || (typeof options === 'object' && options.children)) {
            this.children.forEach(item => (item as FakeContainer).destroy(options));
        }
        this.children = [];
    }
}
export class FakeSprite extends FakeContainer {
    constructor(public texture?: unknown) { super(); }
}
/** 記下每一筆徑跡的透明度（stroke 的 alpha），測試用來看徑跡是否也被當前行壓低。 */
export class FakeGraphics extends FakeContainer {
    /** 建過的每個 Graphics（測試看銷燬時它們自建的 context 有沒有一起放掉）。 */
    static created: FakeGraphics[] = [];
    strokes: number[] = [];
    contextDestroyed = false;
    constructor() { super(); FakeGraphics.created.push(this); }
    /** 照 Pixi 8 的 Graphics.destroy：不傳選項或傳 true / { context: true } 才銷燬自建的 context。 */
    destroy(options?: boolean | { children?: boolean; context?: boolean }) {
        if (!options || options === true || options.context === true) this.contextDestroyed = true;
        super.destroy(options);
    }
    clear() { this.strokes = []; return this; }
    moveTo() { return this; }
    lineTo() { return this; }
    stroke(style: { alpha?: number }) { this.strokes.push(style.alpha ?? 1); return this; }
}

export const fakePixi = { Container: FakeContainer, Sprite: FakeSprite, Graphics: FakeGraphics } as unknown as typeof import('pixi.js');
export const fakeSprites = { dot: {}, star: {}, bokeh: {}, streak: {}, destroy: () => undefined } as unknown as LightSprites;
