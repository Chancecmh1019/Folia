import type { WallDirection } from '../../../components/wall/wallNavigation';

// src/library/suites/bravais/bravaisKeyboardModel.ts
// 牆上的按鍵（設計稿 §7.6，純規則）：只認不可列印的鍵——方向鍵、Enter 一族、Esc、Home、PgUp / PgDn、Tab。
// 可列印字元由命令面板分發（打字即過濾，交給縫裡的輸入位，見 resolveBravaisTypingKey），Space 是全域性的播放 / 暫停，都不在這裡接管；帶 Ctrl / Alt / Meta 的組合只處理表裡
// 列出的那幾個（Alt+Enter / Alt+Shift+Enter），其餘一律放行。Esc 階梯每次只處理一級。

export type BravaisKeyAction =
    | { type: 'move'; direction: WallDirection }
    | { type: 'enter' }
    | { type: 'enqueue' }
    | { type: 'open-album' }
    | { type: 'open-artist' }
    | { type: 'escape' }
    | { type: 'first' }
    | { type: 'last' }
    | { type: 'page'; direction: -1 | 1 }
    | { type: 'tab'; backwards: boolean };

export type BravaisKeyInput = {
    key: string;
    shiftKey: boolean;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    repeat: boolean;
};

const ARROWS: Record<string, WallDirection> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
};

export const resolveBravaisKey = (input: BravaisKeyInput): BravaisKeyAction | null => {
    const { key, shiftKey, altKey, ctrlKey, metaKey, repeat } = input;
    if (ctrlKey || metaKey) return null;
    if (key === 'Enter') {
        if (repeat) return null;
        if (altKey) return { type: shiftKey ? 'open-artist' : 'open-album' };
        return { type: shiftKey ? 'enqueue' : 'enter' };
    }
    if (altKey) return null;
    if (key === 'Escape') return repeat ? null : { type: 'escape' };
    if (key === 'Tab') return { type: 'tab', backwards: shiftKey };
    if (shiftKey) return null;
    const direction = ARROWS[key];
    if (direction) return { type: 'move', direction };
    if (key === 'Home') return { type: 'first' };
    if (key === 'End') return { type: 'last' };
    if (key === 'PageDown') return { type: 'page', direction: 1 };
    if (key === 'PageUp') return { type: 'page', direction: -1 };
    return null;
};

/**
 * Esc 階梯的一級（設計稿 §10.8：表單態 → 聚焦卡 → 鍵盤焦點 → 面板 → 過濾詞 → onBack）。沒有的級別跳過。
 * B9：首頁的管理隱藏檢視（view）排在面板之後、過濾詞之前（兩者互斥：有批次的目錄沒有可隱藏的條目）。
 * 集合頁的刪除模式（delete-mode）排在面板之前：先退出模式（寫入草稿），模式自己開啟的面板隨之收起，進入前就開著的面板留著。
 */
export type BravaisEscapeStep = 'form' | 'focus-card' | 'keyboard-focus' | 'delete-mode' | 'panel' | 'view' | 'query' | 'back';

export const resolveEscapeStep = ({
    hasForm = false,
    hasFocusCard,
    hasKeyboardFocus,
    hasDeleteMode = false,
    hasPanel = false,
    hasViewMode = false,
    hasQuery = false,
    canGoBack,
}: {
    hasForm?: boolean;
    hasFocusCard: boolean;
    hasKeyboardFocus: boolean;
    /** 集合頁的刪除模式開著：在面板之前退出它（它自己開啟的面板隨之收起）。 */
    hasDeleteMode?: boolean;
    hasPanel?: boolean;
    hasViewMode?: boolean;
    hasQuery?: boolean;
    canGoBack: boolean;
}): BravaisEscapeStep | null => {
    if (hasForm) return 'form';
    if (hasFocusCard) return 'focus-card';
    if (hasKeyboardFocus) return 'keyboard-focus';
    if (hasDeleteMode) return 'delete-mode';
    if (hasPanel) return 'panel';
    if (hasViewMode) return 'view';
    if (hasQuery) return 'query';
    return canGoBack ? 'back' : null;
};

/**
 * 牆上的「打字即過濾」（設計稿 §7.6）：不帶 Ctrl / Alt / Meta 的可列印字元是過濾詞的一個字（`char`），輸入法的開頭
 * （`Process` / `Unidentified`，還沒有字）是 `ime`；Space（全域性播放 / 暫停）與 `reserved` 裡的鍵（首頁的 `/` 是全域性
 * 搜尋）不算。按鍵先到命令面板，它留下自己的 `:` 之後經過濾註冊的 ownInput 交給縫（useBravaisSeamFilter）。
 */
export const resolveBravaisTypingKey = (
    input: Pick<BravaisKeyInput, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
    reserved: readonly string[] = [],
): 'char' | 'ime' | null => {
    const { key, altKey, ctrlKey, metaKey } = input;
    if (altKey || ctrlKey || metaKey) return null;
    if (key === 'Process' || key === 'Unidentified') return 'ime';
    if ([...key].length !== 1 || key === ' ' || reserved.includes(key)) return null;
    return 'char';
};
