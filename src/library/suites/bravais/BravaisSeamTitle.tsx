import React, { useCallback, useId, useRef } from 'react';
import { shouldToggleSeamFromTitle } from './bravaisSeamTitleClick';

// src/library/suites/bravais/BravaisSeamTitle.tsx
// 縫裡可點的豎排標題（設計稿 §5「開口等級」）：完整資訊條的標題區域（上下一對引號 + 豎排大標題）點一下收成書脊，
// 書脊上的豎排標題點一下展開回完整資訊條——取代原來麵包屑行右側的「收起」按鈕，讓麵包屑拿到整行寬度。
// 兩者都是原生 <button>：Enter / Space 啟用、進縫裡的方向鍵序列（fb8a），讀屏名是「收起資訊條」/「展開資訊條」，
// 標題文字經 aria-describedby 仍讀得到。拖了一段再鬆手（像是想拖選文字）不算點選（bravaisSeamTitleClick）。
// 兩者都掛 data-bravais-seam-toggle：鍵盤切換時縫整條翻，轉完焦點交給新內容裡的那一個（useBravaisSeam）。

/** 點標題的指標處理：記下按下的位置，click 時按 shouldToggleSeamFromTitle 決定要不要切換。 */
export const useBravaisSeamTitleClick = (onToggle: () => void) => {
    const downRef = useRef<{ x: number; y: number } | null>(null);
    const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
        downRef.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    }, []);
    const onClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
        const node = event.currentTarget;
        const selection = window.getSelection();
        const hasSelection = Boolean(selection && !selection.isCollapsed && selection.toString().trim() !== '' && selection.containsNode(node, true));
        const down = downRef.current;
        downRef.current = null;
        if (shouldToggleSeamFromTitle({ detail: event.detail, down, at: { x: event.clientX, y: event.clientY }, hasSelection })) onToggle();
    }, [onToggle]);
    return { onPointerDown, onClick };
};

type BravaisSeamTitleAreaProps = {
    title: string;
    fontSize: number;
    /** 「收起資訊條」（讀屏名與懸停提示）。 */
    label: string;
    onCollapse: () => void;
    /** 橫的資訊條（BravaisSeamRow）：標題橫排，引號按橫排的方向——前面「“」、後面「”」（豎排時是右上「”」、左下「“」）。 */
    row?: boolean;
};

/** 完整資訊條的標題區域：引號 + 豎排大標題整塊是一個按鈕，點它收成書脊。 */
export const BravaisSeamTitleArea: React.FC<BravaisSeamTitleAreaProps> = ({ title, fontSize, label, onCollapse, row = false }) => {
    const titleId = useId();
    const handlers = useBravaisSeamTitleClick(onCollapse);
    return (
        <button
            type="button"
            className="bravais-seam-title-area"
            data-bravais-seam-action="spine"
            data-bravais-seam-toggle=""
            aria-label={label}
            aria-describedby={titleId}
            title={label}
            {...handlers}
        >
            <span className="bravais-seam-quote" aria-hidden>{row ? '“' : '”'}</span>
            <span className="bravais-seam-vtitle-wrap">
                <span id={titleId} className="bravais-seam-vtitle" data-bravais-seam-title style={{ fontSize }}>{title}</span>
            </span>
            <span className="bravais-seam-quote is-closing" aria-hidden>{row ? '”' : '“'}</span>
        </button>
    );
};

type BravaisSeamSpineTitleProps = {
    title: string;
    fontSize: number;
    /** 「展開資訊條」（讀屏名與懸停提示）。 */
    label: string;
    onExpand: () => void;
};

/** 書脊上的豎排標題：點它展開回完整資訊條。 */
export const BravaisSeamSpineTitle: React.FC<BravaisSeamSpineTitleProps> = ({ title, fontSize, label, onExpand }) => {
    const titleId = useId();
    const handlers = useBravaisSeamTitleClick(onExpand);
    return (
        <button
            type="button"
            className="bravais-seam-vtitle is-button"
            data-bravais-seam-action="expand"
            data-bravais-seam-title
            data-bravais-seam-toggle=""
            style={{ fontSize }}
            aria-label={label}
            aria-describedby={titleId}
            title={label}
            {...handlers}
        >
            <span id={titleId}>{title}</span>
        </button>
    );
};
