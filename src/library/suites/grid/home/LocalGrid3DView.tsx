import React from 'react';
import { useTranslation } from 'react-i18next';
import { FolderOpen, Loader2, Music, User, Disc3, RefreshCw } from 'lucide-react';
import DesktopGrid3DSurface, { DesktopGrid3DAction } from './DesktopGrid3DSurface';
import { LocalSong, Theme } from '../../../../types';
import type { GridViewCollectionDescriptor } from '../../../../components/app/home/gridViewCollectionAdapters';
import { useDebouncedFocusSync } from '../../../../hooks/useDebouncedFocusSync';
import type { GridMapBatchConfig } from '../directory/GridMap';
import type { LibraryDirectoryBatchController } from '../../../core/directory/directory.contract';
import type { LibraryLocalCatalogSnapshot } from '../../../core/home/home.contract';
import type { LibraryHomeActionsController, LibraryHomeListState, LibraryLocalDirectoryTreesResource } from '../../../core/home/homeModel.contract';
import type { LibraryDeclaredActions } from '../../../core/suite/suite.contract';
import type { LocalHomeRow, LocalHomeSectionKey } from '../../../core/home/localHomeModel';
import { resolveLocalHomeActions } from '../../../core/home/localHomeModel';
import { useLibraryHomeLocal, useLocalDirectoryTrees, useLocalHomeBatchConfig } from '../../../core/home/useLibraryHomeLocal';
import { useLibraryHomeActions } from '../../../core/home/useLibraryHomeActions';
import { useLibraryHomeListRegistration } from '../../../core/home/useLibraryHomeSurfaceRegistration';

// src/library/suites/grid/home/LocalGrid3DView.tsx
// Desktop-only local music Grid3D overview that opens GridView instead of legacy carousel details.
// 分組、section、卡片、匯入動作與資料夾樹都來自 Library Core 的首頁模型（core/home/localHomeModel、
// core/home/useLibraryHomeLocal、首頁動作控制器）；這裡只剩網格的展示：圖示、焦點記憶、檔案選擇框。

const SECTION_ICONS: Record<LocalHomeSectionKey, React.ReactNode> = {
    folders: <FolderOpen size={13} />,
    albums: <Disc3 size={13} />,
    artists: <User size={13} />,
};

const ACTION_ICONS: Record<string, React.ReactNode> = {
    'import-folder': <FolderOpen size={13} />,
    'refresh-folders': <RefreshCw size={13} />,
};

interface LocalGrid3DViewProps {
    localSongs: LocalSong[];
    /** 宿主的曲庫實體快照（與應用其它地方同一份，不再自己另讀一份）。 */
    localLibraryCatalog: LibraryLocalCatalogSnapshot;
    activeRow: LocalHomeRow;
    setActiveRow: (row: LocalHomeRow) => void;
    focusedFolderIndex: number;
    setFocusedFolderIndex: (index: number) => void;
    focusedAlbumIndex: number;
    setFocusedAlbumIndex: (index: number) => void;
    focusedArtistIndex: number;
    setFocusedArtistIndex: (index: number) => void;
    /** 首頁動作控制器（匯入資料夾、重新整理、開啟分組；宿主建立）。 */
    homeActions: LibraryHomeActionsController;
    /** 本地資料夾樹（首頁宿主持有，見 homeResources.localDirectoryTrees；換 suite 不重讀）。 */
    directoryTreesResource: LibraryLocalDirectoryTreesResource;
    /** 首頁模型算好的目錄會話 key（core/home/homeSources 的 resolveHomeDirectoryKey）。 */
    directoryKey: string;
    /** 網格 suite 宣告的首頁動作（交給 GridMap 的目錄 surface 取交集）。 */
    declaredHomeActions?: LibraryDeclaredActions;
    onOpenGridView?: (collection: GridViewCollectionDescriptor) => void;
    /** 批次動作控制器（宿主建立；規則在 core/directory/localDirectoryActions.service）。沒有時 GridMap 不提供批次。 */
    directoryActions?: LibraryDirectoryBatchController;
    theme: Theme;
    isDaylight: boolean;
    hasFloatingPlayer?: boolean;
    isInteractive?: boolean;
}

