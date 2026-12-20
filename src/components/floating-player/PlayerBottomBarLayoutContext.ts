import { createContext, useContext } from 'react';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX } from '../../utils/playerBottomBarLayout';

// src/components/floating-player/PlayerBottomBarLayoutContext.ts
// 標記「當前這棵子樹是否處於播放頁的底欄環境」。

/**
 * 預設 false，因為共享的字幕層不只長在播放頁上：VisPlayground、Theme Park 預覽和
 * OBS 瀏覽器源都會渲染同一個元件，它們沒有底欄，也就不該被底欄的偏移量和隱藏狀態牽動。
 * 只有 App 裡播放頁那棵樹顯式 Provider 成 true。
 */
export const PlayerBottomBarLayoutContext = createContext(false);

export const useIsPlayerBottomBarHost = (): boolean => useContext(PlayerBottomBarLayoutContext);

/**
 * 不在底欄環境裡時，字幕層當作底欄停在哪個偏移量上，預設就是基線 32，字幕因此停在離底 112（32 加 80 的間距）。
 * 把整頁縮小、放大裁切後畫進框的預覽（歌詞樣式視窗和 Theme Park）會改它，
 * 讓字幕在框裡停在該停的高度，見 VisPlaygroundSampleStage。
 */
export const PreviewBottomBarOffsetContext = createContext(PLAYER_BOTTOM_BAR_BASE_OFFSET_PX);

export const usePreviewBottomBarOffset = (): number => useContext(PreviewBottomBarOffsetContext);
