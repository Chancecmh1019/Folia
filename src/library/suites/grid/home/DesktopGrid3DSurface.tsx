import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Map as MapIcon } from 'lucide-react';
import GridMap, { type GridMapBatchConfig } from '../directory/GridMap';
import { Theme } from '../../../../types';
import { Grid3DSlider, Grid3DSliderItem } from './Grid3DSlider';
import { GridViewTabs, gridChromeClassesFor } from './GridViewTabs';
import { filterDirectoryByVisibility, resolveSourceDirectoryIndex, resolveVisibleDirectoryIndex } from '../../../core/directory/directoryVisibility';
import type { LibraryHiddenScope } from '../../../core/directory/directory.contract';
import type { LibraryDeclaredActions } from '../../../core/suite/suite.contract';
import { useHiddenCollections } from '../../../core/collection/useHiddenCollections';
import { DEFAULT_DIRECTORY_SESSION_ID, hasDirectorySessionState } from '../../../core/directory/directorySession';
import { homeCardToDirectoryItem } from '../../../core/directory/directoryItems';
import { getLibraryDirectorySession, useLibraryDirectorySessionStore } from '../../../core/directory/useLibraryDirectorySessionStore';
import { useHomeCardPosition } from '../../../../hooks/useHomeCardPosition';

// src/library/suites/grid/home/DesktopGrid3DSurface.tsx
// Shared desktop home surface that keeps Grid3D slider and GridMap controls visually consistent.

export interface DesktopGrid3DAction {
    id: string;
    label: React.ReactNode;
    icon?: React.ReactNode;
    onClick: () => void;
    active?: boolean;
    disabled?: boolean;
    title?: string;
}

interface DesktopGrid3DSurfaceProps {
    focusMemoryScope?: string;
    title: string;
    mapButtonLabel: string;
    items: Grid3DSliderItem[];
    focusedIndex: number;
    onFocusedIndexChange: (index: number) => void;
    onSelect: (item: Grid3DSliderItem, index: number) => void;
    tabs?: DesktopGrid3DAction[];
    /** 二級頁籤那一組的讀屏名。 */
    tabsLabel?: string;
    actions?: DesktopGrid3DAction[];
    isInteractive?: boolean;
    isLoading?: boolean;
    emptyMessage?: string;
    theme: Theme;
    isDaylight: boolean;
    hasFloatingPlayer?: boolean;
    /** 隱藏項的作用域（隱藏表與規則在 core：useHiddenCollectionsStore / directoryVisibility）。 */
    playlistVisibilityScope?: LibraryHiddenScope;
    /** 這個列表的目錄會話 key（core/directory/directorySession 的 directoryKey）：GridMap 的篩選與批選存在這裡。 */
    directoryKey?: string;
    /** 網格 suite 宣告的首頁動作（交給 GridMap 的目錄 surface 取交集）。 */
    declaredHomeActions?: LibraryDeclaredActions;
    batchConfig?: GridMapBatchConfig;
    ponderControls?: 'local-grid-controls';
    gridMapPonderScope?: 'local-grid-map-page';
    /** 卡與卡之間的空隙（px），預設照滑軌自己的。 */
    cardGap?: number;
}

