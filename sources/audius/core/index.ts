import type { FoliumSourceDef, FoliumSourceSong } from '@folia/folium';

const base = 'https://api.audius.co/v1';
const idPattern = /^[A-Za-z0-9]{3,32}$/;
const restrictedLabel = {
    en: 'Open in Audius to check playback availability',
    'zh-TW': '請在 Audius 確認此曲目能否播放',
    ja: '再生できるかどうかは Audius でご確認ください',
    ko: 'Audius에서 재생 가능 여부를 확인해 주세요',
};
const permalinkPattern = /^\/[a-z\d_-]+\/[a-z\d_-]+\/?$/i;
type Row = Record<string, unknown>;
const object = (x: unknown): Row => x && typeof x === 'object' && !Array.isArray(x) ? x as Row : {};
const titleOf = (x: unknown): string => typeof x === 'string' ? x.trim().slice(0, 400) : '';

const artworkUrl = (x: unknown): string | undefined => {
    if (typeof x !== 'string' || x.length > 1024) return;
    try {
        const url = new URL(x);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
            (url.hostname.endsWith('.open-audio-validator.com') || url.hostname.endsWith('.audius.co'))) return url.href;
    } catch { /* Ignore unknown artwork. */ }
};

export function normalizeAudiusTrack(input: unknown): FoliumSourceSong | null {
    const r = object(input);
    const id = titleOf(r.id);
    const title = titleOf(r.title);
    if (!idPattern.test(id) || !title || r.is_delete === true || r.is_unlisted === true || r.is_scheduled_release === true) return null;
    const user = object(r.user);
    const name = titleOf(user.name ?? user.handle);
    const publicStream = r.is_streamable === true && r.is_stream_gated === false &&
        r.is_available === true && object(r.access).stream === true && r.stream_conditions == null &&
        (r.allowed_api_keys == null || (Array.isArray(r.allowed_api_keys) && r.allowed_api_keys.length === 0));
    const permalink = titleOf(r.permalink);
    const art = object(r.artwork);
    const cover = artworkUrl(art['480x480'] ?? art['150x150']);
    return {
        id, title, artists: name ? [{ id: titleOf(user.id), name, ref: false }] : [],
        ...(typeof r.duration === 'number' && Number.isSafeInteger(r.duration) && r.duration > 0 ? { durationMs: r.duration * 1000 } : {}),
        ...(cover ? { coverUrl: cover } : {}),
        data: { publicStream, permalink: permalinkPattern.test(permalink) ? permalink : '' },
    };
}

export function createSource(request: typeof fetch = globalThis.fetch): FoliumSourceDef {
    const get = async (path: string, params = new URLSearchParams()) => {
        params.set('app_name', 'Folia');
        const response = await request(`${base}${path}?${params}`, {
            credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8500),
        });
        if (response.status === 404 && /^\/tracks\/[A-Za-z0-9]+$/.test(path) && path !== '/tracks/search') return null;
        if (!response.ok) throw new Error(`Audius catalog unavailable (HTTP ${response.status})`);
        return object(await response.json()).data;
    };
    const lookup = async (id: string) => idPattern.test(id) ? normalizeAudiusTrack(await get(`/tracks/${id}`)) : null;
    return {
        id: 'audius', displayName: 'Audius', mark: { letter: 'A', color: '#7c3aed' },
        capabilities: {
            'search@1': {
                access: 'anonymous',
                async searchSongs(query, limit, offset) {
                    const q = query.trim().slice(0, 120);
                    if (!q) return { items: [], hasMore: false, nextOffset: offset };
                    const count = Math.max(1, Math.min(30, limit));
                    const start = Math.max(0, offset);
                    const rows = await get('/tracks/search', new URLSearchParams({ query: q, limit: String(count), offset: String(start) }));
                    if (!Array.isArray(rows)) throw new Error('Invalid Audius search response.');
                    const items = rows.slice(0, count).map(normalizeAudiusTrack).filter((item): item is FoliumSourceSong => item !== null);
                    return { items, hasMore: rows.length >= count, nextOffset: start + Math.min(rows.length, count) };
                },
            },
            'songs@1': {
                getSong: lookup,
                getAvailability: song => song.data?.publicStream === true ? { state: 'playable' } : { state: 'unknown', reason: 'restricted', label: restrictedLabel },
                getPageUrl: song => typeof song.data?.permalink === 'string' && permalinkPattern.test(song.data.permalink)
                    ? `https://audius.co${song.data.permalink}` : null,
            },
            'playback.audio@1': {
                audioQualityLevels: ['standard'],
                async getAudioSource(song) {
                    const current = await lookup(song.id);
                    if (current?.data?.publicStream !== true) return null;
                    return { url: `${base}/tracks/${song.id}/stream?app_name=Folia`, quality: 'standard' };
                },
            },
        },
    };
}
