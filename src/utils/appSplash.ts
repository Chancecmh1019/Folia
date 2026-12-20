// src/utils/appSplash.ts
// 控制 index.html 內聯的首屏載入遮罩：React 掛載後淡出，動畫結束再從 DOM 摘掉。

const SPLASH_ELEMENT_ID = 'app-splash';
// 與 index.html 中 #app-splash 的 transition 時長保持一致。
const FADE_OUT_MS = 320;

// 淡出並移除首屏載入遮罩；遮罩不存在（OBS 源已提前移除、或已經呼叫過）時是空操作。
export const hideAppSplash = (): void => {
    const splash = document.getElementById(SPLASH_ELEMENT_ID);
    if (!splash) {
        return;
    }
    splash.classList.add('is-hiding');
    window.setTimeout(() => splash.remove(), FADE_OUT_MS);
};
