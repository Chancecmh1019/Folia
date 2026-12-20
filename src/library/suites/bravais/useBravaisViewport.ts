import { useEffect, useState, type RefObject } from 'react';
import type { WallView } from '../../../components/wall/wallView';
import { getBravaisScale } from './bravaisConstants';

// src/library/suites/bravais/useBravaisViewport.ts
// stage 的視口尺寸與相機縮放：ResizeObserver 量出來，只有尺寸真的變了才寫 state（離散；縮放檔位按寬度斷點）。
// 還沒量到之前是 null：牆不畫，免得用預設尺寸擺一遍再挪。

export const useBravaisViewport = (rootRef: RefObject<HTMLElement | null>): WallView | null => {
    const [view, setView] = useState<WallView | null>(null);

    useEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        const update = (width: number, height: number) => {
            if (width <= 0 || height <= 0) return;
            setView(current => (
                current && current.width === width && current.height === height
                    ? current
                    : { width, height, scale: getBravaisScale(width) }
            ));
        };
        update(root.clientWidth, root.clientHeight);
        const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width, entry.contentRect.height));
        observer.observe(root);
        return () => observer.disconnect();
    }, [rootRef]);

    return view;
};
