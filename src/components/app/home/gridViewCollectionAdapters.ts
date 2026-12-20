import type React from 'react';
import { LocalLibraryGroup, LocalSong, SongResult, type UnifiedSong } from '../../../types';
import { LIST_ROW_COVER_SIZE, buildLocalQueue } from '../../../services/playbackAdapters';
import { sortLocalAlbumSongs, sortLocalFolderSongs } from '../../../utils/localSongSorting';
import type { LocalLibraryAssignment, LocalLibraryEntity } from '../../../types/localLibrary';
import type { OnlineProviderId } from '../../../types/onlineMusic';
import type {
    GridViewCollectionDescriptor,
    LocalGridViewCollectionDescriptor,
    NavidromeGridViewCollectionDescriptor,
    NavidromeGridViewCollectionType,
    OnlineGridViewCollectionDescriptor,
} from '../../../library/core/collection/collection.contract';
import { buildLocalLibraryIndex, followEntityRedirect } from '../../../utils/localLibraryIndex';
import { getLocalCoverAssetUrl } from '../../../services/localCoverAssetUrl';
import type { FoliaPlaylist } from '../../../types/foliaPlaylist';
import { getFoliaEntryLocalSongId } from '../../../utils/foliaPlaylistEntries';

// src/components/app/home/gridViewCollectionAdapters.ts
// Converts home-surface collections into small GridView descriptors and resolves non-Netease tracks outside GridView.

export type {
    BaseGridViewCollectionDescriptor,
    GridViewCollectionDescriptor,
    GridViewCollectionSource,
    LocalGridViewCollectionDescriptor,
    NavidromeGridViewCollectionDescriptor,
    NavidromeGridViewCollectionType,
    OnlineGridViewCollectionDescriptor,
} from '../../../library/core/collection/collection.contract';
// 集合身份搬到了 library/core/collection/collectionIdentity：store 與元件共用一份，線上集合帶上 provider。
export { collectionKey } from '../../../library/core/collection/collectionIdentity';

const getDisplayName = (name: React.ReactNode) => (
    typeof name === 'string' || typeof name === 'number'
        ? String(name)
        : ''
);

export const createOnlineGridViewCollection = (
    collection: any,
    providerId: OnlineProviderId,
): OnlineGridViewCollectionDescriptor => {
    const creator = collection.creator;
    return {
        ...collection,
        source: 'online',
        providerId,
        coverUrl: collection.coverUrl,
        trackCount: collection.trackCount,
        albumCount: collection.albumCount,
        isOwned: collection.isOwned,
        artists: collection.artists,
        aliases: collection.aliases,
        publishedAt: collection.publishedAt,
        publisher: collection.publisher,
        playCount: collection.playCount,
        updatedAt: collection.updatedAt,
        tracksUpdatedAt: collection.tracksUpdatedAt,
        isLiked: collection.isLiked,
        creator: creator ? { ...creator } : undefined,
        raw: collection.raw || collection,
    };
};

export const createLocalGridViewCollection = (group: LocalLibraryGroup): LocalGridViewCollectionDescriptor => ({
    source: 'local',
    id: group.id,
    name: group.name,
    type: group.type,
    coverUrl: typeof group.coverUrl === 'string' ? group.coverUrl : undefined,
    description: group.description,
    trackCount: group.trackCount ?? group.songs.length,
    songIds: group.songs.map(song => song.id),
    ...(group.entityId ? { entityId: group.entityId } : {}),
    playlistId: group.playlistId,
    isVirtual: group.isVirtual,
});

export const createNavidromeGridViewCollection = (
    item: {
        id: string | number;
        name: React.ReactNode;
        coverUrl?: string;
        description?: string;
        trackCount?: number;
        albumArtist?: string;
        albumYear?: number;
        albumGenre?: string;
        albumDuration?: number;
    },
    type: NavidromeGridViewCollectionType
): NavidromeGridViewCollectionDescriptor => ({
    source: 'navidrome',
    id: String(item.id),
    name: getDisplayName(item.name),
    type,
    coverUrl: item.coverUrl,
    description: item.description,
    trackCount: item.trackCount,
    albumArtist: item.albumArtist,
    albumYear: item.albumYear,
    albumGenre: item.albumGenre,
    albumDuration: item.albumDuration,
    publishedAt: item.albumYear ? new Date(item.albumYear, 0, 1).getTime() : undefined,
    editable: Boolean((item as { editable?: boolean }).editable),
});

