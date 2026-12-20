import { useEffect, useRef } from 'react';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';

// src/library/suites/tui/useLibraryTuiArtistKeyboard.ts
// TUI 歌手頁的按鍵。與集合檢視同一套約定：只用不可列印鍵（單字元鍵歸命令面板，打字即篩選；空格是全域性播放 / 暫停），
// 輸入框和按鈕裡的按鍵不算，上層視窗（宿主的實體編輯對話方塊等）開啟時不搶，Enter / Escape 不響應長按重複。
// Tab / Shift+Tab 在熱門歌曲與專輯兩欄之間切換；Enter 在歌曲欄播放、在專輯欄開啟專輯；Shift+Enter 把焦點歌曲入隊；
// Ctrl+Enter 播放全部熱門歌曲，Ctrl+Shift+Enter 把熱門歌曲加入佇列（兩欄都可以）；歌曲欄裡 Alt+Enter 開啟焦點歌曲的專輯、
// Alt+Shift+Enter 開啟它的（第一個能開啟的）歌手（與集合檢視同一組鍵）。

type LibraryTuiArtistKeyboardHandlers = {
    isActive: boolean;
    /** 命令面板的篩選框正開著：Enter 歸它。 */
    isFiltering: boolean;
    rowCount: number;
    pageSize: number;
    moveFocus: (resolve: (current: number) => number) => void;
    onTogglePane: () => void;
    /** 歌曲欄：播放焦點歌曲；專輯欄：開啟焦點專輯。 */
    onActivateFocused: () => void;
    /** 歌曲欄：焦點歌曲入隊（專輯欄忽略）。 */
    onEnqueueFocused: () => void;
    onPlayScope: () => void;
    onEnqueueScope: () => void;
    /** Alt+Enter：歌曲欄裡開啟焦點歌曲的專輯（專輯欄忽略）。 */
    onOpenAlbumFocused?: () => void;
    /** Alt+Shift+Enter：歌曲欄裡開啟焦點歌曲上第一個能開啟的歌手。 */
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

export const useLibraryTuiArtistKeyboard = (handlers: LibraryTuiArtistKeyboardHandlers) => {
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
            // Tab 在按鈕上也切欄（否則點過一個連結之後 Tab 就跑去瀏覽器的焦點順序了）。
            if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
                event.preventDefault();
                current.onTogglePane();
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
                        current.onActivateFocused();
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
