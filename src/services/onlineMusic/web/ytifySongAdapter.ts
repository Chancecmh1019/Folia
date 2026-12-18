import type { FoliumSourceSong } from '../../../mods/folium/sources/contract';

// Adapt only the public catalog shape described by ytify's YTItem
// (n-ce/ytify src/types.d.ts). Do not wire its private playback transport.
const ID = /^[A-Za-z0-9_-]{11}$/u;
const safeText = (input: unknown): string => {
    if (typeof input !== 'string' || /[\u0000-\u001f\u007f]/u.test(input)) return '';
    const value = input.trim();
    return value.length <= 240 ? value : '';
};
const durationMs = (input: unknown): number | null => {
    if (typeof input !== 'string' || !/^\d{1,3}(?::[0-5]\d){1,2}$/u.test(input)) return null;
    const seconds = input.split(':').reduce((value, field) => value * 60 + Number(field), 0);
    return seconds > 0 && seconds <= 24 * 3600 ? seconds * 1000 : null;
};

/** Match by provider recording ID. A video, playlist or channel is never a substitute for a song. */
export function normalizeYtifySong(raw: unknown): FoliumSourceSong | null {
    if (raw === null || typeof raw !== 'object') return null;
    const item = raw as Record<string, unknown>;
    if (item.type !== 'song' || typeof item.id !== 'string' || !ID.test(item.id)) return null;
    const title = safeText(item.title);
    // As ytify's own display does, separate a YouTube Music topic channel's
    // display suffix from the artist name used by Folia's lyric matchers.
    const artist = safeText(item.author).replace(/\s*-\s*Topic$/iu, '').trim();
    const length = durationMs(item.duration);
    if (!title || !artist || length === null) return null;
    const album = safeText(item.albumTitle);
    return {
        id: item.id,
        title,
        artists: [{ id: safeText(item.authorId) || artist, name: artist, ref: false }],
        ...(album ? { album: { id: safeText(item.albumId) || album, name: album, ref: false } } : {}),
        durationMs: length,
    };
}

export function normalizeYtifySongResults(raw: unknown): FoliumSourceSong[] {
    if (!Array.isArray(raw)) return [];
    const songs = new Map<string, FoliumSourceSong>();
    for (const item of raw.slice(0, 100)) {
        const track = normalizeYtifySong(item);
        if (track && !songs.has(track.id)) songs.set(track.id, track);
    }
    return Array.from(songs.values());
}
