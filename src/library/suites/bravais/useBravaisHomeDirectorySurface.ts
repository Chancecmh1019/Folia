import { useRef } from 'react';
import type {
    LibraryDirectoryBatchCapabilities,
    LibraryDirectoryBatchContext,
    LibraryDirectoryBatchActionId,
    LibraryDirectoryVisibilityMode,
} from '../../core/directory/directory.contract';
import type { LibraryDeclaredActions } from '../../core/suite/suite.contract';
import type { LibraryMutationResult } from '../../core/collection/mutations/mutations.contract';
import { filterDeclaredDirectorySurfaceActions, resolveDirectorySurfaceActions } from '../../core/directory/directorySurface';
import { isHideableDirectoryItem } from '../../core/directory/directoryVisibility';
import { useLibraryDirectorySurfaceRegistration } from '../../core/directory/useLibraryDirectorySurfaceRegistration';
import type { BravaisHomeEntry } from './bravaisHomeProjection';

// src/library/suites/bravais/useBravaisHomeDirectorySurface.ts
// 首頁牆交給命令面板的目錄 surface（useLibraryDirectorySurfaceRegistration，與 TUI 的目錄列表同一個做法）：牆一直是
// 當前目錄，所以可互動時一直註冊。動作 = core 判定（resolveDirectorySurfaceActions，與面板按鈕同源）∩ entry 宣告的首頁
// 動作。批次的那幾個從關著的面板發起時先把面板開啟（命令面板的「全選」= 進入批次模式並全選篩選結果，與 GridMap 一致）；
// 「移除所選」翻成面板底部的確認態；「隱藏焦點歌單」作用於牆上鍵盤焦點的那一張。根上的動作在目錄樹的行上，這裡不給焦點
// 的根（牆上的卡片是資料夾，不是匯入根）。

export const useBravaisHomeDirectorySurface = ({
    isInteractive,
    directoryKey,
    declaredActions,
    capabilities,
    context,
    displayItems,
    selectedIds,
    visibilityMode,
    hasHideableItems,
    focusedEntry,
    openPanel,
    replaceSelection,
    toggleManageHidden,
    toggleHidden,
    requestRemove,
    runAction,
}: {
    isInteractive: boolean;
    directoryKey: string;
    declaredActions: LibraryDeclaredActions;
    capabilities: LibraryDirectoryBatchCapabilities | null;
    context: LibraryDirectoryBatchContext<BravaisHomeEntry>;
    displayItems: readonly BravaisHomeEntry[];
    selectedIds: ReadonlySet<string>;
    visibilityMode: LibraryDirectoryVisibilityMode;
    hasHideableItems: boolean;
    /** 牆上鍵盤焦點的那一項（沒有為 null）。 */
    focusedEntry: BravaisHomeEntry | null;
    openPanel: () => void;
    replaceSelection: (ids: readonly string[]) => void;
    toggleManageHidden: () => void;
    toggleHidden: (entry: BravaisHomeEntry) => void;
    requestRemove: () => void;
    runAction: (action: LibraryDirectoryBatchActionId, arg?: string) => Promise<LibraryMutationResult | null>;
}) => {
    const availableActions = filterDeclaredDirectorySurfaceActions(resolveDirectorySurfaceActions({
        capabilities,
        context,
        displayItemCount: displayItems.length,
        selectedItemCount: selectedIds.size,
        hasHideableItems,
        focused: focusedEntry ? { hideable: isHideableDirectoryItem(focusedEntry) } : null,
    }), declaredActions);
    const latest = useRef({ displayItems, focusedEntry });
    latest.current = { displayItems, focusedEntry };

    useLibraryDirectorySurfaceRegistration({
        isInteractive,
        getState: () => ({
            directoryKey,
            availableActions,
            displayItemCount: displayItems.length,
            selectedItemCount: selectedIds.size,
            selectedTrackCount: context.trackIds.length,
            visibilityMode,
        }),
        run: (action, input) => {
            if (!availableActions.includes(action)) return false;
            switch (action) {
                case 'play-selection':
                    void runAction('play');
                    return true;
                case 'enqueue-selection':
                    void runAction('enqueue');
                    return true;
                case 'create-playlist': {
                    const name = input?.trim();
                    if (!name) return false;
                    void runAction('create-playlist', name);
                    return true;
                }
                case 'remove-selection':
                    requestRemove();
                    return true;
                case 'select-all':
                    openPanel();
                    replaceSelection(latest.current.displayItems.map(entry => String(entry.id)));
                    return true;
                case 'clear-selection':
                    replaceSelection([]);
                    return true;
                case 'manage-hidden':
                    toggleManageHidden();
                    return true;
                case 'toggle-hidden': {
                    const entry = latest.current.focusedEntry;
                    if (!entry) return false;
                    toggleHidden(entry);
                    return true;
                }
                default:
                    return false;
            }
        },
    });
};
