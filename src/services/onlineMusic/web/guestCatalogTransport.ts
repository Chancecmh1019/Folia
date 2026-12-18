import { guestPreviewLyrics } from './guestPreviewLyrics';
import type { FoliumSourceDef, FoliumSourceErrorCode, FoliumSourceSong } from '../../../mods/folium/sources/contract';

export const GUEST_CATALOG_ID = 'folia-guest-catalog';
export const GUEST_CATALOG_PREVIEW = 'https://folia-native-audio-qa.folia-one.pages.dev';
const idPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/u;
const catalogSizeLimit = 64;
const name = 'Folia 訪客曲庫';
type ErrorFactory = (code: FoliumSourceErrorCode, message: string) => Error;
type Data = Record<string, unknown>;
const record = (value: unknown): Data | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Data : null;
const text = (value: unknown): value is string => typeof value === 'string' && Boolean(value.trim()) && value.length <= 240;
const validId = (value: unknown): value is string => typeof value === 'string' && idPattern.test(value);
const duration = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 30_000 && value <= 86_400_000;

function toSong(value: unknown): FoliumSourceSong | null {
    const raw = record(value);
    if (!raw || !validId(raw.id) || !text(raw.title) || !text(raw.artist) || !duration(raw.durationMs)) return null;
    return { id: raw.id, title: raw.title, artists: [{ id: raw.artist, name: raw.artist, ref: false }], durationMs: raw.durationMs,
        ...(text(raw.album) ? { album: { id: raw.album, name: raw.album, ref: false } } : {}) };
}

async function fetchGuest(fetcher: typeof fetch, path: string): Promise<Response> {
    return fetcher('/api/guest' + path, {
        credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(3500),
    });
}

export async function guestCatalogIsReady(fetcher: typeof fetch): Promise<boolean> {
    try {
        const response = await fetchGuest(fetcher, '');
        if (!response.ok) return false;
        const status = record(await response.json());
        return status?.service === 'folia-guest-audio' && status.configured === true &&
            typeof status.catalogueSize === 'number' && Number.isInteger(status.catalogueSize) &&
            status.catalogueSize > 0 && status.catalogueSize <= catalogSizeLimit;
    } catch {
        return false;
    }
}

function audioUrl(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 2048) return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}

export function createGuestCatalogTransport(fetcher: typeof fetch, error: ErrorFactory): FoliumSourceDef {
    const request = async (operation: 'search' | 'song' | 'resolve', parameter: string, value: string): Promise<unknown> => {
        const response = await fetchGuest(fetcher, '/' + operation + '?' + new URLSearchParams({ [parameter]: value }));
        if (response.status === 404) return null;
        if (response.status === 503) throw error('unavailable', '尚未設定可供播放的 Folia 訪客曲庫。');
        if (!response.ok) throw error('unavailable', '暫時無法讀取 Folia 訪客曲庫。');
        return response.json();
    };
    return {
        id: GUEST_CATALOG_ID, displayName: name, mark: { letter: 'F', color: '#437f70' },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const q = query.trim();
                    if (!q || q.length > 120 || limit <= 0) return { items: [], hasMore: false };
                    const raw = record(await request('search', 'q', q));
                    if (!Array.isArray(raw?.tracks)) return { items: [], hasMore: false };
                    const all = raw.tracks.slice(0, catalogSizeLimit).map(toSong).filter((song) => song !== null);
                    return { items: all.slice(offset, offset + limit), hasMore: all.length > offset + limit };
                },
            },
            'songs@1': {
                access: 'anonymous',
                async getSong(id) {
                    if (!validId(id)) return null;
                    const song = toSong(await request('song', 'id', id));
                    return song?.id === id ? song : null;
                },
            },
            'playback.audio@1': {
                audioQualityLevels: ['standard'],
                async getAudioSource(song) {
                    if (!validId(song.id) || !duration(song.durationMs)) return null;
                    const audio = record(await request('resolve', 'id', song.id));
                    const url = audioUrl(audio?.mediaUrl);
                    if (!url || audio?.id !== song.id || audio.durationMs !== song.durationMs || audio.preview === true) return null;
                    return { url, quality: 'standard' };
                },
            },
            'lyrics@1': guestPreviewLyrics(fetcher),
        },
    };
}
