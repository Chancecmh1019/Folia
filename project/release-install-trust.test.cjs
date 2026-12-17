'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, generateKeyPairSync, sign } = require('node:crypto');
const { verifyInstallManifest, verifyInstallerBytes } = require('../electron/releaseInstallTrust.cjs');

const pair = generateKeyPairSync('ed25519');
const pin = pair.publicKey.export({ format: 'pem', type: 'spki' });
const installer = Buffer.from('installer fixture, not executable');
const base = { format: 'folia-update-v1', repository: 'Chancecmh1019/Folia', version: '0.0.2',
  channel: 'release', platform: 'win32', arch: 'x64', filename: 'Folia-0.0.2-windows-x64-setup.exe',
  bytes: installer.length, sha256: createHash('sha256').update(installer).digest('hex') };
function input(overrides = {}, options = {}) {
  const manifest = Buffer.from(JSON.stringify({ ...base, ...overrides }));
  return { manifest, signature: sign(null, manifest, pair.privateKey), publicKey: pin,
    candidate: { version: '0.0.2' }, mode: 'release', platform: 'win32', arch: 'x64', ...options };
}
test('accepts the selected signed asset and derives its URL without trusting server URLs', async () => {
  const asset = verifyInstallManifest(input({ url: 'https://example.invalid' }));
  assert.equal(asset.url, 'https://github.com/Chancecmh1019/Folia/releases/download/v0.0.2/Folia-0.0.2-windows-x64-setup.exe');
  await verifyInstallerBytes([installer.subarray(0, 5), installer.subarray(5)], asset);
});
test('rejects unsigned, modified, oversized or differently signed metadata', () => {
  const alternate = generateKeyPairSync('ed25519');
  for (const invalid of [
    input({}, { publicKey: undefined }), input({}, { signature: Buffer.alloc(0) }),
    input({}, { manifest: Buffer.alloc(4097) }),
    input({}, { manifest: input({ bytes: 1 }).manifest }),
    input({}, { publicKey: alternate.publicKey.export({ format: 'pem', type: 'spki' }) }),
  ]) assert.throws(() => verifyInstallManifest(invalid), /metadata/);
});
test('rejects a different release, filename, architecture, repository or platform even with a valid signature', () => {
  for (const invalid of [
    input({ repository: 'other/Folia' }), input({ format: 'unknown' }), input({ bytes: 1024 ** 3 + 1 }),
    input({ filename: '../Folia.exe' }), input({ arch: 'arm64' }), input({ sha256: 'invalid' }),
    input({}, { platform: 'darwin' }), input({}, { candidate: { version: '0.0.3' } }),
  ]) assert.throws(() => verifyInstallManifest(invalid), /match/);
});
test('pre-release is opt-in and cannot be relabeled stable', () => {
  const dev = { version: '0.0.2-dev.1', channel: 'prerelease', filename: 'Folia-0.0.2-dev.1-windows-x64-setup.exe' };
  const candidate = { version: dev.version };
  assert.throws(() => verifyInstallManifest(input(dev, { candidate })), /match/);
  assert.throws(() => verifyInstallManifest(input({ ...dev, channel: 'release' }, { candidate, mode: 'prerelease' })), /match/);
  assert.equal(verifyInstallManifest(input(dev, { candidate, mode: 'prerelease' })).version, dev.version);
});
test('rejects a truncated, oversized, substituted or non-binary installer stream', async () => {
  const asset = verifyInstallManifest(input());
  for (const invalid of [[installer.subarray(1)], [installer, Buffer.from('!')], [Buffer.alloc(installer.length)], ['text']]) {
    await assert.rejects(verifyInstallerBytes(invalid, asset), /Installer|binary/);
  }
});

