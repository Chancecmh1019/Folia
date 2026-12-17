const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { join } = require('node:path');
const { test } = require('node:test');

const root = join(__dirname, '..');
const config = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));

test('Git pushes do not schedule Vercel builds; deployments are explicitly promoted', () => {
  assert.equal(config.git?.deploymentEnabled, false);
});

test('Vercel builds both explicit Express entry points and binds the private API', () => {
  assert.deepEqual(Object.keys(config.services), ['folia-one', 'folia-one-gateway', 'folia-one-api']);
  const front = config.services['folia-one'];
  assert.equal(front.root, '.');
  assert.equal(front.framework, 'vite');
  assert.equal(front.outputDirectory, 'dist');
  assert.equal(front.bindings, undefined);
  const app = config.services['folia-one-gateway'];
  assert.equal(app.root, 'deploy/vercel/web');
  assert.equal(app.framework, 'express');
  assert.equal(app.installCommand, 'npm --prefix ../../.. ci --ignore-scripts --include=dev');
  assert.equal(app.entrypoint, 'server.js');
  assert.deepEqual(app.bindings, [
    { type: 'service', service: 'folia-one-api', format: 'url', env: 'FOLIA_WEB_API_URL' },
  ]);
  for (const k of ['framework', 'runtime', 'installCommand', 'buildCommand', 'outputDirectory']) {
    assert.equal(config[k], undefined);
  }
  const api = config.services['folia-one-api'];
  assert.equal(api.framework, 'express');
  assert.equal(api.entrypoint, 'server.js');
  for (const entry of [app, api]) assert.ok(existsSync(join(root, entry.root, entry.entrypoint)));
});

test('only established API paths reach the gateway and the API service is never public', () => {
  const apiPaths = ['/runtime-config.js', '/api/apple-music/developer-token', '/api/public-library/:path*', '/api/kugou-catalog/search', '/api/qq', '/api/qq/:path*', '/api/lyric-proxy', '/api/generate-theme', '/api/generate-theme_openai', '/api/segment-lyrics'];
  assert.deepEqual(config.rewrites, [
    ...apiPaths.map(source => ({ source, destination: { service: 'folia-one-gateway' } })),
    { source: '/(.*)', destination: { service: 'folia-one' } },
  ]);
  for (const page of ['index', 'en', 'ja', 'ko']) {
    assert.ok(existsSync(join(root, 'public/guide', page + '.html')));
  }
});

