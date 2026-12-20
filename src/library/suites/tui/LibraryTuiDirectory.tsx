import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { List, useListRef } from 'react-window';
import { useTranslation } from 'react-i18next';
import type {
    LibraryDirectoryBatchActionId,
    LibraryDirectoryBatchConfig,
    LibraryDirectoryFocusedTarget,
    LibraryDirectoryNode,
    LibraryHiddenScope,
} from '../../core/directory/directory.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import type { LibraryDeclaredActions } from '../../core/suite/suite.contract';
import { homeCardToDirectoryItem } from '../../core/directory/directoryItems';
import { resolveDirectoryRows, type LibraryDirectoryRow } from '../../core/directory/directoryTree';
import {
    resolveDirectoryBatchContext,
    resolveDirectoryNodeSelection,
    runDirectoryBatchAction,
} from '../../core/directory/directoryBatch';
import { isHideableDirectoryItem } from '../../core/directory/directoryVisibility';
import { filterDeclaredDirectorySurfaceActions, resolveDirectorySurfaceActions } from '../../core/directory/directorySurface';
import { useLibraryDirectorySessionStore } from '../../core/directory/useLibraryDirectorySessionStore';
import { useLibraryDirectoryQuery } from '../../core/directory/useLibraryDirectoryQuery';
import { useLibraryDirectorySelection } from '../../core/directory/useLibraryDirectorySelection';
import { useLibraryDirectoryVisibility } from '../../core/directory/useLibraryDirectoryVisibility';
import { useLibraryDirectoryScope } from '../../core/directory/useLibraryDirectoryScope';
import { useLibraryDirectoryActions } from '../../core/directory/useLibraryDirectoryActions';
import { useLibraryDirectorySurfaceRegistration } from '../../core/directory/useLibraryDirectorySurfaceRegistration';
import { useHiddenCollections } from '../../core/collection/useHiddenCollections';
import { useCommittedQuery } from '../../core/shared/useCommittedQuery';
import { useGridCommandFilter } from '../../../hooks/useGridCommandFilter';
import { colorWithAlpha } from '../../../utils/colorMix';
import LibraryTuiHomeRow, {
    LIBRARY_TUI_HOME_COLUMNS,
    LIBRARY_TUI_HOME_ROW_HEIGHT,
    type LibraryTuiDirectoryEntry,
    type LibraryTuiHomeRowProps,
} from './LibraryTuiHomeRow';
import LibraryTuiPrompt, { type LibraryTuiPromptRequest } from './LibraryTuiPrompt';
import { useLibraryTuiDirectoryKeys } from './useLibraryTuiHomeKeyboard';

// src/library/suites/tui/LibraryTuiDirectory.tsx
// TUI 首頁的目錄列表（網格的 GridMap 在 TUI 裡的對應物）：當前頁籤 / section 的條目排成等寬列表，本地資料夾排成
// 可展開的目錄樹。資料與行為全部來自 Library Core：
// - 篩選詞、批選、隱藏檢視是目錄會話（core/directory/useLibraryDirectorySessionStore，按目錄 key），與 GridMap 讀寫
//   同一份——網格里篩選、選中後切到 TUI，看到的是同一個範圍；篩選經命令面板（與 GridMap 同一個 useGridCommandFilter）。
// - 「目錄開啟 / 關閉」：TUI 的目錄檢視一直開著，顯示哪個目錄就 openDirectory 哪個（已經開啟著就接著用它的會話）；
//   Esc 先清篩選詞，再按一次是關閉目錄（closeDirectory：丟掉選擇與管理隱藏檢視，然後重新開啟一個空會話）。
//   與網格里關掉 GridMap 丟掉會話是同一條規則。
// - 範圍 = 可見（去隱藏）→ 篩選 → 選中（useLibraryDirectoryScope）；批次動作經批次控制器（useLibraryDirectoryActions /
//   runDirectoryBatchAction），pending 與重複提交保護在控制器裡；命令面板的目錄 surface 與鍵盤同源。
// - 條目與 GridMap 同一個對映（core/directory/directoryItems），行由 core/directory/directoryTree 排出來。
// 這裡不引用網格的任何實現。

/** 每個目錄最後的焦點（行 key），切 section、開啟集合再回來、換 suite 再回來都落在原來那一項上。 */
const focusMemory = new Map<string, string>();

