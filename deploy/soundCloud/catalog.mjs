// Server only. Public catalog reads do not use a listener account or distribute media URLs.
const tokenUrl = 'https://secure.soundcloud.com/oauth/token';
const tracksUrl = 'https://api.soundcloud.com/tracks';
const stashMarginMs = 60_000;

const trimmed = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const credential = /^[A-Za-z0-9._~-]{1,256}$/u;
const opaqueToken = /^[A-Za-z0-9._~+\/=-]{1,4096}$/u;
const approvedPage = (value) => {
    try {
        const link = new URL(value);
        if (link.origin === 'https://soundcloud.com' && !link.username && !link.password
            && /^\/[\w-]+\/[\w-]+\/?$/u.test(link.pathname)) return link.origin + link.pathname;
    } catch { /* Drop non-canonical metadata. */ }
    return undefined;
};

async function boundedJson(response, limit) {
    if (!response.ok || !response.body || !/^application\/json\b/iu.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        return null;
    }
    let bytes = 0;
    const chunks = [];
    for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > limit) return null;
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createSoundCloudCatalog({ env = process.env, request = globalThis.fetch, clock = Date.now } = {}) {
    const { FOLIA_SOUNDCLOUD_CLIENT_ID: id, FOLIA_SOUNDCLOUD_CLIENT_SECRET: secret } = env;
    if (env.FOLIA_SOUNDCLOUD_CATALOG !== 'true' || !credential.test(id ?? '') || !credential.test(secret ?? '')) return null;
    let cached;
    let pending;
    let retryAfter = 0;

    const exchange = async () => {
        try {
            const refreshing = cached?.refreshToken;
            // Refresh tokens are single-use. Do not allow another refresh attempt with this value.
            cached = undefined;
            const body = new URLSearchParams(refreshing
                ? { grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: refreshing }
                : { grant_type: 'client_credentials' });
            const headers = { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' };
            if (!refreshing) headers.Authorization = 'Basic ' + Buffer.from(id + ':' + secret).toString('base64');
            const response = await request(tokenUrl, { method: 'POST', headers, body,
                redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(6500) });
            if (response.status === 429) {
                const seconds = Number(response.headers.get('retry-after'));
                retryAfter = clock() + 1000 * (seconds > 0 && seconds <= 3600 ? seconds : 60);
            }
            const json = await boundedJson(response, 32 * 1024);
            if (typeof json?.access_token !== 'string' || !opaqueToken.test(json.access_token) || !Number.isSafeInteger(json?.expires_in) || json.expires_in <= 0) {
                retryAfter = Math.max(retryAfter, clock() + 60_000);
                return null;
            }
            cached = { accessToken: json.access_token, expiresAt: clock() + Math.min(json.expires_in, 3600) * 1000,
                refreshToken: typeof json.refresh_token === 'string' && opaqueToken.test(json.refresh_token) ? json.refresh_token : undefined };
            return cached;
        } catch {
            retryAfter = Math.max(retryAfter, clock() + 60_000);
            return null;
        }
    };
    const access = () => {
        if (cached && cached.expiresAt > clock() + stashMarginMs) return Promise.resolve(cached);
        if (clock() < retryAfter) return Promise.resolve(null);
        pending ??= exchange().finally(() => { pending = undefined; });
        return pending;
    };
    return async ({ term, signal } = {}) => {
        const q = typeof term === 'string' ? term.normalize('NFKC').trim() : '';
        if (!q || [...q].length > 160 || /[\p{Cc}\p{Cf}]/u.test(q)) return { kind: 'invalid-query' };
        try {
            signal?.throwIfAborted();
            const token = await access();
            signal?.throwIfAborted();
            if (!token) return { kind: 'unavailable' };
            const url = new URL(tracksUrl);
            url.search = new URLSearchParams({ q, access: 'playable', limit: '20', linked_partitioning: 'true' }).toString();
            const response = await request(url, { headers: { Accept: 'application/json', Authorization: 'OAuth ' + token.accessToken },
                redirect: 'error', credentials: 'omit',
                signal: AbortSignal.any([AbortSignal.timeout(7000), ...(signal ? [signal] : [])]) });
            if (response.status === 401 && cached === token) cached.expiresAt = 0;
            if (response.status === 429) { await response.body?.cancel(); return { kind: 'throttled' }; }
            const json = await boundedJson(response, 512 * 1024);
            if (!Array.isArray(json?.collection)) return { kind: 'unavailable' };
            const entries = json.collection.slice(0, 20).flatMap(row => {
                // 'playable' is returned upstream. Unknown, blocked and preview rows never become eligible here.
                if (row?.access !== 'playable') return [];
                const pageUrl = approvedPage(row.permalink_url);
                const title = trimmed(row.title, 250);
                const artist = trimmed(row.user?.username, 180);
                if (!pageUrl || !title || !artist) return [];
                return [{ pageUrl, title, artist, durationMs: Number.isSafeInteger(row.duration) && row.duration > 0 ? row.duration : null }];
            });
            return { kind: 'catalog', entries };
        } catch {
            return { kind: signal?.aborted ? 'cancelled' : 'unavailable' };
        }
    };
}
