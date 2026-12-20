import type { MachiSceneId } from './types';

// src/components/visualizer/machi/shownScene.ts
// 正在畫的是哪個場景：“自動”時按歌選，設定面板自己算不出來，自定義視角的滑塊要知道該調哪個場景的那一份。
// 執行時換上場景時報上來、拆掉時撤掉。幾個執行時同時在（播放頁一個、樣式視窗的大預覽一個）時以後出現的那個為準：
// 樣式視窗開著時就是面板旁邊那張預覽，關掉以後回到播放頁那個。

const shown = new Map<object, MachiSceneId>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(listener => listener());

export const reportMachiShownScene = (owner: object, id: MachiSceneId) => {
    if (shown.get(owner) === id) return;
    // 已經在的執行時換場景，留在原來的位置（Map 的順序不變）。
    shown.set(owner, id);
    notify();
};

export const withdrawMachiShownScene = (owner: object) => {
    if (shown.delete(owner)) notify();
};

export const subscribeMachiShownScene = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

export const getMachiShownScene = (): MachiSceneId | null => {
    let latest: MachiSceneId | null = null;
    shown.forEach(id => { latest = id; });
    return latest;
};
