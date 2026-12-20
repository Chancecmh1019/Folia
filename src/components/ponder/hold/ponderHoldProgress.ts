import type { RefObject } from 'react';

// src/components/ponder/hold/ponderHoldProgress.ts
// 長按進入思索時那組進度意見回饋：膠囊裡從左到右的擦除，兩段文案交叉淡入，文案那一格跟著變寬。
//
// 抽出來是因為它有兩個入口 —— 懸停某個元件後長按 G，和任意頁面上長按 Ctrl+G。
// 兩條路必須看起來完全一樣，各寫一份必然走散；而「一樣」正是這個意見回饋的全部意義：
// 使用者學會的是「按住，等擦除走滿」，不是學會兩套。
//
// 進度用 WAAPI（element.animate）而不是 anime.js：膠囊在常駐鏈路上，把 animejs 拉進來
// 等於把那個 ~38KB 的 chunk 塞回 bootstrap，正是 App.tsx:20-22 那條註釋在防的事。

export const PONDER_HOLD_DURATION_MS = 400;

export type PonderHoldProgressRefs = {
    /** 膠囊裡那道從左到右的高亮擦除。 */
    wipeRef: RefObject<HTMLElement | null>;
    /** 靜止時的文案。 */
    labelRef: RefObject<HTMLElement | null>;
    /** 「進入思索」，壓在上面淡入。 */
    holdLabelRef: RefObject<HTMLElement | null>;
    /** 兩段文案共用的那一格：「進入思索」更寬時，從靜止文案的寬度變到它的寬度。不給就不動寬度。 */
    cellRef?: RefObject<HTMLElement | null>;
};

/**
 * 起一輪長按進度動畫，返回這輪產生的 Animation，取消時逐個 cancel。
 *
 * 進度意見回饋是功能性的，不是裝飾 —— 即使使用者關了微動效也要看得見還要按多久，
 * 所以這裡不讀 reduced motion，只用最樸素的線性變換。
 */
export const startPonderHoldProgress = ({
    wipeRef,
    labelRef,
    holdLabelRef,
    cellRef,
}: PonderHoldProgressRefs): Animation[] => {
    const timing: KeyframeAnimationOptions = {
        duration: PONDER_HOLD_DURATION_MS,
        easing: 'linear',
        fill: 'forwards',
    };
    const animations: Animation[] = [];

    if (wipeRef.current) {
        animations.push(wipeRef.current.animate(
            [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
            timing,
        ));
    }
    if (labelRef.current) {
        animations.push(labelRef.current.animate([{ opacity: 1 }, { opacity: 0 }], timing));
    }
    if (holdLabelRef.current) {
        animations.push(holdLabelRef.current.animate([{ opacity: 0 }, { opacity: 1 }], timing));
    }
    if (cellRef?.current && labelRef.current && holdLabelRef.current) {
        const restWidth = labelRef.current.offsetWidth;
        const holdWidth = holdLabelRef.current.offsetWidth;
        // 只變寬：「進入思索」比靜止文案短的語言裡，這一格縮了會把還沒淡完的靜止文案切掉一截。
        if (holdWidth > restWidth) {
            animations.push(cellRef.current.animate(
                [{ width: `${restWidth}px` }, { width: `${holdWidth}px` }],
                timing,
            ));
        }
    }

    return animations;
};
