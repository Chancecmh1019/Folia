import type { BravaisKeyInput } from './bravaisKeyboardModel';

// src/library/suites/bravais/bravaisHelp.ts
// 右下角工具面板「操作提示」的行（純資料）：每行一件事，「說明 + 右側一個按鍵標籤」，與 Lattice 的幫助列表同一排版。
// 內容以 bravais 實際的鍵位為準（bravaisKeyboardModel / bravaisHomeKeys / 命令面板的全域性鍵，設計稿 §7.6）；
// `probe` 是這行按鍵對應的一次按下，單測拿它過一遍按鍵規則，確認幫助裡寫的鍵真的有那個動作。
// 每面牆都註冊了當前頁過濾（設計稿 §7.6）：直接打字進縫裡的過濾輸入位，S 也只是一個過濾字元，所以不列 S；
// 命令面板只列 Ctrl / Cmd+K。`/` 是首頁的「搜尋線上平臺」（批次模式下它也是過濾字元）。
// `typing` 是「打字」這一行的探針：過一遍 resolveBravaisTypingKey，確認普通字元算過濾字元、`/` 在首頁被留給搜尋。

export type BravaisHelpRow = {
    id: string;
    /** i18n key（libraryBravais.help*）。 */
    labelKey: string;
    /** 右側按鍵標籤；`mod` 是平臺主修飾鍵的顯示名（Ctrl / Cmd，PRIMARY_MODIFIER_LABEL）。 */
    kbd: (mod: string) => string;
    /** 牆上的按鍵規則會解析出的動作型別（命令面板的全域性鍵沒有，單測另外核對）。 */
    probe?: { input: Partial<BravaisKeyInput> & { key: string }; action: string };
    /** 打字過濾這一行：這個鍵應被認作過濾字元（resolveBravaisTypingKey，首頁保留 `/`）。 */
    typing?: { key: string };
};

export const BRAVAIS_HELP_ROWS: readonly BravaisHelpRow[] = Object.freeze<BravaisHelpRow[]>([
    { id: 'filter', labelKey: 'libraryBravais.helpFilter', kbd: () => 'A–Z', typing: { key: 'a' } },
    { id: 'search', labelKey: 'libraryBravais.helpSearch', kbd: () => '/', probe: { input: { key: '/' }, action: 'open-search' } },
    { id: 'move', labelKey: 'libraryBravais.helpMove', kbd: () => '↑ ↓ ← →', probe: { input: { key: 'ArrowRight' }, action: 'move' } },
    { id: 'open', labelKey: 'libraryBravais.helpOpen', kbd: () => 'Enter', probe: { input: { key: 'Enter' }, action: 'enter' } },
    { id: 'play', labelKey: 'libraryBravais.helpPlay', kbd: () => 'Enter', probe: { input: { key: 'Enter' }, action: 'enter' } },
    { id: 'enqueue', labelKey: 'libraryBravais.helpEnqueue', kbd: () => 'Shift + Enter', probe: { input: { key: 'Enter', shiftKey: true }, action: 'enqueue' } },
    { id: 'back', labelKey: 'libraryBravais.helpBack', kbd: () => 'ESC', probe: { input: { key: 'Escape' }, action: 'escape' } },
    { id: 'seam', labelKey: 'libraryBravais.helpSeam', kbd: () => 'Tab', probe: { input: { key: 'Tab' }, action: 'tab' } },
    { id: 'tabs', labelKey: 'libraryBravais.helpTabs', kbd: () => 'F6', probe: { input: { key: 'F6' }, action: 'cycle-tab' } },
    // 執行模式 `:` + 外觀動作 locate-playing 的執行鍵 `c`（bravais entry.ts）。
    { id: 'locate', labelKey: 'libraryBravais.helpLocate', kbd: () => ': + C' },
    // 工具面板頂部的「佇列洗牌」「前往 Lattice」的鍵（命令面板的全域性鍵，單測核對）：執行模式 `:` + 洗牌命令的執行鍵 `r`，
    // 與 navigate-lattice 的 Ctrl / Cmd+B。
    { id: 'shuffle', labelKey: 'libraryBravais.helpShuffle', kbd: () => ': + R' },
    { id: 'lattice', labelKey: 'libraryBravais.helpLattice', kbd: mod => `${mod} + B` },
    { id: 'commands', labelKey: 'libraryBravais.helpCommands', kbd: mod => `${mod} + K` },
]);