/** 本地專輯的專輯歌手：專輯裡各首歌的歌手實體去重（跟隨合併），按出現順序；id 是歌手實體 id，可以直接開啟歌手頁。 */
export const resolveLocalAlbumArtists = (
    songIds: string[],
    catalog: { entities: LocalLibraryEntity[]; assignments: LocalLibraryAssignment[]; },
): { id: string; entityId: string; name: string }[] => {
    const index = buildLocalLibraryIndex(catalog.entities, catalog.assignments);
    const songIdSet = new Set(songIds);
    const seenArtistIds = new Set<string>();
    const artists: { id: string; entityId: string; name: string }[] = [];

    catalog.assignments.forEach(assignment => {
        if (!songIdSet.has(assignment.songId)) return;
        assignment.artistEntityIds.forEach(artistEntityId => {
            const activeArtistId = followEntityRedirect(artistEntityId, index.entitiesById);
            const artistEntity = activeArtistId ? index.entitiesById.get(activeArtistId) : undefined;
            if (!artistEntity || artistEntity.kind !== 'artist' || seenArtistIds.has(artistEntity.id)) return;
            seenArtistIds.add(artistEntity.id);
            artists.push({ id: artistEntity.id, entityId: artistEntity.id, name: artistEntity.displayName });
        });
    });

    return artists;
};

// Resolves the ordered, deduplicated artist entity names represented by a local album's songs.
export const resolveLocalAlbumArtistDisplay = (
    songIds: string[],
    catalog: { entities: LocalLibraryEntity[]; assignments: LocalLibraryAssignment[]; },
): string => resolveLocalAlbumArtists(songIds, catalog).map(artist => artist.name).join(', ');

export const refreshLocalGridViewCollection = (
    descriptor: LocalGridViewCollectionDescriptor,
    localSongs: LocalSong[],
    catalog?: { entities: LocalLibraryEntity[]; assignments: LocalLibraryAssignment[]; },
): LocalGridViewCollectionDescriptor => {
    if (descriptor.entityId && catalog) {
        const index = buildLocalLibraryIndex(catalog.entities, catalog.assignments);
        const entityId = followEntityRedirect(descriptor.entityId, index.entitiesById);
        const entity = entityId ? index.entitiesById.get(entityId) : undefined;
        if (!entity || entity.mergedInto) {
            return { ...descriptor, songIds: [], trackCount: 0 };
        }
        const songIds = catalog.assignments
            .filter(assignment => entity.kind === 'artist'
                ? assignment.artistEntityIds.some(artistEntityId => (
                    followEntityRedirect(artistEntityId, index.entitiesById) === entity.id
                ))
                : Boolean(assignment.albumEntityId && (
                    followEntityRedirect(assignment.albumEntityId, index.entitiesById) === entity.id
                )))
            .map(assignment => assignment.songId);
        const songIdSet = new Set(songIds);
        const currentSongs = localSongs.filter(song => songIdSet.has(song.id));
        // 專輯按碟號、曲號排，和首頁專輯分組同一套規則；按檔名排會把各碟同號的曲目擠在一起。
        const refreshedSongs = entity.kind === 'album' ? sortLocalAlbumSongs(currentSongs) : currentSongs;
        // 專輯歌手帶著實體 id（artists），專輯頁頭的歌手名可以點開歌手頁；albumArtist 是拼好的一串名字。
        const albumArtists = entity.kind === 'album' ? resolveLocalAlbumArtists(songIds, catalog) : [];
        const albumArtist = albumArtists.map(artist => artist.name).join(', ');
        return {
            ...descriptor,
            id: entity.id,
            entityId: entity.id,
            name: entity.displayName,
            songIds: refreshedSongs.map(song => song.id),
            trackCount: refreshedSongs.length,
            ...(albumArtist ? { albumArtist, description: albumArtist, artists: albumArtists } : {}),
        };
    }

    if (descriptor.playlistId || descriptor.type !== 'folder') {
        return descriptor;
    }

    const currentSongs = descriptor.isVirtual
        ? localSongs
        : localSongs.filter(song => song.folderName === descriptor.name);
    const refreshedSongs = sortLocalFolderSongs(currentSongs);

    return {
        ...descriptor,
        songIds: refreshedSongs.map(song => song.id),
        trackCount: refreshedSongs.length,
    };
};

