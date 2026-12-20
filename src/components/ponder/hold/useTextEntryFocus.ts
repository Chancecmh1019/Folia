import { useSyncExternalStore } from 'react';
import { isTextEntryTarget } from '../../../utils/keyboardTargets';

// src/components/ponder/hold/useTextEntryFocus.ts
// 焦點此刻是不是在接收文字的東西上。問的是長按 G 讓路時用的同一個 isTextEntryTarget，
// 只是問 document.activeElement：是的話 G 是它的字，按住什麼都不會開啟，提示膠囊也就不出現。

const subscribe = (onChange: () => void) => {
    // 焦點沒有換、拿著焦點的那個控制元件自己變了也要重問（設定裡的按鍵框開始錄鍵、下拉展開，
    // 都只是改它自己的屬性，不發焦點事件）：盯著它的屬性。
    const watcher = new MutationObserver(onChange);
    const watchFocused = () => {
        watcher.disconnect();
        if (document.activeElement) {
            watcher.observe(document.activeElement, { attributes: true });
        }
    };
    const handleFocusMove = () => {
        watchFocused();
        onChange();
    };

    watchFocused();
    window.addEventListener('focusin', handleFocusMove);
    window.addEventListener('focusout', handleFocusMove);
    return () => {
        watcher.disconnect();
        window.removeEventListener('focusin', handleFocusMove);
        window.removeEventListener('focusout', handleFocusMove);
    };
};

const read = () => isTextEntryTarget(document.activeElement);

/**
 * 跟著 focusin / focusout 和焦點控制元件自己的屬性更新；每次渲染也重讀一遍 —— 輸入框帶著焦點被解除安裝時
 * （關掉一個視窗）瀏覽器不發 focusout，下一次渲染讀到的仍然是對的。
 */
export const useTextEntryFocus = (): boolean => useSyncExternalStore(subscribe, read);
