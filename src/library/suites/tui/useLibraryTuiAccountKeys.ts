import { useExclusiveKeyLayer, type ExclusiveKeyHandler } from '../../../hooks/useExclusiveKeyLayer';

// src/library/suites/tui/useLibraryTuiAccountKeys.ts
// TUI 賬戶層（登入框、切換確認）開著時的按鍵：在 window 的捕獲階段接管，開著就獨佔鍵盤。
// 與 TUI 其它按鍵不同，這裡不靠「目標在不在輸入框裡」「有沒有上層視窗」讓路——賬戶層本身就是最上層，
// 登入與確認會阻塞流程，必須有人答覆：
// - 不帶修飾鍵的按鍵一律截住（stopPropagation），底下的 TUI 首頁 / 集合層、命令面板的打字即篩選、全域性的空格播放 /
//   暫停都收不到；可列印字元與處理了的鍵還會 preventDefault（不落進任何輸入框、空格不滾動頁面）。
// - 帶 Ctrl / Alt / Meta 的組合鍵與 Tab 放過：瀏覽器與開發者工具的快捷鍵、Ctrl+K 命令面板與鍵盤焦點照常。
// - 焦點在賬戶層自己的按鈕上時，Enter / 空格交還給按鈕（原生啟用），不當成「主動作」。
// - Enter / Escape 不響應長按重複。
// 只在 isActive（賬戶層顯示著、且首頁外殼可互動）時裝上監聽；集合層開著時它照樣在最上層，集合層的 TUI 按鍵
// 看到 data-folia-keyboard-window 也會讓路。
// B10：實現提到了 src/hooks/useExclusiveKeyLayer（bravais 縫裡的登入態 / 確認態共用同一份），這裡保留 TUI 的名字。

export type LibraryTuiAccountKeyHandler = ExclusiveKeyHandler;

export const useLibraryTuiAccountKeys = useExclusiveKeyLayer;
