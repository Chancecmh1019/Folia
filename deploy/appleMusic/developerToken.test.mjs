import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import test from 'node:test';
import { createAppleMusicDeveloperTokenIssuer } from './developerToken.mjs';

const origin = 'https://music.example.com';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const config = {
  FOLIA_APPLE_MUSIC_WEB: 'true',
  FOLIA_APPLE_MUSIC_WEB_ORIGIN: origin,
  FOLIA_APPLE_MUSIC_TEAM_ID: 'FOLIADEMO1',
  FOLIA_APPLE_MUSIC_KEY_ID: 'FOLIADEMO2',
  FOLIA_APPLE_MUSIC_PRIVATE_KEY: pem,
};
const asJson = value => JSON.parse(Buffer.from(value, 'base64url'));

test('starts disabled and rejects ambiguous origins and invalid key material', async () => {
  assert.equal(await createAppleMusicDeveloperTokenIssuer({}), null);
  for (const change of [
    { FOLIA_APPLE_MUSIC_WEB: 'false' },
    { FOLIA_APPLE_MUSIC_WEB_ORIGIN: 'http://music.example.com' },
    { FOLIA_APPLE_MUSIC_WEB_ORIGIN: origin + '/' },
    { FOLIA_APPLE_MUSIC_WEB_ORIGIN: origin + ',https://other.example.com' },
    { FOLIA_APPLE_MUSIC_TEAM_ID: 'invalid' },
    { FOLIA_APPLE_MUSIC_PRIVATE_KEY: 'invalid' },
    { FOLIA_APPLE_MUSIC_PRIVATE_KEY: generateKeyPairSync('ec', { namedCurve: 'secp384r1' })
      .privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() },
  ]) assert.equal(await createAppleMusicDeveloperTokenIssuer({ ...config, ...change }), null);
});

test('signs a short-lived exact-origin developer token without including user or private key data', async () => {
  const issuer = await createAppleMusicDeveloperTokenIssuer({
    ...config, FOLIA_APPLE_MUSIC_PRIVATE_KEY: pem.replace(/\n/g, '\\n'),
  }, () => 1_800_000_000_000);

  for (const rejected of [undefined, 'null', origin + '.example.net', origin + '/', 'https://other.example.com']) {
    assert.equal(await issuer(rejected), null);
  }
  const response = await issuer(origin);
  const [header, payload, signature] = response.developerToken.split('.');
  assert.equal(Buffer.from(signature, 'base64url').length, 64);
  assert.equal(verify('sha256', Buffer.from(header + '.' + payload, 'ascii'),
    { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')), true);
  assert.deepEqual(asJson(header), { alg: 'ES256', kid: 'FOLIADEMO2' });
  assert.deepEqual(asJson(payload), { iss: 'FOLIADEMO1', iat: 1_800_000_000, exp: 1_800_003_600, origin: [origin] });
  assert.deepEqual(Object.keys(response), ['developerToken', 'expiresAt']);
  assert.equal(response.expiresAt, 1_800_003_600);
  assert.equal(Object.isFrozen(response), true);
});

test('reuses the current token and renews it before expiration', async () => {
  let time = 1_800_000_000_000;
  const issuer = await createAppleMusicDeveloperTokenIssuer(config, () => time);
  const [first, parallel] = await Promise.all([issuer(origin), issuer(origin)]);
  assert.equal(first, parallel);
  time += 30 * 60 * 1000;
  assert.equal(await issuer(origin), first);
  time += 25 * 60 * 1000;
  const next = await issuer(origin);
  assert.notEqual(next.developerToken, first.developerToken);
  assert.equal(next.expiresAt - first.expiresAt, 55 * 60);
});
