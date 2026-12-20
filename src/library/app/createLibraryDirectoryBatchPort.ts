import type { LibraryDirectoryBatchPort } from '../core/directory/directory.contract';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import { buildLocalQueue } from '../../services/playbackAdapters';
import { createFoliaPlaylistFromLocalSongs } from '../../services/foliaPlaylist/foliaPlaylistService';
import { clearFolderIgnore, deleteFolderSongs, deleteSongsByIds, removeImportedRoot, resyncFolder } from '../../services/localMusicService';

// src/library/app/createLibraryDirectoryBatchPort.ts
// 把首頁 surface 的播放回調與本地曲庫服務裝配成目錄批次動作的埠（照 createLibraryPlaybackPort 的做法）。
// core 的 localDirectoryActions 只說「播這些歌、刪這個資料夾、刷新曲庫」；佇列怎麼建（帶曲庫實體的顯示資訊）、
// 走哪個服務，都在這裡。surface 按呼叫現讀：宿主每次渲染都可能換新的曲庫與回撥。

type DirectoryBatchSurface = Pick<
    HomeSurfaceProps,
    'localSongs' | 'localLibraryCatalog' | 'onPlayAll' | 'onAddAllToQueue' | 'onRefreshLocalSongs'
>;

export const createLibraryDirectoryBatchPort = (getSurface: () => DirectoryBatchSurface): LibraryDirectoryBatchPort => {
    // 佇列帶上曲庫實體（專輯 / 歌手改名、合併）的顯示資訊；實體還沒讀好時按原始標籤。
    const queueOf = (songs: Parameters<LibraryDirectoryBatchPort['playLocalSongs']>[0]) => {
        const { localLibraryCatalog } = getSurface();
        return buildLocalQueue(songs, undefined, localLibraryCatalog.ready ? localLibraryCatalog : undefined);
    };

    return {
        getLocalSongs: () => getSurface().localSongs,
        playLocalSongs: songs => {
            const queue = queueOf(songs);
            if (queue.length > 0) getSurface().onPlayAll?.(queue);
        },
        enqueueLocalSongs: songs => {
            const queue = queueOf(songs);
            if (queue.length > 0) getSurface().onAddAllToQueue?.(queue);
        },
        createLocalPlaylist: async (name, songs) => {
            await createFoliaPlaylistFromLocalSongs(name, songs);
        },
        deleteFolderSongs: folderPath => deleteFolderSongs(folderPath),
        deleteSongsByIds: songIds => deleteSongsByIds(songIds),
        clearFolderIgnore: folderPath => clearFolderIgnore(folderPath),
        resyncFolder: async rootPath => {
            await resyncFolder(rootPath);
        },
        removeImportedRoot: rootPath => removeImportedRoot(rootPath),
        refreshLibrary: () => getSurface().onRefreshLocalSongs(),
    };
};
