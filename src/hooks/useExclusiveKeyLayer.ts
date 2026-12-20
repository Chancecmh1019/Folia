import { useEffect, useRef, type RefObject } from 'react';

// src/hooks/useExclusiveKeyLayer.ts
// 會阻塞流程的層（賬戶的登入 / 切換確認）顯示時獨佔不帶修飾鍵的按鍵：在 window 的捕獲階段接管。
// 原是 TUI 賬戶層的 useLibraryTuiAccountKeys，B10 起 bravais 縫裡的登入態 / 確認態共用（suite 之間不能互相 import）。
// 這類層本身就是最上層、必須有人答覆，所以不靠「目標在不在輸入框裡」「有沒有上層視窗」讓路：
// - 不帶修飾鍵的按鍵一律截住（stopPropagation），底下的頁面、命令面板的打字即篩選、全域性的空格播放 / 暫停都收不到；
//   可列印字元與處理了的鍵還會 preventDefault（不落進任何輸入框、空格不滾動頁面）。
// - 帶 Ctrl / Alt / Meta 的組合鍵與 Tab 放過：瀏覽器與開發者工具的快捷鍵、Ctrl+K 命令面板與鍵盤焦點照常。
// - 焦點在層自己的按鈕上時，Enter / 空格交還給按鈕（原生啟用），不當成「主動作」。
// - Enter / Escape 不響應長按重複。
// 層要同時掛 data-folia-keyboard-window（全域性熱鍵與各 suite 的按鍵看到它會讓路）；監聽只在 isActive 時裝上。

/** 處理一次按鍵；返回 true 表示處理了（會 preventDefault）。 */
export type ExclusiveKeyHandler = (key: string, event: KeyboardEvent) => boolean;

export const useExclusiveKeyLayer = ({
    isActive,
    containerRef,
    onKey,
}: {
    isActive: boolean;
    /** 層的根元素：判斷焦點是不是在它自己的按鈕上。 */
    containerRef: RefObject<HTMLElement | null>;
    onKey: ExclusiveKeyHandler;
}) => {
    // 監聽只裝一次，回撥每次渲染換成最新的。
    const latest = useRef(onKey);
    latest.current = onKey;

    useEffect(() => {
        if (!isActive) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.altKey || event.metaKey || event.key === 'Tab' || event.isComposing) return;
            event.stopPropagation();

            const target = event.target instanceof HTMLElement ? event.target : null;
            const onOwnButton = Boolean(target?.closest('button') && containerRef.current?.contains(target));
            if (onOwnButton && (event.key === 'Enter' || event.key === ' ')) return;

            if (event.repeat && (event.key === 'Enter' || event.key === 'Escape')) {
                event.preventDefault();
                return;
            }
            const handled = latest.current(event.key, event);
            if (handled || event.key.length === 1) event.preventDefault();
        };
        window.addEventListener('keydown', handleKeyDown, { capture: true });
        return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
    }, [containerRef, isActive]);
};
