import { shouldRelayBravaisSeamWheel } from './bravaisSeamWheel';
import { animate } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent, type RefObject } from 'react';
import type { Bounds } from '../../../components/wall/layout';
import type { LatticeCamera } from '../../../components/wall/useWallCameraPan';
import { useWallPointerPan } from '../../../components/wall/useWallPointerPan';
import {
    cameraFromViewCenter,
    getViewWorldBounds,
    viewCenterFromCamera,
    type WallView,
    type WallViewCenter,
} from '../../../components/wall/wallView';
import type { WallCameraRange } from '../../../components/wall/finiteWall';
import { BRAVAIS_CAMERA_TWEEN_S, BRAVAIS_CULL_EDGE_MARGIN, BRAVAIS_OVERSCAN } from './bravaisConstants';
import { rubberBand } from './bravaisFiniteWall';
import { computeBravaisFrame, getTiltReach } from './bravaisFrame';
import type { BravaisFrameState } from './useBravaisFrame';
import { seamBoundsOf } from './bravaisAnchor';

// src/library/suites/bravais/useBravaisCamera.ts
// 相機：真源是檢視中心（縫基準線下的世界點，B5 的約定），存在幀狀態裡；拖動 / 滾輪 / 慣性複用 wall 的
// useWallPointerPan（它說的是 Lattice 的平移相機，這裡雙向換算）。每次移動只寫 DOM；裁剪範圍（React state）
// 只在快到已渲染範圍的邊緣時才更新一次，補間開始時預留目的地的範圍（與 Lattice 的 reserveBounds 同理）。

// 一次補間最多預留幾屏的範圍，再大就只留目的地（渲染上限裝不下）。
const MAX_RESERVED_VIEWPORTS = 3;

const area = (bounds: Bounds) => (bounds.right - bounds.left) * (bounds.bottom - bounds.top);

/**
 * 當前可見的世界範圍（縫張開時兩半各讓出半個開口，左右再放寬一個開口寬；橫的縫放寬上下）。傾斜時再按反轉回去的視口放寬
 * （getTiltReach）：支點跟著縫走，縫拖遠了視口會整塊偏開，不能只靠 overscan 兜著。
 * 翻牌 / 入場的範圍、第一次按方向鍵的落點這些「在不在屏上」的判斷也用它（不按縫放寬時給 seam: false）。
 * center 預設是此刻的檢視中心；給別的中心就是「相機到了那裡時」的可見範圍（補間的目的地、拖動與滾輪的下一步）——
 * 這幾處也得按傾斜算：縫在遠處時傾斜的視口整塊偏開，按沒傾斜的範圍預留，飛行途中牆是空的；按沒傾斜的範圍判斷
 * 「快到邊緣」，每一幀都會重新裁剪。
 */
export const getVisibleWorldBounds = (
    state: BravaisFrameState,
    center: WallViewCenter = state.center,
    { seam = true, overscan = 0 }: { /** 按縫的開口放寬（預設放寬）。 */ seam?: boolean; /** 四周再多算的世界距離。 */ overscan?: number } = {},
): Bounds | null => {
    const { view } = state;
    if (!view) return null;
    const flat = getViewWorldBounds(center, view, { ...(seam ? seamBoundsOf(state) : {}), overscan });
    // 傾斜著換錨點時墊的那一段（兩半牆在螢幕上多挪了 tiltLiftY，看到的世界範圍反著挪）。
    const lift = state.anchorX === null ? 0 : state.tiltLiftY / view.scale;
    const bounds = lift === 0 ? flat : { ...flat, top: flat.top - lift, bottom: flat.bottom - lift };
    if (Math.abs(state.tiltDeg) < 0.001 || state.anchorX === null) return bounds;
    const { tilt } = computeBravaisFrame({
        center,
        view,
        anchorX: state.anchorX,
        openWidth: state.openWidth,
        contentWidth: state.contentWidth,
        hidden: state.hidden,
        poster: state.poster,
        tiltDeg: state.tiltDeg,
    });
    const reach = getTiltReach(view, tilt);
    return {
        left: bounds.left - reach.left / view.scale,
        right: bounds.right + reach.right / view.scale,
        top: bounds.top - reach.top / view.scale,
        bottom: bounds.bottom + reach.bottom / view.scale,
    };
};

/**
 * 翻牌、整牆波次與入場量的兩個範圍：視口本身（不按縫放寬；波次與入場從它的左上角量）和「會動的那一片」（按縫放寬、再外擴
 * overscan；之外的磁貼直接換、不翻）。都是傾斜後的可見範圍——縫在遠處時傾斜的視口整塊偏開，按沒傾斜的算，屏上的磁貼會被
 * 當成屏外的硬切。
 */
