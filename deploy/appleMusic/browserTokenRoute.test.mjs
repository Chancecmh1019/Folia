import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { appleMusicTokenPath, createAppleMusicBrowserTokenRoute } from './browserTokenRoute.mjs';

const origin = 'https://music.example.com';
const request = (options = {}, query = '') => new Request('https://music.example.com' + appleMusicTokenPath + query, {
  method: 'POST', headers: { origin, 'sec-fetch-site': 'same-origin' }, ...options,
});
const sample = Object.freeze({ developerToken: 'fixture.token.signature', expiresAt: 1_800_003_600 });

test('unconfigured route returns 404 without advertising a login', async () => {
  const response = await createAppleMusicBrowserTokenRoute(null)(request());
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('never calls the issuer for methods, cross-site fetches or supplied request parameters', async () => {
  let calls = 0;
  const handler = createAppleMusicBrowserTokenRoute(() => { calls++; return sample; });
  assert.equal((await handler(request({ method: 'GET' }))).status, 405);
  assert.equal((await handler(request({ headers: { origin, 'sec-fetch-site': 'cross-site' } }))).status, 403);
  assert.equal((await handler(request({ headers: {} }))).status, 403);
  assert.equal((await handler(request({}, '?origin=https://foreign.example'))).status, 400);
  assert.equal((await handler(request({ body: 'ignored?' }))).status, 400);
  assert.equal(calls, 0);
});

test('successful responses contain only the short-lived developer token envelope and no CORS permission', async () => {
  const handler = createAppleMusicBrowserTokenRoute(value => value === origin ? sample : null);
  assert.equal((await handler(request({ headers: { origin: 'https://wrong.example' } }))).status, 403);
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(await response.json(), sample);
});

test('actual gateway can issue a signed developer token with a generated test key', async t => {
  const pem = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const env = {
    FOLIA_APPLE_MUSIC_WEB: 'true', FOLIA_APPLE_MUSIC_WEB_ORIGIN: origin,
    FOLIA_APPLE_MUSIC_TEAM_ID: 'FOLIADEMO1', FOLIA_APPLE_MUSIC_KEY_ID: 'FOLIADEMO2',
    FOLIA_APPLE_MUSIC_PRIVATE_KEY: pem,
  };
  const saved = new Map(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  let app;
  try {
    ({ default: app } = await import('../vercel/web/server.js'));
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const configResponse = await fetch(base + '/runtime-config.js');
  const script = await configResponse.text();
  const window = {};
  assert.match(configResponse.headers.get('content-type'), /javascript/);
  assert.equal(configResponse.headers.get('cache-control'), 'no-store');
  runInNewContext(script, { window });
  assert.equal(window.__FOLIA_RUNTIME_CONFIG__.appleMusicWeb, true);
  for (const privateValue of [env.FOLIA_APPLE_MUSIC_TEAM_ID, env.FOLIA_APPLE_MUSIC_KEY_ID, origin, 'PRIVATE KEY']) {
    assert.equal(script.includes(privateValue), false);
  }
  const url = base + appleMusicTokenPath;
  const result = await fetch(url, { method: 'POST', headers: { Origin: origin } });
  assert.equal(result.status, 200);
  const { developerToken, expiresAt } = await result.json();
  const [, claims] = developerToken.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(claims, 'base64url')).origin, [origin]);
  assert.ok(expiresAt > Date.now() / 1000);
  assert.equal((await fetch(url, { method: 'POST', headers: { Origin: 'https://foreign.example' } })).status, 403);
});
