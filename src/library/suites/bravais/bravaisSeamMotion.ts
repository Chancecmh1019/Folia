import type { Transition } from 'framer-motion';
import { BRAVAIS_REDUCED_FADE_MS, BRAVAIS_SEAM_FLIP_IN_MS, BRAVAIS_SEAM_FLIP_OUT_MS } from './bravaisConstants';

// src/library/suites/bravais/bravaisSeamMotion.ts
// 縫裡的動效詞彙（設計稿 §7「縫內的過渡」）：只動 transform / opacity，兩類——
// - 換內容 = 翻牌：與牆上磁貼同一種半圈（轉到 90° 換內容，再從 −90° 轉回來），時長與緩動用縫的翻轉常量
//   （BRAVAIS_SEAM_FLIP_OUT_MS / IN_MS）。整條縫（換層、換形態）與豎著的一塊（首頁中段）繞 Y 軸轉，與牆一致；橫著的一行
//   （過濾位、表單裡的一排按鈕、狀態行、計數）繞 X 軸轉，像翻牌顯示板的一格。
// - 彈出 = 從錨點方向放大 + 位移 + 淡入，收起反過來（framer-motion 的 AnimatePresence）。
// 「降低動態效果」沿用 B11 的判斷（bravaisMotion：lattice 或 collectionMorph 任一降級）：翻牌換成 0.18s 淡出 → 換 →
// 淡入（BRAVAIS_REDUCED_FADE_MS，各佔一半），彈出只淡入淡出。
// 正在過渡的元素掛 data-bravais-seam-flip（flip-out / flip-in / fade-out / fade-in），放完摘掉：用例等它消失再量。

export type BravaisSeamFlipAxis = 'x' | 'y';
export type BravaisSeamFlipPhase = 'flip-out' | 'flip-in' | 'fade-out' | 'fade-in';

export const BRAVAIS_SEAM_FLIP_ATTRIBUTE = 'data-bravais-seam-flip';
const PERSPECTIVE_PX = 1400;
export const BRAVAIS_SEAM_FLIP_OUT_EASING = 'ease-in';
export const BRAVAIS_SEAM_FLIP_IN_EASING = 'cubic-bezier(.2,.7,.25,1)';
/** 同一條轉進緩動給 framer-motion 用的寫法。 */
export const BRAVAIS_SEAM_FLIP_IN_EASING_BEZIER = [0.2, 0.7, 0.25, 1] as const;
const FADE_HALF_MS = BRAVAIS_REDUCED_FADE_MS / 2;

export const seamFlipTransform = (axis: BravaisSeamFlipAxis, degrees: number) => (
    `perspective(${PERSPECTIVE_PX}px) rotate${axis === 'x' ? 'X' : 'Y'}(${degrees}deg)`
);

const setPhase = (element: HTMLElement, phase: BravaisSeamFlipPhase | null) => {
    if (phase) element.setAttribute(BRAVAIS_SEAM_FLIP_ATTRIBUTE, phase);
    else element.removeAttribute(BRAVAIS_SEAM_FLIP_ATTRIBUTE);
};

/** 轉出半圈（降級時是淡出的前一半）：停在 90° / 透明，等呼叫方換內容。 */
export const playSeamFlipOut = (element: HTMLElement, axis: BravaisSeamFlipAxis, reduced: boolean): Animation => {
    setPhase(element, reduced ? 'fade-out' : 'flip-out');
    return reduced
        ? element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_HALF_MS, easing: 'ease-in', fill: 'forwards' })
        : element.animate(
            [{ transform: seamFlipTransform(axis, 0) }, { transform: seamFlipTransform(axis, 90) }],
            { duration: BRAVAIS_SEAM_FLIP_OUT_MS, easing: BRAVAIS_SEAM_FLIP_OUT_EASING, fill: 'forwards' },
        );
};

/**
 * 轉進半圈（降級時是淡入的後一半）：新內容從 −90° / 透明回正。放完摘掉過渡標記（被下一次打斷時由下一次接手標記）。
 * `onSettled` 只在自然放完時呼叫。
 */
