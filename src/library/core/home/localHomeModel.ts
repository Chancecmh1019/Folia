import type { TFunction } from 'i18next';
import { LocalLibraryGroup, LocalSong } from '../../../types';
import { sortLocalAlbumSongs, sortLocalFolderSongs } from '../../../utils/localSongSorting';
import type { LocalLibraryAssignment, LocalLibraryEntity } from '../../../types/localLibrary';
import { getActiveEntities } from '../../../utils/localLibraryIndex';
import type { LibraryDirectorySelectionType } from '../directory/directory.contract';
import type { LibraryHomeActionsSnapshot, LibraryHomeCard, LibraryHomeListAction } from './homeModel.contract';
import { isHomeImportBusy } from './homeSources';

// src/library/core/home/localHomeModel.ts
// Builds local-library overview groups for the desktop Grid3D surface.
// P3.3 起放在 core（原 suites/grid/home/localGrid3DModel.ts）：本地頁籤的分組（資料夾含虛擬「全部歌曲」、專輯、
// 歌手）、三個 section 的定義、卡片檢視模型、批次 section、右上角三個匯入動作——任何 suite 的首頁共用。
// 本地封面的 URL 由呼叫方注入（解析封面資源要看執行環境，屬於 service），這裡保持純函式。

/** 本地封面資源 id → URL（services/localCoverAssetUrl 的 getLocalCoverAssetUrl）。 */
export type LocalCoverAssetUrlResolver = (assetId: string | undefined, size?: number) => string | null;

/** 一組本地歌的自動封面（最近加入、帶封面的那首的封面）。集合封面對話方塊預覽「恢復預設」後的樣子也用它。 */
export const getLocalCoverUrl = (songs: LocalSong[], coverAssetUrl: LocalCoverAssetUrlResolver): string | undefined => {
    const sortedSongs = [...songs].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    const preferredSong = sortedSongs.find(song => {
        const hasEmbeddedCover = Boolean(coverAssetUrl(song.localCoverAssetId));
        if (song.useOnlineCover) {
            return song.onlineMetadata?.coverUrl || hasEmbeddedCover;
        }
        return hasEmbeddedCover || song.onlineMetadata?.coverUrl;
    });

    if (!preferredSong) return undefined;

    const localCoverUrl = coverAssetUrl(preferredSong.localCoverAssetId, 512) || undefined;
    if (preferredSong.useOnlineCover) {
        return preferredSong.onlineMetadata?.coverUrl || localCoverUrl;
    }

    return localCoverUrl || preferredSong.onlineMetadata?.coverUrl;
};

/** 資料夾頁籤最前面那張虛擬的「全部歌曲」卡的 id。 */
export const LOCAL_ALL_SONGS_ID = 'folder-__all-songs__';

const sortByName = <T extends { name: string }>(items: T[]) => (
    items.sort((a, b) => a.name.localeCompare(b.name))
);

