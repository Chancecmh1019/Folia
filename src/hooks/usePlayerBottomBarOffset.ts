import { useEffect } from 'react';
import { playerBottomBarLiveOffset } from '../stores/motionSignals';
import { usePlayerBottomBarLayoutStore } from '../stores/usePlayerBottomBarLayoutStore';
import { clampPlayerBottomBarOffset } from '../utils/playerBottomBarLayout';

// src/hooks/usePlayerBottomBarOffset.ts
// 把持久化的底部基線偏移量推進全域性共享 MotionValue，讓各頁面的底部元件使用同一抬升量。

/** 定位期間不覆蓋拖動訊號；視口變化時重夾一次，避免視窗變矮後越過半屏。 */
export const usePlayerBottomBarOffset = (savedOffsetPx: number): void => {
    const isPositioning = usePlayerBottomBarLayoutStore(state => state.isPositioning);

    useEffect(() => {
        if (isPositioning) {
            return;
        }

        const apply = () => {
            playerBottomBarLiveOffset.set(clampPlayerBottomBarOffset(savedOffsetPx, window.innerHeight));
        };

        apply();
        window.addEventListener('resize', apply);
        return () => window.removeEventListener('resize', apply);
    }, [isPositioning, savedOffsetPx]);
};
