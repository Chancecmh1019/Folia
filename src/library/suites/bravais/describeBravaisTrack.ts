import type { TFunction } from 'i18next';
import type { SongResult } from '../../../types';
import { getSongAlbumLabel, getSongArtistLabel, getSongCoverUrl, getSongDurationMs } from '../../../services/onlineMusic/songMetadata';
import { getTrackSourceLabel, getTrackSwappedFromLabel, getTrackUnplayableLabel, isTrackShownUnplayable, isTrackSourceUnavailable, TRACK_SWAPPED_MARK } from '../../../services/foliaPlaylist/trackSourceState';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { isLocalAlbumCoverFallback } from '../../../services/playbackAdapters';
import type { TrackDescription } from './bravaisProjection';

// src/library/suites/bravais/describeBravaisTrack.ts
// 一首歌在磁貼上要的展示欄位，取自與 Lattice（latticeModel）相同的後設資料 helper。歌手名按 track.artists 的順序給出：
// 聚焦卡上的第 i 個歌手鍊接與 core 的 resolveTrackArtistLinks(track)[i] 對得上；曲目沒有 artists 時退回後設資料的歌手名。

export const describeBravaisTrack = (track: SongResult): TrackDescription => {
    const names = (track.artists ?? []).map(artist => artist.name || '');
    const label = getSongArtistLabel(track);
    return {
        artists: names.some(Boolean) ? names : (label ? [label] : []),
        album: getSongAlbumLabel(track) || track.album?.name || '',
        coverUrl: getSongCoverUrl(track) || track.album?.coverUrl,
        ...(isLocalAlbumCoverFallback(track) ? { albumCoverLent: true } : {}),
        durationMs: getSongDurationMs(track) || track.durationMs || 0,
        playbackKey: getPlaybackSongKey(track),
        // 平臺說下架的，或者來源此刻不在的（音源停用、解除安裝，Navidrome 沒配置）。
        unavailable: isTrackShownUnplayable(track),
    };
};

/**
 * 混合來源的歌單（Folia 聚合歌單）裡的一首：副標題後面接上來源的名字；來源不在時接的是原因（音源已停用之類）。
 */
export const describeBravaisSourcedTrack = (track: SongResult, t: TFunction): TrackDescription => {
    // 換過來源的行（轉存時改由別的音源播放）：來源名後面一個小記號，懸停說明原來是哪個來源的歌。
    const swappedFrom = getTrackSwappedFromLabel(track, t);
    const source = swappedFrom ? `${getTrackSourceLabel(track, t)} ${TRACK_SWAPPED_MARK}` : getTrackSourceLabel(track, t);
    return {
        ...describeBravaisTrack(track),
        note: isTrackSourceUnavailable(track) ? `${source} · ${getTrackUnplayableLabel(track, t, '')}` : source,
        ...(swappedFrom ? { hint: swappedFrom } : {}),
    };
};
