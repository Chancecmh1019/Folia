import { useLayoutEffect, useState, type RefObject } from 'react';
import { quickSlotsForWidth } from './bravaisSeamQuickCells';

// src/library/suites/bravais/useBravaisSeamQuickSlots.ts
// 量動作格那一排放得下幾格（方案 C）：容器寬 ÷（格寬 + 間距）。格寬取排裡第一格的實際寬度（縫裡 36px、海報上 46px、
// 首頁工具格 40px，各處樣式自己定），間距取容器的 column-gap。容器的樣式要讓它的寬度不隨格子數變（contain: inline-size），
// 量出來的就是它能佔的寬度，不會因為少畫一格又變窄。首幀前同步量一次（useLayoutEffect），之後視窗或字號變了由
// ResizeObserver 重量；格數沒變不 setState。

export const useBravaisSeamQuickSlots = (ref: RefObject<HTMLElement | null>, fallbackCell = 36): number | null => {
    const [slots, setSlots] = useState<number | null>(null);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return undefined;
        const measure = () => {
            const cell = (element.firstElementChild as HTMLElement | null)?.offsetWidth || fallbackCell;
            const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
            const next = quickSlotsForWidth(element.clientWidth, cell, gap);
            setSlots(current => (current === next ? current : next));
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [fallbackCell, ref]);
    return slots;
};
