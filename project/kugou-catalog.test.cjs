const assert = require('node:assert/strict');
const { test } = require('node:test');

test('KuGou catalog requests reach the configured service without forwarding credentials', async () => {
  const { createKugouCatalogHandler } = await import('../api/kugou-catalog.js');
  const handler = createKugouCatalogHandler({
    readOrigin: () => 'https://catalog.example',
    requestCatalog: async (url, init) => {
      assert.equal(url.origin, 'https://catalog.example');
      assert.equal(url.pathname, '/search');
      assert.equal(url.searchParams.get('keyword'), '海');
      assert.equal(url.searchParams.get('type'), 'album');
      assert.equal(url.searchParams.get('pagesize'), '30');
      assert.deepEqual(init.headers, { Accept: 'application/json' });
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      return Response.json({ cookie: 'internal-only', data: { lists: [{ id: 1 }], total: 1 } });
    },
  });
  const response = await handler(new Request('https://folia.example/api/kugou-catalog/search?keyword=%E6%B5%B7&type=album', {
    headers: { Cookie: 'site-session', Authorization: 'Bearer test-fixture' },
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { data: { lists: [{ id: 1 }], total: 1 } });
});

test('KuGou catalog exposes only its guest search contract', async () => {
  const { createKugouCatalogHandler } = await import('../api/kugou-catalog.js');
  const handler = createKugouCatalogHandler({ readOrigin: () => undefined, requestCatalog: () => assert.fail('must not fetch') });
  const root = 'https://folia.example/api/kugou-catalog';
  assert.equal((await handler(new Request(root + '/search?keyword=track'))).status, 503);
  assert.equal((await handler(new Request(root + '/search?keyword=track&cookie=test'))).status, 400);
  assert.equal((await handler(new Request(root + '/search?keyword=track&pagesize=51'))).status, 400);
  assert.equal((await handler(new Request(root + '/search?keyword=one&keyword=two'))).status, 400);
  assert.equal((await handler(new Request(root + '/search', { method: 'POST' }))).status, 405);
  assert.equal((await handler(new Request(root + '/login/qr/key'))).status, 404);
});

test('KuGou catalog distinguishes upstream throttling and malformed responses from no matches', async () => {
  const { createKugouCatalogHandler } = await import('../api/kugou-catalog.js');
  let upstream = Response.json({ data: { lists: [], total: 0 } });
  const handler = createKugouCatalogHandler({ readOrigin: () => 'https://catalog.example', requestCatalog: () => upstream });
  const request = new Request('https://folia.example/api/kugou-catalog/search?keyword=track');
  assert.deepEqual(await (await handler(request)).json(), { data: { lists: [], total: 0 } });
  upstream = new Response('slow down', { status: 429, headers: { 'Retry-After': '15' } });
  const throttled = await handler(request);
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get('Retry-After'), '15');
  upstream = Response.json({ error_code: 20018, data: { lists: [] } });
  assert.equal((await handler(request)).status, 502);
  upstream = new Response('not JSON', { headers: { 'Content-Type': 'text/html' } });
  assert.equal((await handler(request)).status, 502);
});

test('KuGou cancels an obsolete guest search rather than completing an upstream request', async () => {
  const { createKugouCatalogHandler } = await import('../api/kugou-catalog.js');
  const cancel = new AbortController();
  let calls = 0;
  let start;
  const started = new Promise(resolve => { start = resolve; });
  const handler = createKugouCatalogHandler({
    readOrigin: () => 'https://catalog.example',
    requestCatalog: async (_url, { signal }) => {
      calls++;
      start();
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    },
  });
  const request = () => new Request('https://folia.example/api/kugou-catalog/search?keyword=track', { signal: cancel.signal });
  const pending = handler(request());
  await started;
  cancel.abort();
  assert.equal((await pending).status, 408);
  assert.equal((await handler(request())).status, 408);
  assert.equal(calls, 1);
});