export const getFlipRanges = (state: BravaisFrameState, overscan: number): { viewport: Bounds; visible: Bounds } | null => {
    const viewport = getVisibleWorldBounds(state, undefined, { seam: false });
    const visible = getVisibleWorldBounds(state, undefined, { overscan });
    return viewport && visible ? { viewport, visible } : null;
};

/** 此刻在屏上的 slot（第一次按方向鍵從它們裡挑離縫最近的）：同樣按傾斜後的可見範圍。 */
export const filterOnScreenSlots = <Slot extends { x: number; y: number; width: number; height: number }>(state: BravaisFrameState, slots: readonly Slot[]): Slot[] => {
    const visible = getVisibleWorldBounds(state, undefined, { seam: false });
    if (!visible) return [];
    return slots.filter(slot => slot.x < visible.right && slot.x + slot.width > visible.left && slot.y < visible.bottom && slot.y + slot.height > visible.top);
};

/** 可見範圍離已裁剪範圍的邊緣還剩不到一截 overscan 時才需要重新裁剪。 */
export const needsRecull = (visible: Bounds, culled: Bounds | null) => {
    if (!culled) return true;
    const padding = BRAVAIS_OVERSCAN - BRAVAIS_CULL_EDGE_MARGIN;
    return visible.left < culled.left - padding
        || visible.right > culled.right + padding
        || visible.top < culled.top - padding
        || visible.bottom > culled.bottom + padding;
};

