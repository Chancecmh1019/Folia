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
