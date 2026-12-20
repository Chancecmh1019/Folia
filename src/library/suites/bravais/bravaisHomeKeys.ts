import type { BravaisKeyInput } from './bravaisKeyboardModel';

// src/library/suites/bravais/bravaisHomeKeys.ts
// 首頁牆上額外的按鍵（設計稿 §7.6，純規則）：F6 / Shift+F6 切頁籤（TUI 切換來源的同一對鍵）；`/` 開啟縫裡的全域性搜尋框；批次模式（目錄樹面板
// 開著）照搬 TUI 目錄頁（useLibraryTuiDirectoryKeys）——Insert 切換選中並下移、Ctrl+A 全選、Ctrl+Enter /
// Ctrl+Shift+Enter 播放 / 加入佇列所選、Delete 移除所選（先翻成確認態）。批次模式下 Enter 也是切換選中，那一條走
// 牆的 Enter（useBravaisInteractions 的 activate），不在這裡。
// 這裡只把按鍵翻成動作；能不能做（是不是首頁、批次模式開沒開）由處理器判斷，不處理就不 preventDefault（Ctrl+A
// 在別處照常是全選文字）。重複按鍵（repeat）一律忽略。

export type BravaisHomeKeyAction =
    | { type: 'cycle-tab'; delta: 1 | -1 }
    | { type: 'open-search' }
    | { type: 'batch-toggle' }
    | { type: 'batch-select-all' }
    | { type: 'batch-play'; enqueue: boolean }
    | { type: 'batch-remove' };

export const resolveBravaisHomeKey = (input: BravaisKeyInput): BravaisHomeKeyAction | null => {
    const { key, shiftKey, altKey, ctrlKey, metaKey, repeat } = input;
    if (repeat || altKey) return null;
    const command = ctrlKey || metaKey;
    if (key === 'F6' && !command) return { type: 'cycle-tab', delta: shiftKey ? -1 : 1 };
    if (command) {
        if (key === 'Enter') return { type: 'batch-play', enqueue: shiftKey };
        if (!shiftKey && (key === 'a' || key === 'A')) return { type: 'batch-select-all' };
        return null;
    }
    // `/`：首頁縫裡的全域性搜尋框（「搜尋線上平臺」）。首頁的過濾註冊把 `/` 宣告為保留鍵（批次模式除外），命令面板不把它
    // 當過濾字元交給縫；批次模式下處理器不接，它照常是過濾字元。
    if (key === '/') return { type: 'open-search' };
    if (shiftKey) return null;
    if (key === 'Insert') return { type: 'batch-toggle' };
    if (key === 'Delete') return { type: 'batch-remove' };
    return null;
};
