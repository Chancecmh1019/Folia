import type {
    LibraryDirectoryBatchCapabilities,
    LibraryDirectoryBatchContext,
    LibraryDirectoryFocusedTarget,
    LibraryDirectorySurfaceActionId,
} from './directory.contract';
import type { LibraryDeclaredActions, LibraryHomeActionId } from '../suite/suite.contract';
import { canRunDirectoryBatchAction } from './directoryBatch';

// src/library/core/directory/directorySurface.ts
// 目錄的命令面板 surface 此刻提供哪些動作。批次動作與面板按鈕同源（resolveDirectoryBatchCapabilities）：
// 面板按鈕不可點的時候，命令也不出現。「管理隱藏」只在沒有批次的目錄裡有（兩者在 GridMap 側面板裡互斥）。
// 作用於焦點那一項的動作（隱藏焦點條目、匯入根上的重掃 / 移除、恢復忽略目錄）只在呼叫方給出焦點時才有：
// 有焦點概念的目錄（TUI 的列表）給，網格的 GridMap 不給（它用卡片與目錄樹上的按鈕做這些）。

const SCOPE_COMMANDS: Array<[LibraryDirectorySurfaceActionId, 'play' | 'enqueue' | 'create-playlist' | 'remove']> = [
    ['play-selection', 'play'],
    ['enqueue-selection', 'enqueue'],
    ['create-playlist', 'create-playlist'],
    ['remove-selection', 'remove'],
];

/** 目錄 surface 動作 → 首頁 surface 的語義動作（suite 在 entry 的 home 聲明裡列的那套）。 */
export const DIRECTORY_SURFACE_ACTION_SOURCES: Readonly<Record<LibraryDirectorySurfaceActionId, LibraryHomeActionId>> = {
    'play-selection': 'directory-play-selection',
    'enqueue-selection': 'directory-enqueue-selection',
    'create-playlist': 'directory-create-playlist',
    'remove-selection': 'directory-remove-selection',
    'select-all': 'directory-select',
    'clear-selection': 'directory-select',
    'manage-hidden': 'directory-manage-hidden',
    'toggle-hidden': 'directory-toggle-hidden',
    'rescan-root': 'directory-rescan-root',
    'remove-root': 'directory-remove-root',
    'clear-ignore': 'directory-clear-ignore',
};

/** 目錄 surface 的可用動作（固定順序）。 */
export const resolveDirectorySurfaceActions = ({
    capabilities,
    context,
    displayItemCount,
    selectedItemCount,
    hasHideableItems,
    focused,
}: {
    /** 批次能力；目錄沒有批次（線上、Navidrome、本地歌單）時為 null。 */
    capabilities: LibraryDirectoryBatchCapabilities | null;
    /** 當前批次範圍（篩選後選中的條目與歌）。 */
    context: Pick<LibraryDirectoryBatchContext, 'items'>;
    /** 篩選之後顯示的條目數。 */
    displayItemCount: number;
    /** 會話裡選中的條目數（含被篩掉的）。 */
    selectedItemCount: number;
    hasHideableItems: boolean;
    /** 焦點那一項（只有有焦點概念的目錄給）。 */
    focused?: LibraryDirectoryFocusedTarget | null;
}): LibraryDirectorySurfaceActionId[] => {
    if (!capabilities) {
        if (!hasHideableItems) return [];
        return focused?.hideable ? ['manage-hidden', 'toggle-hidden'] : ['manage-hidden'];
    }
    const actions: LibraryDirectorySurfaceActionId[] = SCOPE_COMMANDS
        .filter(([, batchAction]) => canRunDirectoryBatchAction(capabilities, batchAction))
        .map(([command]) => command);
    if (displayItemCount > 0 && context.items.length < displayItemCount) actions.push('select-all');
    if (selectedItemCount > 0) actions.push('clear-selection');
    // 根上的動作同一時間也只能做一個（與目錄樹上的按鈕一樣，進行中時不可用）。
    if (!capabilities.pending) {
        if (focused?.rootPath && capabilities.actions.includes('rescan-root')) actions.push('rescan-root');
        if (focused?.rootPath && capabilities.actions.includes('remove-root')) actions.push('remove-root');
        if (focused?.ignoredPath && capabilities.actions.includes('clear-ignore')) actions.push('clear-ignore');
    }
    return actions;
};

/** 只留下渲染首頁的那套 suite 聲明瞭的動作（宣告 ∩ core 判定，順序按 actions）。 */
export const filterDeclaredDirectorySurfaceActions = (
    actions: readonly LibraryDirectorySurfaceActionId[],
    declared: LibraryDeclaredActions,
): LibraryDirectorySurfaceActionId[] => actions.filter(action => (
    declared.actions.includes(DIRECTORY_SURFACE_ACTION_SOURCES[action])
));
