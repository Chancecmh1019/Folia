const assert = require('node:assert/strict');
const { test } = require('node:test');
const config = { origin: 'https://library.example', key: 'fixture-key', ids: new Set(['public1', 'sp-unsafe']) };
const make = (path, options) => new Request('https://folia.example/api/public-library/' + path, options);
const wrapped = object => Response.json({ 'subsonic-response': { status: 'ok', ...object } });
const load = () => import('../api/mornye-public.js');

test('only returns explicitly published search hits without private fields, URLs or credentials', async () => {
  const { createMornyePublicHandler } = await load();
  const handler = createMornyePublicHandler({ config, fetcher: async (url, options) => {
    assert.equal(url.origin, config.origin);
    assert.equal(url.pathname, '/rest/search3.view');
    assert.equal(url.searchParams.get('query'), '夜空');
    assert.equal(url.searchParams.get('apiKey'), config.key);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    return wrapped({ searchResult3: { song: [
      { id: 'public1', title: '夜空', artist: '測試歌手', duration: 40, path: '/private/file', url: 'https://not-allowed.example/' },
      { id: 'sp-unsafe', title: 'Unavailable' }, { id: 'private1', title: 'Secret' },
    ] } });
  } });
  const res = await handler(make('search?q=' + encodeURIComponent('夜空')));
  assert.deepEqual(await res.json(), { items: [{ id: 'public1', title: '夜空', artist: '測試歌手', album: '', durationMs: 40000 }] });
});

test('rejects disabled setup, missing IDs, live downloads, mutation routes and invalid ranges without upstream calls', async () => {
  const { createMornyePublicHandler, readMornyePublicConfig } = await load();
  const trap = () => assert.fail('must not call upstream');
  const env = { FOLIA_MORNYE_PUBLIC: 'true', FOLIA_MORNYE_ORIGIN: config.origin, FOLIA_MORNYE_API_KEY: config.key };
  assert.equal(readMornyePublicConfig(env), null);
  assert.equal(readMornyePublicConfig({ ...env, FOLIA_MORNYE_PUBLIC_TRACK_IDS: 'sp-unsafe' }), null);
  assert.equal(readMornyePublicConfig({ ...env, FOLIA_MORNYE_PUBLIC_TRACK_IDS: 'public1', FOLIA_MORNYE_ORIGIN: 'http://other.example' }), null);
  assert.equal((await createMornyePublicHandler({ config: null, fetcher: trap })(make('search?q=Song'))).status, 503);
  const handler = createMornyePublicHandler({ config, fetcher: trap });
  for (const path of ['audio?id=private1', 'audio?id=sp-unsafe', 'song?id=private1', 'download?id=public1', 'deletePlaylist']) {
    assert.equal((await handler(make(path))).status, 404);
  }
  assert.equal((await handler(make('audio?id=public1', { headers: { Range: 'bytes=0-1,2-3' } }))).status, 416);
  assert.equal((await handler(make('search?q=Song', { method: 'POST' }))).status, 405);
});

test('returns actual byte-range media, stripping upstream headers and rejecting HTML and redirects', async () => {
  const { createMornyePublicHandler } = await load();
  const req = () => make('audio?id=public1', { headers: { Range: 'bytes=0-2', Cookie: 'not-forwarded' } });
  const handler = createMornyePublicHandler({ config, fetcher: async (url, options) => {
    assert.equal(url.pathname, '/rest/stream.view');
    assert.deepEqual(options.headers, { Range: 'bytes=0-2' });
    return new Response(new Uint8Array([1, 2, 3]), { status: 206, headers: {
      'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-2/99', 'Set-Cookie': 'secret=1',
    } });
  } });
  const res = await handler(req());
  assert.equal(res.status, 206);
  assert.equal(res.headers.get('content-range'), 'bytes 0-2/99');
  assert.equal(res.headers.get('set-cookie'), null);
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [1, 2, 3]);
  for (const response of [new Response('<script>', { headers: { 'Content-Type': 'text/html' } }),
    Response.redirect('https://example.net'), new Response('invalid range', { status: 206, headers: { 'Content-Type': 'audio/mpeg' } })]) {
    assert.equal((await createMornyePublicHandler({ config, fetcher: async () => response })(req())).status, 502);
  }
});

test('keeps lookup scoped to the requested published song even if upstream returns another one', async () => {
  const { createMornyePublicHandler } = await load();
  const handler = createMornyePublicHandler({ config, fetcher: async () => wrapped({ song: { id: 'private1', title: 'Secret' } }) });
  assert.equal((await handler(make('song?id=public1'))).status, 404);
});

test('on-demand mode accepts only remote IDs returned by the dedicated approved source', async () => {
  const { createMornyePublicHandler, readMornyePublicConfig } = await load();
  const env = { FOLIA_MORNYE_PUBLIC: 'true', FOLIA_MORNYE_MODE: 'on-demand', FOLIA_MORNYE_ORIGIN: config.origin,
    FOLIA_MORNYE_API_KEY: 'fixture-only-not-a-real-key-0123456789' };
  assert.equal(readMornyePublicConfig({ ...env, FOLIA_MORNYE_PUBLIC_TRACK_IDS: 'public1' }), null);
  const configured = readMornyePublicConfig(env);
  assert.equal(configured.onDemand, true);
  assert.equal(configured.ids.size, 0);
  const id = 'sp-FoliaOwnMusicFixture01';
  const calls = [];
  const handler = createMornyePublicHandler({ config: configured, fetcher: async url => {
    calls.push(url.pathname);
    if (url.pathname === '/rest/stream.view') return new Response('test', { headers: { 'Content-Type': 'audio/wav' } });
    return wrapped({ searchResult3: { song: [{ id, title: 'Approved remote track' }, { id: 'private1', title: 'Private file' }] } });
  } });
  const result = await handler(make('search?q=approved'));
  assert.equal((await result.json()).items[0].id, id);
  assert.deepEqual(calls, ['/rest/search3.view']);
  assert.equal((await handler(make('audio?id=private1'))).status, 404);
  assert.equal((await handler(make('audio?id=' + id))).status, 200);
  assert.deepEqual(calls, ['/rest/search3.view', '/rest/stream.view']);
});
