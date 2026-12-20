import { useLayoutEffect } from 'react';
import { useBottomDockStore } from '../stores/useBottomDockStore';
import { resolveBottomLayout } from '../utils/playerBottomBarLayout';

// src/hooks/useBottomLayoutTracking.ts
// 主視窗按視窗寬度在緊湊檔和桌面檔之間切換（progress-bar v3）。只聽 resize、只在跨檔時寫一次 store，
// 不量任何元素。掛在主視窗的覆蓋層上，OBS 之類的獨立頁面不掛，它們的底部元件一直是桌面檔。

export const useBottomLayoutTracking = (): void => {
    // layout effect：第一次判斷在首幀繪製之前做完，窄視窗開啟時不會先閃一下桌面佈局。
    useLayoutEffect(() => {
        const store = useBottomDockStore.getState();
        let current = resolveBottomLayout(window.innerWidth, null);
        store.setLayout(current);
        store.setTracking(true);
        const onResize = () => {
            const next = resolveBottomLayout(window.innerWidth, current);
            if (next === current) return;
            current = next;
            useBottomDockStore.getState().setLayout(next);
        };
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            useBottomDockStore.getState().setTracking(false);
        };
    }, []);
};
