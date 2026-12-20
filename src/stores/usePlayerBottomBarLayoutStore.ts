import { create } from 'zustand';
import { playerBottomBarLiveOffset } from './motionSignals';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX, clampPlayerBottomBarOffset } from '../utils/playerBottomBarLayout';

// src/stores/usePlayerBottomBarLayoutStore.ts
// Player 頁底部基線的離散定位狀態；pointer-move 頻率的值留在 motionSignals。

type PlayerBottomBarLayoutState = {
    /** 定位模式：膠囊維持展開、不響應普通控制、可垂直拖動。 */
    isPositioning: boolean;
    /** 進入定位模式前的偏移量，用於取消時回滾。 */
    positioningStartOffset: number;
    /** 跨設定頁和命令入口傳送定位請求；物件身份保證重複請求也會觸發。 */
    positioningRequest: { seq: number };
    requestPositioning: () => void;
    startPositioning: () => void;
    /** 提交當前共享 motion signal 的值，並返回應持久化的偏移量。 */
    commitPositioning: () => number;
    cancelPositioning: () => void;
};

export const usePlayerBottomBarLayoutStore = create<PlayerBottomBarLayoutState>((set, get) => ({
    isPositioning: false,
    positioningStartOffset: PLAYER_BOTTOM_BAR_BASE_OFFSET_PX,
    positioningRequest: { seq: 0 },
    requestPositioning: () => set(state => ({
        positioningRequest: { seq: state.positioningRequest.seq + 1 },
    })),
    startPositioning: () => {
        if (get().isPositioning) {
            return;
        }
        set({
            isPositioning: true,
            positioningStartOffset: playerBottomBarLiveOffset.get(),
        });
    },
    commitPositioning: () => {
        const committed = clampPlayerBottomBarOffset(
            playerBottomBarLiveOffset.get(),
            typeof window === 'undefined' ? 0 : window.innerHeight,
        );
        playerBottomBarLiveOffset.set(committed);
        set({ isPositioning: false, positioningStartOffset: committed });
        return committed;
    },
    cancelPositioning: () => {
        playerBottomBarLiveOffset.set(get().positioningStartOffset);
        set({ isPositioning: false });
    },
}));
