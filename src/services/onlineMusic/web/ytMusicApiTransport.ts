import type { FoliumSourceDef, FoliumSourceSong } from '../../../mods/folium/sources/contract';

export const YTMUSIC_API_SOURCE_ID = 'folia-ytmusic-api-lab';
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/u;
const MAX_RESULTS = 25;
const CACHE_SIZE = 100;
const object = (value: unknown): Record<string, unknown> | null =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

export function ytMusicApiBase(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 500 || /[\\?#]/u.test(value)) return null;
    try {
        const u = new URL(value);
        if (u.username || u.password || u.pathname !== '/' || u.search || u.hash) return null;
        const local = u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
        return u.protocol === 'https:' || local ? u.origin : null;
    } catch { return null; }
}

function parseSeconds(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value) && value > 30 && value <= 86_400) return value;
    if (typeof value !== 'string' || !/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/u.test(value)) return null;
    const seconds = value.split(':').map(Number).reduce((sum, part) => sum * 60 + part, 0);
    return seconds > 30 && seconds <= 86_400 ? seconds : null;
}

export function normalizeYtMusicApiSong(value: unknown): FoliumSourceSong | null {
    const data = object(value);
    if (!data || typeof data.id !== 'string' || !VIDEO_ID.test(data.id) ||
        typeof data.title !== 'string' || !data.title.trim() || data.title.length > 240 ||
        data.preview === true || data.isPreview === true ||
        data.playableInFolia === false || data.playbackKind === 'official-youtube-page') return null;
    const artistRows = Array.isArray(data.artists) ? data.artists : [];
    const artistNames = artistRows.map(item => object(item)?.name).filter(
        (name): name is string => typeof name === 'string' && name.trim().length > 0 && name.length <= 240,
    );
    if (!artistNames.length && typeof data.artist === 'string' && data.artist.trim() && data.artist.length <= 240) {
        artistNames.push(data.artist);
    }
    if (!artistNames.length) return null;
    const seconds = parseSeconds(data.duration) ?? parseSeconds(data.durationText);
    if (seconds === null) return null;
    const album = typeof data.album === 'string' && data.album.trim() && data.album.length <= 240
        ? data.album.trim() : null;
    return {
        id: data.id,
        title: data.title.trim(),
        artists: artistNames.map(name => ({ id: name, name, ref: false })),
        durationMs: Math.round(seconds * 1000),
        ...(album ? { album: { id: album, name: album, ref: false } } : {}),
    };
}

export async function ytMusicApiIsReady(base: string, fetcher: typeof fetch = globalThis.fetch): Promise<boolean> {
    const origin = ytMusicApiBase(base);
    if (!origin) return false;
    try {
        const res = await fetcher(origin + '/health', {
            credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
            signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return false;
        const data = object(await res.json());
        return data?.status === 'online' && (data.service === 'YouTube Music REST API' || data.service === 'Folia Resolver Lab');
    } catch { return false; }
}

/**
 * Reject API responses that advertise a stream URL but actually return an
 * HTML challenge, JSON error, redirect or a non-seekable preview.
 * This is a small capability probe, not proof of long-duration playback.
 */
export async function ytMusicApiAudioRangeReady(url: string, fetcher: typeof fetch = globalThis.fetch): Promise<boolean> {
    try {
        const response = await fetcher(url, {
            method: 'GET',
            headers: { Range: 'bytes=0-1' },
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            cache: 'no-store',
            signal: AbortSignal.timeout(9000),
        });
        const type = response.headers.get('content-type') ?? '';
        const range = response.headers.get('content-range') ?? '';
        const mime = type.split(';')[0].trim().toLowerCase();
        const declaredSize = range.startsWith('bytes 0-1/') ? Number(range.slice('bytes 0-1/'.length)) : NaN;
        const ready = response.status === 206 &&
            mime.startsWith('audio/') && mime.length > 'audio/'.length &&
            Number.isSafeInteger(declaredSize) && declaredSize >= 32_768;
        try { await response.body?.cancel(); } catch { /* Some upstreams already close short bodies. */ }
        return ready;
    } catch { return false; }
}

/**
 * Experimental, operator-configured transport for YT-Music-API.
 * It never handles cookies, extracts media, proxies GoogleVideo, or claims playback availability.
 * The stream is attempted only after the user selects a song found in this session.
 */
export function createYtMusicApiTransport(base: string, fetcher: typeof fetch = globalThis.fetch): FoliumSourceDef {
    const origin = ytMusicApiBase(base);
    if (!origin) throw new Error('Invalid YT-Music-API origin');
    const known = new Map<string, FoliumSourceSong>();
    let retryAfter = 0;
    const search = async (query: string, count: number): Promise<unknown> => {
        if (Date.now() < retryAfter) throw new Error('YT-Music-API temporarily rate limited');
        const params = new URLSearchParams({ q: query, filter: 'songs', limit: String(count) });
        const response = await fetcher(origin + '/api/search?' + params, {
            credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
            signal: AbortSignal.timeout(8000),
        });
        if (response.status === 429) {
            const after = response.headers.get('retry-after') ?? '';
            const seconds = /^\d{1,4}$/u.test(after) ? Number(after) : 60;
            retryAfter = Date.now() + Math.max(1, Math.min(seconds, 300)) * 1000;
        }
        if (!response.ok) throw new Error('YT-Music-API search unavailable (HTTP ' + response.status + ')');
        return response.json();
    };
    return {
        id: YTMUSIC_API_SOURCE_ID,
        displayName: 'YT-Music-API · isolated lab',
        mark: { letter: 'Y', color: '#805d65' },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const q = query.trim();
                    if (!q || q.length > 120 || limit <= 0 || offset < 0 || offset >= MAX_RESULTS) {
                        return { items: [], hasMore: false };
                    }
                    const count = Math.min(MAX_RESULTS, Math.max(1, offset + limit));
                    const payload = object(await search(q, count));
                    if (!Array.isArray(payload?.results)) throw new Error('Invalid YT-Music-API search response');
                    const all = payload.results.slice(0, count).map(normalizeYtMusicApiSong).filter(
                        (song): song is FoliumSourceSong => song !== null,
                    );
                    for (const song of all) {
                        if (known.size >= CACHE_SIZE) known.delete(known.keys().next().value!);
                        known.set(song.id, song);
                    }
                    return { items: all.slice(offset, offset + limit), hasMore: all.length > offset + limit };
                },
            },
            'songs@1': {
                access: 'anonymous',
                async getSong(id) { return VIDEO_ID.test(id) ? known.get(id) ?? null : null; },
            },
            'playback.audio@1': {
                audioQualityLevels: ['standard'],
                async getAudioSource(song) {
                    if (!VIDEO_ID.test(song.id)) return null;
                    const original = known.get(song.id);
                    if (!original || original.durationMs !== song.durationMs || original.title !== song.title ||
                        original.artists.map(a => a.name).join('|') !== song.artists.map(a => a.name).join('|')) return null;
                    const url = origin + '/api/stream/' + song.id;
                    if (!await ytMusicApiAudioRangeReady(url, fetcher)) return null;
                    return { url, quality: 'standard' };
                },
            },
        },
    };
}
