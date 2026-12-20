import { useEffect, useRef } from 'react';
import { useBottomDockStore } from '../../../stores/useBottomDockStore';

// src/components/app/playing-song-locator/useRegisterWallLocate.ts
// 牆（Lattice、bravais 資料庫牆）把“定位正在播放的歌”登記給底部那一排。緊湊檔（視窗窄於 960，progress-bar v3）
// 裡牆工具按鈕上方那顆定位按鈕不畫，改由進度條膠囊左端的封面按；寬屏照舊是那顆按鈕，登記了也不用。

type WallLocateRegistration = {
    run: () => void;
    isHere: boolean;
    isSeeking: boolean;
    title: string;
};

/**
 * owner 區分是哪面牆；active 為 false 或 locate 為 null 時撤回。
 * run 每次渲染可能換身份，存進 ref 裡：store 只在亮不亮、轉不轉圈、標題變了時才更新。
 */
export const useRegisterWallLocate = (owner: string, locate: WallLocateRegistration | null, active: boolean): void => {
    const runRef = useRef<() => void>(() => undefined);
    runRef.current = locate?.run ?? (() => undefined);
    const isOn = active && locate !== null;
    const isHere = locate?.isHere ?? false;
    const isSeeking = locate?.isSeeking ?? false;
    const title = locate?.title ?? '';
    // 狀態變了就地更新，不先撤再登：撤了再登會排到最後，蓋過本來在上面的那面牆。
    useEffect(() => {
        const store = useBottomDockStore.getState();
        if (!isOn) {
            store.setWallLocate(owner, null);
            return;
        }
        store.setWallLocate(owner, { run: () => runRef.current(), isHere, isSeeking, title });
    }, [owner, isOn, isHere, isSeeking, title]);
    useEffect(() => () => useBottomDockStore.getState().setWallLocate(owner, null), [owner]);
};
