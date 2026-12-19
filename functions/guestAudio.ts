/** Same-origin preview routes for an operator-authorized catalogue. Never fetch or proxy client URLs. */
export type GuestAudioEnv = {
    FOLIA_GUEST_AUDIO_ORIGIN?: string;
    FOLIA_GUEST_AUDIO_CATALOG?: string;
};

type Track = { id: string; title: string; artist: string; durationMs: number; file: string; isrc?: string; album?: string; attribution?: { creator: string; source: string; license: string; licenseUrl: string } };
const previewOrigins = new Set([
    'https://folia-native-audio-qa.folia-one.pages.dev',
    'https://engineering-ytmusic-api-isol.folia-one.pages.dev',
]);
const root = '/api/guest';
const safeId = /^[a-z0-9][a-z0-9_-]{0,63}$/u;
const mediaPath = /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:mp3|m4a|ogg|opus|flac|wav)$/iu;

function configuration(env: GuestAudioEnv): { origin: URL; tracks: Track[] } | null {
    const config = env.FOLIA_GUEST_AUDIO_CATALOG;
    if (!config || config.length > 32_768 || !env.FOLIA_GUEST_AUDIO_ORIGIN) return null;
    try {
        const origin = new URL(env.FOLIA_GUEST_AUDIO_ORIGIN);
        if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/') return null;
        const raw: unknown = JSON.parse(config);
        if (!Array.isArray(raw) || raw.length < 1 || raw.length > 64) return null;
        const ids = new Set<string>();
        const tracks: Track[] = [];
        for (const x of raw) {
            if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !safeId.test(x.id) || ids.has(x.id) ||
                typeof x.title !== 'string' || !x.title.trim() || x.title.length > 240 ||
                typeof x.artist !== 'string' || !x.artist.trim() || x.artist.length > 240 ||
                !Number.isSafeInteger(x.durationMs) || x.durationMs <= 30_000 || x.durationMs > 86_400_000 ||
                typeof x.file !== 'string' || x.file.length > 300 || !mediaPath.test(x.file) ||
                (x.isrc !== undefined && (typeof x.isrc !== 'string' || !/^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/u.test(x.isrc)))) {
                return null;
            }
            ids.add(x.id);
            tracks.push({ id: x.id, title: x.title.trim(), artist: x.artist.trim(), durationMs: x.durationMs,
                file: x.file,
                ...(typeof x.album === 'string' && x.album.length <= 240 ? { album: x.album.trim() } : {}),
                ...(x.attribution && typeof x.attribution.creator === 'string' && typeof x.attribution.license === 'string' &&
                    typeof x.attribution.source === 'string' && x.attribution.source.startsWith('https://') &&
                    typeof x.attribution.licenseUrl === 'string' && x.attribution.licenseUrl.startsWith('https://')
                    ? { attribution: { creator: x.attribution.creator, source: x.attribution.source, license: x.attribution.license,
                        licenseUrl: x.attribution.licenseUrl } } : {}),
                ...(x.isrc ? { isrc: x.isrc } : {}) });
        }
        return { origin, tracks };
    } catch {
        return null;
    }
}

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/(?<=\d)[,，](?=\d)/gu, '');

export function guestAudioResponse(request: Request, env: GuestAudioEnv): Response | undefined {
    const url = new URL(request.url);
    if (url.pathname !== root && !url.pathname.startsWith(root + '/')) return;
    const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
    if (!previewOrigins.has(url.origin)) return json({ code: 'NOT_FOUND' }, 404);
    if (request.method !== 'GET') return Response.json({ code: 'METHOD_NOT_ALLOWED' },
        { status: 405, headers: { ...headers, Allow: 'GET' } });
    const operation = url.pathname.slice(root.length) || "/status";
    if (operation !== '/status' && operation !== '/search' && operation !== '/song' && operation !== '/resolve') return json({ code: 'NOT_FOUND' }, 404);
    const config = configuration(env);
    if (operation === '/status') return json({ service: 'folia-guest-audio', configured: config !== null, catalogueSize: config?.tracks.length ?? 0 });
    if (!config) return json({ code: 'NO_AUTHORIZED_CATALOG' }, 503);
    const { origin, tracks } = config;
    if (operation === '/search') {
        const q = url.searchParams.get('q')?.trim() ?? '';
        if (!q || q.length > 120) return json({ code: 'INVALID_QUERY' }, 400);
        const words = fold(q).split(/\s+/u);
        return json({ tracks: tracks.filter((track) => words.every((word) => fold([track.title, track.artist, track.album ?? ''].join(' ')).includes(word)))
            .map(({ file: _file, ...track }) => track) });
    }
    const id = url.searchParams.get('id') ?? '';
    if (!safeId.test(id)) return json({ code: 'INVALID_TRACK_ID' }, 400);
    const track = tracks.find((item) => item.id === id);
    if (!track) return json({ code: 'TRACK_NOT_FOUND' }, 404);
    if (operation === '/song') {
        const { file: _file, ...metadata } = track;
        return json(metadata);
    }
    return json({ id: track.id, durationMs: track.durationMs, mediaUrl: new URL('/' + track.file, origin).href });
}
