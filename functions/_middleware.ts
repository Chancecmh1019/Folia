import { guestPreviewEnv } from './guestPreviewCatalogue';
import { guestAudioResponse, type GuestAudioEnv } from './guestAudio';

/**
 * Same-origin Pages facade for Folia's own Worker. Never route to an origin
 * chosen by the browser, and do not transform the Request or Range headers.
 */
type Context = {
    request: Request;
    env: GuestAudioEnv & { FOLIA_WORKER?: { fetch(request: Request): Promise<Response> } };
    next(): Promise<Response>;
};
const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function onRequest({ request, env, next }: Context): Promise<Response> {
    const guestAudio = guestAudioResponse(request, guestPreviewEnv(request, env));
    if (guestAudio) return guestAudio;
    const { pathname } = new URL(request.url);
    // This receipt belongs to the Pages bundle, not the Worker it happens to bind to.
    if (pathname === '/build-info.json') {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...noStore, Allow: 'GET, HEAD' } });
        }
        const asset = await next();
        if (!asset.ok || !/^application\/json(?:\s*;|$)/iu.test(asset.headers.get('content-type') ?? '')) {
            await asset.body?.cancel();
            return Response.json({ error: 'Build receipt not found' }, { status: 404, headers: noStore });
        }
        return new Response(request.method === 'HEAD' ? null : asset.body, {
            headers: { ...noStore, 'Content-Type': 'application/json; charset=utf-8' },
        });
    }
    if (pathname !== '/runtime-config.js' && pathname !== '/api' && !pathname.startsWith('/api/')) return next();
    if (!env.FOLIA_WORKER) return Response.json({ error: 'Folia API is not configured' }, { status: 503, headers: noStore });
    try {
        return await env.FOLIA_WORKER.fetch(request);
    } catch {
        return Response.json({ error: 'Folia API is temporarily unavailable' }, { status: 502, headers: noStore });
    }
}
