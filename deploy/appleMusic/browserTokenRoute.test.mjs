import assert from 'node:assert/strict';
import test from 'node:test';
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
