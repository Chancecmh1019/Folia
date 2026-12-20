// src/components/wall/useWallPointerPan.ts

import { animate } from 'framer-motion';
import { useCallback, useEffect, useRef, type MutableRefObject, type PointerEvent, type MouseEvent, type RefObject } from 'react';
import type { Bounds } from './layout';
import type { LatticeCamera } from './useWallCameraPan';
import { createWallWheelClassifier, stepWallWheel, wallWheelDelta, WALL_PAN_INERTIA } from './wallPanMotion';

// Drag and wheel panning. Camera writes bypass React state; only the cull bounds are published.
// 滑鼠滾輪平滑、觸控板直接跟手（判別與引數見 wallPanMotion.ts）。平滑滾動佔用共享的 animationRef，
// 所以 panTo / bravais 的補間、按下拖動、鍵盤輸入一開始就會把它停在原地；降低動效時滾輪也一幀到位。

const DRAG_THRESHOLD_PX = 7;
const CULL_EDGE_MARGIN_PX = 180;
// 兩下 wheel 之間隔得比這短就算同一次手勢（觸控板 / 慣性約 16ms 一下；停手再滾是新手勢，按游標下面的東西重新算）。
const WHEEL_LATCH_MS = 160;
// 鎖定期間游標挪開超過這麼多才算換了目標（牆在游標下滑動時瀏覽器補發的 pointermove 座標不變）。
const LATCH_MOVE_PX = 4;

type WallPointerPanOptions = {
    applyCamera: (camera: LatticeCamera, updateBounds?: boolean) => void;
    animationRef: MutableRefObject<{ stop: () => void } | null>;
    stopPan: () => void;
    containerRef: RefObject<HTMLDivElement | null>;
    reducedMotion: boolean | null;
    cameraRef: MutableRefObject<LatticeCamera>;
    /** Omit when the host owns culling after applying its camera constraints. */
    pointerCull?: {
        overscan: number;
        bounds: Bounds;
        getWorldBounds: (camera: LatticeCamera, viewport: { width: number; height: number }) => Bounds;
    };
    viewportRef: MutableRefObject<{ width: number; height: number }>;
    /** A sibling overlay may start a wheel gesture on the same wall. */
    wheelOverlayRoot?: RefObject<HTMLElement | null>;
    shouldRelayOverlayWheel?: (event: WheelEvent) => boolean;
};

