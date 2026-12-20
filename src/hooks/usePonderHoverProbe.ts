import { useEffect, useRef } from 'react';
import { ponderPointerX, ponderPointerY } from '../stores/motionSignals';
import { usePonderStore } from '../stores/usePonderStore';
import { hasBlockingWindow } from '../utils/keyboardTargets';
import { FINE_POINTER_QUERY } from './useSupportsFinePointer';
import { shouldOfferPonderHint } from '../utils/ponder/ponderHintGate';
import { resolveHoveredPonderTarget } from '../components/ponder/ponderRegistry';
import type { PonderTargetDefinition } from '../types/ponder';

// src/hooks/usePonderHoverProbe.ts
// 「指標停在可教學區域上滿 600ms」的探測。
//
// 一個委託監聽，不做逐目標繫結 —— 目標可能根本沒掛載（命令面板開啟前不存在），
// 而且 N 個訂閱者做一件事正是 guardrails 要避免的形狀。
//
// 每幀只做一件事：把游標座標寫進 MotionValue。進 React state 的只有「懸停滿 600ms 的是哪個
// 目標」這一個離散事實，且由 store 自己做相等性保護。

const HOVER_DELAY_MS = 600;

const BLOCKING_WINDOW_SELECTOR = '[data-folia-keyboard-window="true"]';

/** 返回當前懸停元素的 ref，長按那條鏈要用它判斷是否落在模態內部。 */
export const usePonderHoverProbe = () => {
    const hoveredElementRef = useRef<Element | null>(null);
    const targetRef = useRef<PonderTargetDefinition | null>(null);
    const timerRef = useRef<number | null>(null);
    const finePointerRef = useRef(true);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const media = window.matchMedia(FINE_POINTER_QUERY);
        finePointerRef.current = media.matches;
        // 指標能力變化是離散事件（插拔滑鼠、平板切換），可以進 ref 而不必重渲染。
        const handleMediaChange = (event: MediaQueryListEvent) => {
            finePointerRef.current = event.matches;
        };
        media.addEventListener('change', handleMediaChange);
        return () => media.removeEventListener('change', handleMediaChange);
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const clearTimer = () => {
            if (timerRef.current !== null) {
                window.clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };

        const pumpPointer = (event: PointerEvent) => {
            ponderPointerX.set(event.clientX);
            ponderPointerY.set(event.clientY);
        };

        // pointermove 只在確實懸停著某個目標時才掛上。全程常開的話，整個應用的每一次
        // 滑鼠移動都要過一遍這個回撥，而它在 99% 的時間裡無事可做。
        let isPumping = false;
        const startPumping = () => {
            if (isPumping) return;
            isPumping = true;
            window.addEventListener('pointermove', pumpPointer, { passive: true });
        };
        const stopPumping = () => {
            if (!isPumping) return;
            isPumping = false;
            window.removeEventListener('pointermove', pumpPointer);
        };

        const reset = () => {
            clearTimer();
            stopPumping();
            hoveredElementRef.current = null;
            targetRef.current = null;
            usePonderStore.getState().setHoveredTargetId(null);
        };

        const handlePointerOver = (event: PointerEvent) => {
            const element = event.target instanceof Element ? event.target : null;
            const target = resolveHoveredPonderTarget(element);

            if (!target) {
                if (targetRef.current) reset();
                return;
            }

            // 同一個目標內部移動不重啟計時器，否則在按鈕上蹭一下就永遠等不到 600ms。
            if (targetRef.current?.id === target.id) {
                hoveredElementRef.current = element;
                return;
            }

            clearTimer();
            usePonderStore.getState().setHoveredTargetId(null);

            const { ponderHintVisibility, seenTargetIds } = usePonderStore.getState();
            const insideBlocking = Boolean(element?.closest(BLOCKING_WINDOW_SELECTOR));
            const allowed = shouldOfferPonderHint({
                visibility: ponderHintVisibility,
                targetId: target.id,
                seenIds: seenTargetIds,
                hasBlockingWindow: hasBlockingWindow(),
                isInsideBlockingWindow: insideBlocking,
                supportsFinePointer: finePointerRef.current,
            });
            if (!allowed || target.isAvailable?.() === false) {
                hoveredElementRef.current = null;
                targetRef.current = null;
                stopPumping();
                return;
            }

            hoveredElementRef.current = element;
            targetRef.current = target;
            pumpPointer(event);
            startPumping();

            timerRef.current = window.setTimeout(() => {
                timerRef.current = null;
                // 600ms 裡狀態可能變了（面板被開啟、模態彈出），到點再確認一次。
                if (targetRef.current?.id !== target.id || target.isAvailable?.() === false) {
                    return;
                }
                usePonderStore.getState().setHoveredTargetId(target.id);
            }, HOVER_DELAY_MS);
        };

        const handlePointerOut = (event: PointerEvent) => {
            // relatedTarget 仍在同一目標內時不算離開。
            const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
            if (next && resolveHoveredPonderTarget(next)?.id === targetRef.current?.id) {
                return;
            }
            reset();
        };

        window.addEventListener('pointerover', handlePointerOver, { passive: true });
        window.addEventListener('pointerout', handlePointerOut, { passive: true });
        window.addEventListener('blur', reset);

        return () => {
            window.removeEventListener('pointerover', handlePointerOver);
            window.removeEventListener('pointerout', handlePointerOut);
            window.removeEventListener('blur', reset);
            stopPumping();
            clearTimer();
        };
    }, []);

    return hoveredElementRef;
};

export default usePonderHoverProbe;