async function withServer(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('public QQ and lyric requests preserve normal paths, status, payload and required headers', async t => {
  const { createServiceGateway } = await import('../api/folia-service-gateway.js');
  const calls = [];
  const upstream = await withServer(t, async (req, res) => {
    const body = [];
    for await (const piece of req) body.push(piece);
    calls.push({ url: req.url, method: req.method, headers: req.headers, body: Buffer.concat(body).toString() });
    res.writeHead(202, { 'content-type': 'application/json', 'x-folia-relay': 'test' });
    res.end('{"ok":true}');
  });
  const publicUrl = await withServer(t, createServiceGateway({ readBinding: () => upstream }));
  const qq = await fetch(publicUrl + '/api/qq/login/channels?format=json', {
    headers: { 'X-QQ-Session': 'test-fixture-session', Cookie: 'test-fixture-cookie' },
  });
  assert.equal(qq.status, 202);
  assert.equal(qq.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await qq.json(), { ok: true });
  assert.equal(calls[0].url, '/api/qq?format=json&path=%2Flogin%2Fchannels');
  assert.equal(calls[0].headers['x-qq-session'], 'test-fixture-session');
  assert.equal(calls[0].headers.cookie, undefined);

  const lyrics = await fetch(publicUrl + '/api/lyric-proxy?use=fallback', {
    method: 'POST', headers: { 'content-type': 'application/json', 'KG-Rec': 'test', 'X-QQ-Session': 'must-not-forward' },
    body: '{"test":true}',
  });
  assert.equal(lyrics.headers.get('x-folia-relay'), 'test');
  assert.deepEqual(await lyrics.json(), { ok: true });
  assert.equal(calls[1].url, '/api/lyric-proxy?use=fallback');
  assert.equal(calls[1].body, '{"test":true}');
  assert.equal(calls[1].headers['kg-rec'], 'test');
  assert.equal(calls[1].headers['x-qq-session'], undefined);

  const unrelated = await fetch(publicUrl + '/api/folia-service-gateway');
  assert.equal(unrelated.status, 404);
  assert.equal(calls.length, 2);
});

test('missing bindings fail closed and are not fetched', async t => {
  const { createServiceGateway } = await import('../api/folia-service-gateway.js');
  const publicUrl = await withServer(t, createServiceGateway({
    readBinding: () => undefined,
    fetchInternal: () => assert.fail('must not fetch'),
  }));
  const result = await fetch(publicUrl + '/api/qq');
  assert.equal(result.status, 503);
  assert.equal(result.headers.get('cache-control'), 'no-store');
});

test('both actual service entry points handle normal QQ and lyric checks over HTTP', async t => {
  const { default: privateApp } = await import('../deploy/vercel/web-api/server.js');
  const { default: publicApp } = await import('../deploy/vercel/web/server.js');
  const internal = await withServer(t, privateApp);
  const externallyVisible = await withServer(t, publicApp);
  const previous = process.env.FOLIA_WEB_API_URL;
  process.env.FOLIA_WEB_API_URL = internal;
  t.after(() => {
    if (previous === undefined) delete process.env.FOLIA_WEB_API_URL;
    else process.env.FOLIA_WEB_API_URL = previous;
  });
  const previousSecret = process.env.QQ_SESSION_SECRET;
  t.after(() => {
    if (previousSecret === undefined) delete process.env.QQ_SESSION_SECRET;
    else process.env.QQ_SESSION_SECRET = previousSecret;
  });
  delete process.env.QQ_SESSION_SECRET;
  const readChannels = async () => {
    const qq = await fetch(externallyVisible + '/api/qq/login/channels');
    assert.equal(qq.status, 200);
    assert.equal(qq.headers.get('cache-control'), 'private, no-store');
    const { data } = await qq.json();
    assert.deepEqual(new Set(data.channels), new Set(['qq', 'wechat']));
    return data.configured;
  };
  assert.equal(await readChannels(), false);
  // Random, process-local fixture; never reuse a deployed key.
  process.env.QQ_SESSION_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  assert.equal(await readChannels(), true);
  const lyrics = await fetch(externallyVisible + '/api/lyric-proxy');
  assert.equal(lyrics.status, 400);
  assert.equal(lyrics.headers.get('x-folia-relay'), 'refused');
  const nonRoute = await fetch(externallyVisible + '/api/navidrome-preset');
  assert.equal(nonRoute.status, 404);
});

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

test('a browser disconnect propagates through the Express adapter to KuGou', { timeout: 3000 }, async t => {
  const { default: express } = await import('express');
  const { fromFetchHandler } = await import('../deploy/vercel/http.mjs');
  const { createKugouCatalogHandler } = await import('../api/kugou-catalog.js');
  let start;
  let ended;
  const started = new Promise(resolve => { start = resolve; });
  const cancelled = new Promise(resolve => { ended = resolve; });
  const app = express();
  app.get('/api/kugou-catalog/search', fromFetchHandler(createKugouCatalogHandler({
    readOrigin: () => 'https://catalog.example',
    requestCatalog: async (_url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => { ended(); reject(signal.reason); }, { once: true });
      start();
    }),
  })));
  const base = await withServer(t, app);
  const req = require('node:http').get(base + '/api/kugou-catalog/search?keyword=track');
  req.on('error', () => {});
  t.after(() => req.destroy());
  await started;
  req.destroy();
  await cancelled;
});

test('disconnecting a browser request cancels its QQ request at the private API boundary', { timeout: 3000 }, async t => {
  const { createServiceGateway } = await import('../api/folia-service-gateway.js');
  let start;
  let end;
  const started = new Promise(resolve => { start = resolve; });
  const ended = new Promise(resolve => { end = resolve; });
  const privateUrl = await withServer(t, (_req, res) => {
    res.once('close', end);
    start();
  });
  const publicUrl = await withServer(t, createServiceGateway({ readBinding: () => privateUrl }));
  const req = require('node:http').get(publicUrl + '/api/qq/login/channels');
  req.on('error', () => {});
  t.after(() => req.destroy());
  await started;
  req.destroy();
  await ended;
});

