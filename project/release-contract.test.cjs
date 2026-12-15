'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const load = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(load('package.json'));
const languageReadmes = ['README.md', 'README.en.md', 'README.ja.md', 'README.ko.md'];
const languageGuides = [
  'public/guide/index.html',
  'public/guide/en.html',
  'public/guide/ja.html',
  'public/guide/ko.html',
];
const policyFiles = [
  'docs/release-policy.zh-TW.md',
  'docs/release-policy.en.md',
  'docs/release-policy.ja.md',
  'docs/release-policy.ko.md',
];

test('download artifacts have consistent public naming, without changing isolated install identity', () => {
  const build = manifest.build;
  assert.equal(build.mac.artifactName, 'Folia-${version}-macos-${arch}.${ext}');
  assert.equal(build.win.artifactName, 'Folia-${version}-windows-${arch}-setup.${ext}');
  assert.equal(build.linux.artifactName, 'Folia-${version}-linux-${arch}.${ext}');
  assert.equal(build.publish.find((x) => x.provider === 'github').owner, 'Chancecmh1019');
  assert.equal(build.publish.find((x) => x.provider === 'github').repo, 'Folia');
  assert.equal(build.appId, 'io.github.chancecmh1019.folia');
  assert.equal(manifest.foliaDistributionUpdatesEnabled, false);
  assert.equal(build.nsis.deleteAppDataOnUninstall, false);
});

test('the exact application version has complete localized release notes', () => {
  const entries = JSON.parse(load('src/components/modal/distributionReleaseNotes.json'));
  const release = entries.byVersion[manifest.version];
  assert.ok(release, 'Write notes for the exact package.json version, including any prerelease suffix');
  const expectedLanguages = ['en', 'zh-TW', 'zh-CN', 'ja', 'ko'];
  assert.equal(new Set(release.changes.map(item => item.id)).size, release.changes.length,
    'Release note item IDs must be unique');
  for (const item of release.changes) {
    assert.match(item.scope, /^[a-z][a-z0-9-]*$/);
    assert.ok(item.summary?.trim(), 'Missing English change title');
    assert.ok(Object.hasOwn(entries.sections, item.kind), 'Unknown release note section');
  }
  for (const locale of expectedLanguages) {
    assert.ok(release.intro?.[locale]?.trim(), locale + ': missing release introduction');
    assert.ok(release.changes.length > 0 && release.changes.every(item => item.detail?.[locale]?.trim()),
      locale + ': missing release details');
    assert.ok(entries.unavailable[locale]?.trim(), locale + ': missing unavailable state');
  }
});

test('project entrypoints are localized and point to this distribution', () => {
  for (const file of [...languageReadmes, ...languageGuides, ...policyFiles]) {
    const content = load(file);
    assert.ok(content.includes('Chancecmh1019/Folia'), file + ': missing independent project identity');
    assert.ok(content.includes('chthollyphile/folia-major'), file + ': missing upstream attribution');
    assert.ok(content.includes('AGPL-3.0'), file + ': missing license attribution');
    assert.ok(!content.includes('github.com/chthollyphile/folia-major/releases'),
      file + ': upstream Releases cannot be presented as this distribution');
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(content), file + ': emoji prohibited in public project documentation');
  }
  for (const file of languageReadmes) {
    const content = load(file);
    for (const locale of ['README.md', 'README.en.md', 'README.ja.md', 'README.ko.md']) {
      assert.ok(content.includes(locale), file + ': missing language navigation ' + locale);
    }
  }
});

test('stable-release requirements must not be silently reduced to desktop or web targets', () => {
  for (const file of policyFiles) {
    const content = load(file);
    for (const platform of ['Windows', 'macOS', 'Linux', 'Android', 'iOS']) {
      assert.ok(content.includes(platform), file + ': missing stable platform ' + platform);
    }
  }
});
