import type { FoliumSourceDef, FoliumSourceSong } from '../../mods/folium/sources/contract';
import { audiusTrackStreamUrl, getAudiusGuestTrack, searchAudiusGuestCatalog, type AudiusGuestTrack } from './audiusGuestCatalog';

const toSong = (track: AudiusGuestTrack): FoliumSourceSong => ({
    id: track.id,
    title: track.title,
    artists: [{ id: track.artistId ?? 'track-' + track.id, name: track.artist, ref: false }],
    durationMs: track.durationMs,
    kind: 'audius-public-track',
    data: { sourcePage: track.sourcePage, ...(track.coverUrl ? { previewArtwork: track.coverUrl } : {}) },
});

/** Candidate source definition; register only when the full stream-only path is ready. */
export function createAudiusGuestSource(request: typeof fetch = fetch): FoliumSourceDef {
    return {
        id: 'audius',
        displayName: 'Audius',
        shortName: 'Audius',
        mark: { letter: 'A', color: '#6E39C8' },
        itemKinds: { 'audius-public-track': { reported: false, lyrics: 'match', likable: true } },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const start = Math.min(20, Math.max(0, Math.trunc(offset) || 0));
                    const size = Math.min(20, Math.max(1, Math.trunc(limit) || 20));
                    if (start >= 20) return { items: [], hasMore: false };
                    const hits = await searchAudiusGuestCatalog(query, undefined, request);
                    const nextOffset = Math.min(hits.length, start + size);
                    return { items: hits.slice(start, nextOffset).map(toSong), hasMore: nextOffset < hits.length, nextOffset };
                },
            },
            'songs@1': {
                async getSong(id) {
                    const track = await getAudiusGuestTrack(id, request);
                    return track ? toSong(track) : null;
                },
            },
            'playback.audio@1': {
                streamOnly: true,
                audioQualityLevels: ['standard'],
                async getAudioSource(song) {
                    // A saved result cannot grant permission. Re-read the exact ID before handing
                    // out the URL; the official stream service can still refuse the request.
                    const track = await getAudiusGuestTrack(song.id, request);
                    return track ? { url: audiusTrackStreamUrl(track), quality: 'standard' } : null;
                },
            },
        },
    };
}
