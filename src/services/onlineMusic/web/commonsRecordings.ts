import { FOLIA_PROJECT_URL } from '../../projectLinks';
/**
 * Eligibility is evaluated per recording, not per composition or Commons search result.
 * Keep this registry private to the adapter. Only add a recording after reviewing its
 * author credit, license, file restrictions and supported encodings.
 */
const approved = [{
    id: '3536953',
    title: 'Eine kleine Nachtmusik, I. Allegro',
    performer: 'Advent Chamber Orchestra',
    composer: 'Wolfgang Amadeus Mozart',
    alias: 'Mozart K525 KV525 A Little Night Music 小夜曲 モーツァルト 모차르트',
    credit: 'Advent Chamber Orchestra (2005–06 season); Roxanna Pavel Goldstein, musical director; Elias Goldstein, managing director. Composition by Wolfgang Amadeus Mozart.',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
    path: '/wikipedia/commons/2/24/Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg',
    sha1: 'ef24a6787216716226ece3f97c33c36ec484295b',
    mime: 'application/ogg',
}, {
    id: '54206371',
    title: 'Sérénade mélancolique',
    performer: 'Grégor Monlun',
    composer: 'Pyotr Ilyich Tchaikovsky',
    alias: 'Serenade melancolique Op.26 柴可夫斯基 チャイコフスキー 차이콥스키',
    credit: 'Performed by Grégor Monlun; recorded and mixed by Cynthia Wong (2010, Concordia University). Composition by Pyotr Ilyich Tchaikovsky.',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Serenade_Melancolique_-_Tchaikovsky.ogg',
    license: 'CC BY 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0',
    path: '/wikipedia/commons/7/7f/Serenade_Melancolique_-_Tchaikovsky.ogg',
    sha1: '6b4e19928f6294c03738185703cfb8af5f92a553',
    mime: 'application/ogg',
}] as const;

type Approved = (typeof approved)[number];
export type CommonsRecording = Pick<Approved, 'id' | 'title' | 'composer' | 'performer' | 'credit' | 'license' | 'licenseUrl' | 'pageUrl'>;

function catalogItem({ id, title, composer, performer, credit, license, licenseUrl, pageUrl }: Approved): CommonsRecording {
    return { id, title, composer, performer, credit, license, licenseUrl, pageUrl };
}

export function approvedCommonsRecording(id: string): CommonsRecording | null {
    const recording = approved.find(row => row.id === id);
    return recording ? catalogItem(recording) : null;
}

function normalize(value: string): string {
    return value.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
}

export function searchApprovedCommonsRecordings(query: string): CommonsRecording[] {
    const tokens = normalize(query.slice(0, 120)).split(' ').filter(Boolean);
    if (tokens.length === 0) return [];
    return approved.filter(recording => {
        const index = normalize([recording.title, recording.composer, recording.performer, recording.alias].join(' '));
        return tokens.every(token => index.includes(token));
    }).map(catalogItem);
}

const object = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * The returned recording carries the mandatory credit and source/license links.
 * UI callers must present those at playback; do not route this through an
 * unattributed generic queue or infer eligibility from extmetadata alone.
 */
export function createCommonsRecordingResolver(request: typeof fetch = globalThis.fetch) {
    let retryAfter = 0;
    return async function resolve(id: string, signal?: AbortSignal): Promise<{ recording: CommonsRecording; audioUrl: string } | null> {
        const recording = approved.find(row => row.id === id);
        if (!recording) return null;
        if (Date.now() < retryAfter) throw new Error('Wikimedia Commons rate limit');
        const url = new URL('https://commons.wikimedia.org/w/api.php');
        url.search = new URLSearchParams({
            action: 'query', format: 'json', formatversion: '2', origin: '*',
            pageids: recording.id, prop: 'imageinfo', iiprop: 'sha1|mime|url|extmetadata',
            iiextmetadatafilter: 'LicenseUrl|Restrictions|AttributionRequired',
        }).toString();
        const timeout = AbortSignal.timeout(8000);
        const response = await request(url, {
            credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
            headers: { 'Api-User-Agent': `Folia/0.0.1 (${FOLIA_PROJECT_URL})` },
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        if (response.status === 429 || response.status === 503) {
            const after = response.headers.get('retry-after') ?? '';
            const next = /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after);
            retryAfter = Number.isFinite(next) ? Math.max(Date.now() + 1000, next) : Date.now() + 60000;
        }
        if (!response.ok) throw new Error(`Wikimedia Commons unavailable (HTTP ${response.status})`);
        const body = object(await response.json());
        if (body.error) throw new Error('Wikimedia Commons returned an API error');
        const pages = object(body.query).pages;
        if (!Array.isArray(pages) || pages.length !== 1) return null;
        const page = object(pages[0]);
        if (page.ns !== 6 || String(page.pageid) !== id || !Array.isArray(page.imageinfo) || page.imageinfo.length !== 1) return null;
        const file = object(page.imageinfo[0]);
        const license = object(file.extmetadata);
        if (file.sha1 !== recording.sha1 || file.mime !== recording.mime ||
            object(license.LicenseUrl).value !== recording.licenseUrl ||
            object(license.AttributionRequired).value !== 'true' ||
            object(license.Restrictions).value !== '' ||
            typeof file.url !== 'string') return null;
        try {
            const audio = new URL(file.url);
            if (audio.origin !== 'https://upload.wikimedia.org' || audio.pathname !== recording.path || audio.username || audio.password || audio.hash) return null;
            return { recording: catalogItem(recording), audioUrl: audio.origin + audio.pathname };
        } catch { return null; }
    };
}
