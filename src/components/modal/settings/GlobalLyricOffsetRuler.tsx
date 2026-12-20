import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// src/components/modal/settings/GlobalLyricOffsetRuler.tsx
// 全域性時間偏移的刻度尺：中線固定高亮，刻度帶跟著指標走，像收音機調諧盤 / 音遊延遲校準那樣
// 把目標刻度對到中線上。直接操作語義：向右拖 = 刻度帶跟著手往右 = 中線落在更小的值上。

const PX_PER_MS = 0.6;
const MINOR_STEP_MS = 25;
const MAJOR_STEP_MS = 100;
const LABEL_STEP_MS = 200;
const KEY_STEP_MS = 1;
const KEY_COARSE_STEP_MS = 10;
/** 單次 wheel 事件最多推動的畫素，避免滑鼠滾輪一格就跳掉幾百毫秒 */
const WHEEL_PX_CAP = 20;
const EDGE_FADE = 'linear-gradient(to right, transparent 0%, #000 12%, #000 88%, transparent 100%)';

type TickKind = 'minor' | 'major' | 'label';

type Tick = {
    ms: number;
    kind: TickKind;
};

type GlobalLyricOffsetRulerProps = {
    valueMs: number;
    limitMs: number;
    ariaLabel: string;
    onChange: (nextMs: number) => void;
};

const TICK_HEIGHT: Record<TickKind, number> = { minor: 8, major: 16, label: 22 };
/** 標籤行距刻度帶頂端的固定距離，跟最長的那根刻度線留出間隙 */
const LABEL_TOP_PX = TICK_HEIGHT.label + 12;

const formatTickLabel = (ms: number) => (ms > 0 ? `+${ms}` : `${ms}`);

const resolveTickKind = (ms: number): TickKind => {
    if (ms % LABEL_STEP_MS === 0) {
        return 'label';
    }

    return ms % MAJOR_STEP_MS === 0 ? 'major' : 'minor';
};

