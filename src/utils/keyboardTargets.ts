import { isPrimaryModifierPressed, isSecondaryModifierPressed } from './platform';

// src/utils/keyboardTargets.ts
// 全域性快捷鍵的兩個通用守衛：正在打字嗎、有沒有視窗接管了鍵盤。
//
// 兩者此前各有三份副本（usePlaybackInteractionBridge 內聯一份 + 區域性閉包一份、
// usePlayerPanelTabShortcut 一份、useCommandPalette 匯出一份），彼此還不完全一致 ——
// bridge 那份內聯判斷漏了 <select>。集中到 utils 還有一個層次上的理由：
// isTextEntryTarget 原先匯出自 useCommandPalette，而那個模組會拉進整個 commandRegistry，
// hooks 層去 import 它等於反向依賴元件層。

/**
 * 事件目標是不是設定里正在錄鍵的按鍵框（settings/kit/KeyCapture）。錄鍵時每一個鍵都是它的，
 * 帶修飾鍵的快捷鍵也要讓路。
 *
 * 按鍵框自己的監聽掛在 window 的捕獲階段，但比應用啟動時就掛上的那些晚，攔不住它們；
 * 所以它在按鈕上掛 data-folia-key-capture，先執行的監聽來問這裡。
 */
export const isKeyCaptureTarget = (target: EventTarget | null) => (
    target instanceof Element && target.matches('[data-folia-key-capture="true"]')
);

/**
 * 事件目標是不是正在接收文本輸入。是的話，所有裸字母快捷鍵都必須讓路。
 *
 * 三種不是文本框的也算：展開著的下拉（components/shared/CustomSelect，焦點在它的按鈕上，
 * 鍵入的字母是在找選項）、正在錄鍵的按鍵框、開啟著的選單裡的條目（settings/kit/Menu，
 * role="menu"：空格和回車是選這一條，方向鍵是換一條）。下拉和選單在冒泡階段攔鍵，攔不住
 * window 上捕獲階段的監聽（思索的按住 G），選單也不攔空格和回車，所以寫在這裡。
 */
export const isTextEntryTarget = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) {
        return false;
    }

    const tagName = target.tagName.toLowerCase();
    return tagName === 'input'
        || tagName === 'textarea'
        || tagName === 'select'
        || target.isContentEditable
        || target.matches('[role="combobox"][aria-expanded="true"]')
        || target.closest('[role="menu"]') !== null
        || isKeyCaptureTarget(target);
};

const SLIDER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

/**
 * 這一下按鍵是不是落在應用自己畫的滑桿（role="slider"，比如面板的音量）上、並且是滑桿自己要用的鍵。
 * 是的話，方向鍵的全域性快捷鍵（播放頁的快退快進、上一首下一首）要讓路，否則一下按鍵做兩件事。
 *
 * 滑桿不算文本輸入：焦點在它上面時空格和字母快捷鍵照常可用，所以不併進 isTextEntryTarget。
 */
export const isSliderKey = (event: Pick<KeyboardEvent, 'target' | 'key'>) => (
    event.target instanceof Element
    && event.target.matches('[role="slider"]')
    && SLIDER_KEYS.has(event.key)
);

/**
 * 當前有沒有模態視窗宣告自己接管了鍵盤。
 *
 * 用 DOM 屬性而不是共享 state，是這個儲存庫既有的約定：每個模態自己掛
 * data-folia-keyboard-window="true"，全域性熱鍵查一次屬性即可讓路，不需要誰去訂閱誰。
 */
export const hasBlockingWindow = () => Boolean(
    document.querySelector('[data-folia-keyboard-window="true"]')
);

/**
 * 把一次按鍵歸一化成一個 "邏輯鍵碼"（等價於 DOM 的 keyboard event code token）。
 *
 * 正常情況下直接返回 event.code —— 它與鍵盤佈局無關，是全域性快捷鍵判定的權威來源。
 * 但軟體注入的按鍵（比如只帶 wVk、不帶掃描碼的 SendInput）在 Chromium 裡會拿到空的
 * event.code，只剩 event.key 有值。這時用 event.key 反推出等價的 code token，
 * 讓所有統一走 event.code 的快捷鍵照樣命中。加了這段兜底，物理鍵盤的行為零變化。
 */
export const effectiveKeyCode = (event: KeyboardEvent): string => {
    if (event.code) {
        return event.code;
    }

    const key = event.key;
    if (key.length === 1) {
        if (/[a-zA-Z]/.test(key)) {
            return `Key${key.toUpperCase()}`;
        }
        switch (key) {
            case ' ':
                return 'Space';
            case '[':
                return 'BracketLeft';
            case ']':
                return 'BracketRight';
            default:
                return '';
        }
    }
    // 命名鍵（Escape / ArrowLeft / Tab / Enter 等）的 key 與 code token 同名，直接用。
    return key;
};

/**
 * 這一下是不是開啟命令面板的 Ctrl+K（macOS 上是 Cmd+K）。
 *
 * 命令面板自己的監聽器與「接管了鍵盤、但要給命令面板放行」的介面（模組的首頁頁面）共用這一個判定，
 * 兩邊不會對同一次按鍵得出不同結論。軟體注入的按鍵可能沒有 event.code，所以同時認 event.key。
 * 放在 utils 而不是 useCommandPalette：後者會拉進整個 commandRegistry（見檔案頭）。
 */
export const isCommandPaletteShortcut = (event: KeyboardEvent): boolean => (
    (effectiveKeyCode(event) === 'KeyK' || event.key.toLowerCase() === 'k')
    && isPrimaryModifierPressed(event)
    && !isSecondaryModifierPressed(event)
    && !event.altKey
    && !event.shiftKey
);

/**
 * 當前有沒有開啟的對話方塊（components/shared/Sheet.tsx）。
 *
 * 比 hasBlockingWindow 窄。對話方塊畫在所有視窗和命令面板之上，所以它開著時，連命令面板的
 * 開啟鍵和空格的播放/暫停也要讓路；別的視窗（歌詞時間線、網格上的篩選框）開著時，這兩樣照常可用。
 */
export const hasOpenSheet = () => Boolean(
    document.querySelector('[data-folia-sheet="true"]')
);
