import type { FoliumSourceDef, FoliumSourceSong } from '../../../mods/folium/sources/contract';
import { registerFoliumWebSource } from './foliumWebSource';

const id = 'hearthis';
const name = 'hearthis.at';
const base = 'https://api-v2.hearthis.at';
const pathPattern = /^\/[a-z\d][a-z\d_-]{0,119}\/[a-z\d][a-z\d_-]{0,179}\/$/i;
const credit = {
    en: 'This track is not available for public playback on hearthis.at.',
    'zh-TW': 'hearthis.at 未開放公開播放這首曲目。',
    ja: 'この曲は hearthis.at での一般公開再生に対応していません。',
    ko: '이 곡은 hearthis.at에서 공개 재생할 수 없습니다.',
};
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (v: unknown) => typeof v === 'string' ? v.trim().slice(0, 400) : '';
const zero = (v: unknown) => v === 0 || v === '0' || v === false;
const link = (value: unknown, hosts: string[], publicListen = false): URL | null => {
    if (typeof value !== 'string' || value.length > 800) return null;
    try {
        const u = new URL(value);
        // A public anonymous listen URL may come with an opaque 's' value.
        // Keep the service-provided value; do not synthesize one or accept arbitrary query keys.
        const query = [...u.searchParams];
        const acceptedQuery = !u.search || (publicListen && query.length === 1 &&
            query[0][0] === 's' && /^[A-Za-z0-9_-]{1,64}$/.test(query[0][1]));
        return u.protocol === 'https:' && hosts.includes(u.host.toLowerCase()) && !u.username && !u.password && acceptedQuery && !u.hash ? u : null;
    } catch { return null; }
};
const publicHosts = ['hearthis.at', 'hearthis.app', 'www.hearthis.at'];

function parseHearthisTrack(value: unknown): { song: FoliumSourceSong; audioUrl: string | null } | null {
    const row = object(value);
    const page = link(row.permalink_url, publicHosts);
    const title = text(row.title);
    if (!page || !pathPattern.test(page.pathname) || !title || !zero(row.private) || !zero(row.is_live) ||
        row.is_live_video === true) return null;
    const artist = object(row.user);
    const artistName = text(artist.username);
    const audio = link(row.stream_url, publicHosts, true);
    const duration = typeof row.duration === 'string' && /^\d+(?:\.\d+)?$/.test(row.duration)
        ? Number(row.duration) : typeof row.duration === 'number' ? row.duration : 0;
    const audioUrl = zero(row.fan_exclusive_play) && audio?.pathname === page.pathname + 'listen/' ? audio.href : null;
    return { audioUrl, song: {
        id: page.pathname,
        title,
        artists: artistName ? [{ id: artistName, name: artistName, ref: false }] : [],
        ...(Number.isFinite(duration) && duration > 0 ? { durationMs: Math.round(duration * 1000) } : {}),
        data: { publicStream: audioUrl !== null },
    } };
}

export function normalizeHearthisTrack(value: unknown): FoliumSourceSong | null {
    return parseHearthisTrack(value)?.song ?? null;
}

export function createHearthisSource(request: typeof fetch = globalThis.fetch): FoliumSourceDef {
    let noRequestsBefore = 0;
    const get = async (path: string, params = new URLSearchParams()) => {
        if (Date.now() < noRequestsBefore) throw new Error('hearthis.at rate limit');
        const response = await request(`${base}${path}?${params}`, {
            credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(7500), referrerPolicy: 'no-referrer',
        });
        if (response.status === 429) {
            const after = response.headers.get('retry-after') || '';
            const next = /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after);
            noRequestsBefore = Number.isFinite(next) ? Math.max(Date.now() + 1000, next) : Date.now() + 60000;
        }
        if (response.status === 404 && path !== '/search/') return null;
        if (!response.ok) throw new Error(`hearthis.at unavailable (HTTP ${response.status})`);
        return response.json();
    };
    const lookup = async (trackId: string) => {
        if (!pathPattern.test(trackId)) return null;
        const track = parseHearthisTrack(await get(trackId));
        return track?.song.id.toLowerCase() === trackId.toLowerCase() ? track : null;
    };
    return {
        id, displayName: name, mark: { letter: 'h', color: '#596b37' },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const q = query.trim().slice(0, 100);
                    if (!q) return { items: [], hasMore: false, nextOffset: offset };
                    const count = Math.min(30, Math.max(1, limit));
                    const page = Math.floor(offset / count) + 1;
                    const rows: unknown = await get('/search/', new URLSearchParams({ type: 'tracks', t: q, count: String(count), page: String(page) }));
                    if (!Array.isArray(rows)) throw new Error('hearthis.at returned an invalid search result');
                    const items = rows.slice(0, count).map(normalizeHearthisTrack).filter((song): song is FoliumSourceSong => song !== null);
                    return { items, nextOffset: offset + count, hasMore: rows.length >= count };
                },
            },
            'songs@1': {
                getSong: async trackId => (await lookup(trackId))?.song ?? null,
                getPageUrl: song => pathPattern.test(song.id) ? `https://hearthis.at${song.id}` : null,
                getAvailability: song => song.data?.publicStream === true
                    ? { state: 'playable' } : { state: 'unknown', reason: 'restricted', label: credit },
            },
            'playback.audio@1': {
                audioQualityLevels: ['standard'],
                async getAudioSource(song) {
                    const current = await lookup(song.id);
                    return current?.audioUrl ? { url: current.audioUrl, quality: 'standard' } : null;
                },
            },
        },
    };
}

export function registerHearthisWebSource(): boolean {
    if (typeof window === 'undefined' || window.__FOLIA_RUNTIME_CONFIG__?.hearthisGuest !== true) return false;
    registerFoliumWebSource({
        package: { manifest: { id, name, version: '1.0.0', sources: [
            { id, name, requires: ['search@1', 'songs@1', 'playback.audio@1'] },
        ] }, locales: {} },
        create: () => createHearthisSource(),
    });
    return true;
}
