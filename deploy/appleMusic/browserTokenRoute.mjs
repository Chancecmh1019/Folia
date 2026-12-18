export const appleMusicTokenPath = '/api/apple-music/developer-token';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export function createAppleMusicBrowserTokenRoute(issueToken) {
  return async function browserToken(request) {
    const { pathname, search } = new URL(request.url);
    const reply = (status, body, extraHeaders = {}) => Response.json(body, { status, headers: { ...headers, ...extraHeaders } });
    if (pathname !== appleMusicTokenPath || !issueToken) return reply(404, { error: 'Apple Music Web is not configured' });
    if (request.method !== 'POST') return reply(405, { error: 'Method not allowed' }, { Allow: 'POST' });
    // Origin is set by the browser for a same-origin POST. Keep the signed origin tied to configuration, not Host,
    // a request header supplied by a proxy, or any user-controlled query value.
    const fetchSite = request.headers.get('sec-fetch-site');
    const origin = request.headers.get('origin');
    if (!origin || (fetchSite && fetchSite !== 'same-origin')) return reply(403, { error: 'Origin not allowed' });
    if (search || request.body !== null) return reply(400, { error: 'Unexpected request parameters' });
    let token;
    try { token = await issueToken(origin); }
    catch { return reply(503, { error: 'Apple Music Web is temporarily unavailable' }); }
    if (!token) return reply(403, { error: 'Origin not allowed' });
    return reply(200, token);
  };
}
