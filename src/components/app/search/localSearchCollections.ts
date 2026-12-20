import type { TFunction } from 'i18next';
import type { LocalLibraryGroup, LocalSong } from '../../../types';
import type { FoliaPlaylistSummary } from '../../../types/foliaPlaylist';
import type { ProviderArtistSummary } from '../../../types/onlineMusic';
import type { LocalGridViewCollectionDescriptor } from '../../../library/core/collection/collection.contract';
import type { LocalLibraryDisplayCatalog } from '../../../services/playbackAdapters';
import { buildLocalHomeGroups, type LocalHomeGroups } from '../../../library/core/home/localHomeModel';
import { buildFoliaHomeGroups } from '../../../library/core/home/foliaHomeModel';
import { applyLocalCollectionCoverOverrides } from '../../../library/core/collection/cover/localCollectionCover';
import { localCollectionCovers } from '../../../library/core/collection/cover/localCollectionCovers.service';
import { getLocalCoverAssetUrl } from '../../../services/localCoverAssetUrl';
import { buildLocalLibraryIndex, followEntityRedirect } from '../../../utils/localLibraryIndex';
import { createLocalGridViewCollection } from '../home/gridViewCollectionAdapters';

// src/components/app/search/localSearchCollections.ts
// 搜尋頁「本地」來源的專輯、歌單從哪來：專輯與首頁本地頁籤同一套分組（buildLocalHomeGroups），歌單是 Folia 的聚合歌單
// （本地歌單已經並進 Folia 歌單，首頁 Folia 組同一套分組 buildFoliaHomeGroups），都同樣換上自定義封面，開啟時就是同一張
// 集合頁。專輯另外帶上專輯歌手（按歌手名也能搜到，結果行有副標題）。
// 分組到第一次搜本地專輯或歌單時才算，同一份曲庫資料只算一次。

/** 曲庫目錄讀好之前 ready 是 false：那時按歌曲的原始標籤分組，和首頁一樣。 */
type LocalSearchCatalog = LocalLibraryDisplayCatalog & { ready?: boolean };

/**
 * 每首歌的歌手（跟隨合併後的歌手實體），一次建好給所有專輯用。
 * 與 gridViewCollectionAdapters 的 resolveLocalAlbumArtists 同一口徑；那個一張專輯掃一遍全部歸屬，這裡要算整個曲庫。
 */
const buildSongArtists = (catalog: LocalLibraryDisplayCatalog): Map<string, ProviderArtistSummary[]> => {
    const index = buildLocalLibraryIndex(catalog.entities, catalog.assignments);
    const songArtists = new Map<string, ProviderArtistSummary[]>();
    catalog.assignments.forEach(assignment => {
        const artists: ProviderArtistSummary[] = [];
        assignment.artistEntityIds.forEach(artistEntityId => {
            const activeArtistId = followEntityRedirect(artistEntityId, index.entitiesById);
            const artistEntity = activeArtistId ? index.entitiesById.get(activeArtistId) : undefined;
            if (!artistEntity || artistEntity.kind !== 'artist') return;
            artists.push({ id: artistEntity.id, entityId: artistEntity.id, name: artistEntity.displayName });
        });
        if (artists.length) songArtists.set(assignment.songId, artists);
    });
    return songArtists;
};

const albumArtistsOf = (songIds: string[], songArtists: Map<string, ProviderArtistSummary[]>) => {
    const seen = new Set<string>();
    const artists: ProviderArtistSummary[] = [];
    songIds.forEach(songId => songArtists.get(songId)?.forEach(artist => {
        const key = String(artist.id);
        if (seen.has(key)) return;
        seen.add(key);
        artists.push(artist);
    }));
    return artists;
};

/** 給搜尋登記的讀取函式（setLocalSearchCollectionsReader）：讀本地專輯或歌單的集合描述。 */
export const createLocalSearchCollectionsReader = ({
    localSongs,
    localPlaylists,
    catalog,
    t,
}: {
    localSongs: LocalSong[];
    /** Folia 聚合歌單的摘要（App 裡的 localPlaylists）。 */
    localPlaylists: readonly FoliaPlaylistSummary[];
    catalog: LocalSearchCatalog;
    t: TFunction;
}) => {
    const catalogReady = catalog.ready !== false;
    let groups: LocalHomeGroups | null = null;
    let playlistGroups: LocalLibraryGroup[] | null = null;
    let songArtists: Map<string, ProviderArtistSummary[]> | null = null;
    // 自定義封面可能在兩次搜尋之間換過：快照換了才重新套一遍。
    let albums: { overrides: ReadonlyMap<string, string>; list: LocalGridViewCollectionDescriptor[] } | null = null;
    return (kind: 'album' | 'playlist'): LocalGridViewCollectionDescriptor[] => {
        const overrides = localCollectionCovers.getSnapshot();
        if (kind === 'playlist') {
            playlistGroups ??= buildFoliaHomeGroups(localPlaylists, localSongs, t, getLocalCoverAssetUrl);
            return applyLocalCollectionCoverOverrides(playlistGroups, overrides).map(createLocalGridViewCollection);
        }
        groups ??= buildLocalHomeGroups(
            localSongs,
            t,
            catalogReady ? { entities: catalog.entities, assignments: catalog.assignments } : undefined,
            getLocalCoverAssetUrl,
        );
        if (albums?.overrides !== overrides) {
            if (catalogReady) songArtists ??= buildSongArtists(catalog);
            const artistsBySong = songArtists;
            albums = {
                overrides,
                list: applyLocalCollectionCoverOverrides(groups.albums, overrides).map(group => {
                    const descriptor = createLocalGridViewCollection(group);
                    const artists = artistsBySong ? albumArtistsOf(descriptor.songIds, artistsBySong) : [];
                    return artists.length ? { ...descriptor, artists } : descriptor;
                }),
            };
        }
        return albums.list;
    };
};
