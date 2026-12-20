import { useEffect, useRef, type RefObject } from 'react';
import { usePonderStore } from '../../../stores/usePonderStore';
import type { PonderTargetId } from '../../../types/ponder';
import { effectiveKeyCode, hasBlockingWindow, isTextEntryTarget } from '../../../utils/keyboardTargets';
import type { PonderHoldProgressRefs } from './ponderHoldProgress';
import { usePonderHold } from './usePonderHold';
import { useTextEntryFocus } from './useTextEntryFocus';

// src/components/ponder/hold/usePonderHoldToEnter.ts
// 元件級入口：懸停某個元件後長按 G。
//
// 計時、取消、吃鍵和進度意見回饋在 usePonderHold 裡，和 Ctrl+G 那條頁面級入口共用同一份 ——
// 兩條路看起來必須完全一樣。這裡只說這條入口自己的事。
//
// 返回「此刻按住 G 會不會開啟懸停著的那一課」，提示膠囊照它出現：膠囊不許諾一個按了沒用的鍵。
//
// @note 長按 G 只屬於非文本控制元件。輸入框（包括命令面板搜尋框）必須繼續正常輸入 g；
// 頁面級入口由 Ctrl+G 承擔，因此這裡不需要再從文本輸入中搶走可列印字元。

const BLOCKING_WINDOW_SELECTOR = '[data-folia-keyboard-window="true"]';

type PonderHoldRefs = PonderHoldProgressRefs & {
    hoveredElementRef: RefObject<Element | null>;
};

export const usePonderHoldToEnter = ({
    hoveredElementRef,
    wipeRef,
    labelRef,
    holdLabelRef,
    cellRef,
}: PonderHoldRefs): boolean => {
    const hoveredTargetId = usePonderStore(state => state.hoveredTargetId);
    const heldTargetRef = useRef<PonderTargetId | null>(null);
    const isTyping = useTextEntryFocus();

    useEffect(() => {
        if (hoveredTargetId) {
            // 提示一齣現就把教程層那個 chunk 預熱，400ms 按滿時通常已經就緒。
            void import('../PonderStage');
        }
    }, [hoveredTargetId]);

    usePonderHold({
        enabled: Boolean(hoveredTargetId),
        resetKey: hoveredTargetId,
        accepts: event => {
            if (effectiveKeyCode(event) !== 'KeyG' || event.isComposing) {
                return false;
            }
            if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
                return false;
            }
            // 可教學性看「懸停到的元素」，是否在打字看「焦點元素」，兩者分開判斷。焦點在接收文字的
            // 東西上時（命令面板開著時它的搜尋框一直如此）這個鍵是它的；下面返回的 !isTyping 讓膠囊
            // 這時也不出現。
            if (isTextEntryTarget(event.target)) {
                return false;
            }
            const insideBlocking = Boolean(hoveredElementRef.current?.closest(BLOCKING_WINDOW_SELECTOR));
            return insideBlocking || !hasBlockingWindow();
        },
        releasedBy: event => effectiveKeyCode(event) === 'KeyG',
        onPress: () => {
            heldTargetRef.current = hoveredTargetId;
        },
        onFull: () => {
            const heldTargetId = heldTargetRef.current;
            // 按滿的這一刻再確認一次：這 400ms 裡指標可能已經移開了。
            if (heldTargetId && usePonderStore.getState().hoveredTargetId === heldTargetId) {
                usePonderStore.getState().openPonder(heldTargetId);
            }
        },
        refs: { wipeRef, labelRef, holdLabelRef, cellRef },
    });

    return Boolean(hoveredTargetId) && !isTyping;
};

export default usePonderHoldToEnter;
