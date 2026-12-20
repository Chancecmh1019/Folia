import { useEffect, useRef } from 'react';
import { hasBlockingWindow, isTextEntryTarget } from '../../../utils/keyboardTargets';
import { resolveBravaisKey } from './bravaisKeyboardModel';
import { resolveBravaisHomeKey } from './bravaisHomeKeys';
import type { BravaisWallKeyAction } from './useBravaisInteractions';

// src/library/suites/bravais/useBravaisKeyboard.ts
// 牆的按鍵監聽（設計稿 §7.6）：只在 stage 此刻可互動（isInteractive 且當前層歸 bravais）時裝在 window 上。
// 焦點在輸入框裡、或存在接管鍵盤的視窗（data-folia-keyboard-window：命令面板、對話方塊）時讓出；別人已經處理過的
// 按鍵（defaultPrevented）不再處理。按鍵 → 動作的規則在 bravaisKeyboardModel，處理器返回 true 才 preventDefault。
// B9：通用規則不認的鍵再交給首頁的規則（bravaisHomeKeys：F6、批次模式的 Insert / Ctrl+A / Ctrl+Enter / Delete）。
// Tab 例外：焦點在輸入框裡也交給處理器（縫裡的過濾位 / 搜尋框裡按 Tab 回牆；牆外的輸入框由處理器放行），輸入法組詞中不接。

export const useBravaisKeyboard = (
    active: boolean,
    onAction: (action: BravaisWallKeyAction, target: EventTarget | null) => boolean,
) => {
    const latest = useRef(onAction);
    latest.current = onAction;

    useEffect(() => {
        if (!active) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing || hasBlockingWindow()) return;
            const action = resolveBravaisKey(event) ?? resolveBravaisHomeKey(event);
            if (!action) return;
            if (isTextEntryTarget(event.target) && action.type !== 'tab') return;
            if (latest.current(action, event.target)) event.preventDefault();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [active]);
};
