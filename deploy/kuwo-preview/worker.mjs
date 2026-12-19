import folia from '../../worker/index.ts';
import { makeKuwoPreviewHandler } from './provider.mjs';
const handle = makeKuwoPreviewHandler();
const encoder = new TextEncoder();
async function isTester(request, secret) {
    const received = request.headers.get('authorization') || '';
    if (!received.startsWith('Basic ') || received.length > 200 || typeof secret !== 'string' || secret.length < 24) return false;
    const expected = 'Basic ' + btoa('tester:' + secret);
    const [a, b] = await Promise.all([received, expected].map(s => crypto.subtle.digest('SHA-256', encoder.encode(s)).then(x => new Uint8Array(x))));
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}
export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (env.KUWO_PREVIEW_HOST !== url.hostname || typeof env.KUWO_PREVIEW_HTTP_AUTH !== 'string' || env.KUWO_PREVIEW_HTTP_AUTH.length < 24) {
            return new Response('Folia preview is not enabled.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        }
        if (!await isTester(request, env.KUWO_PREVIEW_HTTP_AUTH)) {
            return new Response('Folia preview sign-in required.', { status: 401,
                headers: { 'WWW-Authenticate': 'Basic realm="Folia QA", charset="UTF-8"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
        }
        if (url.pathname.startsWith('/api/kuwo-preview/')) return handle(request, env);
        // The preview-only password never reaches a Folia provider or external host.
        const headers = new Headers(request.headers);
        headers.delete('authorization');
        const response = await folia.fetch(new Request(request, { headers }), env);
        const resultHeaders = new Headers(response.headers);
        resultHeaders.set('Cache-Control', 'private, no-store');
        resultHeaders.set('X-Robots-Tag', 'noindex, nofollow');
        return new Response(response.body, { status: response.status, headers: resultHeaders });
    },
};
