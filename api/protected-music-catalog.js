// Server-side adapter only. Do not point it at a public/shared-cookie instance
// or expose the upstream system, QR, URL, stream, or share-link parser routes.
const sources = new Set(['netease', 'kugou', 'kuwo', 'migu']);
const sections = new Map([['song', 'songs'], ['album', 'albums'], ['playlist', 'playlists']]);
const MAX_BYTES = 512 * 1024;
const MAX_ROWS = 25;
const keywordPattern = /^[\p{L}\p{M}\p{N}\p{Zs}'’&+(),!？?\-‐–]+$/u;
const text = (value, size) => typeof value === 'string' ? value.trim().slice(0, size) : '';
const natural = v => Number.isSafeInteger(v) && v >= 0 ? v : undefined;

export function createProtectedMusicCatalog({ origin, request = globalThis.fetch }) {
  let base;
  try {
    const url = new URL(origin);
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) base = url.origin;
  } catch { /* Not configured. */ }
  return async function search({ keyword, source, kind = 'song', signal }) {
    if (!base) return { kind: 'unconfigured' };
    const q = typeof keyword === 'string' ? keyword.trim().normalize('NFKC') : '';
    if (!q || q.length > 100 || !keywordPattern.test(q) || !sources.has(source) || !sections.has(kind)) {
      return { kind: 'invalid-query' };
    }
    const target = new URL('/api/v1/music/search', base);
    target.search = new URLSearchParams({ q, type: kind, sources: source });
    const lifetime = AbortSignal.any([AbortSignal.timeout(7000), ...(signal ? [signal] : [])]);
    try {
      lifetime.throwIfAborted();
      const response = await request(target, { method: 'GET', redirect: 'error', credentials: 'omit',
        headers: { Accept: 'application/json' }, signal: lifetime });
      if (response.status === 429) {
        await response.body?.cancel();
        return { kind: 'throttled' };
      }
      if (!response.ok || !response.body || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        return { kind: 'unavailable' };
      }
      let size = 0;
      const chunks = [];
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > MAX_BYTES) return { kind: 'invalid-response' };
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (data?.code !== 200 || data.data?.type !== kind) return { kind: 'invalid-response' };
      const rows = data.data[sections.get(kind)];
      // The upstream may use a nil slice even when a provider's search fails.
      // Do not treat null as an authoritative empty result.
      if (rows === null) return { kind: 'unconfirmed-empty' };
      if (!Array.isArray(rows)) return { kind: 'invalid-response' };
      const entries = rows.slice(0, MAX_ROWS).flatMap(row => {
        if (row?.source !== source) return [];
        const id = text(row.id, 256);
        const title = text(row.name, 400);
        if (!id || !title) return [];
        return [{ id, title, source, kind,
          ...(kind === 'song' ? { artist: text(row.artist, 400), album: text(row.album, 400),
            durationSeconds: natural(row.duration) } : { trackCount: natural(row.track_count) }) }];
      });
      if (!entries.length && rows.length) return { kind: 'invalid-response' };
      return { kind: 'metadata-only', entries };
    } catch {
      return { kind: signal?.aborted ? 'cancelled' : 'unavailable' };
    }
  };
}
