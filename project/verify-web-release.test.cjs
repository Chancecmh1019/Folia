'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verifyCandidate, verifyVersion } = require('./verify-web-release.cjs');

const version = '0.0.1-web.preview.1';
const tag = 'v' + version;
const sha = 'fd2a6c318ab5cdc6c863d434c99946f821cc6ce3';

function fixture(t, embedded = sha) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'folia-release-preflight-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'artifact');
  mkdirSync(dir);
  mkdirSync(path.join(root, 'Folia-web', 'dist'), { recursive: true });
  writeFileSync(path.join(root, 'Folia-web', 'dist', 'index.html'), '<!doctype html><html lang="en"></html>');
  writeFileSync(path.join(root, 'Folia-web', 'SOURCE_COMMIT'), embedded + '\n');
  writeFileSync(path.join(dir, 'SOURCE_COMMIT'), sha + '\n');
  const archive = `Folia-${version}-web.tar.gz`;
  execFileSync('tar', ['-czf', path.join(dir, archive), '-C', root, 'Folia-web']);
  const receipt = [archive, 'SOURCE_COMMIT'].map(file =>
    `${createHash('sha256').update(readFileSync(path.join(dir, file))).digest('hex')}  ${file}\n`).join('');
  writeFileSync(path.join(dir, 'SHA256SUMS.txt'), receipt);
  return { tag, source: sha, expectedSource: () => sha, dir, manifestVersion: version };
}

test('a valid-looking mismatched tag is rejected before accessing source or files', async () => {
  await assert.rejects(verifyCandidate({ tag: 'v0.0.1-web.preview.2', manifestVersion: version,
    expectedSource: () => assert.fail('must not inspect source'), source: sha, dir: '/does-not-exist' }), /does not match package/);
});
test('public release notes render without a language label or mixed-language body', async t => {
  const result = await verifyCandidate(fixture(t));
  assert.equal(result.archive, `Folia-${version}-web.tar.gz`);
  assert.match(result.markdown, /fix\(lyrics\):/);
  assert.doesNotMatch(result.markdown, /## English|[\u3400-\u9fff]/u);
});
test('Preview 3 includes the user-facing Web changes audited since Preview 2', () => {
  const version = "0.0.1-web.preview.3";
  const release = verifyVersion("v" + version, version);
  assert.equal(release.compareFrom, "v0.0.1-web.preview.2");
  for (const id of ["reviewed-local-metadata", "batch-album-edit", "lyric-library-draft", "duplicate-review",
    "lyric-canvas-presets", "east-asian-lyric-layout", "lyric-search-retry", "touch-search-no-ponder"]) {
    const item = release.changes.find(change => change.id === id);
    assert.ok(item, "Missing reviewed user-facing change: " + id);
    const supportedLocales = ["en", "ja", "ko", "zh-TW"];
    assert.deepEqual(Object.keys(item.detail).sort(), supportedLocales, `Unexpected app languages for ${id}`);
    for (const locale of supportedLocales) assert.ok(item.detail[locale]?.trim(), `Missing ${locale} for ${id}`);
  }
});
test('rejects different embedded SHA or edited hash receipts', async t => {
  await assert.rejects(verifyCandidate(fixture(t, 'a'.repeat(40))), /Embedded build source does not match/);
  const candidate = fixture(t);
  writeFileSync(path.join(candidate.dir, 'SHA256SUMS.txt'), 'not verified');
  await assert.rejects(verifyCandidate(candidate), /Artifact digest/);
});
test('retired direct publish entry point fails without needing git or GitHub', () => {
  const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles, 'Git', 'bin', 'bash.exe') : '/bin/bash';
  const checked = spawnSync(bash, [path.join(__dirname, 'publish-web-preview.sh'), tag], {
    encoding: 'utf8', env: { PATH: '/does-not-exist' },
  });
  assert.equal(checked.status, 2);
  assert.match(checked.stderr, /Retired/);
});
