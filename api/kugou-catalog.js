const fields = [
  ['keyword', value => value.length > 0 && value.length <= 120 && !/[\u0000-\u001f\u007f]/u.test(value)],
  ['type', value => ['song', 'album', 'special'].includes(value)],
  ['page', value => /^[1-9]\d{0,2}$/.test(value)],
  ['pagesize', value => /^(?:[1-9]|[1-4]\d|50)$/.test(value)],
];
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const maxResponseBytes = 2 * 1024 * 1024;

function reply(status, error, extra = {}) {
  return Response.json({ error }, { status, headers: { ...headers, ...extra } });
}

export function parseKugouCatalogOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const origin = new URL(value);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/'
      || origin.search || origin.hash) return null;
    return origin.origin;
  } catch {
    return null;
  }
}

/** Catalog-only connection to the deployment owner's authorized HTTPS service, never a URL from the browser. */
export function createKugouCatalogHandler({
  readOrigin = () => process.env.FOLIA_KUGOU_CATALOG_ORIGIN,
  requestCatalog = globalThis.fetch,
} = {}) {
  return async function kugouCatalog(request) {
    if (request.method !== 'GET') return reply(405, 'Method not allowed', { Allow: 'GET' });
    const publicUrl = new URL(request.url);
    if (publicUrl.pathname !== '/api/kugou-catalog/search') return reply(404, 'Unknown catalog operation');

    const params = publicUrl.searchParams;
    if ([...params.keys()].some(key => !fields.some(([field]) => field === key))) {
      return reply(400, 'Unrecognized catalog parameter');
    }
    const target = new URL('https://invalid.example/search');
    for (const [key, validate] of fields) {
      const values = params.getAll(key);
      const value = values[0]?.trim();
      if (values.length > 1 || (value !== undefined && !validate(value)) || (key === 'keyword' && value === undefined)) {
        return reply(400, 'Invalid catalog parameters');
      }
      if (value !== undefined) target.searchParams.set(key, value);
    }
    target.searchParams.set('keywords', target.searchParams.get('keyword'));
    if (!target.searchParams.has('type')) target.searchParams.set('type', 'song');
    if (!target.searchParams.has('page')) target.searchParams.set('page', '1');
    if (!target.searchParams.has('pagesize')) target.searchParams.set('pagesize', '30');

    const origin = parseKugouCatalogOrigin(readOrigin());
    if (!origin || origin === publicUrl.origin) return reply(503, 'KuGou catalog is not configured');
    const upstreamUrl = new URL(target.pathname + target.search, origin);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
    try {
      if (signal.aborted) return reply(408, 'KuGou catalog request cancelled');
      const upstream = await requestCatalog(upstreamUrl, {
        method: 'GET', redirect: 'error', credentials: 'omit',
        headers: { Accept: 'application/json' }, signal,
      });
      if (upstream.status === 429) {
        await upstream.body?.cancel();
        const wait = upstream.headers.get('retry-after');
        return reply(429, 'KuGou catalog rate limit reached', wait && /^\d{1,5}$/.test(wait) ? { 'Retry-After': wait } : {});
      }
      if (!upstream.ok || !/^application\/json\b/i.test(upstream.headers.get('content-type') ?? '') || !upstream.body) {
        await upstream.body?.cancel();
        return reply(502, 'KuGou catalog is unavailable');
      }
      let total = 0;
      const chunks = [];
      for await (const chunk of upstream.body) {
        total += chunk.byteLength;
        if (total > maxResponseBytes) return reply(502, 'KuGou catalog response too large');
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const payload = data?.body ?? data;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)
        || typeof payload.data !== 'object' || !payload.data
        || ![0, 200].includes(Number(payload.error_code ?? payload.errcode ?? 0))
        || !Array.isArray(payload.data.lists ?? payload.data.list ?? payload.data.songs)) return reply(502, 'Invalid KuGou catalog response');
      // Do not send upstream headers, cookies, or unrelated account fields to a client.
      return Response.json({ data: {
        lists: payload.data.lists ?? payload.data.list ?? payload.data.songs,
        ...(Number.isSafeInteger(payload.data.total) && payload.data.total >= 0 ? { total: payload.data.total } : {}),
      } }, { headers });
    } catch {
      if (request.signal.aborted) return reply(408, 'KuGou catalog request cancelled');
      if (signal.aborted) return reply(504, 'KuGou catalog request timed out');
      return reply(502, 'KuGou catalog is unavailable');
    }
  };
}