// Rebuilds a local GridView queue from descriptor ids while preserving descriptor order.
export const resolveLocalGridViewTracks = (
    descriptor: LocalGridViewCollectionDescriptor,
    localSongs: LocalSong[],
    catalog?: { entities: LocalLibraryEntity[]; assignments: LocalLibraryAssignment[]; },
): SongResult[] => {
    const songsById = new Map(localSongs.map(song => [song.id, song]));
    const orderedSongs = descriptor.songIds
        .map(songId => songsById.get(songId))
        .filter((song): song is LocalSong => Boolean(song));

    // Row-sized covers: GridView renders these as list thumbnails, never full-bleed.
    return buildLocalQueue(orderedSongs, undefined, catalog, LIST_ROW_COVER_SIZE) as SongResult[];
};

// 換了來源的條目（轉存時改由別的音源播放）把原來那首的 key 帶在行上，介面據此畫一個記號。只跟著這一行走：
// 快照裡要是留著別處帶來的這個欄位（這首歌是從另一張轉存歌單里加過來的），而這一條自己沒換過，就拿掉。
const withFoliaOriginalKey = (song: SongResult, originalKey: string | undefined): SongResult => {
    const carried = (song as UnifiedSong).foliaOriginalKey;
    if (carried === originalKey) return song;
    const { foliaOriginalKey: _carried, ...rest } = song as UnifiedSong;
    return (originalKey ? { ...rest, foliaOriginalKey: originalKey } : rest) as SongResult;
};

/**
 * Folia 聚合歌單的曲目，按歌單裡的順序：本地條目換成曲庫裡那首（和本地集合同一種行），別的來源的條目用歌單存著的快照
 * （來源停用、解除安裝後照樣顯示）。曲庫裡沒有的本地條目不出現（歌單下次讀的時候會把它刪掉）。
 */
export const resolveFoliaPlaylistTracks = (
    playlist: Pick<FoliaPlaylist, 'entries'>,
    localSongs: LocalSong[],
    catalog?: { entities: LocalLibraryEntity[]; assignments: LocalLibraryAssignment[]; },
): SongResult[] => {
    const songsById = new Map(localSongs.map(song => [song.id, song]));
    const localEntries = playlist.entries.flatMap(entry => songsById.get(getFoliaEntryLocalSongId(entry) ?? '') ?? []);
    const localTracks = new Map(buildLocalQueue(localEntries, undefined, catalog, LIST_ROW_COVER_SIZE).flatMap(track => (
        track.localRef?.songId ? [[track.localRef.songId, track as SongResult] as const] : []
    )));
    return playlist.entries.flatMap(entry => {
        const localSongId = getFoliaEntryLocalSongId(entry);
        if (localSongId === null) return [withFoliaOriginalKey(entry.song, entry.originalKey)];
        return localTracks.get(localSongId) ?? [];
    });
};

const getLocalGridViewCoverSource = (songs: LocalSong[]): string | undefined => {
    const sortedSongs = [...songs].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    const preferredSong = sortedSongs.find(song => {
        if (song.libraryCover && getLocalCoverAssetUrl(song.libraryCover.assetId)) return true;
        const hasEmbeddedCover = Boolean(getLocalCoverAssetUrl(song.localCoverAssetId));
        if (song.useOnlineCover) {
            return song.onlineMetadata?.coverUrl || hasEmbeddedCover;
        }
        return hasEmbeddedCover || song.onlineMetadata?.coverUrl;
    });

    if (!preferredSong) {
        return undefined;
    }

    const localCoverUrl = getLocalCoverAssetUrl(preferredSong.localCoverAssetId, 512) || undefined;
    const libraryCover = getLocalCoverAssetUrl(preferredSong.libraryCover?.assetId, 512);
    if (libraryCover) return libraryCover;
    if (preferredSong.useOnlineCover) {
        return preferredSong.onlineMetadata?.coverUrl || localCoverUrl;
    }

    return localCoverUrl || preferredSong.onlineMetadata?.coverUrl;
};

export const resolveLocalGridViewCoverSource = (
    descriptor: LocalGridViewCollectionDescriptor,
    localSongs: LocalSong[]
): string | undefined => {
    const songsById = new Map(localSongs.map(song => [song.id, song]));
    const orderedSongs = descriptor.songIds
        .map(songId => songsById.get(songId))
        .filter((song): song is LocalSong => Boolean(song));

    return getLocalGridViewCoverSource(orderedSongs);
};

// Navidrome 曲目的載入搬到了 library/core/collection/resource/navidromeCollectionTracks.service；資源直接使用它，這裡只適配集合描述與本地資料。

export const isLocalGridViewCollection = (
    collection: GridViewCollectionDescriptor
): collection is LocalGridViewCollectionDescriptor => collection.source === 'local';

export const isNavidromeGridViewCollection = (
    collection: GridViewCollectionDescriptor
): collection is NavidromeGridViewCollectionDescriptor => collection.source === 'navidrome';
