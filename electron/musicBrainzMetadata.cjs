'use strict';

const { setTimeout: sleep } = require('node:timers/promises');
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const UA = 'Folia/0.0.1 ( https://github.com/Chancecmh1019/Folia )';
const MAX_JSON = 2 * 1024 * 1024;
const MAX_THUMBNAIL = 1024 * 1024;

async function readBounded(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Metadata response is too large');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty metadata response');
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Metadata response is too large');
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

const coverHost = url => url.protocol === 'https:' && !url.username && !url.password && !url.port
  && (url.hostname === 'coverartarchive.org' || url.hostname === 'archive.org' || url.hostname.endsWith('.archive.org'));
const jpeg = buf => buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
const png = buf => buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

function createMusicBrainzClient({ fetchImpl = fetch, now = Date.now, delay = sleep } = {}) {
  let tail = Promise.resolve();
  let nextStart = 0;
  let pending = 0;
  const cache = new Map();
  const enqueue = task => {
    if (pending >= 10) return Promise.reject(new Error('Too many metadata requests'));
    pending++;
    const job = tail.then(task);
    tail = job.catch(() => {}).finally(() => { pending--; });
    return job;
  };
  const cached = key => {
    const entry = cache.get(key);
    if (!entry || entry.until <= now()) { cache.delete(key); return undefined; }
    return entry.value;
  };
  const remember = (key, value) => {
    cache.set(key, { value, until: now() + 5 * 60_000 });
    if (cache.size > 32) cache.delete(cache.keys().next().value);
    return value;
  };
  const pace = async signal => {
    signal.throwIfAborted();
    if (nextStart > now()) await delay(nextStart - now(), undefined, { signal });
    signal.throwIfAborted();
    nextStart = now() + 1100;
  };
  return async ({ operation, query, id } = {}, signal = new AbortController().signal) => {
    const text = typeof query === 'string' ? query.trim() : '';
    const search = operation === 'recording-search';
    const release = operation === 'release';
    const cover = operation === 'front-thumbnail';
    if ((!search && !release && !cover) || (search ? !text || text.length > 250 : typeof id !== 'string' || !UUID.test(id))) {
      throw new Error('Invalid metadata request');
    }
    const url = cover
      ? new URL(`https://coverartarchive.org/release/${id}/front-250`)
      : new URL(search ? 'https://musicbrainz.org/ws/2/recording' : `https://musicbrainz.org/ws/2/release/${id}`);
    if (!cover) {
      url.searchParams.set('fmt', 'json');
      if (search) {
        url.searchParams.set('query', text);
        url.searchParams.set('limit', '12');
      } else url.searchParams.set('inc', 'recordings+artist-credits+release-groups+labels');
    }
    const key = url.href;
    return enqueue(async () => {
      signal.throwIfAborted();
      const old = cached(key);
      if (old !== undefined) return old;
      await pace(signal);
      const fetchOptions = { headers: { 'User-Agent': UA, Accept: cover ? 'image/jpeg,image/png' : 'application/json' }, redirect: 'manual' };
      const request = addr => fetchImpl(addr, { ...fetchOptions, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
      let response = await request(url);
      if (!cover && (response.status === 429 || response.status === 503)) {
        const wait = Number(response.headers.get('retry-after'));
        await response.body?.cancel();
        if (Number.isFinite(wait) && wait > 5) {
          nextStart = Math.max(nextStart, now() + Math.min(wait * 1000, 60_000));
          throw new Error('MusicBrainz is rate limited; try again later');
        }
        nextStart = Math.max(nextStart, now() + 1200, now() + (Number.isFinite(wait) ? wait * 1000 : 0));
        await pace(signal);
        response = await request(url);
        if (response.status === 429 || response.status === 503) {
          nextStart = Math.max(nextStart, now() + 5000);
          await response.body?.cancel();
          throw new Error('MusicBrainz is rate limited; try again later');
        }
      }
      if (cover) {
        let location = url;
        for (let hops = 0; response.status >= 300 && response.status < 400; hops++) {
          const next = response.headers.get('location');
          await response.body?.cancel();
          if (!next || hops === 3) throw new Error('Unexpected artwork redirect');
          location = new URL(next, location);
          if (!coverHost(location)) throw new Error('Unexpected artwork host');
          response = await request(location);
        }
        if (response.status === 404) { await response.body?.cancel(); return remember(key, null); }
        if (!response.ok) { await response.body?.cancel(); throw new Error('Cover Art Archive lookup failed'); }
        const mime = response.headers.get('content-type')?.split(';')[0].trim();
        if (mime !== 'image/jpeg' && mime !== 'image/png') { await response.body?.cancel(); throw new Error('Unsupported thumbnail format'); }
        const bytes = await readBounded(response, MAX_THUMBNAIL);
        if (!(mime === 'image/jpeg' ? jpeg(bytes) : png(bytes))) throw new Error('Invalid thumbnail bytes');
        signal.throwIfAborted();
        return remember(key, { mime, base64: bytes.toString('base64') });
      }
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        await response.body?.cancel();
        throw new Error('MusicBrainz request failed');
      }
      const body = await readBounded(response, MAX_JSON);
      signal.throwIfAborted();
      return remember(key, JSON.parse(body.toString('utf8')));
    });
  };
}

module.exports = { createMusicBrainzClient };
