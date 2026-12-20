import type { TFunction } from 'i18next';
import type { UnifiedSong } from '../../types';
import type { FoliaPlaylistSummary } from '../../types/foliaPlaylist';
import type { LocalGridViewCollectionDescriptor } from '../core/collection/collection.contract';
import type { LibraryMutationPort, LibraryPlaylistOption } from '../core/shared/ports.contract';
import { deleteFolderSongs, resyncAllFolders, resyncFolder } from '../../services/localMusicService';
import { deleteFoliaPlaylist, removeFoliaPlaylistEntries, renameFoliaPlaylist } from '../../services/foliaPlaylist/foliaPlaylistService';
import { getNavidromeConfig, navidromeApi } from '../../services/navidromeService';
import { isLocalGridViewCollection } from '../../components/app/home/gridViewCollectionAdapters';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import { FAVORITE_ALBUMS_CHANGED_EVENT } from './useLibraryHomeResources';
import { useExploreFeedStore } from '../../stores/useExploreFeedStore';
import { localCollectionCoverKey } from '../core/collection/cover/localCollectionCover';
import { localCollectionCovers } from '../core/collection/cover/localCollectionCovers.service';
import { openFoliaExportDialog, openFoliaTransferDialog } from '../../components/folia-playlists/foliaPlaylistDialogStore';

// src/library/app/createLibraryMutationPort.ts
// 把首頁 surface 上的來源動作裝配成 Library Core 的變更埠：本地曲庫與 Navidrome 的讀寫、
// 宿主掛載的對話方塊（實體編輯、整理、匹配、集合封面、歌單排序）、賬戶重新整理與應用內通知。實現原樣搬自 GridViewOverlayHost 的 sourceActions，
// 行為不變；線上集合的變更不在這裡（控制器經由 omni 完成）。

type MutationSurface = Pick<
    HomeSurfaceProps,
    | 'onRefreshLocalSongs'
    | 'onRefreshUser'
    | 'onStatusMessage'
    | 'localPlaylists'
    | 'localSongs'
>;

export type LibraryMutationPortDialogs = {
    reorderPlaylist: (playlist: FoliaPlaylistSummary) => void;
    editEntity: (entityId: string) => void;
    editCover: (collection: LocalGridViewCollectionDescriptor) => void;
    organizeFolder: (collection: LocalGridViewCollectionDescriptor) => void;
    matchSong: (songId: string) => void;
};

