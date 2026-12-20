import type { WallDirection } from '../../../components/wall/wallNavigation';

// src/library/suites/bravais/bravaisSeamFocus.ts
// 縫裡的鍵盤焦點（設計稿 §7.6「Tab：牆 ↔ 縫」）：Tab / Shift+Tab 只在牆與縫兩站之間切換，縫內控制元件之間用方向鍵走。
// 這裡是 DOM 側的小工具：列出縫裡此刻真能拿焦點的控制元件（可見、沒有 inert、沒有停用），挑進縫時的落點，算方向鍵的下一站。
// 文本輸入（過濾位、搜尋框、表單）與 <select> 不進方向鍵的序列：方向鍵在它們裡面歸它們自己（游標、選項；過濾位的 ↓ 交給牆），
// 它們有自己的入口（牆上打字、`/`、表單開啟即聚焦），進縫時如果上次就停在它們上面，Tab 會回到那裡。

/** 縫裡能拿焦點的東西（與瀏覽器的 Tab 序列同一套判定，外加文本輸入與 select）。 */
const FOCUSABLE = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

const isTextLike = (element: Element) => {
    const tag = element.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || (element instanceof HTMLElement && element.isContentEditable);
};

/** 此刻真能拿焦點：在文件裡、不在 inert 子樹（翻走的半圈）裡、沒被 tabindex=-1 排除、看得見（縫摺疊時是 visibility: hidden）。 */
export const canTakeSeamFocus = (element: Element | null): element is HTMLElement => {
    if (!(element instanceof HTMLElement) || !element.isConnected) return false;
    if (element.closest('[inert]') || element.getAttribute('tabindex') === '-1') return false;
    if (!element.matches(FOCUSABLE)) return false;
    if (typeof element.checkVisibility === 'function') {
        return element.checkVisibility({ visibilityProperty: true });
    }
    // 沒有 checkVisibility 的環境：退回到「有佈局盒子、visibility 不是 hidden」。
    return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
};

/** 縫裡此刻能拿焦點的控制元件，按 DOM 順序。`controlsOnly` 時去掉文本輸入與 select（方向鍵的序列）。 */
export const listSeamControls = (seam: HTMLElement | null, { controlsOnly = false }: { controlsOnly?: boolean } = {}) => (
    seam
        ? [...seam.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(element => (
            canTakeSeamFocus(element) && !(controlsOnly && isTextLike(element))
        ))
        : []
);

/**
 * 縫裡一個控制元件的身份（頁籤 key、二級頁 key、縫的動作名、過濾位）：縫換形態（摺疊 ↔ 展開、翻牌）會重掛節點，按身份才找得回「上次停過的那個」。
 * 沒有身份的控制元件返回 null（只能按節點本身認）。
 */
const seamControlSelector = (element: Element): string | null => {
    if (!(element instanceof HTMLElement)) return null;
    const { bravaisTab, bravaisSection, bravaisSeamAction } = element.dataset;
    if (bravaisTab) return `[data-bravais-tab="${CSS.escape(bravaisTab)}"]`;
    // 首頁兩級頁籤的二級頁（線上組的歌單 / 電臺 / 專輯，本地組的三頁）。
    if (bravaisSection) return `[data-bravais-section="${CSS.escape(bravaisSection)}"]`;
    if (bravaisSeamAction) return `[data-bravais-seam-action="${CSS.escape(bravaisSeamAction)}"]`;
    if (element.hasAttribute('data-bravais-filter-input')) return '[data-bravais-filter-input]';
    return null;
};

/** 上次停過的那個：節點還在就是它，否則按身份找此刻縫裡的同一個控制元件。 */
const findRemembered = (seam: HTMLElement, remembered: Element | null): HTMLElement | null => {
    if (!remembered) return null;
    if (seam.contains(remembered) && canTakeSeamFocus(remembered)) return remembered;
    const selector = seamControlSelector(remembered);
    if (!selector) return null;
    return [...seam.querySelectorAll(selector)].find(canTakeSeamFocus) ?? null;
};

/**
 * Tab 進縫時的落點：上次在縫裡停過的那個（還在、還能聚焦；節點換了按身份找）→ 首頁選中的頁籤（縫裡「當前在哪」的那一格）→
 * 方向鍵序列的第一個控制元件 → 隨便一個能聚焦的（例如搜尋態裡只剩輸入框）。縫合著 / 摺疊著時什麼都沒有，返回 null。
 */
export const resolveSeamEntry = (seam: HTMLElement | null, remembered: Element | null): HTMLElement | null => {
    if (!seam) return null;
    const again = findRemembered(seam, remembered);
    if (again) return again;
    const selected = seam.querySelector('[role="tab"][aria-selected="true"]');
    if (canTakeSeamFocus(selected)) return selected;
    return listSeamControls(seam, { controlsOnly: true })[0] ?? listSeamControls(seam)[0] ?? null;
};

/**
 * 縫裡方向鍵的下一站：↑ / ← 上一個，↓ / → 下一個（DOM 順序，到頭不繞回）。當前元素不在序列裡（例如焦點在縫的空白處）時
 * 落到第一個。沒有下一站時返回 null。
 */
export const resolveSeamStep = (seam: HTMLElement | null, current: Element | null, direction: WallDirection): HTMLElement | null => {
    const controls = listSeamControls(seam, { controlsOnly: true });
    if (controls.length === 0) return null;
    const index = current instanceof HTMLElement ? controls.indexOf(current) : -1;
    if (index < 0) return controls[0];
    const step = direction === 'up' || direction === 'left' ? -1 : 1;
    return controls[index + step] ?? null;
};
