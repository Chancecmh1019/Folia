import { useCallback, useEffect } from 'react';
import { useSpring, useTransform } from 'framer-motion';
import { playerBottomBarLiveOffset } from '../../../stores/motionSignals';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { resolvePlayerSubtitleBottomFromPresence } from '../../../utils/playerBottomBarLayout';
import { BRAVAIS_SEAM_BASE_BOTTOM_PX, BRAVAIS_SEAM_SAFE_AREA_EXTRA_PX } from './bravaisConstants';

// src/library/suites/bravais/useBravaisPlayerSafeArea.ts
// 縫內容底部為底部播放膠囊讓出的安全區（設計稿 §5「播放條安全區」）：與播放頁字幕同一套幾何（底距 + 80 + 8，
// 預設 120px）。底距讀共享的 MotionValue（使用者拖高播放條時跟手），膠囊在不在（有沒有當前歌曲）走 presence 的連續
// 過渡；只要膠囊在場就始終讓出，不按縫與膠囊是否水平重疊來切換。返回的是 MotionValue，綁在縫內容的 padding 上，
// 不經過 React；聚焦卡 / 鍵盤焦點讓相機露出矩形時同步讀一次當前值。

/** 膠囊出現 / 消失的過渡，與播放頁字幕讓位的引數相同。 */
const PRESENCE_SPRING = { stiffness: 280, damping: 28 } as const;

export const useBravaisPlayerSafeArea = () => {
    const hasPlayer = usePlaybackStore(state => state.currentSong !== null);
    const presence = useSpring(hasPlayer ? 1 : 0, PRESENCE_SPRING);
    useEffect(() => {
        presence.set(hasPlayer ? 1 : 0);
    }, [hasPlayer, presence]);

    const bottomPx = useTransform(
        [presence, playerBottomBarLiveOffset],
        ([value, offset]: number[]) => {
            const safe = resolvePlayerSubtitleBottomFromPresence(offset, 1) + BRAVAIS_SEAM_SAFE_AREA_EXTRA_PX;
            return BRAVAIS_SEAM_BASE_BOTTOM_PX + value * (safe - BRAVAIS_SEAM_BASE_BOTTOM_PX);
        },
    );
    const getBottomInset = useCallback(() => bottomPx.get(), [bottomPx]);
    return { bottomPx, getBottomInset };
};
