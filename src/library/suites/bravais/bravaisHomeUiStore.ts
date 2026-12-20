import { create } from 'zustand';

// src/library/suites/bravais/bravaisHomeUiStore.ts
// 首頁縫裡的全域性搜尋框開沒開（B9）。它不是導航（不寫 history），也不是縫的等級：開著時首頁窄縫臨時展開成完整寬度的
// 搜尋框（bravaisSeamTarget 的 search 變體），提交（走 onSearchCommitted 去 SearchWorkspace）、「關閉搜尋」、Esc、
// 摺疊縫、換 suite（stage 解除安裝）都會關上。模組作用域，stage 與 surface 共用。
// fb3：書脊上的「⋯」要先把縫展開成窄縫、再開啟窄縫裡的選單。書脊與窄縫是同一個元件的兩種
// 排版，但翻轉換內容時不保證是同一個例項，所以「展開後要開啟什麼」記在這裡（openRequest），窄縫渲染出來時消費掉。
// 窄縫裡的彈層（工具格的「⋯」選單）開沒開記在 popover。

/** 書脊展開成窄縫後要開啟的東西：工具格的「⋯」選單。 */
export type BravaisHomeOpenRequest = 'menu';

/** 首頁窄縫裡此刻開著的彈層（與 openRequest 同一組取值）。 */
export type BravaisHomePopover = BravaisHomeOpenRequest;

type BravaisHomeUiState = {
    searchOpen: boolean;
    openRequest: BravaisHomeOpenRequest | null;
    popover: BravaisHomePopover | null;
};

export const useBravaisHomeUiStore = create<BravaisHomeUiState>(() => ({ searchOpen: false, openRequest: null, popover: null }));

export const setBravaisSearchOpen = (open: boolean) => {
    if (useBravaisHomeUiStore.getState().searchOpen !== open) useBravaisHomeUiStore.setState({ searchOpen: open });
};

/** 記下 / 清掉書脊展開後要開啟的東西。 */
export const setBravaisHomeOpenRequest = (request: BravaisHomeOpenRequest | null) => {
    if (useBravaisHomeUiStore.getState().openRequest !== request) useBravaisHomeUiStore.setState({ openRequest: request });
};

/** 開一個彈層，或收起（null）。 */
export const setBravaisHomePopover = (popover: BravaisHomePopover | null) => {
    if (useBravaisHomeUiStore.getState().popover !== popover) useBravaisHomeUiStore.setState({ popover });
};

/** 收起某一個彈層：此刻開著的正是它才收（別的彈層開著時不動）。 */
export const closeBravaisHomePopover = (popover: BravaisHomePopover) => {
    if (useBravaisHomeUiStore.getState().popover === popover) useBravaisHomeUiStore.setState({ popover: null });
};
