import { useEffect, useRef } from 'react';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';

// src/library/suites/tui/useLibraryTuiHomeKeyboard.ts
// TUI 首頁的按鍵。與集合檢視同一套守衛（useLibraryTuiKeyboard）：只用不可列印鍵——可列印鍵歸命令面板
// （打字即篩選目錄），空格是全域性的播放 / 暫停；輸入框和按鈕裡的按鍵不算，上層視窗開啟時不搶，
// Enter / Escape / Insert 不響應長按重複。
//
// 兩層：頁面級（來源與分割槽的切換、F2 平臺列表，狀態文字頁也要能切走）與目錄級（列表上的移動、展開、開啟、批選、
// 播放），各自一個監聽，只在可互動時裝上。線上頁籤的平臺列表（A6）替換目錄時用它自己的一層（useLibraryTuiAccountListKeys）。

const isEditableTarget = (target: EventTarget | null) => (
    target instanceof HTMLElement
    && (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
);

const isControlTarget = (target: EventTarget | null) => (
    target instanceof HTMLElement && Boolean(target.closest('button, a[href]'))
);

/** 處理一次按鍵的公共守衛；返回 false 時這次按鍵不歸 TUI。 */
const claimsKey = (event: KeyboardEvent) => !isEditableTarget(event.target) && !hasBlockingWindow();

type LibraryTuiHomePageKeys = {
    isActive: boolean;
    /** 行內提示開著：Tab / F6 都不搶。 */
    isPromptOpen: boolean;
    /** Tab / Shift+Tab：下一個 / 上一個分割槽（線上來源的分割槽就是三個線上頁籤）。 */
    onCycleSection: (delta: 1 | -1) => void;
    /** F6 / Shift+F6：下一個 / 上一個來源（線上、本地、Navidrome，跳過不可用的）。 */
    onCycleSource: (delta: 1 | -1) => void;
    /** F2：開啟 / 關上線上頁籤的平臺列表（不在線上來源時先切過去）。 */
    onToggleAccounts?: () => void;
};

export const useLibraryTuiHomePageKeys = (handlers: LibraryTuiHomePageKeys) => {
    const latest = useRef(handlers);
    latest.current = handlers;

    useEffect(() => {
        if (!handlers.isActive) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            const current = latest.current;
            if (!claimsKey(event) || current.isPromptOpen) return;
            if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
                event.preventDefault();
                current.onCycleSection(event.shiftKey ? -1 : 1);
            } else if (event.key === 'F6') {
                event.preventDefault();
                current.onCycleSource(event.shiftKey ? -1 : 1);
            } else if (event.key === 'F2' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && current.onToggleAccounts) {
                if (event.repeat) return;
                event.preventDefault();
                current.onToggleAccounts();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handlers.isActive]);
};

type LibraryTuiDirectoryKeys = {
    isActive: boolean;
    /** 命令面板的篩選框正開著：Enter 歸它。 */
    isFiltering: boolean;
    /** 行內提示開著：它自己處理 Enter / Escape，這裡只讓 Escape 關掉它。 */
    isPromptOpen: boolean;
    rowCount: number;
    pageSize: number;
    moveFocus: (resolve: (current: number) => number) => void;
    /** ←：摺疊，已摺疊或不可摺疊時回到上一級。 */
    onCollapse: () => void;
    /** →：展開，已展開時進入第一個子項。 */
    onExpand: () => void;
    /** Enter：開啟焦點條目（樹節點是展開 / 摺疊）。 */
    onOpenFocused: () => void;
    /** Insert：切換焦點條目的選中並下移（目錄沒有批次時由呼叫方忽略）。 */
    onToggleSelect: () => void;
    /** Ctrl+A：選中篩選出的全部條目。 */
    onSelectAll: () => void;
    /** Ctrl+Enter / Ctrl+Shift+Enter：播放 / 入隊選中的（沒有選中時是焦點條目的全部歌）。 */
    onPlayScope: (enqueue: boolean) => void;
    onEscape: () => void;
};

export const useLibraryTuiDirectoryKeys = (handlers: LibraryTuiDirectoryKeys) => {
    // 監聽只裝一次，回撥每次渲染換成最新的。
    const latest = useRef(handlers);
    latest.current = handlers;

    useEffect(() => {
        if (!handlers.isActive) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            const current = latest.current;
            if (!claimsKey(event)) return;

            if (event.key === 'Escape') {
                if (event.repeat) return;
                event.preventDefault();
                current.onEscape();
                return;
            }
            if (current.isPromptOpen || isControlTarget(event.target)) return;

            const last = Math.max(current.rowCount - 1, 0);
            const clamp = (index: number) => Math.max(0, Math.min(index, last));
            const ctrl = event.ctrlKey || event.metaKey;
            switch (event.key) {
                case 'ArrowDown':
                    current.moveFocus(index => clamp(index + 1));
                    break;
                case 'ArrowUp':
                    current.moveFocus(index => clamp(index - 1));
                    break;
                case 'PageDown':
                    current.moveFocus(index => clamp(index + current.pageSize));
                    break;
                case 'PageUp':
                    current.moveFocus(index => clamp(index - current.pageSize));
                    break;
                case 'Home':
                    current.moveFocus(() => 0);
                    break;
                case 'End':
                    current.moveFocus(() => last);
                    break;
                case 'ArrowLeft':
                    current.onCollapse();
                    break;
                case 'ArrowRight':
                    current.onExpand();
                    break;
                case 'Insert':
                    if (event.repeat) return;
                    current.onToggleSelect();
                    break;
                case 'a':
                case 'A':
                    // 只認 Ctrl+A；裸字母歸命令面板。
                    if (!ctrl || event.altKey || event.shiftKey) return;
                    current.onSelectAll();
                    break;
                case 'Enter':
                    if (event.repeat || current.isFiltering) return;
                    if (ctrl) current.onPlayScope(event.shiftKey);
                    else if (!event.shiftKey && !event.altKey) current.onOpenFocused();
                    else return;
                    break;
                default:
                    return;
            }
            event.preventDefault();
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handlers.isActive]);
};

type LibraryTuiAccountListKeys = {
    isActive: boolean;
    rowCount: number;
    moveFocus: (resolve: (current: number) => number) => void;
    /** Enter：選焦點平臺（切換或登入）。 */
    onSelect: () => void;
    /** Delete：登出焦點平臺（只有當前且已登入的平臺會被接受，由呼叫方判定）。 */
    onLogout: () => void;
    /** Escape：關上平臺列表（未登入時列表就是頁籤內容，不給）。 */
    onEscape?: () => void;
};

/** 線上頁籤的平臺列表（A6）：↑↓ / Home / End 移動，Enter 選平臺，Delete 登出，Esc 關上。守衛與目錄同一套。 */
export const useLibraryTuiAccountListKeys = (handlers: LibraryTuiAccountListKeys) => {
    const latest = useRef(handlers);
    latest.current = handlers;

    useEffect(() => {
        if (!handlers.isActive) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            const current = latest.current;
            if (!claimsKey(event)) return;
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            if (event.key === 'Escape') {
                if (event.repeat || !current.onEscape) return;
                event.preventDefault();
                current.onEscape();
                return;
            }
            if (isControlTarget(event.target)) return;
            const last = Math.max(current.rowCount - 1, 0);
            const clamp = (index: number) => Math.max(0, Math.min(index, last));
            switch (event.key) {
                case 'ArrowDown':
                    current.moveFocus(index => clamp(index + 1));
                    break;
                case 'ArrowUp':
                    current.moveFocus(index => clamp(index - 1));
                    break;
                case 'Home':
                    current.moveFocus(() => 0);
                    break;
                case 'End':
                    current.moveFocus(() => last);
                    break;
                case 'Enter':
                    if (event.repeat || event.shiftKey) return;
                    current.onSelect();
                    break;
                case 'Delete':
                    if (event.repeat) return;
                    current.onLogout();
                    break;
                default:
                    return;
            }
            event.preventDefault();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handlers.isActive]);
};
