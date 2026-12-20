// Copyright (c) 2026 chthollyphile
import type { Slot } from './windowLines';
import type { WindowRegion, WindowTypography } from './windowTypes';

// src/components/visualizer/lumiere/text/windowSlots.ts
// 槽位（純函式）：橫排 / 豎排的固定槽位、縱橫交錯的自由落點，以及堆疊方向與槽位比較。

/**
 * 縱橫交錯時一行的自由落點：上一行（−1）在上半圈、下一行（+1）在下半圈，角度與遠近按種子；
 * 橫豎都可能，橫排的行傾斜得多一些。更遠的位置（±2）沿同一方向再推出去、透明。
 */
export const freePlacements = (random: () => number, region: WindowRegion, nextAlpha: number): Map<number, Slot> => {
    const placement = (upper: boolean, alpha: number): Slot => {
        const angle = upper ? Math.PI * (1.12 + random() * 0.76) : Math.PI * (0.12 + random() * 0.76);
        const rx = region.w * (0.24 + random() * 0.22);
        const ry = region.h * (0.3 + random() * 0.18);
        const vertical = random() < 0.5;
        return {
            dx: Math.cos(angle) * rx,
            dy: Math.sin(angle) * ry,
            scale: 0.5 + random() * 0.2,
            alpha,
            orient: vertical ? 1 : 0,
            rotation: (random() - 0.5) * (vertical ? 0.3 : 0.7),
            wrap: 0,
        };
    };
    const farther = (slot: Slot): Slot => ({ ...slot, dx: slot.dx * 1.45, dy: slot.dy * 1.45, scale: slot.scale * 0.85, alpha: 0 });
    const previous = placement(true, 0.9);
    const next = placement(false, nextAlpha);
    return new Map([[-1, previous], [1, next], [-2, farther(previous)], [2, farther(next)]]);
};

/**
 * 固定槽位裡鄰行與當前行之間的空隙（以字號為單位）：near 是 ±1 與當前行之間，far 是 ±2 與 ±1 之間。
 * 按單行單列（厚度一個字號）反推，單行時與原來的固定偏移完全一樣。
 */
const STACK_GAP = {
    vertical: { previous: 0.95, next: 0.88, farPrevious: 0.78, farNext: 0.7 },
    horizontal: { previous: 0.93, next: 0.735, farPrevious: 0.56, farNext: 0.56 },
};

/**
 * 橫排、豎排兩種排版的固定槽位（相對文字區中心，高度單位）。relative = 行號 − 當前行號。
 * 鄰行按實際厚度排開（豎排看寬度、橫排看高度），折成兩列 / 兩行的行不會壓到旁邊的行：
 * across(offset, scale) 是「當前行 + offset」那一行在這個槽位縮放下垂直於行方向的厚度（高度單位）。
 */
export const fixedSlot = (
    typography: WindowTypography,
    relative: number,
    region: WindowRegion,
    fontH: number,
    nextAlpha: number,
    across: (offset: number, scale: number) => number,
): Slot => {
    const slot = (dx: number, dy: number, scale: number, alpha: number, orient: number): Slot => ({ dx, dy, scale, alpha, orient, rotation: 0, wrap: 0 });
    const vertical = typography === 'vertical';
    const orient = vertical ? 1 : 0;
    if (relative === 0) return slot(0, 0, 1, 1, orient);
    const previous = relative < 0;
    const far = Math.abs(relative) > 1;
    const nearScale = vertical ? 0.58 : 0.52;
    const scale = far ? (vertical ? 0.48 : 0.44) : nearScale;
    const gap = STACK_GAP[vertical ? 'vertical' : 'horizontal'];
    const sign = previous ? -1 : 1;
    let offset = across(0, 1) / 2 + (previous ? gap.previous : gap.next) * fontH;
    if (far) offset += across(sign, nearScale) + (previous ? gap.farPrevious : gap.farNext) * fontH;
    offset += across(relative, scale) / 2;
    const alpha = previous ? (far ? 0 : 0.9) : (far ? 0 : nextAlpha);
    if (vertical) {
        // 豎排從右往左讀：上一行在右、下一行在左。
        return slot(-sign * offset, sign * (far ? 0.07 : 0.03), scale, alpha, orient);
    }
    return slot(sign * region.w * (far ? 0.24 : 0.16), sign * offset, scale, alpha, orient);
};

/** 縱橫交錯時鄰行與當前行之間至少留的空隙（以字號為單位）。 */
export const CROSSED_CLEARANCE = 0.5;

/** 堆疊軸：橫排與縱橫交錯時各行上下排開（y），豎排時左右排開（x）。 */
export const stackX = (kind: WindowTypography) => (kind === 'vertical' ? 1 : 0);
/**
 * 當前行為 c、排版為 kind 時第 index 行背離當前行的方向（堆疊軸上的 ±1，當前行為 0）：橫排與縱橫交錯時
 * 上一行在上、下一行在下；豎排右起，上一行在右、下一行在左。
 */
export const awayOf = (index: number, c: number, kind: WindowTypography) => (
    (index === c ? 0 : index < c ? -1 : 1) * (kind === 'vertical' ? -1 : 1)
);

export const sameSlot = (a: Slot, b: Slot) => a.dx === b.dx && a.dy === b.dy && a.scale === b.scale
    && a.alpha === b.alpha && a.orient === b.orient && a.rotation === b.rotation && a.wrap === b.wrap;
