'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { discoverPublishedRelease, normalizeReleaseMode, ownReleaseUrl, selectPublishedRelease } = require('../electron/releaseDiscovery.cjs');

const base = 'https://github.com/Chancecmh1019/Folia/releases';
function release(version, overrides = {}, suffix = 'windows-x64-setup.exe') {
  const tag = `v${version}`;
  return { tag_name: tag, draft: false, prerelease: version.includes('-dev.'),
    published_at: '2026-12-17T00:00:00Z', assets: [`Folia-${version}-${suffix}`, 'SHA256SUMS.txt'].map(name =>
      ({ name, state: 'uploaded', size: 10, browser_download_url: `${base}/download/${tag}/${name}` })), ...overrides };
}
const windows = { platform: 'win32', arch: 'x64', version: '0.0.1-dev.2' };
test('defaults to Release, even when old upstream settings requested rolling channels', () => {
  for (const mode of [null, undefined, 'internal', 'cielo', 'limo', 'release']) {
    assert.equal(normalizeReleaseMode(mode), 'release');
    assert.equal(selectPublishedRelease([release('0.0.3-dev.1'), release('0.0.2')], { ...windows, mode }).version, '0.0.2');
  }
});
test('Pre-release is opt-in and may also offer a newer stable release, never a downgrade', () => {
  const options = { ...windows, mode: 'prerelease' };
  assert.equal(selectPublishedRelease([release('0.0.2-dev.9'), release('0.0.2-dev.10')], options).version, '0.0.2-dev.10');
  assert.equal(selectPublishedRelease([release('0.0.2-dev.10'), release('0.0.2')], options).version, '0.0.2');
  assert.equal(selectPublishedRelease([release('0.0.1-dev.1'), release('0.0.1-dev.2')], options), null);
});
test('ignores drafts, inconsistent flags, fake/missing packages and unsupported architectures', () => {
  const fake = release('0.0.8');
  fake.assets[0].browser_download_url = fake.assets[0].browser_download_url.replace('Chancecmh1019', 'unrelated');
  assert.equal(selectPublishedRelease([
    release('0.0.9', { draft: true }), fake, release('0.0.7', { assets: [] }),
    release('0.0.6-dev.1', { prerelease: false }), release('0.0.5', { published_at: null }),
    release('0.0.4-beta.1'), release('0.0.2'),
  ], windows).version, '0.0.2');
  assert.equal(selectPublishedRelease([release('0.0.9')], { ...windows, platform: 'darwin', arch: 'x64' }), null);
  assert.equal(ownReleaseUrl('0.0.3?other'), base);
});
test('offers an Intel Mac its own asset and skips an ARM-only update', () => {
  const releases = [release('0.0.4', {}, 'macos-arm64.dmg'), release('0.0.3', {}, 'macos-x64.dmg')];
  assert.equal(selectPublishedRelease(releases, { ...windows, platform: 'darwin', arch: 'x64' }).version, '0.0.3');
});
test('reads only the owned GitHub API and constructs the release URL independently', async () => {
  const result = await discoverPublishedRelease({ ...windows, readText: async (url, signal, headers) => {
    assert.equal(url, 'https://api.github.com/repos/Chancecmh1019/Folia/releases?per_page=50');
    assert.equal(signal.aborted, false);
    assert.equal(headers.Accept, 'application/vnd.github+json');
    return JSON.stringify([release('0.0.2', { html_url: 'https://unrelated.example' })]);
  } });
  assert.deepEqual(result, { version: '0.0.2', url: `${base}/tag/v0.0.2`, via: 'github' });
  await assert.rejects(discoverPublishedRelease({ ...windows, readText: async () => '{}' }), /release list/);
});
