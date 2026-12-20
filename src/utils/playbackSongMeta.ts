import type { SongResult } from '../types';
import { resolveNavidromePlaybackCarrier } from './appPlaybackGuards';
import { getProviderSongMetadata } from '../services/onlineMusic/songMetadata';

// src/utils/playbackSongMeta.ts
// 播放釋出側共用的曲目展示欄位，供當前曲目與佇列鄰居走同一套取值規則。

/** 藝術家：優先 provider 後設資料，Navidrome 曲目回落到載體自身的 artists */
export const resolvePlaybackSongArtist = (song: SongResult | null | undefined): string | null => {
    if (!song) {
        return null;
    }

    const primaryArtists = getProviderSongMetadata(song).artists.map(artist => artist.name).filter(Boolean);
    if (primaryArtists.length > 0) {
        return primaryArtists.join(', ');
    }

    const navidromeSong = resolveNavidromePlaybackCarrier(song);
    return navidromeSong?.artists?.map(artist => artist.name).filter(Boolean).join(', ') || null;
};

/** 封面：只取曲目自身後設資料，不含播放器當前的即時/快取封面，鄰居曲目同樣適用 */
export const resolvePlaybackSongCoverUrl = (song: SongResult | null | undefined): string | null => (
    getProviderSongMetadata(song).coverUrl || null
);
