import type { FoliaEntryAvailabilityDeps, FoliaPlaylistPort } from '../core/foliaPlaylist/foliaPlaylist.contract';
import { getLocalSong } from '../../services/db';
import {
    addSongsToFoliaPlaylist,
    confirmFoliaPlaylistOrigin,
    createFoliaPlaylist,
    deleteFoliaPlaylist,
    refreshFoliaPlaylistFromOrigin,
    removeFoliaPlaylistEntries,
    renameFoliaPlaylist,
    reorderFoliaPlaylistEntries,
    reorderFoliaPlaylists,
    saveCollectionAsFoliaPlaylist,
    setFoliaSongFavorite,
    setLocalSongFavorite,
    type FoliaTransferDeps,
} from '../../services/foliaPlaylist/foliaPlaylistService';
import { getNavidromeConfig } from '../../services/navidromeService';
import { omni } from '../../services/onlineMusic/omni';
import { listSongCounterpartTargets, resolveSongCounterparts } from '../../services/onlineMusic/songCounterparts';
import { isLocalPlaybackSong } from '../../utils/appPlaybackGuards';

// src/library/app/createFoliaPlaylistPort.ts
// Folia 聚合歌單的宿主裝配：把 core 的埠接到儲存服務上，把「來源還在不在」接到 omni、Navidrome 配置和本地曲庫上。
// 歌單的內容不經這裡讀：介面用 useFoliaPlaylistsStore（寫完會自己重讀）。

// 「對應歌曲」接到音源上：只問得到公開的 id 和公開的後設資料，批次與時限都在 songCounterparts.ts。
const transferDeps: FoliaTransferDeps = {
    resolveCounterparts: (targetSourceId, songs) => resolveSongCounterparts(targetSourceId, songs),
};

export const createFoliaPlaylistPort = (): FoliaPlaylistPort => ({
    create: (name, songs, options) => createFoliaPlaylist(name, songs, options),
    rename: (playlistId, name) => renameFoliaPlaylist(playlistId, name),
    remove: playlistId => deleteFoliaPlaylist(playlistId),
    addSongs: (playlistId, songs) => addSongsToFoliaPlaylist(playlistId, songs),
    removeEntries: (playlistId, keys) => removeFoliaPlaylistEntries(playlistId, keys),
    reorderEntries: (playlistId, orderedKeys, expectedKeys) => reorderFoliaPlaylistEntries(playlistId, orderedKeys, expectedKeys),
    reorderPlaylists: orderedIds => reorderFoliaPlaylists(orderedIds),
    setFavorite: async (song, shouldFavorite) => {
        // 本地歌走曲庫的記錄：歌單裡留的是重複匯入組裡 canonical 的那條。
        const localSong = isLocalPlaybackSong(song) ? await getLocalSong(song.localRef.songId) : undefined;
        return localSong ? setLocalSongFavorite(localSong, shouldFavorite) : setFoliaSongFavorite(song, shouldFavorite);
    },
    getPlayViaTargets: originSourceId => listSongCounterpartTargets(originSourceId),
    saveCollection: input => saveCollectionAsFoliaPlaylist(input, transferDeps),
    refreshFromOrigin: (playlistId, fetchOriginSongs, options) => (
        refreshFoliaPlaylistFromOrigin(playlistId, fetchOriginSongs, transferDeps, options)
    ),
    confirmOrigin: (playlistId, shown) => confirmFoliaPlaylistOrigin(playlistId, shown),
});

/**
 * 「來源還在不在」的預設裝配。localSongIds 是當前曲庫裡的歌；音源那兩項讀的是此刻的狀態，
 * 音源增減或開關變了要重新判斷（omni.subscribeProviders / omni.getProviderRegistryVersion）。
 */
export const createFoliaEntryAvailabilityDeps = (localSongIds: ReadonlySet<string>): FoliaEntryAvailabilityDeps => ({
    hasLocalSong: songId => localSongIds.has(songId),
    isSourceRegistered: sourceId => omni.getProviderNaming(sourceId) !== null,
    isSourceSwitchedOn: sourceId => omni.isSourceSwitchedOn(sourceId),
    isNavidromeConfigured: () => getNavidromeConfig() !== null,
});