type LibraryTuiDirectoryProps = {
    /** 目錄會話 key（core/home/homeSources 的 resolveHomeDirectoryKey）。 */
    directoryKey: string;
    hiddenScope: LibraryHiddenScope;
    /** 當前頁籤 / section 的全部卡片（隱藏的也在）。 */
    items: LibraryHomeCard[];
    isLoading: boolean;
    emptyMessage: string;
    /** 本地 folders / albums / artists 的批次配置（其餘目錄沒有批次）。 */
    batchConfig?: LibraryDirectoryBatchConfig;
    /** 本地資料夾的目錄樹（給了就排成樹）。 */
    directoryTrees?: LibraryDirectoryNode[];
    declaredActions: LibraryDeclaredActions;
    isInteractive: boolean;
    accentColor: string;
    isDaylight: boolean;
    /** 開啟一張卡（Enter / 雙擊）：交給首頁動作控制器（私人 FM 直接播放，其餘開啟集合）。 */
    onOpen: (card: LibraryHomeCard) => void;
    /** 提示狀態由頁面持有（頁面級的按鍵在提示開著時讓路）。 */
    prompt: LibraryTuiPromptRequest | null;
    onPromptChange: (prompt: LibraryTuiPromptRequest | null) => void;
};

const toEntry = (card: LibraryHomeCard): LibraryTuiDirectoryEntry => ({ ...homeCardToDirectoryItem(card), card });