export const useWallPointerPan = ({
    applyCamera, animationRef, stopPan, containerRef, reducedMotion,
    cameraRef, pointerCull, viewportRef, wheelOverlayRoot, shouldRelayOverlayWheel,
}: WallPointerPanOptions) => {
    const cullRef = useRef(pointerCull);
    cullRef.current = pointerCull;
    const pointerRef = useRef<{
        id: number;
        start: { x: number; y: number };
        camera: { x: number; y: number };
        last: { x: number; y: number; time: number };
        vx: number;
        vy: number;
        dragged: boolean;
    } | null>(null);
    // Read by the poster click handler so a drag that ends on a card does not open it.
    const didDragRef = useRef(false);

    // Republishing bounds is what triggers a re-cull, so only do it near the edge of what is culled.
    const updateCamera = useCallback((x: number, y: number) => {
        const next = { ...cameraRef.current, x, y };
        const cull = cullRef.current;
        if (!cull) {
            applyCamera(next);
            return;
        }
        const visible = cull.getWorldBounds(next, viewportRef.current);
        const culled = cull.bounds;
        const padding = cull.overscan - CULL_EDGE_MARGIN_PX;
        const nearCullEdge = visible.left < culled.left - padding
            || visible.right > culled.right + padding
            || visible.top < culled.top - padding
            || visible.bottom > culled.bottom + padding;
        applyCamera(next, nearCullEdge);
    }, [applyCamera, cameraRef, viewportRef]);

    const interrupt = useCallback(() => {
        stopPan();
    }, [stopPan]);

    const onPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || !event.isPrimary || pointerRef.current) return;
        interrupt();
        didDragRef.current = false;
        // Panning stays available while a card is open, but a drag that starts on the open card
        // belongs to its own controls - the progress bar seeks by dragging.
        // Only actual controls are excluded; the cover, title and surrounding space can pan.
        if (event.target instanceof Element && event.target.closest('button, input, select, textarea, a, [contenteditable="true"], [role="slider"]')) return;
        pointerRef.current = {
            id: event.pointerId,
            start: { x: event.clientX, y: event.clientY },
            camera: { x: cameraRef.current.x, y: cameraRef.current.y },
            last: { x: event.clientX, y: event.clientY, time: event.timeStamp },
            vx: 0, vy: 0, dragged: false,
        };
    }, [cameraRef, interrupt]);

    const onPointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.id !== event.pointerId) return;
        const dx = event.clientX - pointer.start.x;
        const dy = event.clientY - pointer.start.y;
        if (!pointer.dragged && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
            pointer.dragged = true;
            didDragRef.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
        }
        const elapsed = event.timeStamp - pointer.last.time;
        if (elapsed > 0) {
            pointer.vx = (event.clientX - pointer.last.x) / elapsed * 1000;
            pointer.vy = (event.clientY - pointer.last.y) / elapsed * 1000;
        }
        pointer.last = { x: event.clientX, y: event.clientY, time: event.timeStamp };
        if (pointer.dragged) updateCamera(pointer.camera.x + dx, pointer.camera.y + dy);
    }, [updateCamera]);

    // Continue along the release velocity; stale samples and cancelled gestures never coast.
    const onPointerUp = useCallback((event: PointerEvent<HTMLDivElement>) => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.id !== event.pointerId) return;
        pointerRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        if (!pointer.dragged || reducedMotion || event.timeStamp - pointer.last.time > WALL_PAN_INERTIA.staleReleaseMs) return;
        const speed = Math.hypot(pointer.vx, pointer.vy);
        if (speed < WALL_PAN_INERTIA.minSpeed) return;
        const from = cameraRef.current;
        const velocity = Math.min(speed, WALL_PAN_INERTIA.maxSpeed);
        animationRef.current = animate(0, velocity * WALL_PAN_INERTIA.power, {
            type: 'inertia', velocity, power: WALL_PAN_INERTIA.power, timeConstant: WALL_PAN_INERTIA.timeConstant,
            restDelta: WALL_PAN_INERTIA.restDelta,
            onUpdate: distance => updateCamera(from.x + distance * pointer.vx / speed, from.y + distance * pointer.vy / speed),
        });
    }, [animationRef, cameraRef, reducedMotion, updateCamera]);

    const onPointerCancel = useCallback((event: PointerEvent<HTMLDivElement>) => {
        if (pointerRef.current?.id !== event.pointerId) return;
        pointerRef.current = null;
        interrupt();
    }, [interrupt]);

    const onClickCapture = useCallback((event: MouseEvent<HTMLDivElement>) => {
        if (!didDragRef.current || event.detail === 0) return;
        didDragRef.current = false;
        event.preventDefault();
        event.stopPropagation();
    }, []);

    // 平滑滾輪的狀態：還沒走完的螢幕位移、下一幀、上一幀的時刻。執行時它的 handle 就掛在 animationRef 上。
    const wheelRef = useRef<{
        pending: { x: number; y: number };
        frame: number | null;
        lastTime: number | null;
        handle: { stop: () => void };
    } | null>(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const overlayRoot = wheelOverlayRoot?.current;
        const classify = createWallWheelClassifier();
        // 交接（翻牌到另一面牆）期間不接滾輪，正在平滑的也停下：交接要按此刻的相機量磁貼位置。
        const inHandoff = () => Boolean(container.closest('[data-wall-handoff]'));
        const stopWheel = () => {
            const wheel = wheelRef.current;
            if (!wheel) return;
            if (wheel.frame !== null) cancelAnimationFrame(wheel.frame);
            wheelRef.current = null;
            if (animationRef.current === wheel.handle) animationRef.current = null;
        };
        const tick = (now: number) => {
            const wheel = wheelRef.current;
            if (!wheel) return;
            wheel.frame = null;
            if (inHandoff()) {
                stopWheel();
                return;
            }
            const dt = wheel.lastTime === null ? 1000 / 60 : now - wheel.lastTime;
            wheel.lastTime = now;
            const { step, pending } = stepWallWheel(wheel.pending, dt);
            const from = cameraRef.current;
            const requested = { x: from.x + step.x, y: from.y + step.y };
            updateCamera(requested.x, requested.y);
            // 宿主鉗制了相機（bravais 有限拼貼的邊界）：這個軸上剩下的位移作廢，免得反向滾動要先抵掉頂在邊上的那段。
            const actual = cameraRef.current;
            wheel.pending = {
                x: Math.abs(actual.x - requested.x) > 0.5 ? 0 : pending.x,
                y: Math.abs(actual.y - requested.y) > 0.5 ? 0 : pending.y,
            };
            if (wheel.pending.x === 0 && wheel.pending.y === 0) {
                stopWheel();
                return;
            }
            wheel.frame = requestAnimationFrame(tick);
        };
        // 一次滾動手勢鎖定在牆上：觸控板雙指平移時游標不動、牆在動，疊在牆上的東西（bravais 的海報縫）會滑到游標下面，
        // 之後的 wheel 落到它身上、不再經過牆——上一下 wheel 不久之前還在推牆，就接著算牆的（同瀏覽器原生滾動的鎖定）。
        // 鎖定時才在 window 上掛監聽（平時不攔整頁的 wheel）；隔 WHEEL_LATCH_MS 沒有 wheel 或游標真的挪開了就解開——
        // 慣性還沒停時把游標移到縫裡的列表上再滾，滾的是列表，不是牆。
        let latch: { timer: number; x: number; y: number } | null = null;
        const releaseLatch = () => {
            if (!latch) return;
            window.clearTimeout(latch.timer);
            latch = null;
            window.removeEventListener('wheel', onLatchedWheel, { capture: true });
            window.removeEventListener('pointermove', onLatchMove, true);
        };
        const holdLatch = (event: WheelEvent) => {
            if (!latch) {
                latch = { timer: 0, x: event.clientX, y: event.clientY };
                window.addEventListener('wheel', onLatchedWheel, { passive: false, capture: true });
                window.addEventListener('pointermove', onLatchMove, true);
            }
            window.clearTimeout(latch.timer);
            latch.timer = window.setTimeout(releaseLatch, WHEEL_LATCH_MS);
        };
        const onLatchMove = (event: globalThis.PointerEvent) => {
            if (latch && Math.hypot(event.clientX - latch.x, event.clientY - latch.y) > LATCH_MOVE_PX) releaseLatch();
        };
        const onLatchedWheel = (event: WheelEvent) => {
            if (event.ctrlKey || event.metaKey || event.defaultPrevented) return;
            if (event.target instanceof Node && container.contains(event.target)) return;
            event.stopPropagation();
            onWheel(event);
        };
        const onWheel = (event: WheelEvent) => {
            if (event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            holdLatch(event);
            if (pointerRef.current || inHandoff()) return;
            const source = classify(event);
            const { dx, dy } = wallWheelDelta(event, viewportRef.current.height);
            let wheel = wheelRef.current;
            if (source === 'trackpad' || reducedMotion) {
                // 直接跟手：把還沒走完的平滑位移一併補上，當幀到位（滾動總量與輸入一致）。
                const carry = wheel && animationRef.current === wheel.handle ? wheel.pending : { x: 0, y: 0 };
                const from = cameraRef.current;
                stopPan();
                stopWheel();
                updateCamera(from.x + carry.x - dx, from.y + carry.y - dy);
                return;
            }
            // 滑鼠滾輪：位移疊加到剩餘裡，正在平滑就接著追；否則先停掉別的相機動畫（補間、慣性）再起一段。
            if (!wheel || animationRef.current !== wheel.handle) {
                stopPan();
                stopWheel();
                const next = {
                    pending: { x: 0, y: 0 },
                    frame: null,
                    lastTime: null,
                    handle: { stop: () => { if (wheelRef.current === next) stopWheel(); } },
                };
                wheel = next;
                wheelRef.current = next;
                animationRef.current = next.handle;
            }
            wheel.pending = { x: wheel.pending.x - dx, y: wheel.pending.y - dy };
            if (wheel.frame === null) wheel.frame = requestAnimationFrame(tick);
        };
        const onOverlayWheel = (event: WheelEvent) => {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || inHandoff()
                || !(event.target instanceof Node) || container.contains(event.target)
                || !shouldRelayOverlayWheel?.(event)) return;
            onWheel(event);
        };
        const cancel = () => { pointerRef.current = null; interrupt(); };
        // 只按修飾鍵（按住 Shift 橫向滾動時 Shift 會自動重複 keydown）不算鍵盤輸入，不打斷平滑滾動。
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Shift' || event.key === 'Control' || event.key === 'Alt' || event.key === 'Meta') return;
            cancel();
        };
        const endOutside = (event: globalThis.PointerEvent) => {
            if (pointerRef.current?.id === event.pointerId) cancel();
        };
        window.addEventListener('pointerup', endOutside);
        window.addEventListener('pointercancel', endOutside);
        container.addEventListener('wheel', onWheel, { passive: false });
        overlayRoot?.addEventListener('wheel', onOverlayWheel, { passive: false });
        container.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('blur', cancel);
        return () => {
            container.removeEventListener('wheel', onWheel);
            overlayRoot?.removeEventListener('wheel', onOverlayWheel);
            releaseLatch();
            container.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('blur', cancel);
            window.removeEventListener('pointerup', endOutside);
            window.removeEventListener('pointercancel', endOutside);
            cancel();
            stopWheel();
        };
    }, [animationRef, cameraRef, containerRef, interrupt, reducedMotion, stopPan, updateCamera, viewportRef, wheelOverlayRoot, shouldRelayOverlayWheel]);

    return { didDragRef, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture };
};
