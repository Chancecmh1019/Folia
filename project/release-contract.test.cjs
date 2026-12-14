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

test('current version and in-app release description match', () => {
  const guide = load('src/components/modal/userGuideContent.ts');
  const release = load('src/components/modal/newFeaturesRelease.ts');
  const escaped = manifest.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(guide, new RegExp('USER_GUIDE_AUTO_OPEN_VERSION[^\\n]*= [\\x27\\x22]' + escaped + '[\\x27\\x22]'));
  const i18nKey = 'releaseNotes.v' + manifest.version.replace(/\\./g, '_');
  assert.ok(release.includes(i18nKey),
    'The in-app release notes must match package.json before changing the distribution version');
});

test('project entrypoints are localized and point to this distribution', () => {
  for (const file of [...languageReadmes, ...languageGuides, ...policyFiles]) {
    const content = load(file);
    assert.ok(content.includes('Chancecmh1019/Folia'), file + ': missing independent project identity');
    assert.ok(content.includes('chthollyphile/folia-major'), file + ': missing upstream attribution');
    assert.ok(content.includes('AGPL-3.0'), file + ': missing license attribution');
    assert.ok(!content.includes('github.com/chthollyphile/folia-major/releases'),
      file + ': upstream Releases cannot be presented as this distribution');
    assert.ok(!/[\\u{1F300}-\\u{1FAFF}]/u.test(content), file + ': emoji prohibited in public project documentation');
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
