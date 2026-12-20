import type { LibraryDirectoryItem } from '../../../core/directory/directory.contract';
import { resolveDirectoryFolderLabel } from '../../../core/directory/directoryItems';
import { formatGridMapFolderTitle } from '../../../../utils/gridMapFolderPath';

// src/library/suites/grid/directory/gridMapCardText.ts
// GridMap 卡片上的文字規則（純函式）：資料夾卡以路徑作標題、描述可兩行、顯示「本目錄 N 首」。
// 虛擬的「全部歌曲」沒有路徑（契約：虛擬條目沒有 path），但卡片上把它的名稱放在路徑的位置——
// 這是 P3.1 之前一直顯示的文字，P3.1 保留 isVirtual 後丟過一次，這裡固定下來（單測鎖定）。
// P3.4 起規則本身在 core/directory/directoryItems（TUI 的目錄列表用同一條），這裡沿用原名。

type GridMapCardTextItem = Pick<LibraryDirectoryItem, 'type' | 'path' | 'name' | 'isVirtual'>;

/** 資料夾卡佔「路徑」位置的文字：真實資料夾是路徑，虛擬資料夾是名稱；不是資料夾為空串。 */
export const resolveGridMapFolderLabel = (item: GridMapCardTextItem): string => resolveDirectoryFolderLabel(item);

/** 卡片標題：資料夾按路徑壓縮（a/…/z），其餘用名稱。 */
export const resolveGridMapCardTitle = (item: GridMapCardTextItem): string => {
    const folderLabel = resolveGridMapFolderLabel(item);
    return folderLabel ? formatGridMapFolderTitle(folderLabel) : item.name;
};
