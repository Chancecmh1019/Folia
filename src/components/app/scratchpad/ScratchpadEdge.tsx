import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ScratchpadHandleStyle } from '../../../stores/useScratchpadSettingsStore';
import ScratchpadHandleRest from './ScratchpadHandleRest';
import ScratchpadShape from './ScratchpadShape';

// src/components/app/scratchpad/ScratchpadEdge.tsx
// 左緣的熱區：常駐時只露一點點（ScratchpadHandleRest，樣式在設定裡選，小而半透明，不打擾頁面）；指標進來或鍵盤聚焦時，
// 完整的標籤從左邊滑出來——一條豎著的米白小資訊條：紅頂邊、圓形記號、豎排「速記簿」、紅色計數斜塊、網點紋理，方正的長方形。
// 位置不變（左上 72px 起，沿用「懸浮標籤高度」）。收進新歌時常駐的那一點閃一下。展開與否全由 CSS 的 :hover / :focus-within 管。
// 標籤可以長按拖動上下挪：按住 LONG_PRESS_DRAG_MS 不動（或按下後拖過 SLOP）進入拖動，指標的位置即時換算成
// 「懸浮標籤高度」（0..1，與 scratchpad.css 的 top 公式同一條），鬆手才寫進設定；拖完的這一下不算點選，抽屜不展開。

type ScratchpadEdgeProps = {
    handleStyle: ScratchpadHandleStyle;
    /** 0..1：設定裡的「懸浮標籤高度」。 */
    position: number;
    count: number;
    pulsing: boolean;
    title: string;
    label: string;
    /** 懸停提示（帶開合的快捷鍵）。 */
    hint: string;
    onToggle: () => void;
    /** 拖動結束時交給設定儲存（dragPositionRef 裡的終值）。 */
    onPositionCommit: (position: number) => void;
    handleRef: React.Ref<HTMLButtonElement>;
};

/** 按住這麼久不鬆手就算要拖（太短會跟「點一下展開」打架，太長像沒反應）。 */
const LONG_PRESS_DRAG_MS = 260;
/** 按下之後先劃開這麼遠：不用等長按，直接進入拖動（使用者明確在拖，不用他等）。 */
const DRAG_SLOP_PX = 14;
/** 與 scratchpad.css 的 .scratchpad-edge 同一條公式的常數：top = TOP + position * (100vh - TOP - BOTTOM - height)。 */
const EDGE_TOP_PX = 72;
const EDGE_BOTTOM_GAP_PX = 24;

/** 把指標的 Y 換算成「懸浮標籤高度」0..1（與 CSS 的 top 公式互逆；把手高度用 CSS 的 clamp 同款）。 */
const positionFromPointerY = (clientY: number): number => {
    const edgeHeight = Math.min(168, Math.max(96, window.innerHeight * 0.2 - 76));
    const span = window.innerHeight - EDGE_TOP_PX - EDGE_BOTTOM_GAP_PX - edgeHeight;
    if (span <= 0) return 0;
    return Math.min(1, Math.max(0, (clientY - EDGE_TOP_PX - edgeHeight / 2) / span));
};

