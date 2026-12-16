import { normalizeAudiusGuestArtworkUrl } from './audiusGuestArtwork';

// Anonymous reads of the official Audius API. Catalog entries are eligible
// only with explicit public streaming permission; the API makes the final
// playback decision. No remote account, upload, cache or download behavior.
const api = new URL('https://api.audius.co/v1/');
const trackId = /^[A-Za-z0-9]{3,32}$/;
const canonicalPath = /^\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/;
const maxResults = 20;
type RecordData = Record<string, unknown>;
const record = (input: unknown): RecordData | null => input !== null && typeof input === 'object' && !Array.isArray(input)
    ? input as RecordData : null;
const displayText = (input: unknown) => typeof input === 'string' ? input.trim().slice(0, 240) : '';

export interface AudiusGuestTrack {
    id: string;
    title: string;
    artist: string;
    artistId?: string;
    durationMs: number;
    sourcePage: string;
    coverUrl?: string;
}

function readTrack(input: unknown): AudiusGuestTrack | null {
    const item = record(input);
    if (!item || item.is_available !== true || item.is_streamable !== true || item.is_unlisted !== false
        || item.is_stream_gated !== false || item.stream_conditions !== null || record(item.access)?.stream !== true
        || (item.allowed_api_keys != null && (!Array.isArray(item.allowed_api_keys) || item.allowed_api_keys.length > 0))) return null;
    const { id, permalink, duration } = item;
    const title = displayText(item.title), artist = displayText(record(item.user)?.name);
    if (typeof id !== 'string' || !trackId.test(id) || !title || !artist || typeof duration !== 'number'
        || !Number.isFinite(duration) || duration <= 0 || duration > 86400
        || typeof permalink !== 'string' || !canonicalPath.test(permalink)) return null;
    const handle = record(item.user)?.handle;
    const artistId = typeof handle === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(handle) ? handle : undefined;
    const coverUrl = normalizeAudiusGuestArtworkUrl(record(item.artwork)?.['150x150']);
    return { id, title, artist, ...(artistId ? { artistId } : {}), ...(coverUrl ? { coverUrl } : {}), durationMs: Math.round(duration * 1000), sourcePage: new URL(permalink, 'https://audius.co').href };
}

export function readAudiusGuestCatalog(input: unknown): AudiusGuestTrack[] {
    const entries = record(input)?.data;
    if (!Array.isArray(entries)) throw new Error('Invalid Audius catalog response');
    const unique = new Map<string, AudiusGuestTrack>();
    for (const entry of entries.slice(0, maxResults)) {
        const playable = readTrack(entry);
        if (playable && !unique.has(playable.id)) unique.set(playable.id, playable);
    }
    return [...unique.values()];
}

export function audiusTrackStreamUrl(track: AudiusGuestTrack): string {
    if (!trackId.test(track.id)) throw new Error('Invalid Audius track identity');
    return new URL('tracks/' + track.id + '/stream', api).href;
}

export async function searchAudiusGuestCatalog(query: string, signal?: AbortSignal, request: typeof fetch = fetch): Promise<AudiusGuestTrack[]> {
    const text = query.trim();
    if (!text) return [];
    if (text.length > 160) throw new Error('Audius search is too long');
    const url = new URL('tracks/search', api);
    url.searchParams.set('query', text);
    url.searchParams.set('limit', String(maxResults));
    return readAudiusGuestCatalog(await readCatalogResponse(url, request, signal));
}

async function readCatalogResponse(url: URL, request: typeof fetch, signal?: AbortSignal): Promise<unknown> {
    const deadline = AbortSignal.timeout(8_000);
    const response = await request(url, {
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('Audius catalog HTTP ' + response.status);
    return response.json();
}

export async function getAudiusGuestTrack(id: string, request: typeof fetch = fetch): Promise<AudiusGuestTrack | null> {
    if (!trackId.test(id)) return null;
    const url = new URL('tracks/' + id, api);
    const track = readTrack(record(await readCatalogResponse(url, request))?.data);
    return track?.id === id ? track : null;
}