export const LocalGrid3DView: React.FC<LocalGrid3DViewProps> = ({
    localSongs,
    localLibraryCatalog,
    activeRow,
    setActiveRow,
    focusedFolderIndex,
    setFocusedFolderIndex,
    focusedAlbumIndex,
    setFocusedAlbumIndex,
    focusedArtistIndex,
    setFocusedArtistIndex,
    homeActions,
    directoryTreesResource,
    directoryKey,
    declaredHomeActions,
    onOpenGridView,
    directoryActions,
    theme,
    isDaylight,
    hasFloatingPlayer = false,
    isInteractive = true,
}) => {
    const { t } = useTranslation();
    const directoryTrees = useLocalDirectoryTrees(directoryTreesResource, localSongs);
    const local = useLibraryHomeLocal({ localSongs, catalog: localLibraryCatalog, activeRow });
    const { snapshot: actionState, importBusy } = useLibraryHomeActions(homeActions);

    const [localFolderIndex, setLocalFolderIndex] = useDebouncedFocusSync(focusedFolderIndex, setFocusedFolderIndex);
    const [localAlbumIndex, setLocalAlbumIndex] = useDebouncedFocusSync(focusedAlbumIndex, setFocusedAlbumIndex);
    const [localArtistIndex, setLocalArtistIndex] = useDebouncedFocusSync(focusedArtistIndex, setFocusedArtistIndex);
    const focus: Record<LocalHomeSectionKey, [number, (index: number) => void]> = {
        folders: [localFolderIndex, setLocalFolderIndex],
        albums: [localAlbumIndex, setLocalAlbumIndex],
        artists: [localArtistIndex, setLocalArtistIndex],
    };

    const activeSection = local.activeSection;
    const [activeFocusedIndex, setActiveFocusedIndex] = focus[activeSection.key];

    // 批次配置只裝配 section 與目錄樹；動作的規則（路徑規則、重新整理順序、pending 與重複提交）在 core 的控制器裡。
    // 刪除與恢復忽略目錄之後重讀目錄樹（core 的 useLocalHomeBatchConfig，TUI 的目錄列表用同一個）。
    const { trees } = directoryTrees;
    const localBatchConfig: GridMapBatchConfig | undefined = useLocalHomeBatchConfig({
        controller: directoryActions,
        selectionType: local.batchSelectionType,
        trees,
        reloadTrees: directoryTrees.reload,
        reloadAllTrees: directoryTrees.reloadAll,
    });

    const tabs: DesktopGrid3DAction[] = local.sections.map(section => ({
        id: section.key,
        label: section.label,
        icon: SECTION_ICONS[section.key],
        active: activeSection.row === section.row,
        onClick: () => setActiveRow(section.row),
    }));

    const runAction = (id: string) => {
        if (id === 'import-folder') void homeActions.importFolder();
        else if (id === 'refresh-folders') void homeActions.refreshFolders();
    };

    const localActions = resolveLocalHomeActions(actionState);
    const actions: DesktopGrid3DAction[] = localActions.map(action => ({
        id: action.id,
        label: t(action.labelKey),
        icon: action.pending ? <Loader2 size={13} className="animate-spin" /> : ACTION_ICONS[action.id],
        disabled: action.disabled,
        onClick: () => runAction(action.id),
        title: t(action.titleKey ?? action.labelKey),
    }));

    const isEmptyLibrary = directoryTrees.loaded && localSongs.length === 0 && trees.length === 0;

    // 首頁模型交給 core 的首頁 surface 控制程式碼（探針與以後的命令面板讀它，不讀元件樹）。
    useLibraryHomeListRegistration({
        enabled: !isEmptyLibrary,
        getState: (): LibraryHomeListState => ({
            tab: 'local',
            directoryKey,
            hiddenScope: 'local',
            sections: local.sections.map(section => ({ id: section.key, label: section.label, active: section.key === activeSection.key })),
            items: activeSection.cards,
            isLoading: false,
            actions: localActions.map(action => ({ id: action.id, label: t(action.labelKey), disabled: action.disabled })),
            batchSelectionType: localBatchConfig ? localBatchConfig.selectionType : null,
            ...(activeSection.key === 'folders' ? { directoryTrees: trees } : {}),
        }),
        setSection: id => {
            const section = local.sections.find(candidate => candidate.key === id);
            if (!section) return false;
            setActiveRow(section.row);
            return true;
        },
        runAction: id => {
            const action = localActions.find(candidate => candidate.id === id);
            if (!action || action.disabled) return false;
            runAction(id);
            return true;
        },
    });

    if (isEmptyLibrary) {
        const scanning = Boolean(actionState.scan?.active);
        return (
            <div className="w-full h-full flex flex-col items-center justify-center gap-4 opacity-60">
                <Music size={64} />
                <p className="text-lg">{t('localMusic.noLocalMusic')}</p>
                <button
                    onClick={() => void homeActions.importFolder()}
                    disabled={importBusy}
                    className="px-6 py-3 rounded-full transition-colors text-sm flex items-center gap-2 bg-white/10 hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {importBusy ? <Loader2 size={16} className="animate-spin" /> : <FolderOpen size={16} />}
                    {scanning ? t('options.scanning') : actionState.importingFolder ? t('localMusic.importing') : t('localMusic.importFolder')}
                </button>
            </div>
        );
    }

    return (
        <DesktopGrid3DSurface
            focusMemoryScope={JSON.stringify(['local', activeSection.key])}
            title={String(activeSection.label)}
            mapButtonLabel={t('home.allAlbums')}
            items={activeSection.cards}
            focusedIndex={activeFocusedIndex}
            onFocusedIndexChange={setActiveFocusedIndex}
            onSelect={(_, index) => {
                const group = activeSection.groups[index];
                if (group) {
                    homeActions.openLocalGroup(group, collection => onOpenGridView?.(collection));
                }
            }}
            tabs={tabs}
            actions={actions}
            emptyMessage={activeSection.emptyMessage}
            theme={theme}
            isDaylight={isDaylight}
            isInteractive={isInteractive}
            hasFloatingPlayer={hasFloatingPlayer}
            playlistVisibilityScope="local"
            directoryKey={directoryKey}
            declaredHomeActions={declaredHomeActions}
            batchConfig={localBatchConfig}
            ponderControls="local-grid-controls"
            gridMapPonderScope="local-grid-map-page"
        />
    );
};

export default LocalGrid3DView;
