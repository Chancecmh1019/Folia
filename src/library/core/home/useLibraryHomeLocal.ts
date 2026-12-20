import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalLibraryGroup, LocalSong } from '../../../types';
import type { LibraryDirectoryBatchConfig, LibraryDirectoryBatchController, LibraryDirectoryNode, LibraryDirectorySelectionType } from '../directory/directory.contract';
import type { LibraryLocalCatalogSnapshot } from './home.contract';
import type { LibraryHomeCard, LibraryLocalDirectoryTreesResource, LibraryLocalDirectoryTreesSnapshot } from './homeModel.contract';
import {
    buildLocalHomeCards,
    buildLocalHomeGroups,
    localBatchSelectionType,
    localHomeSectionOfRow,
    LOCAL_HOME_SECTIONS,
    type LocalHomeRow,
    type LocalHomeSectionKey,
} from './localHomeModel';
import { getLocalCoverAssetUrl } from '../../../services/localCoverAssetUrl';
import { applyLocalCollectionCoverOverrides } from '../collection/cover/localCollectionCover';
import { useLocalCollectionCoverUrls } from '../collection/cover/useLocalCollectionCoverUrls';

// src/library/core/home/useLibraryHomeLocal.ts
// 本地頁籤的模型：三組條目（core/home/localHomeModel，曲庫實體用宿主那份 catalog）、三個 section 的文案與卡片、
// 當前 section 與它的批次型別；以及本地資料夾樹（首頁宿主持有的 core/directory/localDirectoryTrees.service，跟著曲庫重讀）。
// 資料夾、專輯設了自定義封面的（core/collection/cover），分組與卡片帶的是那張封面。Folia 聚合歌單的列表在 useLibraryHomeFolia。

export type LibraryHomeLocalSection = {
    key: LocalHomeSectionKey;
    row: LocalHomeRow;
    label: string;
    emptyMessage: string;
    /** 這個 section 的分組（開啟集合時用）。 */
    groups: LocalLibraryGroup[];
    cards: LibraryHomeCard[];
};

export type LibraryHomeLocal = {
    sections: LibraryHomeLocalSection[];
    activeSection: LibraryHomeLocalSection;
    batchSelectionType: LibraryDirectorySelectionType | null;
};

export const useLibraryHomeLocal = ({
    localSongs,
    catalog,
    activeRow,
}: {
    localSongs: LocalSong[];
    /** 宿主的曲庫實體快照（與應用其它地方同一份；沒讀好時按歌曲的原始標籤分組）。 */
    catalog: LibraryLocalCatalogSnapshot;
    activeRow: number;
}): LibraryHomeLocal => {
    const { t } = useTranslation();
    const { ready, entities, assignments } = catalog;
    const builtGroups = useMemo(() => buildLocalHomeGroups(
        localSongs,
        t,
        ready ? { entities, assignments } : undefined,
        getLocalCoverAssetUrl,
    ), [assignments, entities, localSongs, ready, t]);
    // 自定義封面蓋在自動封面上：分組本身照舊按歌推出來，換封面不必重新分組。
    const coverOverrides = useLocalCollectionCoverUrls();
    const groups = useMemo(() => ({
        folders: applyLocalCollectionCoverOverrides(builtGroups.folders, coverOverrides),
        albums: applyLocalCollectionCoverOverrides(builtGroups.albums, coverOverrides),
        artists: builtGroups.artists,
    }), [builtGroups, coverOverrides]);

    const sections = useMemo<LibraryHomeLocalSection[]>(() => LOCAL_HOME_SECTIONS.map(section => {
        const sectionGroups = groups[section.key];
        return {
            key: section.key,
            row: section.row,
            label: t(section.labelKey) || (section.fallbackLabelKey ? t(section.fallbackLabelKey) : ''),
            emptyMessage: t(section.emptyKey),
            groups: sectionGroups,
            cards: buildLocalHomeCards(sectionGroups),
        };
    }), [groups, t]);

    const activeKey = localHomeSectionOfRow(activeRow).key;
    const activeSection = sections.find(section => section.key === activeKey) ?? sections[0];
    return {
        sections,
        activeSection,
        batchSelectionType: localBatchSelectionType(activeSection.key),
    };
};

/**
 * 本地資料夾樹：掛載時與曲庫變化時按當前曲庫 ensure（同一份曲庫讀過就不再讀）；reload 按當前曲庫、reloadAll
 * 讓服務自己讀曲庫（恢復忽略目錄之後用，與原先一致）。資源是首頁宿主的那一份（homeResources.localDirectoryTrees），
 * 換 suite 不重新讀；離開本地頁籤或首頁時宿主讓它作廢，回來重讀（原先是 LocalGrid3DView 的元件狀態）。
 */
export const useLocalDirectoryTrees = (
    resource: LibraryLocalDirectoryTreesResource,
    localSongs: LocalSong[],
): LibraryLocalDirectoryTreesSnapshot & {
    reload: () => Promise<void>;
    reloadAll: () => Promise<void>;
} => {
    // reload 讀最近一次渲染的曲庫（不是動作發起那一刻閉包裡的）：同時發起的讀取裡後發起的生效。
    const songsRef = useRef(localSongs);
    songsRef.current = localSongs;
    useEffect(() => {
        void resource.ensure(localSongs);
    }, [localSongs, resource]);
    const snapshot = useSyncExternalStore(resource.subscribe, resource.getSnapshot);
    return useMemo(() => ({
        ...snapshot,
        reload: () => resource.load(songsRef.current),
        reloadAll: () => resource.load(),
    }), [resource, snapshot]);
};

/**
 * 本地 section 的批次配置（網格的 GridMap 與 TUI 的目錄列表共用）：只裝配 section 型別、資料夾樹與動作控制器；
 * 動作的規則（路徑規則、重新整理順序、pending 與重複提交）在 core 的控制器裡。刪除與恢復忽略目錄之後重讀資料夾樹
 * （樹是首頁資源，在動作的 pending 期間補上）。沒有控制器或 section 不支援批次時為 undefined。
 */
export const useLocalHomeBatchConfig = ({
    controller,
    selectionType,
    trees,
    reloadTrees,
    reloadAllTrees,
}: {
    controller: LibraryDirectoryBatchController | undefined;
    selectionType: LibraryDirectorySelectionType | null;
    trees: LibraryDirectoryNode[];
    reloadTrees: () => Promise<void>;
    reloadAllTrees: () => Promise<void>;
}): LibraryDirectoryBatchConfig | undefined => useMemo(() => {
    if (!controller || !selectionType) return undefined;
    if (selectionType !== 'folders') return { selectionType, controller };
    return {
        selectionType,
        directoryTrees: trees,
        controller,
        afterAction: async action => {
            if (action === 'remove') {
                await reloadTrees();
            } else if (action === 'clear-ignore') {
                await reloadAllTrees();
            }
        },
    };
}, [controller, reloadAllTrees, reloadTrees, selectionType, trees]);