const GlobalLyricOffsetRuler: React.FC<GlobalLyricOffsetRulerProps> = ({
    valueMs,
    limitMs,
    ariaLabel,
    onChange,
}) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ pointerId: number; startX: number; startValueMs: number; } | null>(null);
    // 拖動時刻度帶直接跟手；其餘時候（步進按鈕、鍵盤、滾輪）滑到新位置。
    const [isDragging, setIsDragging] = useState(false);
    // wheel/鍵盤的連續調整要基於最新值，但回撥本身不該讓 effect 反覆重綁
    const valueRef = useRef(valueMs);
    const onChangeRef = useRef(onChange);
    valueRef.current = valueMs;
    onChangeRef.current = onChange;

    const clamp = useCallback(
        (next: number) => Math.round(Math.max(-limitMs, Math.min(limitMs, next))),
        [limitMs],
    );

    const ticks = useMemo(() => {
        const result: Tick[] = [];
        for (let ms = -limitMs; ms <= limitMs; ms += MINOR_STEP_MS) {
            result.push({ ms, kind: resolveTickKind(ms) });
        }
        return result;
    }, [limitMs]);

    // wheel 必須用非 passive 的原生監聽才能 preventDefault，否則會連帶滾動外層設定面板
    useEffect(() => {
        const track = trackRef.current;
        if (!track) {
            return;
        }

        const handleWheel = (event: WheelEvent) => {
            const rawDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
            if (rawDelta === 0) {
                return;
            }

            event.preventDefault();
            const cappedPx = Math.max(-WHEEL_PX_CAP, Math.min(WHEEL_PX_CAP, rawDelta));
            onChangeRef.current(Math.round(Math.max(-limitMs, Math.min(limitMs, valueRef.current + cappedPx / PX_PER_MS))));
        };

        track.addEventListener('wheel', handleWheel, { passive: false });
        return () => track.removeEventListener('wheel', handleWheel);
    }, [limitMs]);

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) {
            return;
        }

        dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startValueMs: valueMs };
        event.currentTarget.setPointerCapture(event.pointerId);
        setIsDragging(true);
        trackRef.current?.focus();
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) {
            return;
        }

        // 刻度帶跟手：手指右移 delta 畫素，落在中線上的就是原來偏左 delta 畫素的那個刻度
        onChange(clamp(drag.startValueMs - (event.clientX - drag.startX) / PX_PER_MS));
    };

    const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        if (dragRef.current?.pointerId !== event.pointerId) {
            return;
        }

        dragRef.current = null;
        setIsDragging(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? KEY_COARSE_STEP_MS : KEY_STEP_MS;
        const keyed: Record<string, number | undefined> = {
            ArrowLeft: valueMs - step,
            ArrowDown: valueMs - step,
            ArrowRight: valueMs + step,
            ArrowUp: valueMs + step,
            PageDown: valueMs - KEY_COARSE_STEP_MS * 10,
            PageUp: valueMs + KEY_COARSE_STEP_MS * 10,
            Home: 0,
            End: 0,
        };
        const next = keyed[event.key];
        if (next === undefined) {
            return;
        }

        event.preventDefault();
        onChange(clamp(next));
    };

    // 顏色都取設定外框給的變數：零點最重，整百次之，小刻度最淡。
    const tickColor = (kind: TickKind, ms: number) => {
        if (ms === 0) {
            return 'var(--st-t2)';
        }

        return kind === 'minor' ? 'var(--st-line2)' : 'var(--st-t3)';
    };

    return (
        <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label={ariaLabel}
            aria-valuemin={-limitMs}
            aria-valuemax={limitMs}
            aria-valuenow={valueMs}
            aria-valuetext={`${formatTickLabel(valueMs)} ms`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={handleKeyDown}
            className="relative h-[68px] w-full cursor-ew-resize touch-none select-none rounded-lg"
        >
            <div
                className="absolute inset-0 overflow-hidden"
                style={{ maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE }}
            >
                {/* 刻度基線：讓整條尺讀起來是一把尺，而不是一排孤立的短線 */}
                <div
                    className="absolute inset-x-0 top-3 h-px"
                    style={{ backgroundColor: tickColor('minor', 1) }}
                />
                <div
                    className={`absolute inset-x-0 top-3${isDragging ? '' : ' st-t-fast transition-transform'}`}
                    style={{ transform: `translate3d(${-valueMs * PX_PER_MS}px, 0, 0)` }}
                >
                    {ticks.map(({ ms, kind }) => (
                        <div
                            key={ms}
                            className="absolute top-0 w-0"
                            style={{ left: `calc(50% + ${ms * PX_PER_MS}px)` }}
                        >
                            <div
                                className="absolute left-0 top-0 -translate-x-1/2 rounded-full"
                                style={{
                                    width: ms === 0 ? 2 : 1,
                                    height: ms === 0 ? TICK_HEIGHT.label + 4 : TICK_HEIGHT[kind],
                                    backgroundColor: tickColor(kind, ms),
                                }}
                            />
                            {/* 標籤用固定 top，不跟著刻度線高度走，否則零點那根更長的線會把「0」壓低一截 */}
                            {kind === 'label' && (
                                <div
                                    className="absolute left-0 -translate-x-1/2 font-mono text-[10px] tabular-nums whitespace-nowrap"
                                    style={{ top: LABEL_TOP_PX, color: tickColor(kind, ms) }}
                                >
                                    {ms === 0 ? '0' : formatTickLabel(ms)}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* 固定不動的讀數中線。刻意只覆蓋刻度區、不壓到標籤行，否則中線正下方的數字永遠被擋住 */}
            <div className="pointer-events-none absolute left-1/2 top-0 flex h-10 -translate-x-1/2 flex-col items-center">
                <div className="w-[2px] flex-1 rounded-full bg-[var(--st-accent)]" />
            </div>
        </div>
    );
};

export default GlobalLyricOffsetRuler;
