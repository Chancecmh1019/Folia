import { useEffect, useState } from 'react';
import type { StageTrackPillMode } from '../NowPlayingToast';

// src/components/app/overlays/now-playing-toast/useNowPlayingCardVisibility.ts
// 歌曲卡片什麼時候在場：never 不在；always 常駐；auto 換歌后顯示 timeoutSec 秒再退。預告下一首、混音、
// 拖位置的時候按住不退。寬屏的卡片（NowPlayingToast）和緊湊檔裡膠囊左端的那一份（progress-bar v3）共用這一個判斷，
// 兩處的計時和例外永遠一樣。

type CardVisibilityInput = {
    mode: StageTrackPillMode;
    timeoutSec: number;
    /** 當前曲目的穩定身份：換歌重新計時。 */
    trackKey: string;
    /** 自動切歌預覽：掛起計時，翻回 false 後（即使 trackKey 沒變）重新計時。 */
    isNextUp: boolean;
    /** 正在混音（卡片描邊在畫）：卡片必須留著，描邊掛在它上面。 */
    isMixing: boolean;
    /** 正在拖卡片的位置：never 也要露出來讓人拖。 */
    isPositioning?: boolean;
};

export const useNowPlayingCardVisibility = ({
    mode,
    timeoutSec,
    trackKey,
    isNextUp,
    isMixing,
    isPositioning = false,
}: CardVisibilityInput): boolean => {
    const [visible, setVisible] = useState(mode !== 'never');
    const holdOpen = isPositioning || mode === 'always' || isNextUp || isMixing;
    const hideDelayMs = Math.max(3, Math.min(60, Math.round(timeoutSec))) * 1000;
    useEffect(() => {
        if (mode === 'never' && !isPositioning) {
            setVisible(false);
            return;
        }
        setVisible(true);
        if (holdOpen) return;
        // 上一輪的 cleanup 一定在本輪之前跑完，所以不需要額外記 timeout id
        const timer = window.setTimeout(() => setVisible(false), hideDelayMs);
        return () => window.clearTimeout(timer);
    }, [mode, hideDelayMs, trackKey, holdOpen, isPositioning]);
    return visible;
};
