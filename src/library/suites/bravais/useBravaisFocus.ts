import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { resolveRevealCenter, type RevealRect } from '../../../components/wall/revealRect';
import type { WallViewCenter } from '../../../components/wall/wallView';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_METRICS, BRAVAIS_REVEAL_PAD_PX } from './bravaisConstants';
import { resolveFocusReflow } from './bravaisDisplay';
import type { BravaisWallShape } from './bravaisWallShape';
import { resolveTiltedRevealCenter } from './bravaisTiltReveal';
import type { BravaisFrameState } from './useBravaisFrame';

// src/library/suites/bravais/useBravaisFocus.ts
// 兩個獨立的狀態（與 Lattice 的 is-focused / is-expanded 對應）：鍵盤焦點（髮絲線 + 主色環）與聚焦卡（6×6 塊內讓位，
// 全域性只有一張）。都按 slot 記、只在離散變化時 setState。聚焦卡所在塊的 12 個 slot 換成讓位後的矩形（塊外不動），
// 展開後與鍵盤焦點移動後相機做最小平移讓矩形完整可見（底邊避開播放條安全區），儘量讓縫留在屏內（wall/revealRect）；
// 整層傾斜著時（海報，以及給了傾斜角的首頁、集合頁）按傾斜後的樣子讓位，能讓海報整張張開時優先（bravaisTiltReveal）。
// 讓位的過渡（展開、換卡、收起 / 換塊時的歸位）由 useBravaisReflowDriver 逐幀驅動，這裡只給落定的讓位表。

export const useBravaisFocus = ({
    frameRef,
    tweenTo,
    getBottomInset,
    onFocusEntry,
    getShape,
}: {
    frameRef: MutableRefObject<BravaisFrameState>;
    tweenTo: (center: WallViewCenter) => void;
    /** 此刻播放條安全區的高度（螢幕 px）；沒有播放條時是普通邊距。 */
    getBottomInset: () => number;
    /** 鍵盤焦點換到了某個 slot：stage 把它換成條目 key 交給層描述。 */
    onFocusEntry: (slotKey: string | null) => void;
    /** 牆此刻的形狀（聚焦卡的讓位按它算）。 */
    getShape: () => BravaisWallShape;
}) => {
    const [focusedSlotKey, setFocusedSlotKey] = useState<string | null>(null);
    const [expandedSlotKey, setExpandedSlotKey] = useState<string | null>(null);
    const focusedRef = useRef(focusedSlotKey);
    focusedRef.current = focusedSlotKey;
    const expandedRef = useRef(expandedSlotKey);
    expandedRef.current = expandedSlotKey;

    // 形狀只在換層 / 換形狀時變，那時聚焦卡已經收起：按展開那一刻的形狀算。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const reflow = useMemo(() => resolveFocusReflow(expandedSlotKey, getShape()), [expandedSlotKey]);
    const reflowRef = useRef(reflow);
    reflowRef.current = reflow;

    /** slot 此刻畫在哪（聚焦塊裡取讓位後的矩形）。 */
    const drawnRect = useCallback((slot: WallSlot): WallSlot => reflowRef.current.get(slot.key) ?? slot, []);

    // centered：把矩形移到螢幕中間（定位，與網格集合頁把卡片居中同一個意思）；海報在場時照舊最小平移。
    const reveal = useCallback((rect: RevealRect, { centered = false }: { centered?: boolean } = {}) => {
        const frame = frameRef.current;
        const view = frame.view;
        if (!view) return;
        // 開口正在張開時按張開後的寬度讓位（交接回來時縫張開與聚焦卡展開同時進行）。
        const seamWidth = Math.max(frame.openWidth, frame.targetOpenWidth);
        // 沒傾斜時的讓位（海報之外的縫）：最小平移，定位時把矩形放到螢幕中間。
        const plain = () => resolveRevealCenter({
            rect,
            center: frame.center,
            view,
            metrics: BRAVAIS_METRICS,
            anchorX: frame.anchorX,
            anchorY: frame.anchorY,
            seamWidth,
            pad: BRAVAIS_REVEAL_PAD_PX,
            bottomInset: getBottomInset(),
            centered,
        });
        // 整層傾斜著（或正在轉過去）：按轉到位之後畫出來的樣子讓位（bravaisTiltReveal）。只有豎的縫會傾斜。
        const tilted = frame.anchorX !== null && Math.abs(frame.tiltTargetDeg) >= 0.001;
        if (frame.poster || tilted) {
            // 海報在場：照舊從此刻的位置最小平移，能讓海報整張張開時優先。其餘傾斜的縫：先按沒傾斜的算（定位時的居中在這裡），
            // 再按傾斜後的樣子修正。
            tweenTo(resolveTiltedRevealCenter({
                rect,
                frame: {
                    center: frame.poster || !centered ? frame.center : plain(),
                    view,
                    anchorX: frame.anchorX,
                    // 與傾斜一樣按落定後的樣子量：開口正在張開時用張開後的寬度（兩半牆讓出的是整個開口）。
                    openWidth: seamWidth,
                    contentWidth: frame.contentWidth,
                    hidden: frame.hidden,
                    poster: frame.poster,
                    tiltDeg: frame.tiltTargetDeg,
                },
                seamWidth,
                pad: BRAVAIS_REVEAL_PAD_PX,
                bottomInset: getBottomInset(),
            }));
            return;
        }
        tweenTo(plain());
    }, [frameRef, getBottomInset, tweenTo]);

    const focusSlot = useCallback((slot: WallSlot | null, options: { reveal?: boolean } = {}) => {
        const key = slot?.key ?? null;
        if (focusedRef.current !== key) {
            focusedRef.current = key;
            setFocusedSlotKey(key);
            onFocusEntry(key);
        }
        if (slot && options.reveal) reveal(drawnRect(slot));
    }, [drawnRect, onFocusEntry, reveal]);

    const expand = useCallback((slot: WallSlot, options: { centered?: boolean } = {}) => {
        expandedRef.current = slot.key;
        setExpandedSlotKey(slot.key);
        const rect = resolveFocusReflow(slot.key, getShape()).get(slot.key);
        if (rect) reveal(rect, options);
    }, [getShape, reveal]);

    const collapse = useCallback(() => {
        if (expandedRef.current === null) return;
        expandedRef.current = null;
        setExpandedSlotKey(null);
    }, []);

    return {
        focusedSlotKey,
        expandedSlotKey,
        focusedRef,
        expandedRef,
        reflow,
        drawnRect,
        reveal,
        focusSlot,
        expand,
        collapse,
    };
};
