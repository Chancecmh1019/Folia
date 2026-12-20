import type { LibraryBackdropSnapshot, LibrarySuiteBackdrop } from '../../../core/suite/suite.contract';
import { NEUTRAL_LIBRARY_BACKDROP } from '../../../core/suite/libraryBackdrop';
import { readReducedMotion, resolveReducedMotion, useMotionSettingsStore } from '../../../../stores/useMotionSettingsStore';

// src/library/suites/grid/transitions/gridBackdrop.ts
// 網格自行解析移形換影的背景板與啟用狀態；宿主不再讀取網格動效設定或攜帶網格時長。
// 「降低動態效果」的這一面。關掉之後轉場完全不出現（不藏 hero、不飛卡片、背景板按原來的
// 0.18s 淡入），而不是縮短成一次更快的飛行 —— 轉場是純裝飾，降級就該是原來的行為。
// 移形換影也只屬於網格：TUI 沒有卡片可飛，開著只會讓首頁那張卡的殘影蓋在列表上。
// （網格以外的 suite 不宣告 transitions，於是它渲染集合層時轉場關閉。）
// 時長只在降級時回到官方原版的 0.18s：移形換影關閉後不該還留著
// 一段為飛行準備的慢淡入。開著的時候維持作者調的 0.62s / 0.28s。
const GRID_BACKDROP: LibraryBackdropSnapshot = {
    enabled: true,
    enter: { duration: 0.62, ease: [0.22, 1, 0.36, 1] },
    exit: { duration: 0.28, ease: [0.4, 0, 0.2, 1] },
};
const REDUCED_GRID_BACKDROP: LibraryBackdropSnapshot = { ...NEUTRAL_LIBRARY_BACKDROP, enabled: false };

export const gridBackdrop: LibrarySuiteBackdrop = {
    getSnapshot: () => readReducedMotion('collectionMorph') ? REDUCED_GRID_BACKDROP : GRID_BACKDROP,
    // 只有網格這面的最終降級狀態變化才通知；別的動效設定不會讓宿主重渲染。
    subscribe: listener => useMotionSettingsStore.subscribe((state, previous) => {
        if (resolveReducedMotion(state, 'collectionMorph') !== resolveReducedMotion(previous, 'collectionMorph')) listener();
    }),
};
