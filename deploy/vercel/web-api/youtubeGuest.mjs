const API = 'https://www.googleapis.com/youtube/v3/';
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

// Only official public data. No OAuth, signed-in cookies, stream URLs or third-party relay.
export function createYouTubeGuestSearch({
    readKey = () => process.env.FOLIA_YOUTUBE_DATA_API_KEY,
    fetchPublic = globalThis.fetch,
    now = Date.now,
} = {}) {
    const cache = new Map();
    let lastRequest = -Infinity;
    let inFlight = false;
    const respond = (status, data) => Response.json(data, {
        status, headers: { 'Cache-Control': 'no-store' },
    });
    const request = async (resource, fields, key, signal) => {
        const url = new URL(resource, API);
        url.search = new URLSearchParams({ ...fields, key }).toString();
        const response = await fetchPublic(url, { credentials: 'omit', redirect: 'error', signal });
        if (!response.ok) throw new Error('public catalog request failed');
        const data = await response.json();
        if (!Array.isArray(data.items)) throw new Error('invalid public catalog response');
        return data.items;
    };
    return async function search(req) {
        if (req.method !== 'GET') return respond(405, { error: 'method' });
        const key = readKey()?.trim();
        if (!key) return respond(503, { error: 'catalog-not-configured' });
        const q = new URL(req.url).searchParams.get('q')?.trim().normalize('NFC') ?? '';
        if (!q || q.length > 120 || /[\u0000-\u001F\u007F]/.test(q)) return respond(400, { error: 'invalid-query' });
        const cached = cache.get(q);
        if (cached && cached.until > now()) return respond(200, { items: cached.items });
        // Best-effort guard per process. Configure the provider project's quotas for aggregate protection.
        if (inFlight || now() - lastRequest < 3000) return respond(429, { error: 'try-again' });
        lastRequest = now();
        inFlight = true;
        try {
            const signal = AbortSignal.any([req.signal, AbortSignal.timeout(8000)]);
            const found = await request('search', {
                part: 'snippet', q, maxResults: '12', type: 'video', videoCategoryId: '10',
                videoEmbeddable: 'true', videoSyndicated: 'true', safeSearch: 'strict',
                fields: 'items(id/videoId)',
            }, key, signal);
            const ids = [...new Set(found.map(row => row?.id?.videoId).filter(id => typeof id === 'string' && VIDEO_ID.test(id)))].slice(0, 12);
            const details = !ids.length ? [] : await request('videos', {
                part: 'status,snippet,contentDetails', id: ids.join(','),
                fields: 'items(id,status(privacyStatus,embeddable),snippet(title,channelTitle,thumbnails,liveBroadcastContent),contentDetails(duration,contentRating))',
            }, key, signal);
            const byId = new Map(details.map(row => [row?.id, row]));
            const items = ids.flatMap(id => {
                const row = byId.get(id);
                const snippet = row?.snippet;
                const time = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(row?.contentDetails?.duration ?? '');
                if (row?.status?.privacyStatus !== 'public' || row.status.embeddable !== true || !time
                    || row.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted'
                    || snippet?.liveBroadcastContent !== 'none' || typeof snippet.title !== 'string'
                    || typeof snippet.channelTitle !== 'string') return [];
                const [hours, minutes, seconds] = time.slice(1).map(value => Number(value ?? 0));
                const total = hours * 3600 + minutes * 60 + seconds;
                if (!total || !Number.isSafeInteger(total)) return [];
                const duration = hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
                    : `${minutes}:${String(seconds).padStart(2, '0')}`;
                const artwork = snippet.thumbnails?.medium?.url;
                return [{ id, title: snippet.title, channel: snippet.channelTitle, duration,
                    ...(typeof artwork === 'string' && /^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/[\w.-]+$/.test(artwork) ? { artwork } : {}) }];
            });
            cache.set(q, { items, until: now() + 60_000 });
            if (cache.size > 32) cache.delete(cache.keys().next().value);
            return respond(200, { items });
        } catch {
            return respond(502, { error: 'catalog-unavailable' });
        } finally {
            inFlight = false;
        }
    };
}

export default createYouTubeGuestSearch();