test('gateway runtime script exposes only a boolean and does not need an upstream call', async t => {
  const { default: app } = await import('../deploy/vercel/web/server.js');
  const { runInNewContext } = require('node:vm');
  const root = await withServer(t, app);
  const flag = 'FOLIA_KUGOU_GUEST_CATALOG';
  const source = 'FOLIA_KUGOU_CATALOG_ORIGIN';
  const old = { [flag]: process.env[flag], [source]: process.env[source] };
  t.after(() => { for (const [key, val] of Object.entries(old)) val === undefined ? delete process.env[key] : process.env[key] = val; });
  delete process.env[flag];
  const check = async expected => {
    const response = await fetch(root + '/runtime-config.js');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-type'), /javascript/);
    const script = await response.text();
    assert.doesNotMatch(script, /origin-secret\.example|hidden-user/);
    const window = { __FOLIA_RUNTIME_CONFIG__: { deployment: 'existing' } };
    runInNewContext(script, { window });
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.kugouGuestCatalog, expected);
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.deployment, 'existing');
  };
  await check(undefined);
  process.env[flag] = 'true';
  process.env[source] = 'https://origin-secret.example';
  await check(true);
  process.env[source] = 'https://hidden-user@origin-secret.example';
  await check(false);
  process.env[flag] = 'false';
  process.env[source] = 'https://origin-secret.example';
  await check(false);
});

test('Vercel runtime config connects QQ to the same-origin gateway only when its binding is present', async t => {
  const { default: privateApp } = await import('../deploy/vercel/web-api/server.js');
  const { default: publicApp } = await import('../deploy/vercel/web/server.js');
  const { runInNewContext } = require('node:vm');
  const internal = await withServer(t, privateApp);
  const publicUrl = await withServer(t, publicApp);
  const key = 'FOLIA_WEB_API_URL';
  const previous = process.env[key];
  t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  const runtime = async (expected) => {
    const response = await fetch(publicUrl + '/runtime-config.js');
    const script = await response.text();
    assert.ok(!script.includes(internal));
    assert.doesNotMatch(script, /private\.example|hidden-user/);
    const window = { __FOLIA_RUNTIME_CONFIG__: { musicApiBases: { kugou: '/api/existing-kugou' } } };
    runInNewContext(script, { window });
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.musicApiBases.qq, expected);
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.qqGuestCatalogOnly, !!expected);
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.musicApiBases.kugou, '/api/existing-kugou');
    return window.__FOLIA_RUNTIME_CONFIG__.musicApiBases.qq;
  };

  delete process.env[key];
  await runtime(undefined);
  process.env[key] = 'https://hidden-user@private.example';
  await runtime(undefined);
  process.env[key] = internal;
  const qqPath = await runtime('/api/qq');
  const channels = await fetch(publicUrl + qqPath + '/login/channels');
  assert.equal(channels.status, 200);
  const { data } = await channels.json();
  assert.deepEqual(new Set(data.channels), new Set(['qq', 'wechat']));
});

test('Commons recordings require an explicit deployment opt-in, with only a boolean exposed', async t => {
  const { default: app } = await import('../deploy/vercel/web/server.js');
  const { runInNewContext } = require('node:vm');
  const root = await withServer(t, app);
  const flag = 'FOLIA_COMMONS_RECORDINGS_GUEST';
  const old = process.env[flag];
  t.after(() => { if (old === undefined) delete process.env[flag]; else process.env[flag] = old; });
  for (const value of [undefined, 'false', 'yes', 'not-a-public-value', 'true']) {
    if (value === undefined) delete process.env[flag];
    else process.env[flag] = value;
    const response = await fetch(root + '/runtime-config.js');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const script = await response.text();
    assert.doesNotMatch(script, /not-a-public-value/);
    const window = { __FOLIA_RUNTIME_CONFIG__: { deployment: 'existing', commonsRecordingsGuest: true } };
    runInNewContext(script, { window });
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.commonsRecordingsGuest, value === 'true');
    assert.equal(window.__FOLIA_RUNTIME_CONFIG__.deployment, 'existing');
  }
});