export const useBravaisCamera = ({
    frameRef,
    renderFrame,
    fieldRef,
    rootRef,
    reducedMotion,
}: {
    frameRef: MutableRefObject<BravaisFrameState>;
    renderFrame: () => void;
    fieldRef: RefObject<HTMLDivElement | null>;
    rootRef?: RefObject<HTMLElement | null>;
    reducedMotion: boolean;
}) => {
    // 已裁剪（渲染了 slot）的可見範圍；牆渲染它外擴 overscan 的 slot。
    const [bounds, setBounds] = useState<Bounds | null>(null);
    const boundsRef = useRef<Bounds | null>(null);
    boundsRef.current = bounds;
    const cullFrameRef = useRef<number | null>(null);
    const animationRef = useRef<{ stop: () => void } | null>(null);
    // useWallPointerPan 讀寫的是 Lattice 形狀的平移相機：每次移動都同步它。
    const cameraRef = useRef<LatticeCamera>({ x: 0, y: 0, scale: 1 });
    const viewportRef = useRef({ width: 1, height: 1 });

    const syncPointerCamera = useCallback(() => {
        const { view, center } = frameRef.current;
        if (!view) return;
        cameraRef.current = cameraFromViewCenter(center, view);
        viewportRef.current = { width: view.width, height: view.height };
    }, [frameRef]);

    /** 把裁剪範圍換成此刻的可見範圍（合併到下一幀，一幀最多一次 setState）。 */
    const scheduleRecull = useCallback(() => {
        if (cullFrameRef.current !== null) return;
        cullFrameRef.current = requestAnimationFrame(() => {
            cullFrameRef.current = null;
            const visible = getVisibleWorldBounds(frameRef.current);
            if (visible) setBounds(visible);
        });
    }, [frameRef]);

    /** 移到一個檢視中心：寫 DOM；快到裁剪邊緣時（或呼叫方要求時）重新裁剪。 */
    const moveTo = useCallback((center: WallViewCenter, forceRecull = false) => {
        frameRef.current.center = center;
        syncPointerCamera();
        renderFrame();
        const visible = getVisibleWorldBounds(frameRef.current);
        if (visible && (forceRecull || needsRecull(visible, boundsRef.current))) scheduleRecull();
    }, [frameRef, renderFrame, scheduleRecull, syncPointerCamera]);

    /**
     * 相機沒動、可見範圍變了（縫開口補間：兩半各讓出半個開口，可見的世界範圍隨之變寬）時按此刻的可見範圍重新裁剪
     * （B12a 發現 3：只寫開口不裁剪，裁剪範圍停在開口變化之前，第一次小幅拖動才補一次）。補間途中只在快到邊緣時裁剪；
     * `force`（開口落定）時無條件按含開口的可見範圍裁剪一次，與相機補間落定時同理。真要裁剪才排一幀 setState。
     */
    const checkCull = useCallback((force = false) => {
        const visible = getVisibleWorldBounds(frameRef.current);
        if (visible && (force || needsRecull(visible, boundsRef.current))) scheduleRecull();
    }, [frameRef, scheduleRecull]);

    const stopCamera = useCallback(() => {
        animationRef.current?.stop();
        animationRef.current = null;
    }, []);

    /** 補間到一個檢視中心；開始時把目的地並進裁剪範圍，免得飛行途中牆是空的。 */
    const tweenTo = useCallback((target: WallViewCenter, duration = BRAVAIS_CAMERA_TWEEN_S) => {
        stopCamera();
        const from = { ...frameRef.current.center };
        if (Math.abs(target.x - from.x) < 0.5 && Math.abs(target.y - from.y) < 0.5) return;
        const destination = getVisibleWorldBounds(frameRef.current, target);
        if (destination) {
            setBounds(current => {
                if (!current) return destination;
                const merged = {
                    left: Math.min(current.left, destination.left),
                    right: Math.max(current.right, destination.right),
                    top: Math.min(current.top, destination.top),
                    bottom: Math.max(current.bottom, destination.bottom),
                };
                return area(merged) > area(destination) * MAX_RESERVED_VIEWPORTS ? destination : merged;
            });
        }
        if (reducedMotion || duration <= 0) {
            moveTo(target, true);
            return;
        }
        animationRef.current = animate(0, 1, {
            duration,
            ease: [0.22, 1, 0.36, 1],
            onUpdate: progress => {
                frameRef.current.center = {
                    x: from.x + (target.x - from.x) * progress,
                    y: from.y + (target.y - from.y) * progress,
                };
                syncPointerCamera();
                renderFrame();
            },
            onComplete: () => {
                animationRef.current = null;
                moveTo(target, true);
            },
        });
    }, [frameRef, moveTo, reducedMotion, renderFrame, stopCamera, syncPointerCamera]);

    // B7 有限拼貼的相機範圍：拖動中超出範圍按阻尼走（彈性），慣性與滾輪硬鉗制，鬆手後補間回範圍裡。
    const rangeRef = useRef<WallCameraRange | null>(null);
    const draggingRef = useRef(false);
    const constrain = useCallback((center: WallViewCenter): WallViewCenter => {
        const range = rangeRef.current;
        if (!range) return center;
        if (draggingRef.current) {
            return { x: rubberBand(center.x, range.minX, range.maxX), y: rubberBand(center.y, range.minY, range.maxY) };
        }
        return {
            x: Math.min(range.maxX, Math.max(range.minX, center.x)),
            y: Math.min(range.maxY, Math.max(range.minY, center.y)),
        };
    }, []);
    /** 落回範圍裡（鬆手、進入有限態）。 */
    const settle = useCallback(() => {
        const range = rangeRef.current;
        if (!range) return;
        const { center } = frameRef.current;
        const target = {
            x: Math.min(range.maxX, Math.max(range.minX, center.x)),
            y: Math.min(range.maxY, Math.max(range.minY, center.y)),
        };
        if (Math.abs(target.x - center.x) > 0.5 || Math.abs(target.y - center.y) > 0.5) tweenTo(target);
    }, [frameRef, tweenTo]);
    /** 有限態給範圍，回到無限態給 null；settle 為真時立即落回範圍裡。 */
    const setRange = useCallback((range: WallCameraRange | null, settleNow = false) => {
        rangeRef.current = range;
        if (range && settleNow) settle();
    }, [settle]);

    // Bravais decides culling from the actual constrained camera, not the raw pointer proposal.
    // At a finite wall edge the input can keep moving while the viewport has not moved at all.
    const applyCamera = useCallback((next: LatticeCamera) => {
        const view = frameRef.current.view;
        if (view) moveTo(constrain(viewCenterFromCamera(next, view)));
    }, [constrain, frameRef, moveTo]);
    const pointer = useWallPointerPan({
        applyCamera,
        animationRef,
        stopPan: stopCamera,
        containerRef: fieldRef,
        reducedMotion,
        cameraRef,
        viewportRef,
        wheelOverlayRoot: rootRef,
        shouldRelayOverlayWheel: shouldRelayBravaisSeamWheel,
    });

    useEffect(() => () => {
        if (cullFrameRef.current !== null) cancelAnimationFrame(cullFrameRef.current);
        animationRef.current?.stop();
    }, []);

    // 記下「正在拖」（彈性只在手指 / 滑鼠按著時有），鬆手沒有慣性就立即落回範圍。
    const { onPointerDown: panDown, onPointerUp: panUp, onPointerCancel: panCancel, onPointerMove, onClickCapture, didDragRef } = pointer;
    const pointerWithRange = useMemo(() => ({
        didDragRef,
        onPointerMove,
        onClickCapture,
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
            draggingRef.current = true;
            panDown(event);
        },
        onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
            panUp(event);
            draggingRef.current = false;
            if (!animationRef.current) settle();
        },
        onPointerCancel: (event: PointerEvent<HTMLDivElement>) => {
            panCancel(event);
            draggingRef.current = false;
            settle();
        },
    }), [didDragRef, onClickCapture, onPointerMove, panCancel, panDown, panUp, settle]);

    return { bounds, moveTo, tweenTo, checkCull, stopCamera, syncPointerCamera, pointer: pointerWithRange, setRange, settle };
};
