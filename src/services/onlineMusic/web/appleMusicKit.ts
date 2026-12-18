import { createAppleMusicPlayback, type MusicKitPlaybackSurface } from './appleMusicPlayback';

/** Official browser transport. No desktop session, user token, or media URL is exposed to Folia. */
const musicKitScript = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
const tokenPath = '/api/apple-music/developer-token';
const catalogOrigin = 'https://api.music.apple.com';
const secondsBeforeExpiry = 60;

export type AppleMusicWebFailure = 'not-configured' | 'rate-limited' | 'unavailable' | 'invalid-response' | 'authorization-required';
export class AppleMusicWebError extends Error {
    constructor(readonly code: AppleMusicWebFailure, readonly httpStatus?: number) {
        super('Apple Music: ' + code);
        this.name = 'AppleMusicWebError';
    }
}
type Token = { developerToken: string; expiresAt: number };
export type AppleMusicCatalogSong = {
    readonly id: string;
    readonly storefront: string;
    readonly title: string;
    readonly artist: string;
    readonly album: string;
    readonly durationMs: number;
    readonly hasAuthorizedPlayback: boolean;
    readonly hasLyrics: boolean;
    readonly canonicalUrl?: string;
    readonly artworkUrl?: string;
};

type MusicKitInstance = MusicKitPlaybackSurface & {
    authorize(): Promise<unknown>;
    unauthorize(): Promise<unknown>;
};
type MusicKitSdk = {
    configure(input: { developerToken: string; app: { name: string; build: string } }): Promise<MusicKitInstance>;
};

const object = (value: unknown): Record<string, unknown> | undefined =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const plain = (x: unknown): string => typeof x === 'string' ? x.trim() : '';
const isSongId = (id: string) => /^\d{1,20}$/u.test(id);
const normalizeStorefront = (input: unknown) => {
    const storefront = plain(input).toLowerCase();
    return /^[a-z]{2}$/u.test(storefront) ? storefront : '';
};

function safeHttpsUrl(raw: unknown, hostAllowed: (host: string) => boolean): string | undefined {
    if (typeof raw !== 'string' || raw.length > 2048) return undefined;
    try {
        const url = new URL(raw);
        return url.protocol === 'https:' && !url.port && !url.username && !url.password && hostAllowed(url.hostname)
            ? url.href : undefined;
    } catch { return undefined; }
}
function parseSong(value: unknown, storefront: string): AppleMusicCatalogSong | undefined {
    const resource = object(value);
    const id = plain(resource?.id);
    const fields = object(resource?.attributes);
    const title = plain(fields?.name);
    const artist = plain(fields?.artistName);
    if (resource?.type !== 'songs' || !isSongId(id) || !title || !artist) return undefined;
    const play = object(fields?.playParams);
    const size = fields?.durationInMillis;
    const image = plain(object(fields?.artwork)?.url).replaceAll('{w}', '512').replaceAll('{h}', '512');
    const canonicalUrl = safeHttpsUrl(fields?.url, host => host === 'music.apple.com');
    const artworkUrl = safeHttpsUrl(image, host => host.endsWith('.mzstatic.com'));
    return {
        id, storefront, title, artist, album: plain(fields?.albumName),
        durationMs: typeof size === 'number' && Number.isSafeInteger(size) && size > 0 ? size : 0,
        hasAuthorizedPlayback: play?.kind === 'song' && play?.id === id,
        hasLyrics: fields?.hasLyrics === true,
        ...(canonicalUrl && { canonicalUrl }), ...(artworkUrl && { artworkUrl }),
    };
}

const readJson = async (response: Response) => {
    try { return await response.json() as unknown; }
    catch { throw new AppleMusicWebError('invalid-response'); }
};

function failForStatus(response: Response, tokenRequest = false): void {
    if (response.ok) return;
    const status = response.status;
    if (tokenRequest && [404, 503].includes(status)) throw new AppleMusicWebError('not-configured', status);
    if (status === 429) throw new AppleMusicWebError('rate-limited', status);
    throw new AppleMusicWebError('unavailable', status);
}