export const DesktopGrid3DSurface: React.FC<DesktopGrid3DSurfaceProps> = ({
    focusMemoryScope,
    title,
    mapButtonLabel,
    items,
    focusedIndex: legacyFocusedIndex,
    onFocusedIndexChange: onLegacyFocusedIndexChange,
    onSelect,
    tabs = [],
    tabsLabel,
    actions = [],
    isInteractive = true,
    isLoading = false,
    emptyMessage,
    theme,
    isDaylight,
    hasFloatingPlayer = false,
    playlistVisibilityScope = 'default',
    directoryKey = DEFAULT_DIRECTORY_SESSION_ID,
    declaredHomeActions,
    batchConfig,
    ponderControls,
    gridMapPonderScope,
    cardGap,
}) => {
    // GridMap 就是網格里「開啟著的目錄」（core 的目錄會話 store 記著開啟的是哪個，見 useLibraryDirectorySessionStore）：
    // 開啟地圖 = openDirectory，關掉地圖 = closeDirectory（退場動畫結束之後：地圖還在淡出，篩選結果不能先跳回全部；
    // 關掉時的 key 記下來，退場期間換了 section 也關對的那個）。掛載不算開啟、解除安裝不算關閉——換 suite 解除安裝網格時
    // 會話留給下一套 suite。掛載時這個目錄若已經開啟著、會話裡有篩選 / 選擇 / 管理隱藏檢視（例如剛從 TUI 切過來），
    // 地圖直接開著把它們顯示出來；開啟著卻是空會話就當它關了（網格里地圖關著）。
    const [showGridMap, setShowGridMap] = useState(() => {
        const { openDirectoryKey } = useLibraryDirectorySessionStore.getState();
        return openDirectoryKey === directoryKey && hasDirectorySessionState(getLibraryDirectorySession(directoryKey));
    });
    const closingDirectoryKeyRef = useRef<string | null>(null);
    useEffect(() => {
        const { openDirectoryKey, closeDirectory } = useLibraryDirectorySessionStore.getState();
        if (!showGridMap && openDirectoryKey === directoryKey) closeDirectory(directoryKey);
        // 只在掛載時對一次（之後的開關都經下面的回撥）。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // 地圖開著時換了目錄（切 section）：新目錄成為開啟著的那個（之前的隨之關掉，與原先換 key 丟篩選一致）。
    useEffect(() => {
        if (showGridMap) useLibraryDirectorySessionStore.getState().openDirectory(directoryKey);
    }, [directoryKey, showGridMap]);
    const openGridMap = useCallback(() => {
        const store = useLibraryDirectorySessionStore.getState();
        // 退場還沒結束就重新開啟：上一次的關閉照樣算數（會話丟掉，新地圖從空會話開始）。
        if (closingDirectoryKeyRef.current) store.closeDirectory(closingDirectoryKeyRef.current);
        closingDirectoryKeyRef.current = null;
        store.openDirectory(directoryKey);
        setShowGridMap(true);
    }, [directoryKey]);
    const closeGridMap = useCallback(() => {
        closingDirectoryKeyRef.current = directoryKey;
        setShowGridMap(false);
    }, [directoryKey]);
    const handleGridMapExitComplete = useCallback(() => {
        const closedKey = closingDirectoryKeyRef.current;
        closingDirectoryKeyRef.current = null;
        if (closedKey) useLibraryDirectorySessionStore.getState().closeDirectory(closedKey);
    }, []);
    const chrome = gridChromeClassesFor(isDaylight);
    const { hiddenIds: hiddenPlaylistIds, toggleHidden: togglePlaylistHidden } = useHiddenCollections(playlistVisibilityScope);
    const { focusedIndex, onFocusedIndexChange } = useHomeCardPosition(
        focusMemoryScope, items, legacyFocusedIndex, onLegacyFocusedIndexChange, isLoading,
    );

    const visibleItems = useMemo(
        () => filterDirectoryByVisibility(items, hiddenPlaylistIds, 'browse'),
        [hiddenPlaylistIds, items],
    );
    const visibleFocusedIndex = useMemo(
        () => resolveVisibleDirectoryIndex(items, visibleItems, focusedIndex),
        [focusedIndex, items, visibleItems],
    );

    const handleVisibleFocusedIndexChange = (index: number) => {
        const sourceIndex = resolveSourceDirectoryIndex(items, visibleItems, index);
        if (sourceIndex >= 0) onFocusedIndexChange(sourceIndex);
    };

    const handleVisibleSelect = (item: Grid3DSliderItem, index: number) => {
        const sourceIndex = items.indexOf(item);
        if (sourceIndex >= 0) onFocusedIndexChange(sourceIndex);
        onSelect(item, sourceIndex >= 0 ? sourceIndex : index);
    };

    return (
        <div data-ponder-page-scope="grid-page" className="w-full h-full min-h-0 flex flex-col justify-center relative">
            {/* One row under the home header, on the header's own max-w-7xl grid so it shares its
                centre line: the second-level capsule (the map of all cards, then the collection
                types) sits right under the header's view capsule, the library actions on the right
                under the search box. The row itself lets clicks through to the grid; only the
                controls take them. */}
            <div className="pointer-events-none absolute inset-x-0 top-2 z-10">
                <div className="mx-auto grid w-full max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 md:px-8">
                    <div />
                    <div className="flex justify-center">
                        {(!isLoading || tabs.length > 0) && (
                            <GridViewTabs
                                tabs={tabs}
                                isDaylight={isDaylight}
                                onOpenMap={isLoading ? undefined : openGridMap}
                                mapLabel={mapButtonLabel}
                                mapIcon={<MapIcon size={13} />}
                                ponderId={ponderControls}
                                label={tabsLabel}
                            />
                        )}
                    </div>

                    <div className="flex min-w-0 justify-end">
                        {actions.length > 0 && (
                            <div data-ponder={ponderControls} className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
                                {actions.map(action => (
                                    <button
                                        key={action.id}
                                        onClick={action.onClick}
                                        disabled={action.disabled}
                                        title={action.title}
                                        className={`flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium backdrop-blur-md transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${chrome.pill} ${
                                            action.active ? chrome.strongText : chrome.softText
                                        }`}
                                    >
                                        {action.icon}
                                        <span className="whitespace-nowrap">{action.label}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <Grid3DSlider
                key={focusMemoryScope}
                items={visibleItems}
                focusedIndex={visibleFocusedIndex}
                onFocusedIndexChange={handleVisibleFocusedIndexChange}
                onSelect={handleVisibleSelect}
                isInteractive={isInteractive && !showGridMap}
                isLoading={isLoading}
                emptyMessage={emptyMessage}
                isDaylight={isDaylight}
                hasFloatingPlayer={hasFloatingPlayer}
                cardGap={cardGap}
            />

            <AnimatePresence onExitComplete={handleGridMapExitComplete}>
                {showGridMap && (
                    <GridMap
                        directoryKey={directoryKey}
                        declaredHomeActions={declaredHomeActions}
                        title={title}
                        // 資料夾卡的描述是它的名稱（路徑）——虛擬的「全部歌曲」也一樣，標題下一行照舊是
                        // 「All Songs / 全部歌曲」。path 只給真實資料夾（契約：虛擬條目沒有路徑）；GridMap 的卡片
                        // 按 resolveGridMapFolderLabel 把虛擬資料夾的名稱放在路徑的位置（含「本目錄 N 首」）。
                        // 規則在 core/directory/directoryItems，TUI 的目錄列表用同一條。
                        items={items.map(item => ({
                            ...homeCardToDirectoryItem({
                                ...item,
                                name: typeof item.name === 'string' || typeof item.name === 'number' ? String(item.name) : '',
                            }),
                            rawCollection: item,
                        }))}
                        initialFocusedIndex={focusedIndex}
                        onBack={closeGridMap}
                        onSelectCollection={(_, index) => {
                            closeGridMap();
                            onFocusedIndexChange(index);
                        }}
                        onActivateCollection={(collection, index) => {
                            closeGridMap();
                            onFocusedIndexChange(index);
                            onSelect(collection, index);
                        }}
                        isInteractive={isInteractive}
                        theme={theme}
                        isDaylight={isDaylight}
                        hiddenIds={hiddenPlaylistIds}
                        onTogglePlaylistHidden={togglePlaylistHidden}
                        batchConfig={batchConfig}
                        ponderPageScope={gridMapPonderScope}
                    />
                )}
            </AnimatePresence>
        </div>
    );
};

export default DesktopGrid3DSurface;
