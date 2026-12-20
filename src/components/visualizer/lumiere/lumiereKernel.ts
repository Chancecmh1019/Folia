// Copyright (c) 2026 chthollyphile
// src/components/visualizer/lumiere/lumiereKernel.ts
// 繪光原本依賴的 lumisynth 核心 / 編譯器型別的最小子集：mood、段落性質、運鏡變換、片尾卡幀、歌曲資訊、音訊幀。
// folia 裡沒有核心，這些只是繪光自己的場景、編譯與片尾卡之間的約定；執行時（VisualizerLumiere）按這裡的含義去用。

/** 光位的情緒：quiet / neutral / loud。 */
export type Mood = 'quiet' | 'neutral' | 'loud';

/** 段落性質、段落邊界與編譯用的行：分段規則與花火共用，見 paragraphStructure.ts。 */
export type { ParagraphBoundary, ParagraphKind, StructureLine } from '../paragraphStructure';

/** 音訊特徵（0..1）：低頻推光束亮度、高頻推浮塵閃爍、整體響度推煙霧濃度。 */
export interface LumiereAudioFrame {
    bass: number;
    treble: number;
    power: number;
}

/** 片尾卡要顯示的歌曲資訊。 */
export interface SongMetadata {
    title: string | null;
    artist: string | null;
    album: string | null;
}

/** 片尾卡的時間線幀：歌詞層的透明度與失焦、片尾卡本身的透明度、位移與縮放。 */
export interface CreditsFrame {
    active: boolean;
    lyricAlpha: number;
    lyricBlur: number;
    posterAlpha: number;
    posterOffsetY: number;
    posterScale: number;
}

/** 仿射矩陣：x' = a·x + c·y + tx，y' = b·x + d·y + ty。 */
export interface Affine {
    a: number;
    b: number;
    c: number;
    d: number;
    tx: number;
    ty: number;
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

/** 容器的變換引數（與 Pixi 相同的含義：先減 pivot，再縮放、旋轉，最後移到 position）。 */
export interface TransformParams {
    x: number;
    y: number;
    pivotX: number;
    pivotY: number;
    scale: number;
    rotation: number;
}

export const fromParams = ({ x, y, pivotX, pivotY, scale, rotation }: TransformParams): Affine => {
    const cos = Math.cos(rotation) * scale;
    const sin = Math.sin(rotation) * scale;
    return { a: cos, b: sin, c: -sin, d: cos, tx: x - (cos * pivotX - sin * pivotY), ty: y - (sin * pivotX + cos * pivotY) };
};

/** m ∘ n：先 n 再 m。 */
export const multiply = (m: Affine, n: Affine): Affine => ({
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    tx: m.a * n.tx + m.c * n.ty + m.tx,
    ty: m.b * n.tx + m.d * n.ty + m.ty,
});

export const invert = (m: Affine): Affine => {
    const det = m.a * m.d - m.b * m.c || 1e-12;
    return {
        a: m.d / det,
        b: -m.b / det,
        c: -m.c / det,
        d: m.a / det,
        tx: (m.c * m.ty - m.d * m.tx) / det,
        ty: (m.b * m.tx - m.a * m.ty) / det,
    };
};

export const applyAffine = (m: Affine, x: number, y: number) => ({ x: m.a * x + m.c * y + m.tx, y: m.b * x + m.d * y + m.ty });

/**
 * 運鏡變換：沒有運鏡的容器變換 rest → 當前的容器變換 current。返回的矩陣把「沒有運鏡時的畫面座標」對映到
 * 「有運鏡時的畫面座標」。想讓別的圖層（素材、字幕裝飾）跟著場景運鏡，就把它的 `setFromMatrix` 設成這個矩陣
 * （或先乘上圖層自己的變換再設）；場景自己的 view 已經在 update 裡套過運鏡，不需要再套。
 */
export const cameraBetween = (rest: TransformParams, current: TransformParams): Affine => multiply(fromParams(current), invert(fromParams(rest)));
