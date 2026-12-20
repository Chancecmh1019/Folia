import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';
import type { PlayerControlSlotActionId } from './playerControlSlotActions';
import type { PlayerControlSlotSide } from './PlayerControlSlotPicker';
import { usePlayerControlSlotSuggestionStore } from './playerControlSlotSuggestionStore';

// src/components/floating-player/usePlayerControlSlotCustomization.ts
// 膠囊上換槽位的兩條入口共用的狀態：右鍵 / 長按開啟的原地更換浮層，和「常用命令放上來？」的提議。

export type PlayerControlSlotPickerState = { side: PlayerControlSlotSide; anchorRect: DOMRect; };

/** 換完按鈕後膠囊再展開這麼久：指標多半已經不在膠囊上，不撐一下使用者看不到換上去的是什麼。 */
const CHANGE_HOLD_MS = 1600;

export const usePlayerControlSlotCustomization = (
    slotPrimary: PlayerControlSlotActionId,
    slotSecondary: PlayerControlSlotActionId,
) => {
    const [slotPicker, setSlotPicker] = useState<PlayerControlSlotPickerState | null>(null);
    const setSlot = usePlayerChromeSettingsStore(state => state.handleSetPlayerControlSlot);
    const [isShowingChange, setIsShowingChange] = useState(false);
    const changeHoldTimerRef = useRef<number | null>(null);
    useEffect(() => () => {
        if (changeHoldTimerRef.current !== null) {
            window.clearTimeout(changeHoldTimerRef.current);
        }
    }, []);

    const closeSlotPicker = useCallback(() => setSlotPicker(null), []);
    const openPrimaryPicker = useCallback((anchorRect: DOMRect) => setSlotPicker({ side: 'primary', anchorRect }), []);
    const openSecondaryPicker = useCallback((anchorRect: DOMRect) => setSlotPicker({ side: 'secondary', anchorRect }), []);

    // 選中另一個槽位、或浮島上正放著的動作時，原來的那個和它互換（store 的 handleSetPlayerControlSlot），不讓一個控制元件出現兩次。
    const assignSlot = useCallback((side: PlayerControlSlotSide, actionId: PlayerControlSlotActionId) => {
        const current = side === 'primary' ? slotPrimary : slotSecondary;
        if (actionId === current) {
            return;
        }
        setSlot(side, actionId);
        setIsShowingChange(true);
        if (changeHoldTimerRef.current !== null) {
            window.clearTimeout(changeHoldTimerRef.current);
        }
        changeHoldTimerRef.current = window.setTimeout(() => {
            changeHoldTimerRef.current = null;
            setIsShowingChange(false);
        }, CHANGE_HOLD_MS);
    }, [setSlot, slotPrimary, slotSecondary]);

    const pendingSuggestion = usePlayerControlSlotSuggestionStore(state => state.pending);
    const dismissSuggestion = usePlayerControlSlotSuggestionStore(state => state.dismiss);
    // 提議排著隊時使用者可能已經自己把它放進槽位了，那就不必再提。
    const slotSuggestion = pendingSuggestion && pendingSuggestion !== slotPrimary && pendingSuggestion !== slotSecondary
        ? pendingSuggestion
        : null;

    const acceptSuggestion = useCallback((side: PlayerControlSlotSide) => {
        if (slotSuggestion) {
            assignSlot(side, slotSuggestion);
        }
        dismissSuggestion();
    }, [assignSlot, dismissSuggestion, slotSuggestion]);

    return {
        slotPicker,
        closeSlotPicker,
        openPrimaryPicker,
        openSecondaryPicker,
        assignSlot,
        /** 剛換過按鈕，膠囊要展開著讓人看見結果。 */
        isShowingChange,
        slotSuggestion,
        acceptSuggestion,
        dismissSuggestion,
    };
};
