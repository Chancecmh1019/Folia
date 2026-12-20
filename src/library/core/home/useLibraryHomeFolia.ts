import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalLibraryGroup, LocalSong } from '../../../types';
import type { FoliaPlaylistSummary } from '../../../types/foliaPlaylist';
import type { LibraryHomeCard } from './homeModel.contract';
import { buildFoliaHomeGroups } from './foliaHomeModel';
import { buildLocalHomeCards } from './localHomeModel';
import { getLocalCoverAssetUrl } from '../../../services/localCoverAssetUrl';
import { applyLocalCollectionCoverOverrides } from '../collection/cover/localCollectionCover';
import { useLocalCollectionCoverUrls } from '../collection/cover/useLocalCollectionCoverUrls';

// src/library/core/home/useLibraryHomeFolia.ts
// 首頁 Folia 組的模型：聚合歌單的分組與卡片（core/home/foliaHomeModel），設了自定義封面的換上那張
// （和本地歌單時期同一個鍵：歌單 id，所以遷來的歌單封面還在）。grid 與 Bravais 的 Folia 頁共用。

export type LibraryHomeFolia = {
    /** 「我喜歡的音樂」在最前；開啟集合時用。 */
    groups: LocalLibraryGroup[];
    cards: LibraryHomeCard[];
    /** 除「我喜歡的音樂」外的歌單數（調整歌單順序要至少兩張）。 */
    reorderableCount: number;
};

export const useLibraryHomeFolia = ({
    playlists,
    localSongs,
}: {
    playlists: readonly FoliaPlaylistSummary[];
    localSongs: readonly LocalSong[];
}): LibraryHomeFolia => {
    const { t } = useTranslation();
    const built = useMemo(() => buildFoliaHomeGroups(playlists, localSongs, t, getLocalCoverAssetUrl), [localSongs, playlists, t]);
    const coverOverrides = useLocalCollectionCoverUrls();
    const groups = useMemo(() => applyLocalCollectionCoverOverrides(built, coverOverrides), [built, coverOverrides]);
    return useMemo(() => ({
        groups,
        cards: buildLocalHomeCards(groups),
        reorderableCount: playlists.filter(playlist => !playlist.isFavorite).length,
    }), [groups, playlists]);
};
