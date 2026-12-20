import { useEffect } from 'react';
import { useSpring, useTransform, type MotionValue } from 'framer-motion';
import { playerBottomBarLiveOffset } from '../stores/motionSignals';
import { usePlayerChromeSettingsStore } from '../stores/usePlayerChromeSettingsStore';
import { useIsPlayerBottomBarHost, usePreviewBottomBarOffset } from '../components/floating-player/PlayerBottomBarLayoutContext';
import { useMediaQuery } from './useMediaQuery';
import {
    COMPACT_CAPSULE_BASE_BOTTOM_PX,
    COMPACT_SUBTITLE_CLEARANCE_PX,
    PLAYER_BOTTOM_BAR_BASE_OFFSET_PX,
    resolvePlayerBottomComponentBottomPx,
    resolvePlayerSubtitleBottomFromPresence,
} from '../utils/playerBottomBarLayout';
import { useBottomDockStore } from '../stores/useBottomDockStore';

// src/hooks/usePlayerBottomBarBottomPx.ts
// 所有貼在底部基線上的元件從這裡取自己的 bottom：把全域性抬升量疊加到各自原有的底距上。

/**
 * 返回可直接繫結到 motion 元素 bottom 樣式的值。
 * 傳入元件原來的底距後，預設設定保持原佈局，使用者調整隻增加同一段抬升量。
 */
export const usePlayerBottomBarBottomPx = (
    componentBaseBottomPx = PLAYER_BOTTOM_BAR_BASE_OFFSET_PX,
): MotionValue<number> => (
    useTransform(
        playerBottomBarLiveOffset,
        value => resolvePlayerBottomComponentBottomPx(value, componentBaseBottomPx),
    )
);

/** 原來的 `bottom-28 sm:bottom-6`，即 sm 斷點上下各自的底距。 */
const SIDE_PANEL_BASE_BOTTOM_PX = { wide: 24, narrow: 112 } as const;

/**
 * 左右兩側切入面板共用的底距。
 *
 * GridView / GridMap / ArtistGrid / SidePanelList 原本各寫一遍 `bottom-28 sm:bottom-6`，
 * 斷點值散在四個檔案裡就會各自漂移，所以收在這裡。
 */
export const useSidePanelBottomPx = (): MotionValue<number> => {
    const isWideLayout = useMediaQuery('(min-width: 640px)');
    return usePlayerBottomBarBottomPx(
        isWideLayout ? SIDE_PANEL_BASE_BOTTOM_PX.wide : SIDE_PANEL_BASE_BOTTOM_PX.narrow,
    );
};

/** 控制條出現/消失時字幕讓位的過渡，沿用它原本掛在 animate.bottom 上的那組引數。 */
const SUBTITLE_PRESENCE_SPRING = { stiffness: 280, damping: 28 } as const;

/**
 * 字幕層的 `bottom`：在基線之上再留出膠囊淨空。
 *
 * 只有播放頁那棵樹接入底欄佈局。VisPlayground 和 Theme Park 預覽渲染的是同一個字幕元件，
 * 但它們沒有底欄，讀全域性偏移量只會讓預覽莫名其妙地抬高；它們走
 * PlayerBottomBarLayoutContext 的預設值，維持基線 + 淨空的固定位置
 * （縮放舞臺上由 PreviewBottomBarOffsetContext 換算成框裡該有的距離）。
 *
 * 在播放頁內，兩種位置變化的手感刻意不同：
 * - 控制條出現/消失是離散切換，走 spring，保留原來 animate.bottom 的過渡；
 * - 跟隨基線抬高要跟手，直接讀共享訊號，不經過 spring，否則會落後於其他元件。
 */
export const usePlayerSubtitleBottomPx = (isPlayerChromeHidden: boolean): MotionValue<number> => {
    const isBottomBarHost = useIsPlayerBottomBarHost();
    const previewOffset = usePreviewBottomBarOffset();
    const isControlBarHidden = usePlayerChromeSettingsStore(state => state.hidePlayerProgressBar);
    // 緊湊檔（視窗窄於 960，progress-bar v3）的膠囊更低（底距 16、高 56），字幕跟著低一截。只看播放頁那棵樹。
    const isCompact = useBottomDockStore(state => state.layout === 'compact') && isBottomBarHost;
    // 底欄被整條關掉只對播放頁成立；預覽裡那個全域性開關和它無關。
    const isControlBarAbsent = isPlayerChromeHidden || (isBottomBarHost && isControlBarHidden);
    const controlBarPresence = useSpring(isControlBarAbsent ? 0 : 1, SUBTITLE_PRESENCE_SPRING);

    useEffect(() => {
        // useSpring 的 set 是「動畫到」，不是跳變，所以這裡就是那段過渡本身。
        controlBarPresence.set(isControlBarAbsent ? 0 : 1);
    }, [controlBarPresence, isControlBarAbsent]);

    return useTransform(
        [controlBarPresence, playerBottomBarLiveOffset],
        ([presence, offset]: number[]) => resolvePlayerSubtitleBottomFromPresence(
            isBottomBarHost ? offset : previewOffset,
            presence,
            isCompact ? COMPACT_SUBTITLE_GEOMETRY : undefined,
        ),
    );
};

const COMPACT_SUBTITLE_GEOMETRY = {
    baseBottomPx: COMPACT_CAPSULE_BASE_BOTTOM_PX,
    clearancePx: COMPACT_SUBTITLE_CLEARANCE_PX,
} as const;

/**
 * 緊湊檔裡膠囊展開（或出了快捷行）時會蓋住字幕那一帶，字幕淡出讓位，收起再淡回來。
 * 只改透明度：字幕層不能用 transform 挪（下面壓著 blur 輝光，多一個合成層會變色），也不該逐幀改 bottom。
 */
export const usePlayerSubtitleYieldsToDock = (): boolean => {
    const isBottomBarHost = useIsPlayerBottomBarHost();
    const yields = useBottomDockStore(state => state.layout === 'compact' && (state.capsule === 'expanded' || state.capsule === 'quick'));
    return isBottomBarHost && yields;
};