/** 本地頁籤的三組條目（歌單已並進 Folia 聚合歌單，在首頁的 Folia 組裡，見 foliaHomeModel）。catalog（曲庫實體）讀好之前按歌曲的原始標籤分專輯 / 歌手。 */
export const buildLocalHomeGroups = (
    localSongs: LocalSong[],
    t: TFunction,
    catalog: { entities: LocalLibraryEntity[]; assignments: LocalLibraryAssignment[]; } | undefined,
    coverAssetUrl: LocalCoverAssetUrlResolver,
) => {
    const getLocalCoverUrlOf = (songs: LocalSong[]) => getLocalCoverUrl(songs, coverAssetUrl);
    const folders: Record<string, LocalSong[]> = {};
    const albums: Record<string, LocalSong[]> = {};
    const artists: Record<string, LocalSong[]> = {};

    localSongs.forEach(song => {
        if (song.folderName) {
            folders[song.folderName] = folders[song.folderName] || [];
            folders[song.folderName].push(song);
        }

        if (!catalog) {
            const albumName = song.onlineMetadata?.album?.name || song.importedMetadata.albumName || t('localMusic.unknownAlbum');
            const albumKey = song.onlineMetadata?.albumId ? `matched-${song.onlineMetadata.albumId}` : albumName;
            albums[albumKey] = albums[albumKey] || [];
            albums[albumKey].push(song);

            const artistName = song.onlineMetadata?.artists.map(artist => artist.name).join(', ')
                || song.importedMetadata.artistNames.join(', ')
                || t('localMusic.unknownArtist');
            artists[artistName] = artists[artistName] || [];
            artists[artistName].push(song);
        }
    });

    const folderList: LocalLibraryGroup[] = sortByName(Object.entries(folders).map(([name, songs]) => ({
        type: 'folder' as const,
        name,
        songs: sortLocalFolderSongs(songs),
        coverUrl: getLocalCoverUrlOf(songs),
        id: `folder-${name}`,
        trackCount: songs.length,
        description: t('localMusic.folder'),
    })));

    if (localSongs.length > 0) {
        folderList.unshift({
            type: 'folder',
            name: t('localMusic.allSongs') || 'All Songs',
            songs: sortLocalFolderSongs(localSongs),
            coverUrl: getLocalCoverUrlOf(localSongs),
            id: LOCAL_ALL_SONGS_ID,
            isVirtual: true,
            trackCount: localSongs.length,
            description: t('localMusic.folder'),
        });
    }

    const legacyAlbumList: LocalLibraryGroup[] = sortByName(Object.entries(albums).map(([key, songs]) => {
        const firstSong = songs[0];
        const albumName = firstSong?.onlineMetadata?.album?.name || firstSong?.importedMetadata.albumName || t('localMusic.unknownAlbum');
        return {
            type: 'album' as const,
            name: albumName,
            songs: sortLocalAlbumSongs(songs),
            coverUrl: getLocalCoverUrlOf(songs),
            id: `album-${key}`,
            trackCount: songs.length,
            description: firstSong?.onlineMetadata?.artists.map(artist => artist.name).join(', ')
                || firstSong?.importedMetadata.artistNames.join(', ')
                || t('localMusic.unknownArtist'),
            albumId: typeof firstSong?.onlineMetadata?.albumId === 'number' ? firstSong.onlineMetadata.albumId : undefined,
        };
    }));

    const legacyArtistList: LocalLibraryGroup[] = sortByName(Object.entries(artists).map(([name, songs]) => ({
        type: 'artist' as const,
        name,
        songs,
        coverUrl: getLocalCoverUrlOf(songs),
        id: `artist-${name}`,
        trackCount: songs.length,
        description: t('localMusic.artists'),
    })));

    const songsById = new Map(localSongs.map(song => [song.id, song]));
    const assignmentsByEntityId = new Map<string, LocalSong[]>();
    catalog?.assignments.forEach(assignment => {
        const song = songsById.get(assignment.songId);
        if (!song) return;
        assignment.artistEntityIds.forEach(entityId => {
            assignmentsByEntityId.set(entityId, [...(assignmentsByEntityId.get(entityId) || []), song]);
        });
        if (assignment.albumEntityId) {
            assignmentsByEntityId.set(assignment.albumEntityId, [...(assignmentsByEntityId.get(assignment.albumEntityId) || []), song]);
        }
    });

    const entityAlbumList: LocalLibraryGroup[] = catalog
        ? getActiveEntities(catalog.entities, 'album').flatMap(entity => {
            const songs = assignmentsByEntityId.get(entity.id) || [];
            return songs.length ? [{
                type: 'album' as const,
                name: entity.displayName,
                songs: sortLocalAlbumSongs(songs),
                coverUrl: getLocalCoverUrlOf(songs),
                id: entity.id,
                entityId: entity.id,
                trackCount: songs.length,
                description: t('localMusic.albums'),
            }] : [];
        })
        : legacyAlbumList;

    const entityArtistList: LocalLibraryGroup[] = catalog
        ? getActiveEntities(catalog.entities, 'artist').flatMap(entity => {
            const songs = assignmentsByEntityId.get(entity.id) || [];
            return songs.length ? [{
                type: 'artist' as const,
                name: entity.displayName,
                songs,
                coverUrl: getLocalCoverUrlOf(songs),
                id: entity.id,
                entityId: entity.id,
                trackCount: songs.length,
                description: t('localMusic.artists'),
            }] : [];
        })
        : legacyArtistList;

    const assignmentBySongId = new Map(catalog?.assignments.map(assignment => [assignment.songId, assignment]));
    const unknownAlbumSongs = catalog
        ? localSongs.filter(song => !assignmentBySongId.get(song.id)?.albumEntityId)
        : [];
    const unknownArtistSongs = catalog
        ? localSongs.filter(song => !(assignmentBySongId.get(song.id)?.artistEntityIds.length))
        : [];
    if (unknownAlbumSongs.length > 0) {
        entityAlbumList.push({
            type: 'album',
            id: 'album-__unknown__',
            name: t('localMusic.unknownAlbum'),
            songs: sortLocalAlbumSongs(unknownAlbumSongs),
            coverUrl: getLocalCoverUrlOf(unknownAlbumSongs),
            trackCount: unknownAlbumSongs.length,
            isVirtual: true,
        });
    }
    if (unknownArtistSongs.length > 0) {
        entityArtistList.push({
            type: 'artist',
            id: 'artist-__unknown__',
            name: t('localMusic.unknownArtist'),
            songs: unknownArtistSongs,
            coverUrl: getLocalCoverUrlOf(unknownArtistSongs),
            trackCount: unknownArtistSongs.length,
            isVirtual: true,
        });
    }
    const albumList = sortByName(entityAlbumList);
    const artistList = sortByName(entityArtistList);

    return {
        folders: folderList,
        albums: albumList,
        artists: artistList,
    };
};