export const createLibraryMutationPort = ({
    surface,
    dialogs,
    navidromePlaylists,
    refreshNavidromePlaylists,
}: {
    surface: MutationSurface;
    t: TFunction;
    dialogs: LibraryMutationPortDialogs;
    navidromePlaylists: LibraryPlaylistOption[];
    refreshNavidromePlaylists: () => Promise<void>;
}): LibraryMutationPort => ({
    local: {
        refresh: surface.onRefreshLocalSongs,
        editEntity: async (entityId) => dialogs.editEntity(entityId),
        editCover: async (collection) => dialogs.editCover(collection),
        organizeFolder: async (collection) => {
            if (isLocalGridViewCollection(collection) && collection.type === 'folder' && !collection.isVirtual) {
                dialogs.organizeFolder(collection);
            }
        },
        matchSong: async (songId) => dialogs.matchSong(songId),
        resyncFolder: async (collection) => {
            const importedSongs = await resyncFolder(collection.name);
            if (importedSongs !== null) {
                await surface.onRefreshLocalSongs();
            }
        },
        resyncAllFolders: async () => {
            const importedSongs = await resyncAllFolders();
            if (importedSongs !== null) {
                await surface.onRefreshLocalSongs();
            }
        },
        deleteFolder: async (collection) => {
            await deleteFolderSongs(collection.name);
            surface.onRefreshLocalSongs();
        },
        renamePlaylist: async (playlistId, name) => {
            await renameFoliaPlaylist(playlistId, name);
            surface.onRefreshLocalSongs();
        },
        deletePlaylist: async (playlistId) => {
            if (!await deleteFoliaPlaylist(playlistId)) {
                await surface.onRefreshLocalSongs();
                return;
            }
            // 歌單 id 不會再出現：它的自定義封面一併刪掉（失敗只記一行，歌單已經刪了）。
            const coverKey = localCollectionCoverKey({ type: 'playlist', id: playlistId, playlistId });
            if (coverKey) {
                void localCollectionCovers.clear(coverKey).catch(error => (
                    console.warn('[LocalCollectionCover] Failed to remove the cover of a deleted playlist:', error)
                ));
            }
            surface.onRefreshLocalSongs();
        },
        reorderPlaylist: (playlistId) => {
            const playlist = surface.localPlaylists.find(item => item.id === playlistId);
            if (playlist) dialogs.reorderPlaylist(playlist);
        },
        // 只是開啟宿主的匯出對話方塊（選儲存格式：JSON 是全的，M3U8 只裝得下本地檔案），下載與提示都在那裡。
        exportPlaylist: (playlistId) => {
            if (surface.localPlaylists.some(item => item.id === playlistId)) openFoliaExportDialog(playlistId);
        },
        removePlaylistSongs: async (playlistId, entryKeys) => {
            await removeFoliaPlaylistEntries(playlistId, entryKeys);
        },
    },
    // 轉存與從原歌單更新：只是開啟宿主的對話方塊（FoliaTransferDialog），讀原歌單、問音源、寫歌單都在那裡。
    folia: {
        saveCollection: collection => openFoliaTransferDialog({ mode: 'save', collection }),
        refreshFromOrigin: playlistId => openFoliaTransferDialog({ mode: 'refresh', playlistId }),
        hasOrigin: playlistId => Boolean(surface.localPlaylists.find(item => item.id === playlistId)?.origin),
    },
    navidrome: {
        availablePlaylists: navidromePlaylists,
        addToPlaylist: async (playlistId, songs) => {
            const config = getNavidromeConfig();
            if (!config) return;

            await navidromeApi.updatePlaylist(config, String(playlistId), {
                songIdsToAdd: songs
                    .map(song => (song as UnifiedSong).navidromeData?.id)
                    .filter((id): id is string => Boolean(id)),
            });
            await refreshNavidromePlaylists();
        },
        createPlaylist: async (name, songs) => {
            const config = getNavidromeConfig();
            if (!config) return;

            await navidromeApi.createPlaylist(
                config,
                name,
                songs
                    .map(song => (song as UnifiedSong).navidromeData?.id)
                    .filter((id): id is string => Boolean(id))
            );
            await refreshNavidromePlaylists();
        },
        renamePlaylist: async (playlistId, name) => {
            const config = getNavidromeConfig();
            if (!config) return;

            await navidromeApi.updatePlaylist(config, playlistId, { name });
            await refreshNavidromePlaylists();
        },
        deletePlaylist: async (playlistId) => {
            const config = getNavidromeConfig();
            if (!config) return;

            await navidromeApi.deletePlaylist(config, playlistId);
            await refreshNavidromePlaylists();
        },
        removePlaylistSongs: async (playlistId, rawIndexes) => {
            const config = getNavidromeConfig();
            if (!config) return;

            await navidromeApi.updatePlaylist(config, playlistId, {
                songIndexesToRemove: rawIndexes,
            });
        },
    },
    onCollectionMutated: surface.onRefreshUser,
    statusMessage: surface.onStatusMessage,
    notifyFavoriteAlbumsChanged: () => {
        window.dispatchEvent(new CustomEvent(FAVORITE_ALBUMS_CHANGED_EVENT));
    },
    // The explore page stops showing a collection taken out of the library.
    onCollectionSaved: (collection, saved) => useExploreFeedStore.getState().noteSaved(collection, saved),
});
