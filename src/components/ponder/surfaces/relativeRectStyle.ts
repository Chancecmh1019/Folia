import type { CSSProperties } from 'react';
import type { PonderRelativeRect } from '../../../types/ponder';

// src/components/ponder/surfaces/relativeRectStyle.ts
// 合成介面把一條尺寸記錄翻成 CSS 定位用的那一個換算。
//
// 每張合成介面的尺寸在它自己旁邊的 *.geometry.ts 裡：介面用這裡的 relativeRectStyle 定位，
// 教程把同一條記錄原樣交給 relative 錨點。各寫一遍百分比的寫法做不到對齊 —— 高亮框會落在
// 真實元素旁邊幾個百分點，指向線也跟著指偏，看起來就是骨架和介面對不上。
//
// 座標系一律是「所屬容器的 0..1」，和 CSS 的 inset / aspect-square 同義。

/** 相對矩形 → 絕對定位樣式。和 resolvePonderAnchors 的 relativeRectToPx 必須是同一套換算。 */
export const relativeRectStyle = (rect: PonderRelativeRect): CSSProperties => {
    const pct = (value: number) => `${value * 100}%`;
    return {
        position: 'absolute',
        ...(rect.left !== undefined ? { left: pct(rect.left) } : {}),
        ...(rect.right !== undefined ? { right: pct(rect.right) } : {}),
        ...(rect.top !== undefined ? { top: pct(rect.top) } : {}),
        ...(rect.bottom !== undefined ? { bottom: pct(rect.bottom) } : {}),
        ...(rect.width !== undefined ? { width: pct(rect.width) } : {}),
        ...(rect.square
            ? { aspectRatio: '1 / 1' }
            : rect.aspect !== undefined ? { aspectRatio: `1 / ${rect.aspect}` }
            : rect.height !== undefined ? { height: pct(rect.height) } : {}),
    };
};
