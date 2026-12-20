import { create } from 'zustand';
import { getStoredString, setStoredString } from '../../stores/storagePrimitives';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';
import { isPlayerControlSlotActionId } from '../../types/playerControlSlots';
import { playerControlSlotActionForCommand, type PlayerControlSlotActionId } from './playerControlSlotActions';

// src/components/floating-player/playerControlSlotSuggestionStore.ts
// 「把常用的命令放到進度條上？」的一次性提議。
//
// 命令面板每成功用一次命令就報一次它的使用頻次（commandFrequency 的衰減計數）；能放進槽位、
// 又不在槽位裡、用到了門檻次數、以前沒提過的，就記成待提議。每個動作一輩子只提一次：
// 提示真正出現在膠囊上方的那一刻才記下，膠囊不在場時攢著的提議不算提過。

export const PLAYER_CONTROL_SLOT_SUGGESTION_STORAGE_KEY = 'player_control_slot_suggestions_offered_v1';

/** 衰減後的使用次數到這裡才提議：用過一兩次的命令不值得佔槽位。 */
export const PLAYER_CONTROL_SLOT_SUGGESTION_MIN_USES = 5;

export type PlayerControlSlotSuggestionInput = {
    commandId: string;
    useCount: number;
    slots: readonly PlayerControlSlotActionId[];
    offered: readonly PlayerControlSlotActionId[];
};

/** 這次使用該不該變成一條提議；該的話返回要提議的槽位動作。 */
export const resolvePlayerControlSlotSuggestion = ({
    commandId,
    useCount,
    slots,
    offered,
}: PlayerControlSlotSuggestionInput): PlayerControlSlotActionId | null => {
    const actionId = playerControlSlotActionForCommand(commandId);
    if (!actionId || slots.includes(actionId) || offered.includes(actionId)) {
        return null;
    }
    return useCount >= PLAYER_CONTROL_SLOT_SUGGESTION_MIN_USES ? actionId : null;
};

const readOffered = (): PlayerControlSlotActionId[] => {
    try {
        const parsed: unknown = JSON.parse(getStoredString(PLAYER_CONTROL_SLOT_SUGGESTION_STORAGE_KEY, '[]'));
        return Array.isArray(parsed) ? parsed.filter(isPlayerControlSlotActionId) : [];
    } catch {
        return [];
    }
};

type PlayerControlSlotSuggestionState = {
    /** 等著出現在膠囊上方的提議。 */
    pending: PlayerControlSlotActionId | null;
    offered: PlayerControlSlotActionId[];
    noteCommandUse: (commandId: string, useCount: number) => void;
    /** 提示已經畫出來了：從此不再提這個動作。 */
    markShown: (actionId: PlayerControlSlotActionId) => void;
    dismiss: () => void;
};

export const usePlayerControlSlotSuggestionStore = create<PlayerControlSlotSuggestionState>((set, get) => ({
    pending: null,
    offered: readOffered(),
    noteCommandUse: (commandId, useCount) => {
        const { playerControlSlotPrimary, playerControlSlotSecondary, playerCapsuleIsland } = usePlayerChromeSettingsStore.getState();
        const actionId = resolvePlayerControlSlotSuggestion({
            commandId,
            useCount,
            // 已經擺在浮島上的也不提：它已經在膠囊上了。
            slots: [playerControlSlotPrimary, playerControlSlotSecondary, ...playerCapsuleIsland],
            offered: get().offered,
        });
        if (actionId && get().pending !== actionId) {
            set({ pending: actionId });
        }
    },
    markShown: (actionId) => {
        const { offered } = get();
        if (offered.includes(actionId)) {
            return;
        }
        const next = [...offered, actionId];
        setStoredString(PLAYER_CONTROL_SLOT_SUGGESTION_STORAGE_KEY, JSON.stringify(next));
        console.info(`[PlayerControlSlots] suggested ${actionId} for the control bar`);
        set({ offered: next });
    },
    dismiss: () => set({ pending: null }),
}));