test('release producer and installer verifier agree byte-for-byte and reject an unintended key', async () => {
  const { createSignedWindowsUpdate } = require('./sign-windows-update.cjs');
  const releaseInput = {
    version: '0.0.2-dev.1', filename: 'Folia-0.0.2-dev.1-windows-x64-setup.exe',
    installer: () => [installer.subarray(0, 5), installer.subarray(5)],
    signingKey: pair.privateKey.export({ format: 'pem', type: 'pkcs8' }), trustedKey: pin,
  };
  const manifest = await createSignedWindowsUpdate(releaseInput);
  const asset = verifyInstallManifest({ ...manifest, candidate: { version: releaseInput.version },
    publicKey: pin, mode: 'prerelease', platform: 'win32', arch: 'x64' });
  await verifyInstallerBytes([installer], asset);

  const unrelated = generateKeyPairSync('ed25519').publicKey.export({ format: 'pem', type: 'spki' });
  await assert.rejects(createSignedWindowsUpdate({ ...releaseInput, trustedKey: unrelated }), /does not match/);
  await assert.rejects(createSignedWindowsUpdate({ ...releaseInput, filename: 'old.exe' }), /versioned Windows/);
});

test('updater stages only verified bytes and removes truncated or redirected downloads', async t => {
  const { mkdtemp, readFile, readdir, rm } = require('node:fs/promises');
  const { tmpdir } = require('node:os');
  const { join } = require('node:path');
  const { stageVerifiedWindowsUpdate } = require('../electron/releaseInstallStaging.cjs');
  const stagingRoot = await mkdtemp(join(tmpdir(), 'folia-update-test-'));
  t.after(() => rm(stagingRoot, { recursive: true, force: true }));
  const trust = input();
  const cdn = 'https://release-assets.githubusercontent.com/fixture';
  const observed = [];
  const result = await stageVerifiedWindowsUpdate({ trust, stagingRoot, fetchAsset: async (url, init) => {
    observed.push(url);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    return observed.length === 1 ? Response.redirect(cdn) : new Response(installer);
  } });
  assert.equal(observed[1], cdn);
  assert.deepEqual(await readFile(result.path), installer);
  await result.dispose();
  for (const response of [
    () => new Response(installer.subarray(1)),
    () => new Response(Buffer.alloc(installer.length)),
    () => new Response(Buffer.concat([installer, Buffer.from('!')])),
    () => Response.redirect('https://example.invalid/Folia.exe'),
  ]) {
    await assert.rejects(stageVerifiedWindowsUpdate({ trust, stagingRoot, fetchAsset: async () => response() }));
    assert.deepEqual(await readdir(stagingRoot), []);
  }
  await assert.rejects(stageVerifiedWindowsUpdate({
    trust: { ...trust, signature: Buffer.alloc(64) }, stagingRoot, fetchAsset: async () => assert.fail('unsigned download'),
  }), /signature/);
});

test('follows the exact release tag from signed metadata lookup through installer staging', async t => {
  const { mkdtemp, readdir, rm } = require('node:fs/promises');
  const { tmpdir } = require('node:os');
  const { join } = require('node:path');
  const { stagePublishedWindowsUpdate } = require('../electron/releaseInstallStaging.cjs');
  const stagingRoot = await mkdtemp(join(tmpdir(), 'folia-update-feed-test-'));
  t.after(() => rm(stagingRoot, { recursive: true, force: true }));
  const { manifest, signature } = input();
  const root = 'https://github.com/Chancecmh1019/Folia/releases/download/v0.0.2/';
  const calls = [];
  const options = { candidate: { version: '0.0.2', url: 'https://example.invalid/' },
    currentVersion: '0.0.1-dev.2', mode: 'release', platform: 'win32', arch: 'x64', publicKey: pin, stagingRoot };
  const result = await stagePublishedWindowsUpdate({ ...options, fetchAsset: async url => {
    calls.push(url);
    return new Response([manifest, signature, installer][calls.length - 1]);
  } });
  assert.deepEqual(calls, ['folia-update-windows-x64.json', 'folia-update-windows-x64.sig', base.filename].map(name => root + name));
  await result.dispose();

  for (const overrides of [{ currentVersion: '0.0.2' }, { arch: 'arm64' }, { publicKey: null }, { candidate: { version: '0.0.3-dev.1' } }]) {
    await assert.rejects(stagePublishedWindowsUpdate({ ...options, ...overrides, fetchAsset: () => assert.fail('must not fetch') }), /not available/);
  }
  await assert.rejects(stagePublishedWindowsUpdate({ ...options, fetchAsset: async () => new Response(Buffer.alloc(4097)) }), /maximum size/);
  assert.deepEqual(await readdir(stagingRoot), []);
});
