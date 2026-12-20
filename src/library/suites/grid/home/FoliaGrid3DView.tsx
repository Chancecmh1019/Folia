import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, FileUp, Hash, ListMusic, ListPlus, Loader2, NotebookPen } from 'lucide-react';
import DesktopGrid3DSurface, { type DesktopGrid3DAction } from './DesktopGrid3DSurface';
import type { LocalSong, Theme } from '../../../../types';
import type { FoliaPlaylistSummary } from '../../../../types/foliaPlaylist';
import type { GridViewCollectionDescriptor } from '../../../../components/app/home/gridViewCollectionAdapters';
import { openFoliaPlaylistDialog } from '../../../../components/folia-playlists/foliaPlaylistDialogStore';
import { useDebouncedFocusSync } from '../../../../hooks/useDebouncedFocusSync';
import { useScratchpadStore } from '../../../../stores/useScratchpadStore';
import type { LibraryHomeActionsController, LibraryHomeListState } from '../../../core/home/homeModel.contract';
import type { LibraryDeclaredActions } from '../../../core/suite/suite.contract';
import { resolveFoliaHomeActions, type FoliaHomeActionId } from '../../../core/home/foliaHomeModel';
import { useLibraryHomeFolia } from '../../../core/home/useLibraryHomeFolia';
import { useLibraryHomeActions } from '../../../core/home/useLibraryHomeActions';
import { useLibraryHomeListRegistration } from '../../../core/home/useLibraryHomeSurfaceRegistration';
import { FOLIA_HOME_SECTIONS, isFoliaHomeSection, useFoliaHomeSectionStore, type FoliaHomeSection } from '../../../core/home/foliaHomeSection';
import { openSongNoteTag } from '../../../../components/song-notes/songNoteNavigation';
import { songNoteTagOfCard, useSongNoteTagCards } from '../../../../components/song-notes/useSongNoteTagCards';

// src/library/suites/grid/home/FoliaGrid3DView.tsx
// 網格首頁的 Folia 頁，兩個二級頁籤（core/home/foliaHomeSection，與 Bravais 共用一個選擇）：
// - 歌單：聚合歌單的卡片（「我喜歡的音樂」在最前），點開進集合頁（和以前的本地歌單同一條路）。右上角的動作：新建歌單、
//   調整歌單順序、匯入 M3U、開啟速記簿；對話方塊由 FoliaPlaylistDialogsHost 畫。
// - 標籤：速記簿「時刻」裡打的標籤，一個標籤一張卡，點開去「時刻」展開整頁的那一組；卡與卡之間的空隙更寬（使用者定，和歌單區分開）。
// 分組、卡片、動作都來自 core/home 的 Folia 模型與 song-notes 的標籤卡，這裡只剩圖示、焦點記憶、檔案選擇框。

const SECTION_ICONS: Record<FoliaHomeSection, React.ReactNode> = {
    playlists: <ListMusic size={13} />,
    tags: <Hash size={13} />,
};

/** 標籤頁籤卡與卡之間的空隙（px）：歌單的兩倍。 */
const TAG_CARD_GAP = 96;

const ACTION_ICONS: Record<FoliaHomeActionId, React.ReactNode> = {
    'folia-new-playlist': <ListPlus size={13} />,
    'folia-reorder-playlists': <ArrowUpDown size={13} />,
    'folia-import-playlist': <FileUp size={13} />,
    'folia-open-scratchpad': <NotebookPen size={13} />,
};

interface FoliaGrid3DViewProps {
    playlists: FoliaPlaylistSummary[];
    localSongs: LocalSong[];
    focusedIndex: number;
    setFocusedIndex: (index: number) => void;
    homeActions: LibraryHomeActionsController;
    directoryKey: string;
    declaredHomeActions?: LibraryDeclaredActions;
    onOpenGridView?: (collection: GridViewCollectionDescriptor) => void;
    theme: Theme;
    isDaylight: boolean;
    hasFloatingPlayer?: boolean;
    isInteractive?: boolean;
}

