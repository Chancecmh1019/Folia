import { useEffect, useRef } from 'react';
import { usePlayerBottomBarLayoutStore } from '../stores/usePlayerBottomBarLayoutStore';
import { closeSettings } from '../stores/useSettingsModalStore';

// src/hooks/usePlayerBottomBarPositioningEntry.ts
// App alone owns navigation while settings and commands only emit a positioning request.

export const usePlayerBottomBarPositioningEntry = (navigateToPlayer: () => void): void => {
    const seq = usePlayerBottomBarLayoutStore(state => state.positioningRequest.seq);
    // 只認沒處理過的請求號。effect 也依賴 navigateToPlayer，而它的身份穩定與否取決於
    // useAppNavigation 裡三層深的 memo 鏈；少了這個守衛，那條鏈一旦斷掉就會憑空
    // 把使用者拽回播放頁並重新進入定位模式。
    const handledSeqRef = useRef(0);

    useEffect(() => {
        if (seq === handledSeqRef.current) {
            return;
        }
        handledSeqRef.current = seq;
        closeSettings();
        navigateToPlayer();
        usePlayerBottomBarLayoutStore.getState().startPositioning();
    }, [navigateToPlayer, seq]);
};