export const playSeamFlipIn = (element: HTMLElement, axis: BravaisSeamFlipAxis, reduced: boolean, onSettled?: () => void): Animation => {
    setPhase(element, reduced ? 'fade-in' : 'flip-in');
    const animation = reduced
        ? element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_HALF_MS, easing: 'ease-out' })
        : element.animate(
            [{ transform: seamFlipTransform(axis, -90) }, { transform: seamFlipTransform(axis, 0) }],
            { duration: BRAVAIS_SEAM_FLIP_IN_MS, easing: BRAVAIS_SEAM_FLIP_IN_EASING },
        );
    animation.onfinish = () => {
        setPhase(element, null);
        onSettled?.();
    };
    return animation;
};

/** 過渡被取消（解除安裝、又換了）：摘掉標記。 */
export const clearSeamFlipPhase = (element: HTMLElement | null) => {
    if (element) setPhase(element, null);
};

/** 換內容時焦點在舊內容裡：新內容渲染出來後落到哪裡（選中的那一項，否則第一個能聚焦的）。 */
const FOCUS_TARGETS = [
    '[aria-selected="true"]:not(:disabled)',
    '[aria-pressed="true"]:not(:disabled)',
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
];

export const refocusWithin = (element: HTMLElement) => {
    if (element.contains(document.activeElement)) return;
    for (const selector of FOCUS_TARGETS) {
        const target = element.querySelector<HTMLElement>(selector);
        if (target) {
            target.focus({ preventScroll: true });
            return;
        }
    }
};

/** 彈出類（選單、彈層）從哪個方向長出來。 */
export type BravaisPopAnchor = 'below' | 'above';

/**
 * 彈出 / 收起的 framer-motion 引數：從錨點那一側放大、位移、淡入；收起更快一點、不接指標。降級時只淡入淡出。
 * `above`：選單長在錨點上方（首頁工具格的「⋯」），從底邊長出來；`below`：長在錨點下方（集合層的「⋯ 更多」）。
 */
export const bravaisPopMotion = (anchor: BravaisPopAnchor, reduced: boolean) => {
    const direction = anchor === 'above' ? 1 : -1;
    const enter: Transition = { duration: reduced ? BRAVAIS_REDUCED_FADE_MS / 1000 : 0.18, ease: BRAVAIS_SEAM_FLIP_IN_EASING_BEZIER };
    const leave: Transition = { duration: reduced ? FADE_HALF_MS / 1000 : 0.12, ease: 'easeIn' };
    return {
        style: { originX: 0.5, originY: anchor === 'above' ? 1 : 0 },
        initial: reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 8 * direction },
        animate: { opacity: 1, scale: 1, y: 0, pointerEvents: 'auto' as const, transition: enter },
        exit: reduced
            ? { opacity: 0, pointerEvents: 'none' as const, transition: leave }
            : { opacity: 0, scale: 0.96, y: 4 * direction, pointerEvents: 'none' as const, transition: leave },
    };
};

/**
 * 縫裡的選單往哪邊彈：橫的資訊條在視口上半時往下（bravaisSeamRow.css 按 data-bravais-seam-half 把選單放到按鈕下方），
 * 其餘往上。讀的是縫節點上 renderFrame 寫的屬性，選單掛載的那一次渲染裡調（動畫引數只在掛載時取）。
 */
export const seamPopAnchorFor = (element: Element | null): BravaisPopAnchor => {
    const seam = element?.closest<HTMLElement>('[data-bravais-seam]');
    return seam?.dataset.bravaisSeamAxis === 'y' && seam.dataset.bravaisSeamHalf === 'top' ? 'below' : 'above';
};

/** 出現 / 消失的小塊（結果提示、管理隱藏的開關、掃描進度）：淡入 + 輕微位移；降級時只淡入淡出。 */
export const bravaisRevealMotion = (reduced: boolean) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: { duration: reduced ? BRAVAIS_REDUCED_FADE_MS / 1000 : 0.2, ease: BRAVAIS_SEAM_FLIP_IN_EASING_BEZIER } },
    exit: { opacity: 0, transition: { duration: FADE_HALF_MS / 1000, ease: 'easeIn' as const } },
});