export type LocalHomeGroups = ReturnType<typeof buildLocalHomeGroups>;

/**
 * 本地頁籤的 section（順序即 activeRow 0–2）。以前還有第 3 行「歌單」：本地歌單並進 Folia 聚合歌單之後沒有了，
 * 存著 3 的舊存檔落迴資料夾（localHomeSectionOfRow 越界回 folders，useAppNavigation 讀的時候也收到 0）。
 */
export type LocalHomeSectionKey = 'folders' | 'albums' | 'artists';
export type LocalHomeRow = 0 | 1 | 2;

export type LocalHomeSectionDefinition = {
    key: LocalHomeSectionKey;
    row: LocalHomeRow;
    labelKey: string;
    /** labelKey 翻譯為空時改用的 key。 */
    fallbackLabelKey?: string;
    emptyKey: string;
};

export const LOCAL_HOME_SECTIONS: readonly LocalHomeSectionDefinition[] = [
    { key: 'folders', row: 0, labelKey: 'localMusic.foldersAndPlaylists', emptyKey: 'localMusic.noFoldersFound' },
    { key: 'albums', row: 1, labelKey: 'localMusic.albums', emptyKey: 'localMusic.noAlbumsFound' },
    { key: 'artists', row: 2, labelKey: 'localMusic.artists', emptyKey: 'localMusic.noArtistsFound' },
];

/** activeRow 對應的 section（越界時回到 folders）。 */
export const localHomeSectionOfRow = (row: number): LocalHomeSectionDefinition => (
    LOCAL_HOME_SECTIONS.find(section => section.row === row) ?? LOCAL_HOME_SECTIONS[0]
);

/** 本地分組 → 首頁卡片（帶歌曲 id，批次範圍按它去重保序；raw 是分組本身，開啟集合時用）。 */
export const buildLocalHomeCards = (groups: readonly LocalLibraryGroup[]): LibraryHomeCard[] => groups.map(group => ({
    id: group.id,
    name: group.name,
    coverUrl: typeof group.coverUrl === 'string' ? group.coverUrl : undefined,
    description: group.description,
    trackCount: group.trackCount,
    type: group.type,
    isVirtual: group.isVirtual,
    trackIds: group.songs.map(song => song.id),
    raw: group,
}));

/** 本地 section 的批次型別（資料夾、專輯、歌手都支援）。 */
export const localBatchSelectionType = (section: LocalHomeSectionKey): LibraryDirectorySelectionType | null => section;

/** 本地頁籤右上角的兩個匯入動作（匯入歌單檔案搬去了 Folia 頁）：文案隨進行中的動作變，任何一個在進行或掃描中時都停用。 */
export const resolveLocalHomeActions = (snapshot: LibraryHomeActionsSnapshot): LibraryHomeListAction[] => {
    const busy = isHomeImportBusy(snapshot);
    const scanning = Boolean(snapshot.scan?.active) || snapshot.refreshingFolders;
    return [
        {
            id: 'import-folder',
            labelKey: snapshot.importingFolder ? 'localMusic.importing' : 'localMusic.importFolder',
            titleKey: 'localMusic.importFolder',
            pending: snapshot.importingFolder,
            disabled: busy,
        },
        {
            id: 'refresh-folders',
            labelKey: scanning ? 'options.scanning' : 'options.refresh',
            titleKey: 'options.refresh',
            pending: scanning,
            disabled: busy,
        },
    ];
};
