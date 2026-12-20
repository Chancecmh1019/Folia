import { useEffect, useRef } from 'react';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';

// src/library/suites/tui/useLibraryTuiKeyboard.ts
// TUI 的按鍵。只用不可列印鍵：只要註冊了命令篩選，單字元鍵都歸命令面板（打字即篩選），
// 空格又是全域性的播放 / 暫停。守衛與網格一致：輸入框和按鈕裡的按鍵不算，上層視窗開啟時不搶，
// Enter / Escape / Delete 不響應長按重複（按住 Delete 不能一路刪下去）。
// Enter 一族：Enter 播放、Shift+Enter 入隊、Ctrl+Enter 播放全部、Ctrl+Shift+Enter 全部入隊、
// Alt+Enter 開啟焦點行的專輯、Alt+Shift+Enter 開啟焦點行的歌手（與歌手頁歌曲欄同一組鍵）。

type LibraryTuiKeyboardHandlers = {
    isActive: boolean;
    /** 命令面板的篩選框正開著：Enter 歸它。 */
    isFiltering: boolean;
    /** 行內提示（改名、刪除確認）開著：它自己處理 Enter / Escape，這裡只讓 Escape 關掉它，別的鍵都不搶。 */
    isPromptOpen: boolean;
    rowCount: number;
    pageSize: number;
    moveFocus: (resolve: (current: number) => number) => void;
    onPlayFocused: () => void;
    onEnqueueFocused: () => void;
    onPlayScope: () => void;
    onEnqueueScope: () => void;
    /** 刪除（每日推薦是「不喜歡」）焦點條目；集合不支援時由呼叫方忽略。 */
    onDeleteFocused: () => void;
    /** Alt+Enter：開啟焦點行的專輯（suite 沒宣告 open-album 或這一行打不開時由呼叫方忽略）。 */
    onOpenAlbumFocused?: () => void;
    /** Alt+Shift+Enter：開啟焦點行上第一個能開啟的歌手。 */
    onOpenArtistFocused?: () => void;
    onEscape: () => void;
};

const isEditableTarget = (target: EventTarget | null) => (
    target instanceof HTMLElement
    && (target.isContentEditable || Boolean(target.closest('input, textarea, select')))
);

const isControlTarget = (target: EventTarget | null) => (
    target instanceof HTMLElement && Boolean(target.closest('button, a[href]'))
);

export const useLibraryTuiKeyboard = (handlers: LibraryTuiKeyboardHandlers) => {
    // 監聽只裝一次，回撥每次渲染換成最新的。
    const latest = useRef(handlers);
    latest.current = handlers;

    useEffect(() => {
        if (!handlers.isActive) return;

        const handleKeyDown = (event: KeyboardEvent) => {
            const current = latest.current;
            if (isEditableTarget(event.target) || hasBlockingWindow()) return;

            if (event.key === 'Escape') {
                if (event.repeat) return;
                event.preventDefault();
                current.onEscape();
                return;
            }
            if (current.isPromptOpen || isControlTarget(event.target)) return;

            const last = Math.max(current.rowCount - 1, 0);
            const clamp = (index: number) => Math.max(0, Math.min(index, last));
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
                case 'Delete':
                    if (event.repeat || current.isFiltering) return;
                    current.onDeleteFocused();
                    break;
                case 'Enter':
                    if (event.repeat || current.isFiltering) return;
                    if (event.altKey) {
                        if (event.ctrlKey || event.metaKey) return;
                        if (event.shiftKey) current.onOpenArtistFocused?.();
                        else current.onOpenAlbumFocused?.();
                    } else if (event.ctrlKey || event.metaKey) {
                        if (event.shiftKey) current.onEnqueueScope();
                        else current.onPlayScope();
                    } else if (event.shiftKey) {
                        current.onEnqueueFocused();
                    } else {
                        current.onPlayFocused();
                    }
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