const LibraryTuiDirectory: React.FC<LibraryTuiDirectoryProps> = ({
    directoryKey,
    hiddenScope,
    items,
    isLoading,
    emptyMessage,
    batchConfig,
    directoryTrees,
    declaredActions,
    isInteractive,
    accentColor,
    isDaylight,
    onOpen,
    prompt,
    onPromptChange,
}) => {
    const { t } = useTranslation();
    const listRegionRef = useRef<HTMLDivElement>(null);
    const listRef = useListRef(null);

    // 顯示的就是開啟著的目錄：掛載、切 section 時開啟它（已經開啟著——例如剛從網格的 GridMap 切過來——就接著用）。
    useEffect(() => {
        useLibraryDirectorySessionStore.getState().openDirectory(directoryKey);
    }, [directoryKey]);

    const { query, setQuery, port: queryPort } = useLibraryDirectoryQuery(directoryKey);
    // 篩選框貼在列表區域上；會話裡已有篩選時首次可互動就把它帶出來（例如從 GridMap 切過來）。
    const isFiltering = useGridCommandFilter({
        isInteractive,
        port: queryPort,
        anchorRef: listRegionRef,
        reopenIfFiltered: true,
    });
    const committedQuery = useCommittedQuery(query);
    const { selectedIds, setSelected, toggleSelected, replaceSelection } = useLibraryDirectorySelection(directoryKey);
    const { visibilityMode, setVisibilityMode, toggleManageHidden } = useLibraryDirectoryVisibility(directoryKey);
    const { hiddenIds, toggleHidden } = useHiddenCollections(hiddenScope);

    const entries = useMemo(() => items.map(toEntry), [items]);
    const hasHideableItems = useMemo(() => entries.some(isHideableDirectoryItem), [entries]);
    const { displayItems, context } = useLibraryDirectoryScope({
        items: entries,
        hiddenIds,
        visibilityMode,
        query: committedQuery,
        selectedIds,
    });
    const { capabilities, run } = useLibraryDirectoryActions(batchConfig, context);

    const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<string>>(() => new Set());
    const rows = useMemo(() => resolveDirectoryRows({
        displayItems,
        trees: batchConfig?.selectionType === 'folders' ? directoryTrees : undefined,
        query: committedQuery,
        collapsedIds,
    }), [batchConfig?.selectionType, collapsedIds, committedQuery, directoryTrees, displayItems]);

    // 焦點按行 key 記（條目是 `item:${id}`，樹節點是 `node:${id}`）；找不到時落在第一行。
    const [focusedKey, setFocusedKey] = useState<string | null>(() => focusMemory.get(directoryKey) ?? null);
    const [focusKeyOwner, setFocusKeyOwner] = useState(directoryKey);
    if (focusKeyOwner !== directoryKey) {
        setFocusKeyOwner(directoryKey);
        setFocusedKey(focusMemory.get(directoryKey) ?? null);
    }
    const foundRow = focusedKey ? rows.findIndex(row => row.key === focusedKey) : -1;
    const focusedRow = rows.length === 0 ? -1 : Math.max(foundRow, 0);
    const focused: LibraryDirectoryRow<LibraryTuiDirectoryEntry> | undefined = rows[focusedRow];
    useEffect(() => {
        if (focused) focusMemory.set(directoryKey, focused.key);
    }, [directoryKey, focused]);

    const moveFocus = useCallback((resolve: (current: number) => number) => {
        if (rows.length === 0) return;
        const next = Math.max(0, Math.min(resolve(Math.max(focusedRow, 0)), rows.length - 1));
        setFocusedKey(rows[next]?.key ?? null);
    }, [focusedRow, rows]);
    const focusRow = useCallback((row: number) => moveFocus(() => row), [moveFocus]);

    const setExpanded = (row: LibraryDirectoryRow<LibraryTuiDirectoryEntry>, expanded: boolean) => {
        const nodeId = row.node?.id;
        if (!nodeId || !row.expandable) return;
        setCollapsedIds(current => {
            if (current.has(nodeId) === !expanded) return current;
            const next = new Set(current);
            if (expanded) next.delete(nodeId); else next.add(nodeId);
            return next;
        });
    };

    const openRow = (index: number) => {
        const row = rows[index];
        if (!row) return;
        focusRow(index);
        if (row.kind === 'item') onOpen(row.item.card);
        else setExpanded(row, !row.expanded);
    };

    /** 這一行代表的條目 id（條目是它自己；樹節點是子樹裡顯示著的全部條目）。 */
    const itemIdsOfRow = (row: LibraryDirectoryRow<LibraryTuiDirectoryEntry>): string[] => (
        row.kind === 'item'
            ? [String(row.item.id)]
            : resolveDirectoryNodeSelection(row.node.path, displayItems, new Set()).itemIds
    );

    const runBatch = useCallback((action: LibraryDirectoryBatchActionId, arg?: string) => {
        void run(action, arg);
    }, [run]);

    // Ctrl+Enter：有選中時播放 / 入隊選中的範圍，沒有時是焦點那一行（條目或樹節點的子樹）的全部歌。
    const playScope = (enqueue: boolean) => {
        if (!batchConfig || !focused) return;
        const action = enqueue ? 'enqueue' : 'play';
        if (context.items.length > 0) {
            runBatch(action);
            return;
        }
        const scope = resolveDirectoryBatchContext(displayItems, new Set(itemIdsOfRow(focused)));
        void runDirectoryBatchAction(batchConfig, action, scope);
    };

    const toggleFocusedSelection = () => {
        if (!batchConfig || !focused) return;
        const ids = itemIdsOfRow(focused);
        if (focused.kind === 'item') {
            toggleSelected(ids[0]);
        } else if (ids.length > 0) {
            const selection = resolveDirectoryNodeSelection(focused.node.path, displayItems, selectedIds);
            setSelected(ids, selection.state !== 'all');
        }
        moveFocus(index => index + 1);
    };

    const collapseFocused = () => {
        if (!focused) return;
        if (focused.expandable && focused.expanded) {
            setExpanded(focused, false);
            return;
        }
        if (focused.parentKey) setFocusedKey(focused.parentKey);
    };
    const expandFocused = () => {
        if (!focused?.expandable) return;
        if (!focused.expanded) setExpanded(focused, true);
        else moveFocus(index => index + 1);
    };

    const focusedTarget: LibraryDirectoryFocusedTarget | null = focused ? {
        hideable: focused.kind === 'item' && isHideableDirectoryItem(focused.item),
        rootPath: focused.node && focused.depth === 0 && !focused.node.ignored ? focused.node.rootPath : undefined,
        ignoredPath: focused.node?.ignored ? focused.node.path : undefined,
    } : null;

    const requestRemoveSelection = () => onPromptChange({
        kind: 'confirm',
        id: 'remove-selection',
        message: t('libraryTui.confirmRemoveSelection', { count: context.trackIds.length }),
    });
    const requestRemoveRoot = (rootPath: string) => onPromptChange({
        kind: 'confirm',
        id: `remove-root:${rootPath}`,
        message: t('libraryTui.confirmRemoveRoot', { path: rootPath }),
    });
    const requestCreatePlaylist = () => onPromptChange({
        kind: 'text',
        id: 'create-playlist',
        label: t('libraryTui.createPlaylistPrompt'),
    });

    const submitPrompt = async (value: string) => {
        if (!prompt || prompt.kind === 'rename' || prompt.kind === 'confirm-delete') return;
        if (prompt.kind === 'text') {
            const name = value.trim();
            if (!name) return;
            // 沒建成就留在提示裡（與網格的對話方塊一樣：只在成功之後關閉）。
            const result = await run('create-playlist', name);
            if (result.ok) onPromptChange(null);
            return;
        }
        onPromptChange(null);
        if (prompt.id === 'remove-selection') runBatch('remove');
        else if (prompt.id.startsWith('remove-root:')) runBatch('remove-root', prompt.id.slice('remove-root:'.length));
    };

    // 命令面板的目錄 surface：動作 = core 判定（與鍵盤、行內入口同源）∩ 這套 suite 宣告的首頁動作。
    const availableActions = filterDeclaredDirectorySurfaceActions(resolveDirectorySurfaceActions({
        capabilities,
        context,
        displayItemCount: displayItems.length,
        selectedItemCount: selectedIds.size,
        hasHideableItems,
        focused: focusedTarget,
    }), declaredActions);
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
                    runBatch('play');
                    return true;
                case 'enqueue-selection':
                    runBatch('enqueue');
                    return true;
                case 'create-playlist': {
                    const name = input?.trim();
                    if (!name) return false;
                    runBatch('create-playlist', name);
                    return true;
                }
                case 'remove-selection':
                    requestRemoveSelection();
                    return true;
                case 'select-all':
                    replaceSelection(displayItems.map(item => String(item.id)));
                    return true;
                case 'clear-selection':
                    replaceSelection([]);
                    return true;
                case 'manage-hidden':
                    toggleManageHidden();
                    return true;
                case 'toggle-hidden':
                    if (focused?.kind !== 'item') return false;
                    toggleHidden(focused.item);
                    return true;
                case 'rescan-root':
                    if (!focusedTarget?.rootPath) return false;
                    runBatch('rescan-root', focusedTarget.rootPath);
                    return true;
                case 'remove-root':
                    if (!focusedTarget?.rootPath) return false;
                    requestRemoveRoot(focusedTarget.rootPath);
                    return true;
                case 'clear-ignore':
                    if (!focusedTarget?.ignoredPath) return false;
                    runBatch('clear-ignore', focusedTarget.ignoredPath);
                    return true;
            }
            return false;
        },
    });

    const listHeight = listRegionRef.current?.clientHeight ?? 560;
    useLibraryTuiDirectoryKeys({
        isActive: isInteractive,
        isFiltering,
        isPromptOpen: prompt !== null,
        rowCount: rows.length,
        pageSize: Math.max(1, Math.floor(listHeight / LIBRARY_TUI_HOME_ROW_HEIGHT) - 1),
        moveFocus,
        onCollapse: collapseFocused,
        onExpand: expandFocused,
        onOpenFocused: () => openRow(focusedRow),
        onToggleSelect: toggleFocusedSelection,
        onSelectAll: () => {
            if (batchConfig) replaceSelection(displayItems.map(item => String(item.id)));
        },
        onPlayScope: playScope,
        // 先收起行內提示，再撤掉篩選詞，最後關閉目錄（丟掉選擇與管理隱藏檢視，重新開啟一個空會話）。
        onEscape: () => {
            if (prompt) {
                onPromptChange(null);
            } else if (query) {
                setQuery('');
            } else {
                const store = useLibraryDirectorySessionStore.getState();
                store.closeDirectory(directoryKey);
                store.openDirectory(directoryKey);
            }
        },
    });

    // 等 react-window 量好視口再定位：剛掛載（例如從網格切過來）時列表還沒有高度。
    useEffect(() => {
        if (focusedRow < 0) return;
        const frame = window.requestAnimationFrame(() => {
            listRef.current?.scrollToRow({ index: focusedRow, align: 'smart', behavior: 'instant' });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [focusedRow, rows.length, listRef]);

    const typeLabel = useCallback((type: string | undefined) => (
        type ? t(`libraryTui.itemType.${type}`, { defaultValue: type }) : ''
    ), [t]);
    const rowProps = useMemo<LibraryTuiHomeRowProps>(() => ({
        rows,
        displayItems,
        focusedRow,
        selectedIds,
        hiddenIds,
        showSelection: Boolean(batchConfig),
        accentBackground: colorWithAlpha(accentColor, isDaylight ? 0.16 : 0.22),
        accentColor,
        typeLabel,
        ignoredLabel: t('libraryTui.ignoredFolder'),
        hiddenLabel: t('libraryTui.hiddenMark'),
        hideLabel: t('libraryTui.hide'),
        unhideLabel: t('libraryTui.unhide'),
        onFocusRow: focusRow,
        onActivateRow: openRow,
        onToggleHidden: hasHideableItems ? toggleHidden : undefined,
    // openRow 每次渲染都是新函式，但它只讀當前的 rows 與回撥。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [accentColor, batchConfig, displayItems, focusRow, focusedRow, hasHideableItems, hiddenIds, isDaylight, rows, selectedIds, t, toggleHidden, typeLabel]);

    const pending = capabilities?.pending ?? null;
    const isManaging = visibilityMode !== 'browse';
    const emptyText = isLoading ? t('home.loadingLibrary') : query ? t('home.gridSearchNoResults') : emptyMessage;

    return (
        <div className="flex min-h-0 flex-1 flex-col" data-tui-directory={directoryKey}>
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-current/10 px-4 py-1 text-[12px]">
                <span className="opacity-50" data-tui-home-count>
                    {t('libraryTui.homeShown', { shown: displayItems.length, total: entries.length })}
                </span>
                {query ? <span data-tui-filter style={{ color: accentColor }}>{t('libraryTui.filter', { query })}</span> : null}
                {batchConfig && selectedIds.size > 0 ? (
                    <span data-tui-selection style={{ color: accentColor }}>
                        {t('libraryTui.homeSelection', { count: context.items.length, tracks: context.trackIds.length })}
                    </span>
                ) : null}
                {batchConfig && context.items.length > 0 ? (
                    <button type="button" data-tui-create-playlist onClick={requestCreatePlaylist} disabled={!capabilities?.canUseTracks} className="opacity-60 hover:opacity-100 disabled:opacity-30">
                        {`[${t('localMusic.createPlaylist')}]`}
                    </button>
                ) : null}
                {pending ? <span className="opacity-60" data-tui-busy>{t('libraryTui.homeBusy')}</span> : null}
                {isManaging ? (
                    <span className="flex items-center gap-x-2" data-tui-manage-hidden={visibilityMode}>
                        <span style={{ color: accentColor }}>{t('libraryTui.manageHidden')}:</span>
                        <button type="button" aria-pressed={visibilityMode === 'manage'} onClick={() => setVisibilityMode('manage')} className={visibilityMode === 'manage' ? 'font-bold' : 'opacity-60 hover:opacity-100'}>
                            {`[${t('libraryTui.manageShowAll')}]`}
                        </button>
                        <button type="button" aria-pressed={visibilityMode === 'manage-hidden-only'} onClick={() => setVisibilityMode('manage-hidden-only')} className={visibilityMode === 'manage-hidden-only' ? 'font-bold' : 'opacity-60 hover:opacity-100'}>
                            {`[${t('libraryTui.manageHiddenOnly')}]`}
                        </button>
                        <button type="button" onClick={() => setVisibilityMode('browse')} className="opacity-60 hover:opacity-100">
                            {`[${t('libraryTui.manageDone')}]`}
                        </button>
                    </span>
                ) : null}
            </div>
            <div className={`grid shrink-0 ${LIBRARY_TUI_HOME_COLUMNS} gap-x-3 border-b border-current/10 px-4 py-1 text-[11px] uppercase tracking-wider opacity-45`}>
                <span />
                <span />
                <span>{t('libraryTui.columnName')}</span>
                <span>{t('libraryTui.columnType')}</span>
                <span>{t('libraryTui.columnTracks')}</span>
                <span>{t('libraryTui.columnDescription')}</span>
                <span />
            </div>
            <div ref={listRegionRef} role="listbox" aria-label={directoryKey} className="relative min-h-0 flex-1">
                {rows.length === 0 ? (
                    <div className="px-4 py-6 text-[13px] opacity-50" data-tui-empty>{emptyText}</div>
                ) : (
                    <List
                        listRef={listRef}
                        rowCount={rows.length}
                        rowHeight={LIBRARY_TUI_HOME_ROW_HEIGHT}
                        rowComponent={LibraryTuiHomeRow}
                        rowProps={rowProps}
                        overscanCount={6}
                        className="custom-scrollbar"
                        style={{ height: '100%', width: '100%' }}
                    />
                )}
            </div>
            {prompt && (
                <LibraryTuiPrompt
                    key={prompt.kind === 'text' || prompt.kind === 'confirm' ? prompt.id : prompt.kind}
                    request={prompt}
                    pending={Boolean(pending)}
                    accentColor={accentColor}
                    onSubmit={value => void submitPrompt(value)}
                    onCancel={() => onPromptChange(null)}
                />
            )}
        </div>
    );
};

export default LibraryTuiDirectory;