export const FoliaGrid3DView: React.FC<FoliaGrid3DViewProps> = ({
    playlists,
    localSongs,
    focusedIndex,
    setFocusedIndex,
    homeActions,
    directoryKey,
    declaredHomeActions,
    onOpenGridView,
    theme,
    isDaylight,
    hasFloatingPlayer = false,
    isInteractive = true,
}) => {
    const { t } = useTranslation();
    const playlistFileInputRef = useRef<HTMLInputElement>(null);
    const folia = useLibraryHomeFolia({ playlists, localSongs });
    const section = useFoliaHomeSectionStore(state => state.section);
    const setSection = useFoliaHomeSectionStore(state => state.setSection);
    const onTags = section === 'tags';
    const tagCards = useSongNoteTagCards(onTags);
    // 標籤頁籤自己的焦點位置（不和歌單的混在一起）。
    const [tagIndex, setTagIndex] = useState(0);
    const { snapshot: actionState } = useLibraryHomeActions(homeActions);
    const [localIndex, setLocalIndex] = useDebouncedFocusSync(focusedIndex, setFocusedIndex);

    const runAction = (id: string) => {
        if (id === 'folia-new-playlist') openFoliaPlaylistDialog('create');
        else if (id === 'folia-reorder-playlists') openFoliaPlaylistDialog('reorder');
        else if (id === 'folia-import-playlist') playlistFileInputRef.current?.click();
        else if (id === 'folia-open-scratchpad') useScratchpadStore.getState().setOpen(true);
    };
    // 標籤頁籤只留「開啟速記簿」（新建、排序、匯入是歌單的事）。
    const foliaActions = resolveFoliaHomeActions({ reorderableCount: folia.reorderableCount, importingPlaylist: actionState.importingPlaylist })
        .filter(action => !onTags || action.id === 'folia-open-scratchpad');
    const tabs: DesktopGrid3DAction[] = FOLIA_HOME_SECTIONS.map(entry => ({
        id: entry.key,
        label: t(entry.labelKey),
        icon: SECTION_ICONS[entry.key],
        active: entry.key === section,
        onClick: () => setSection(entry.key),
    }));
    const items = onTags ? tagCards : folia.cards;
    const actions: DesktopGrid3DAction[] = foliaActions.map(action => ({
        id: action.id,
        label: t(action.labelKey),
        icon: action.pending ? <Loader2 size={13} className="animate-spin" /> : ACTION_ICONS[action.id],
        disabled: action.disabled,
        onClick: () => runAction(action.id),
        title: t(action.titleKey ?? action.labelKey),
    }));

    useLibraryHomeListRegistration({
        enabled: true,
        getState: (): LibraryHomeListState => ({
            tab: 'folia',
            directoryKey: onTags ? `${directoryKey}:tags` : directoryKey,
            hiddenScope: 'local',
            sections: FOLIA_HOME_SECTIONS.map(entry => ({ id: entry.key, label: t(entry.labelKey), active: entry.key === section })),
            items,
            isLoading: false,
            actions: foliaActions.map(action => ({ id: action.id, label: t(action.labelKey), disabled: action.disabled })),
            batchSelectionType: null,
        }),
        setSection: id => {
            if (!isFoliaHomeSection(id)) return false;
            setSection(id);
            return true;
        },
        runAction: id => {
            const action = foliaActions.find(candidate => candidate.id === id);
            if (!action || action.disabled) return false;
            runAction(id);
            return true;
        },
        importPlaylistFile: async file => (await homeActions.importPlaylistFile(file)).ok,
    });

    return (
        <>
            <input
                ref={playlistFileInputRef}
                type="file"
                accept=".m3u,.m3u8,.json,audio/x-mpegurl,application/vnd.apple.mpegurl,application/json"
                className="hidden"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void homeActions.importPlaylistFile(file);
                }}
            />
            <DesktopGrid3DSurface
                focusMemoryScope={JSON.stringify(onTags ? ['folia', 'tags'] : ['folia'])}
                title={t(onTags ? 'home.foliaSectionTags' : 'home.foliaTitle')}
                mapButtonLabel={t('home.allAlbums')}
                items={items}
                focusedIndex={onTags ? tagIndex : localIndex}
                onFocusedIndexChange={onTags ? setTagIndex : setLocalIndex}
                onSelect={(_, index) => {
                    const tagKey = onTags ? songNoteTagOfCard(tagCards[index] ?? {}) : null;
                    if (tagKey) {
                        openSongNoteTag(tagKey);
                        return;
                    }
                    const group = folia.groups.at(index);
                    if (group) homeActions.openLocalGroup(group, collection => onOpenGridView?.(collection));
                }}
                tabs={tabs}
                tabsLabel={t('home.foliaTab')}
                actions={actions}
                cardGap={onTags ? TAG_CARD_GAP : undefined}
                emptyMessage={t(onTags ? 'home.foliaTagsEmpty' : 'home.foliaEmpty')}
                theme={theme}
                isDaylight={isDaylight}
                isInteractive={isInteractive}
                hasFloatingPlayer={hasFloatingPlayer}
                playlistVisibilityScope="local"
                directoryKey={onTags ? `${directoryKey}:tags` : directoryKey}
                declaredHomeActions={declaredHomeActions}
            />
        </>
    );
};

export default FoliaGrid3DView;
