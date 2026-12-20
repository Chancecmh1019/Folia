import { create } from 'zustand';
import type { OnlineProviderId } from '../../types/onlineMusic';

// src/components/login/loginWindowStore.ts
// 登入視窗開沒開、開啟時選中哪個平臺、是從哪裡開啟的。任何介面要開啟登入視窗都調 openLoginWindow：
// 這是唯一的入口；關它也只有 closeLoginWindow 這一個關法。
// 視窗本身（LoginHost）掛在 App 最外層，哪個介面開啟它都是同一個視窗。

/** 按下去開啟視窗的那個東西：中心在哪，多大（畫素），視窗開在哪個平臺上（沒有選就是 null）。 */
export type LoginOrigin = { x: number; y: number; size: number; providerId: OnlineProviderId | null };

type LoginWindowState = {
    isOpen: boolean;
    // 開啟時選中的平臺；null 是不替用的人選。
    providerId: OnlineProviderId | null;
    // 每開啟一次加一：同一個平臺連著開啟兩次也是兩次。
    requestId: number;
    // 按下去開啟視窗的那個東西在哪：視窗從那一邊出來，平臺的記號從那裡走進標題。不知道就是 null。
    origin: LoginOrigin | null;
    // 一次登入確認了，登入成功的動畫還沒放完：這個平臺的頭像要飛向切換器，切換器畫的是它的時候先不畫自己的那一個。
    landing: OnlineProviderId | null;
    // 開啟時要直接到哪裡：setup 是這個平臺的配置清單（已登入才有；沒登入就照常登入，登入之後的檢查會給清單）。
    intent: LoginWindowIntent | null;
};

export type LoginWindowIntent = 'setup';

export const useLoginWindowStore = create<LoginWindowState>(() => ({ isOpen: false, providerId: null, requestId: 0, origin: null, landing: null, intent: null }));

/**
 * 開啟登入視窗。`pressed` 是按下去的那個東西（按鈕、頭像），給了視窗就從它那一邊出來。`intent` 是開啟時要直接
 * 到的地方（例如這個平臺的配置清單）。
 */
export const openLoginWindow = (providerId: OnlineProviderId | null = null, pressed?: Element | null, intent: LoginWindowIntent | null = null): void => {
    const box = pressed?.getBoundingClientRect();
    const origin = box && box.width > 0 ? { x: box.left + box.width / 2, y: box.top + box.height / 2, size: Math.min(box.width, box.height), providerId } : null;
    useLoginWindowStore.setState(state => ({ isOpen: true, providerId, origin, intent, requestId: state.requestId + 1 }));
};

export const closeLoginWindow = (): void => {
    useLoginWindowStore.setState({ isOpen: false });
};

// 掛著的 host 有幾個。
let hosts = 0;

/**
 * host 掛上時調；回的那個函式在它卸下時調。最後一個 host 真的卸下了，視窗的開關才關：開關不比視窗活得久，
 * 下一次主頁出來時它不會自己開著。開發時 React.StrictMode 會把新掛上的 effect 收一次、當場再裝一次：
 * 那不是卸下，所以收的時候先不關，等一個微任務，那時又有 host 掛著就什麼都不做（視窗可能是在 host 掛上
 * 之前開啟的，不能被這一下關掉）。
 */
export const loginHostMounted = (): (() => void) => {
    hosts += 1;
    return () => {
        hosts -= 1;
        queueMicrotask(() => {
            if (hosts === 0) closeLoginWindow();
        });
    };
};

export const setLoginLanding = (landing: OnlineProviderId | null): void => {
    if (useLoginWindowStore.getState().landing !== landing) useLoginWindowStore.setState({ landing });
};
