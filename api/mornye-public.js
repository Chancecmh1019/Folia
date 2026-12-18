// Public read-only view of an explicitly published library, never a Subsonic proxy.
const ON_DEMAND_ID = /^sp-[A-Za-z0-9]{22}$/;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const allowedId = id => typeof id === 'string' && ID.test(id) && !id.startsWith('sp-');
const audioTypes = new Set(['audio/mpeg', 'audio/flac', 'audio/x-flac', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm']);
const clean = value => typeof value === 'string' ? value.trim().slice(0, 400) : '';
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' };
const json = (status, data) => Response.json(data, { status, headers });

/** @param {Partial<Record<'FOLIA_MORNYE_PUBLIC' | 'FOLIA_MORNYE_ORIGIN' | 'FOLIA_MORNYE_API_KEY' | 'FOLIA_MORNYE_MODE' | 'FOLIA_MORNYE_PUBLIC_TRACK_IDS', string>>} env */
export function readMornyePublicConfig(env = process.env) {
  try {
    if (env.FOLIA_MORNYE_PUBLIC !== 'true') return null;
    const url = new URL(env.FOLIA_MORNYE_ORIGIN);
    const key = env.FOLIA_MORNYE_API_KEY?.trim();
    const onDemand = env.FOLIA_MORNYE_MODE === 'on-demand';
    if (env.FOLIA_MORNYE_MODE && !['library', 'on-demand'].includes(env.FOLIA_MORNYE_MODE)) return null;
    const ids = (env.FOLIA_MORNYE_PUBLIC_TRACK_IDS ?? '').split(',').map(id => id.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.hash || url.search ||
        !key || (onDemand ? key.length < 32 || !!env.FOLIA_MORNYE_PUBLIC_TRACK_IDS : ids.length > 1000 || !ids.every(allowedId))) return null;
    return { origin: url.origin, key, ids: new Set(onDemand ? [] : ids), onDemand };
  } catch { return null; }
}

export function createMornyePublicHandler({ config = readMornyePublicConfig(), fetcher = globalThis.fetch } = {}) {
  const fail = () => json(502, { error: 'Music library temporarily unavailable' });
  const request = (method, args, signal, range) => {
    const url = new URL('/rest/' + method + '.view', config.origin);
    url.search = new URLSearchParams({ v: '1.16.1', c: 'Folia', f: 'json', apiKey: config.key, ...args });
    return fetcher(url, { signal, redirect: 'error', credentials: 'omit', headers: range ? { Range: range } : {} });
  };
  const permits = id => typeof id === 'string' && (config.onDemand ? ON_DEMAND_ID.test(id) : allowedId(id) && config.ids.has(id));
  const project = track => {
    if (!permits(track?.id) || !clean(track.title)) return null;
    return { id: track.id, title: clean(track.title), artist: clean(track.artist), album: clean(track.album),
      ...(Number.isSafeInteger(track.duration) && track.duration > 0 && track.duration < 86400 ? { durationMs: track.duration * 1000 } : {}) };
  };
  return async req => {
    if (req.method !== 'GET') return json(405, { error: 'GET required' });
    if (!config) return json(503, { error: 'Public library not configured' });
    const url = new URL(req.url);
    const action = url.pathname.slice('/api/public-library/'.length);
    if (!url.pathname.startsWith('/api/public-library/') || !['search', 'song', 'audio'].includes(action)) return json(404, { error: 'Not found' });
    const id = url.searchParams.get('id');
    if (action !== 'search' && !permits(id)) return json(404, { error: 'Track not found' });
    try {
      // Bound metadata requests; let the app's connection govern an active audio stream.
      const signal = action === 'audio' ? req.signal : AbortSignal.any([req.signal, AbortSignal.timeout(5000)]);
      if (action === 'audio') {
        const range = req.headers.get('range');
        if (range && !/^bytes=(?:\d{1,12}-\d{0,12}|-\d{1,12})$/.test(range)) return json(416, { error: 'Invalid range' });
        const headerDeadline = new AbortController();
        const timer = setTimeout(() => headerDeadline.abort(), config.onDemand ? 35000 : 5000);
        const response = await request('stream', { id, format: 'raw' }, AbortSignal.any([signal, headerDeadline.signal]), range)
          .finally(() => clearTimeout(timer));
        const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
        const contentRange = response.headers.get('content-range');
        if (response.status === 416) {
          await response.body?.cancel();
          return new Response(null, { status: 416, headers: contentRange && /^bytes \*\/\d+$/.test(contentRange) ? { ...headers, 'Content-Range': contentRange } : headers });
        }
        if (![200, 206].includes(response.status) || !audioTypes.has(type) || !response.body ||
            (response.status === 206 && (!range || !contentRange || !/^bytes \d+-\d+\/\d+$/.test(contentRange)))) {
          await response.body?.cancel();
          return fail();
        }
        return new Response(response.body, { status: response.status, headers: { ...headers, 'Content-Type': type,
          'Accept-Ranges': 'bytes', ...(response.status === 206 ? { 'Content-Range': contentRange } : {}) } });
      }
      const q = (url.searchParams.get('q') ?? '').trim();
      if (action === 'search' && (!q || q.length > 100 || /[\p{Cc}\p{Cf}]/u.test(q))) return json(400, { error: 'Invalid search query' });
      const response = await (action === 'song' ? request('getSong', { id }, signal) :
        request('search3', { query: q, songCount: '50', albumCount: '0', artistCount: '0' }, signal));
      if (!response.ok || !response.body || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        return fail();
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > 512 * 1024) return fail();
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.['subsonic-response'];
      if (data?.status !== 'ok') return fail();
      if (action === 'song') {
        const song = data.song?.id === id ? project(data.song) : null;
        return song ? json(200, { song }) : json(404, { error: 'Track not found' });
      }
      const rows = data.searchResult3?.song ?? [];
      if (!Array.isArray(rows)) return fail();
      return json(200, { items: rows.slice(0, 50).map(project).filter(Boolean).slice(0, 25) });
    } catch {
      return fail();
    }
  };
}
