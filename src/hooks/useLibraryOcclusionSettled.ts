import { useEffect, useState } from 'react';

// src/hooks/useLibraryOcclusionSettled.ts
// 資料庫 stage 遮擋播放頁的穩定標記（B6b），時序照 Lattice 的 hasLatticeExited：
// - 進入：首頁顯示著且 stage 報遮擋（isOccludingHome）持續 LIBRARY_OCCLUSION_SETTLE_MS 之後才置 true，保證首頁的
//   0.25s 淡入已經結束、實色已經蓋上，再解除安裝 visualizer（淡入過程中仍能看到它）；
// - 離開：isOccludingHome 一變 false，同一次渲染就返回 false（不等 effect），visualizer 立即重新掛載。
// 每次條件翻轉最多一次 setState，沒有高頻更新。

/** App 首頁掛載點的淡入時長（App.tsx 首頁 motion.div 的 0.25s）再留一幀餘量。 */
export const LIBRARY_OCCLUSION_SETTLE_MS = 250 + 50;

/** isOccludingHome = shouldRevealHomeSurface && libraryOccludesPlayer（設定彈窗蓋著首頁時仍為真）。返回值可直接用作 hasLibraryOcclusionSettled。 */
export const useLibraryOcclusionSettled = (isOccludingHome: boolean) => {
    const [settled, setSettled] = useState(false);

    useEffect(() => {
        if (!isOccludingHome) {
            setSettled(false);
            return undefined;
        }
        const timer = setTimeout(() => setSettled(true), LIBRARY_OCCLUSION_SETTLE_MS);
        return () => clearTimeout(timer);
    }, [isOccludingHome]);

    return isOccludingHome && settled;
};