const ScratchpadEdge: React.FC<ScratchpadEdgeProps> = ({ handleStyle, position, count, pulsing, title, label, hint, onToggle, onPositionCommit, handleRef }) => {
    // 拖動中的即時位置走 ref + CSS 變數（不經過 React），鬆手才提交設定；press 在 ref 裡跨事件讀。
    const [dragging, setDragging] = useState(false);
    const pressRef = useRef<{ pointerId: number; startY: number; timer: number | undefined; moved: boolean } | null>(null);
    const dragPositionRef = useRef(position);
    const edgeRef = useRef<HTMLDivElement | null>(null);

    const setLivePosition = useCallback((next: number) => {
        dragPositionRef.current = next;
        edgeRef.current?.style.setProperty('--scratchpad-edge-position', String(next));
    }, []);

    const beginDrag = useCallback((clientY: number) => {
        setDragging(true);
        setLivePosition(positionFromPointerY(clientY));
    }, [setLivePosition]);

    const endDrag = useCallback(() => {
        setDragging(false);
        pressRef.current = null;
        onPositionCommit(dragPositionRef.current);
    }, [onPositionCommit]);

    // 拖動中位置走行內變數，鬆手後回到由 props（設定值）接管的同一變數：元件重渲染時寫回 props 的值。
    useEffect(() => {
        if (!dragging) edgeRef.current?.style.setProperty('--scratchpad-edge-position', String(position));
    }, [dragging, position]);

    // 解除安裝時（藏起把手、換頁）還在按著：長按計時器別在解除安裝後再進拖動。
    useEffect(() => () => {
        const timer = pressRef.current?.timer;
        if (timer !== undefined) window.clearTimeout(timer);
    }, []);

    const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0 && event.pointerType === 'mouse') return;
        const press = { pointerId: event.pointerId, startY: event.clientY, timer: undefined as number | undefined, moved: false };
        pressRef.current = press;
        // 按下就把指標抓到標籤上（capture 只在按住期間改道路由，鬆手的 click 照常落在標籤上）：
        // 之後指標跑出標籤，move / up 仍到得了這裡，長按計時器也從這裡出發。計時器回撥是事件派發之外
        // 跑的，那時候 setPointerCapture 會因為指標不在活躍事件裡而失敗，所以在這裡抓。
        event.currentTarget.setPointerCapture(event.pointerId);
        // 按住不動到點：進入拖動。移動超過 SLOP 的情形在 move 裡提前進入，不等計時器。
        press.timer = window.setTimeout(() => {
            if (pressRef.current !== press) return;
            beginDrag(event.clientY);
        }, LONG_PRESS_DRAG_MS);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
        const press = pressRef.current;
        if (!press || press.pointerId !== event.pointerId) return;
        if (!dragging) {
            // 按住還沒到長按時間就劃開這麼遠：明確是在拖，直接拿起來，不等計時器。
            if (Math.abs(event.clientY - press.startY) >= DRAG_SLOP_PX) {
                if (press.timer !== undefined) window.clearTimeout(press.timer);
                press.moved = true;
                event.currentTarget.setPointerCapture(event.pointerId);
                beginDrag(event.clientY);
            }
            return;
        }
        event.preventDefault();
        setLivePosition(positionFromPointerY(event.clientY));
    };

    const releasePress = (event: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
        const press = pressRef.current;
        if (!press || press.pointerId !== event.pointerId) return;
        if (press.timer !== undefined) window.clearTimeout(press.timer);
        if (dragging) {
            endDrag();
            // 拖完的這一下不算點選：onClick 看到記號就不開抽屜。被取消的指標後面沒有 click，不留記號，
            // 否則會吞掉下一次真正的點選。
            if (!cancelled) event.currentTarget.dataset.scratchpadDragged = 'true';
            return;
        }
        pressRef.current = null;
    };
    const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => releasePress(event, false);
    const handlePointerCancel = (event: React.PointerEvent<HTMLButtonElement>) => releasePress(event, true);

    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
        // 長按拖完的鬆手會帶一次 click：剛拖過就不展開抽屜。
        if (event.currentTarget.dataset.scratchpadDragged === 'true') {
            delete event.currentTarget.dataset.scratchpadDragged;
            return;
        }
        onToggle();
    };

    return (
        <div
            ref={edgeRef}
            className={`scratchpad-edge is-${handleStyle}${count > 0 ? ' has-entries' : ''}${pulsing ? ' is-pulsing' : ''}${dragging ? ' is-dragging' : ''}`}
            /* 拖動中行內寫的是即時位置（拖動不經過 React，重渲染也不能把它抹回設定值）；
               平時寫的才是設定值。 */
            style={{ '--scratchpad-edge-position': dragging ? dragPositionRef.current : position } as React.CSSProperties}
            data-ponder="scratchpad"
        >
            <span className="scratchpad-edge-rest" aria-hidden="true">
                <ScratchpadHandleRest handleStyle={handleStyle} />
            </span>
            <button
                ref={handleRef}
                type="button"
                className="scratchpad-handle"
                data-testid="scratchpad-handle"
                title={hint}
                aria-label={label}
                aria-expanded={false}
                onClick={handleClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
            >
                <span className="scratchpad-handle-paper">
                    <span className="scratchpad-handle-texture" aria-hidden="true" />
                    <span className="scratchpad-handle-body">
                        <ScratchpadShape kind="circle" size={14} fill="var(--scratchpad-mark)" />
                        <span className="scratchpad-handle-title">{title}</span>
                        {count > 0 && <span className="scratchpad-handle-count"><span>{count}</span></span>}
                        <ScratchpadShape kind="circle" size={12} fill="none" stroke="var(--scratchpad-ink)" strokeWidth={2} />
                    </span>
                </span>
            </button>
        </div>
    );
};

export default ScratchpadEdge;
