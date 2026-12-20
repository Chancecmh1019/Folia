import React, { memo, useEffect, useRef, useState } from 'react';
import ScratchpadShape from './ScratchpadShape';
import type { ScratchpadShapeKind } from './scratchpadLook';

// src/components/app/scratchpad/ScratchpadCanvasSide.tsx
// 展開整頁時卡片右邊的那一列（ScratchpadCanvas 的 side）：跳到欄（一組一項，只有一組時一段一項；看得見的那幾項墊一檔淺黑，
// 正在播的那一項記號用點綴色），下面「定位正在播放」，再下面貼著底的幾條操作提示。
// 自己聽畫布的滾動，只在「看得見的是哪幾項」變了時才重渲染，不連累整塊畫布。

/** 跳到欄與操作提示（展開整頁時卡片右邊那一列）。 */
export type CanvasSide = {
    jumpLabel: string;
    tipsLabel: string;
    /** 跳到欄、提示前面的小几何體。 */
    mark: ScratchpadShapeKind;
    tips: readonly { key: string; label: string }[];
    /** 只有一組時每段多少首（播放佇列）。 */
    chunk?: number;
    /** 跳到欄下面「定位正在播放」那一顆的字（給了 focusKey 才有）。 */
    locateLabel?: string;
};

/** 跳到欄的一項：一組（或一組裡的一段）從哪張卡開始，以及它在內容座標裡的上下沿。 */
export type JumpTarget = {
    id: string;
    groupKey: string;
    index: number;
    label: string;
    count: number;
    holdsFocus: boolean;
    top: number;
    bottom: number;
};

type ScratchpadCanvasSideProps = {
    side: CanvasSide;
    targets: readonly JumpTarget[];
    scrollRef: React.RefObject<HTMLDivElement | null>;
    onLocate?: () => void;
};

/** 此刻看得見的那幾項，寫成一個字串（比較用）。 */
const visibleIds = (targets: readonly JumpTarget[], element: HTMLDivElement) => {
    const top = element.scrollTop;
    const bottom = top + element.clientHeight;
    return targets.filter(target => target.bottom > top && target.top < bottom).map(target => target.id).join('|');
};

const ScratchpadCanvasSide: React.FC<ScratchpadCanvasSideProps> = ({ side, targets, scrollRef, onLocate }) => {
    const [inView, setInView] = useState('');
    // 滾動裡讀這一刻的項（項隨列數、組變）。
    const targetsRef = useRef(targets);
    targetsRef.current = targets;
    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        let frame = 0;
        const read = () => {
            frame = 0;
            const next = visibleIds(targetsRef.current, element);
            setInView(current => (current === next ? current : next));
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(read);
        };
        read();
        element.addEventListener('scroll', onScroll, { passive: true });
        const observer = new ResizeObserver(onScroll);
        observer.observe(element);
        return () => {
            element.removeEventListener('scroll', onScroll);
            observer.disconnect();
            if (frame) cancelAnimationFrame(frame);
        };
    }, [scrollRef]);
    // 項本身變了（量到了網格、換了列數）時重算一次。
    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        const next = visibleIds(targets, element);
        setInView(current => (current === next ? current : next));
    }, [scrollRef, targets]);

    const visible = new Set(inView.split('|'));
    const jump = (top: number) => scrollRef.current?.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
    return (
        <aside className="scratchpad-canvas-side">
            {targets.length > 1 && (
                <nav className="scratchpad-jump" aria-label={side.jumpLabel}>
                    <span className="scratchpad-side-title">{side.jumpLabel}</span>
                    {targets.map(target => (
                        <button
                            key={target.id}
                            type="button"
                            className={`scratchpad-jump-item${visible.has(target.id) ? ' is-in-view' : ''}${target.holdsFocus ? ' is-current' : ''}`}
                            onClick={() => jump(target.top)}
                        >
                            <ScratchpadShape kind={side.mark} size={9} fill="currentColor" className="scratchpad-jump-mark" />
                            <span className="scratchpad-jump-label">{target.label}</span>
                            <span className="scratchpad-jump-count">{target.count}</span>
                        </button>
                    ))}
                </nav>
            )}
            {onLocate && side.locateLabel && (
                <button type="button" className="scratchpad-pill scratchpad-jump-locate" onClick={onLocate}>
                    <span>{side.locateLabel}</span>
                </button>
            )}
            <div className="scratchpad-tips" role="note" aria-label={side.tipsLabel}>
                <span className="scratchpad-side-title">{side.tipsLabel}</span>
                {side.tips.map(tip => (
                    <span key={tip.key} className="scratchpad-tip">
                        <ScratchpadShape kind={side.mark} size={7} fill="var(--scratchpad-mark-dark)" />
                        <b>{tip.key}</b>
                        <span>{tip.label}</span>
                    </span>
                ))}
            </div>
        </aside>
    );
};

export default memo(ScratchpadCanvasSide);
