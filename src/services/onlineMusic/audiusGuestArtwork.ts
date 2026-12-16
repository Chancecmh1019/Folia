// The public API serves art through Audius content nodes. This preview uses only
// vetted operators and small track-art paths, never arbitrary response URLs.
const artworkNodes = /^(?:v\.monophonic\.digital|validator\.stuffisup\.com|val[0-9]{3}\.open-audio-validator\.com|audius-0[0-9]\.staked\.cloud|audius-content-[0-9]{1,2}\.figment\.io|audius-creator-[0-9]{1,2}\.theblueprint\.xyz)$/;
const smallArtworkPath = /^\/content\/[a-zA-Z0-9]{20,128}\/150x150\.jpg$/;


export function normalizeAudiusGuestArtworkUrl(address: unknown): string | undefined {
    if (typeof address !== 'string' || address.length > 480) return;
    try {
        const url = new URL(address);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.search && !url.hash
            && artworkNodes.test(url.hostname) && smallArtworkPath.test(url.pathname)) return url.href;
    } catch {
        // A missing or malformed cover doesn't make the track unplayable.
    }
}

const MAX_BYTES = 128 * 1024;

export async function fetchAudiusGuestArtwork(input: unknown, signal: AbortSignal, request: typeof fetch = fetch): Promise<Blob | null> {
    const url = normalizeAudiusGuestArtworkUrl(input);
    if (!url) return null;
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(5500)]);
    const response = await request(url, {
        cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: deadline,
        headers: { Accept: 'image/jpeg' },
    });
    const size = Number(response.headers.get('Content-Length'));
    if (!response.ok || response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'image/jpeg'
        || size > MAX_BYTES || !response.body) {
        await response.body?.cancel();
        return null;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    try {
        for (;;) {
            const part = await reader.read();
            if (part.done) break;
            bytes += part.value.byteLength;
            if (bytes > MAX_BYTES) {
                await reader.cancel();
                return null;
            }
            chunks.push(Uint8Array.from(part.value));
        }
    } finally {
        reader.releaseLock();
    }
    if (!bytes) return null;
    const blob = new Blob(chunks, { type: 'image/jpeg' });
    const magic = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
    return magic[0] === 0xff && magic[1] === 0xd8 && magic[2] === 0xff ? blob : null;
}
