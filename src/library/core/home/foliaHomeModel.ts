import type { TFunction } from 'i18next';
import type { LocalLibraryGroup, LocalSong } from '../../../types';
import type { FoliaPlaylistSummary } from '../../../types/foliaPlaylist';
import type { LibraryHomeListAction } from './homeModel.contract';
import { getLocalCoverUrl, type LocalCoverAssetUrlResolver } from './localHomeModel';

// src/library/core/home/foliaHomeModel.ts
// 首頁 Folia 組的模型：聚合歌單的列表。Folia 組只有歌單這一種內容（不做專輯收藏、歌手收藏），所以沒有二級頁籤。
// 一張歌單在首頁是一個「本地分組」（LocalLibraryGroup，type 'playlist'、帶 playlistId）：開啟時走和以前的本地歌單
// 同一條路（describeLocalGroup → 集合層），集合層按 playlistId 按需讀歌單的全部條目，混著各個來源。這裡拿到的只是歌單的
// 摘要：分組上的 songs 是歌單最前面一段裡的本地歌（自動封面用，有上限），首數（trackCount）是摘要裡的條目數。
// 「我喜歡的音樂」排在最前（isVirtual：不能改名、不能刪，沿用本地歌單時期的標記，首頁的特殊卡片也按它認）。

/** 聚合歌單 → 首頁分組，「我喜歡的音樂」在最前，其餘按歌單自己的先後。 */
export const buildFoliaHomeGroups = (
    playlists: readonly FoliaPlaylistSummary[],
    localSongs: readonly LocalSong[],
    t: TFunction,
    coverAssetUrl: LocalCoverAssetUrlResolver,
): LocalLibraryGroup[] => {
    const songsById = new Map(localSongs.map(song => [song.id, song]));
    const ordered = [...playlists.filter(playlist => playlist.isFavorite), ...playlists.filter(playlist => !playlist.isFavorite)];
    return ordered.map(playlist => {
        // 摘要裡記著歌單最前面一段裡的本地歌（有上限）：自動封面從它們裡挑。
        const headSongIds = playlist.coverLocalSongIds ?? [];
        const playlistSongs = headSongIds.flatMap(songId => songsById.get(songId) ?? []);
        return {
            type: 'playlist' as const,
            name: playlist.isFavorite ? t('localMusic.favoritePlaylist') : playlist.name,
            songs: playlistSongs,
            // 本地歌的封面優先（和本地歌單時期一樣）；沒有時用歌單前面第一首帶封面的條目的那張。
            coverUrl: getLocalCoverUrl(playlistSongs, coverAssetUrl) ?? playlist.coverUrl,
            id: `playlist-${playlist.id}`,
            playlistId: playlist.id,
            // 曲庫裡已經找不到的本地歌不算（看得到的只有摘要裡記著的那一段；讀歌單列表時這些條目本來也會被修掉）。
            trackCount: playlist.entryCount - (headSongIds.length - playlistSongs.length),
            description: playlist.isFavorite ? t('localMusic.favoritePlaylist') : t('home.foliaPlaylist'),
            isVirtual: playlist.isFavorite,
        };
    });
};

/** Folia 頁右上角的動作。 */
export type FoliaHomeActionId = 'folia-new-playlist' | 'folia-reorder-playlists' | 'folia-import-playlist' | 'folia-open-scratchpad';

/**
 * Folia 頁的動作：新建歌單、調整歌單順序（除「我喜歡的音樂」外至少兩張才有意義）、匯入 M3U、開啟速記簿。
 * 匯入進行中時匯入那一項轉圈並停用。
 */
export const resolveFoliaHomeActions = (
    state: { reorderableCount: number; importingPlaylist: boolean },
): (LibraryHomeListAction & { id: FoliaHomeActionId })[] => [
    { id: 'folia-new-playlist', labelKey: 'localMusic.createPlaylist', pending: false, disabled: false },
    { id: 'folia-reorder-playlists', labelKey: 'home.foliaReorderPlaylists', pending: false, disabled: state.reorderableCount < 2 },
    {
        id: 'folia-import-playlist',
        labelKey: state.importingPlaylist ? 'localMusic.importingPlaylist' : 'localMusic.importPlaylist',
        titleKey: 'localMusic.importPlaylist',
        pending: state.importingPlaylist,
        disabled: state.importingPlaylist,
    },
    { id: 'folia-open-scratchpad', labelKey: 'scratchpad.open', pending: false, disabled: false },
];
