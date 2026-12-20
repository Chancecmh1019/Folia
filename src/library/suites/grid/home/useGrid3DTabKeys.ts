import { useEffect, useRef } from 'react';
import { hasBlockingWindow, isTextEntryTarget } from '../../../../utils/keyboardTargets';

// src/library/suites/grid/home/useGrid3DTabKeys.ts
// 網格首頁的 Tab / Shift+Tab：在頂部膠囊的內容頁籤（含擴充套件入口）之間迴圈（與 TUI 首頁的 Tab 同一個鍵）。只走可用的頁籤，
// Stage 與 Lattice 屬於「去哪兒」，不入列。輸入框裡的 Tab 不搶，上層視窗開啟時讓路；長按不連發。

type Grid3DTabKeys = {
    isActive: boolean;
    /** Tab / Shift+Tab：下一個 / 上一個頁籤。 */
    onCycleTab: (delta: 1 | -1) => void;
};

export const useGrid3DTabKeys = (handlers: Grid3DTabKeys) => {
    const latest = useRef(handlers);
    latest.current = handlers;

    useEffect(() => {
        if (!handlers.isActive) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
            if (isTextEntryTarget(event.target) || hasBlockingWindow()) return;
            event.preventDefault();
            if (event.repeat) return;
            latest.current.onCycleTab(event.shiftKey ? -1 : 1);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handlers.isActive]);
};