let loadingSdk: Promise<MusicKitSdk> | undefined;
export function loadOfficialMusicKit(): Promise<MusicKitSdk> {
    const environment = typeof window !== 'undefined' ? window as Window & { MusicKit?: MusicKitSdk } : undefined;
    if (!environment || typeof document === 'undefined') return Promise.reject(new AppleMusicWebError('unavailable'));
    if (environment.MusicKit?.configure) return Promise.resolve(environment.MusicKit);
    if (loadingSdk) return loadingSdk;
    loadingSdk = new Promise<MusicKitSdk>((resolve, reject) => {
        const script = document.createElement('script');
        let timeout: ReturnType<typeof setTimeout>;
        const finish = (sdk?: MusicKitSdk) => {
            clearTimeout(timeout);
            document.removeEventListener('musickitloaded', ready);
            script.onload = script.onerror = null;
            if (sdk?.configure) resolve(sdk);
            else {
                script.remove();
                reject(new AppleMusicWebError('unavailable'));
            }
        };
        const ready = () => { if (environment.MusicKit?.configure) finish(environment.MusicKit); };
        script.src = musicKitScript;
        script.async = true;
        script.onload = ready;
        script.onerror = () => finish();
        document.addEventListener('musickitloaded', ready);
        timeout = setTimeout(() => finish(), 15000);
        document.head.appendChild(script);
    }).catch((error: unknown) => { loadingSdk = undefined; throw error; });
    return loadingSdk;
}

export function createAppleMusicWebClient({
    fetcher = globalThis.fetch.bind(globalThis), clock = Date.now, loadSdk = loadOfficialMusicKit, version = '0.0.1',
}: {
    fetcher?: typeof fetch;
    clock?: () => number;
    loadSdk?: () => Promise<MusicKitSdk>;
    version?: string;
} = {}) {
    let developerToken: Token | undefined;
    let player: MusicKitInstance | undefined;
    let initializing: Promise<void> | undefined;
    let authorization: Promise<void> | undefined;
    const playback = createAppleMusicPlayback(() => player);

    const currentDeveloperToken = async (signal?: AbortSignal): Promise<string> => {
        signal?.throwIfAborted();
        const now = Math.floor(clock() / 1000);
        if (developerToken && developerToken.expiresAt > now + secondsBeforeExpiry) return developerToken.developerToken;
        const response = await fetcher(tokenPath, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal });
        failForStatus(response, true);
        const json = object(await readJson(response));
        const token = plain(json?.developerToken);
        const expiresAt = json?.expiresAt;
        if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(token) || token.length > 4096
            || typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= now) {
            throw new AppleMusicWebError('invalid-response');
        }
        developerToken = { developerToken: token, expiresAt };
        return token;
    };

    return {
        playback,
        /** Prepare on source selection, before rendering an enabled sign-in button. Never triggers a sign-in popup. */
        prepareAuthorization() {
            if (player) return Promise.resolve();
            initializing ??= (async () => {
                const token = await currentDeveloperToken();
                const sdk = await loadSdk();
                player = await sdk.configure({ developerToken: token, app: { name: 'Folia', build: version } });
            })().finally(() => { initializing = undefined; });
            return initializing;
        },
        /** The UI must call directly from the listener's click; never initiate authorization during search. */
        authorizeFromUserGesture() {
            if (!player) return Promise.reject(new AppleMusicWebError('unavailable'));
            if (player.isAuthorized) return Promise.resolve();
            const active = player;
            authorization ??= active.authorize().then(() => {
                if (!active.isAuthorized) throw new AppleMusicWebError('authorization-required');
            }, () => { throw new AppleMusicWebError('authorization-required'); }).finally(() => { authorization = undefined; });
            return authorization;
        },
        isAuthorized: () => Boolean(player?.isAuthorized),
        storefront: () => normalizeStorefront(player?.storefrontId) || undefined,
        async disconnect() {
            if (!player) return;
            if (authorization) await authorization.catch(() => {});
            if (player.isAuthorized) {
                try { await playback.stop(); }
                finally { await player.unauthorize(); }
            }
        },
        async searchSongs(term: string, storefrontInput: string, signal?: AbortSignal): Promise<AppleMusicCatalogSong[]> {
            const query = term.trim();
            if (!query) return [];
            const storefront = normalizeStorefront(storefrontInput);
            if (!storefront || query.length > 160) throw new AppleMusicWebError('invalid-response');
            const url = new URL('/v1/catalog/' + storefront + '/search', catalogOrigin);
            url.search = new URLSearchParams({ term: query, types: 'songs', limit: '20' }).toString();
            const token = await currentDeveloperToken(signal);
            const response = await fetcher(url, {
                headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, credentials: 'omit', redirect: 'error', signal,
            });
            failForStatus(response);
            const results = object(object(await readJson(response))?.results);
            if (!results) throw new AppleMusicWebError('invalid-response');
            if (!Object.hasOwn(results, 'songs')) return [];
            const songs = object(results.songs)?.data;
            if (!Array.isArray(songs)) throw new AppleMusicWebError('invalid-response');
            const parsed = songs.slice(0, 20).flatMap(item => parseSong(item, storefront) ?? []);
            if (songs.length > 0 && parsed.length === 0) throw new AppleMusicWebError('invalid-response');
            return parsed;
        },
    };
}
