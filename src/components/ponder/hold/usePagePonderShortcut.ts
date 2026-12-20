import { useState } from 'react';
import { usePonderStore } from '../../../stores/usePonderStore';
import { openCurrentPagePonder, readCurrentPagePonderTarget } from '../../../services/ponder/pagePonderTarget';
import type { PonderTargetId } from '../../../types/ponder';
import { effectiveKeyCode, isKeyCaptureTarget } from '../../../utils/keyboardTargets';
import { isMacPlatform, isPrimaryModifierPressed, isSecondaryModifierPressed } from '../../../utils/platform';
import type { PonderHoldProgressRefs } from './ponderHoldProgress';
import { usePonderHold } from './usePonderHold';

// src/components/ponder/hold/usePagePonderShortcut.ts
// 頁面級入口：長按 Ctrl+G（macOS 上是 Cmd+G，和命令面板的 Ctrl/Cmd+K 走同一套主修飾鍵）。
//
// 和元件級那條（懸停後長按 G）是同一份 usePonderHold。之前這裡是按下即開，於是同一個功能有兩種
// 觸發感受 —— 一邊要按住看擦除走滿，一邊一按就進。統一成長按之後，使用者學會的是一件事。
//
// @note Ctrl+G 是頁面級的，輸入框（含命令面板搜尋框）裡也照常生效，所以不做文本目標判斷。

/** 這一下 keydown 是不是頁面級長按的開頭：主修飾鍵 + G，沒有別的修飾鍵，當前頁有教程。 */
export const acceptsPagePonderShortcut = (event: KeyboardEvent): boolean => (
    // 軟體注入的按鍵 event.code 為空，按 key 認。
    effectiveKeyCode(event) === 'KeyG'
    && isPrimaryModifierPressed(event)
    && !isSecondaryModifierPressed(event)
    && !event.altKey
    && !event.shiftKey
    && !event.isComposing
    && !usePonderStore.getState().session
    // 設定裡的按鍵框正在錄鍵：這一下是錄給它的。
    && !isKeyCaptureTarget(event.target)
    // 按實際頁面解析出來沒有教程（例如某個 suite 的頁面聲明瞭 none）：不起長按。
    && readCurrentPagePonderTarget() !== null
);

/**
 * 鬆開 G 或鬆開修飾鍵都算放棄 —— 按住 G 再松修飾鍵之後擦除還在走會很怪。
 * ponytail: macOS 上 Chromium 按住 ⌘ 時其他鍵的 keyup 不會派發，所以 Mac 上「按住 ⌘ 只松 G」收不到，
 * 膠囊會繼續走滿；鬆開 ⌘ 自己的 keyup 是有的，一定當作放棄。要補這一口得輪詢 getModifierState 或改 keydown 節拍。
 */
export const releasesPagePonderShortcut = (event: KeyboardEvent): boolean => (
    effectiveKeyCode(event) === 'KeyG' || event.key === 'Control' || event.key === 'Meta'
);

/**
 * 按著的時候又按了別的鍵：macOS 上算放棄。那裡鬆開 G 的 keyup 收不到，「⌘G 鬆手接著 ⌘K」
 * 只能靠下一下 keydown 看出 G 已經不在了，否則命令視窗開了之後思索也跟著按滿。
 * 其他平臺松 G 有 keyup，行為保持原樣。
 */
export const abandonsPagePonderShortcut = (_event: KeyboardEvent): boolean => isMacPlatform;

export type PagePonderShortcutState = {
    /** 正在按住 Ctrl+G。提示膠囊靠它決定要不要出現。 */
    isHolding: boolean;
    /**
     * 鬆手會開啟哪個頁面教程。膠囊把它的名字寫出來，使用者按住的時候就知道講的是哪一頁。
     *
     * 在 keydown 當場解析一次：readVisiblePagePonderScope 要讀 DOM，放進 render 裡
     * 等於每次重渲染都強制一次重排，而它只在按下那一刻會變。
     */
    targetId: PonderTargetId | null;
};

export const usePagePonderShortcut = (refs: PonderHoldProgressRefs): PagePonderShortcutState => {
    const [targetId, setTargetId] = useState<PonderTargetId | null>(null);

    const isHolding = usePonderHold({
        enabled: true,
        accepts: acceptsPagePonderShortcut,
        releasedBy: releasesPagePonderShortcut,
        abandonedByKeyDown: abandonsPagePonderShortcut,
        onPress: () => {
            // 提示一齣現就把教程層那個 chunk 預熱，400ms 按滿時通常已經就緒。
            void import('../PonderStage');
            setTargetId(readCurrentPagePonderTarget());
        },
        onFull: openCurrentPagePonder,
        refs,
    });

    return { isHolding, targetId };
};

export default usePagePonderShortcut;
