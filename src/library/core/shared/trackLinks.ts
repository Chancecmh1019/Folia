import type { Album, Artist, SongResult, UnifiedSong } from '../../../types';
import { resolveNavidromePlaybackCarrier } from '../../../utils/appPlaybackGuards';

// src/library/core/shared/trackLinks.ts
// 曲目上的歌手 / 專輯連結（P4.3 從 suites/grid/shared/gridTrackNavigation 挪進 core：網格的卡片與 TUI 的行認同一套規則）。
// Resolves clickable collection identities without confusing display-only metadata IDs with source IDs.
// 線上歌曲能不能解析出目錄引用要問 provider（services/onlineMusic/catalogRefs），屬於 service，由呼叫方注入。

type TrackLinkArtist = {
    id?: number | string;
    entityId?: string;
};

type TrackLinkSong = SongResult & Pick<UnifiedSong, 'isNavidrome' | 'navidromeData'>;

export const resolveTrackArtistTargetId = (
    track: TrackLinkSong | undefined,
    artist: TrackLinkArtist,
): number | string | undefined => {
    if (track?.isNavidrome) {
        return resolveNavidromePlaybackCarrier(track)?.navidromeData.artistId;
    }

    return artist.entityId || artist.id;
};

export const resolveTrackAlbumTargetId = (
    track: TrackLinkSong | undefined,
): number | string | undefined => {
    if (track?.isNavidrome) {
        return resolveNavidromePlaybackCarrier(track)?.navidromeData.albumId;
    }

    return track?.album?.entityId || track?.album?.id;
};

/** 線上歌曲能否解析出這個歌手 / 專輯的目錄引用（services/onlineMusic/catalogRefs 的 canResolveSongCatalogRef）。 */
export type TrackCatalogResolver = (song: UnifiedSong, kind: 'album' | 'artist', target: Album | Artist) => boolean;

/** 曲目上的一個歌手：targetId 有值時可以開啟（交給宿主的 onOpenArtist）。 */
export type TrackArtistLink = { artist: Artist; targetId: number | string | undefined };

/** 曲目上每個歌手能不能開啟、開啟時用哪個 id（與網格卡片上可點的歌手名同一條規則）。 */
export const resolveTrackArtistLinks = (track: SongResult, canResolve: TrackCatalogResolver): TrackArtistLink[] => (
    (track.artists ?? []).map(artist => {
        const targetId = resolveTrackArtistTargetId(track, artist);
        const openable = targetId !== undefined
            && targetId !== ''
            && (track.sourceRef?.kind !== 'online' || canResolve(track as UnifiedSong, 'artist', artist));
        return { artist, targetId: openable ? targetId : undefined };
    })
);

/** 曲目的專輯能不能開啟；能的話給出專輯與開啟時用的 id（與網格卡片上可點的專輯名同一條規則）。 */
export const resolveTrackAlbumLink = (
    track: SongResult,
    canResolve: TrackCatalogResolver,
): { album: Album; targetId: number | string } | null => {
    const album = track.album;
    const targetId = resolveTrackAlbumTargetId(track);
    if (!album || targetId === undefined || targetId === '') return null;
    if (track.sourceRef?.kind === 'online' && !canResolve(track as UnifiedSong, 'album', album)) return null;
    return { album, targetId };
};
