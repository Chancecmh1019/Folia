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

test('all README languages use the verified published release, not the worktree version', () => {
  const { lastPublished } = JSON.parse(load('project/RELEASE_STATE.json'));
  assert.match(lastPublished.version, /^v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/);
  assert.equal(lastPublished.url, `https://github.com/Chancecmh1019/Folia/releases/tag/${lastPublished.version}`);
  assert.equal(JSON.parse(load('project/STATE.json')).release.tag, lastPublished.version);
  for (const file of languageReadmes) {
    const content = load(file);
    const publishedLinks = content.match(/https:\/\/github\.com\/Chancecmh1019\/Folia\/releases\/tag\/[0-9A-Za-z.-]+/g);
    assert.deepEqual(publishedLinks, [lastPublished.url, lastPublished.url], file + ': stale release link');
    assert.equal(content.split(`[${lastPublished.version}](${lastPublished.url})`).length - 1, 2);
    assert.doesNotMatch(content, /\b(?:iOS|iPhone|IPA|TestFlight)\b/i, file + ': retired native platform');
  }
});

test('retired mobile native sources and workflows are not in the active project', () => {
  assert.ok(!fs.existsSync(path.join(root, 'native/ios')));
  const workflows = fs.readdirSync(path.join(root, '.github/workflows'));
  assert.ok(!workflows.some(name => /^ios[-.]/i.test(name)));
});

test('public-release policy retains the five coordinated delivery targets', () => {
  for (const file of policyFiles) {
    const content = load(file);
    assert.doesNotMatch(content, /\b(?:iOS|iPhone|IPA|TestFlight)\b/i, file + ': retired native platform must not be published');
    for (const platform of ['Web', 'Windows', 'macOS', 'Linux', 'Android']) {
      assert.ok(content.includes(platform), file + ': missing public target ' + platform);
    }
  }
});

test('coordinated public release rejects a missing platform, mixed revisions or versions, and internal builds', async () => {
  const { REQUIRED_TARGETS, checkManifest, verifyCoordinatedRelease } = require('./verify-coordinated-release.cjs');
  const { createHash } = require('node:crypto');
  const { tmpdir } = require('node:os');
  const source = 'a'.repeat(40);
  const version = '1.2.3';
  const directory = fs.mkdtempSync(path.join(tmpdir(), 'folia-release-contract-'));
  const names = { web: 'web.tar.gz', windows: 'windows-x64-setup.exe', macos: 'macos-arm64.dmg',
    linux: 'linux-x64.deb', android: 'android-arm64.apk' };
  const methods = { web: "served-production-build", windows: "windows-installer-ui",
    macos: "downloaded-dmg-first-launch", linux: "system-package-installer",
    android: "android-package-installer-ui" };
  const testBytes = Buffer.from('synthetic test artifact only');
  const sha256 = createHash('sha256').update(testBytes).digest('hex');
  const targets = Object.fromEntries(REQUIRED_TARGETS.map(target => {
    const name = 'Folia-' + version + '-' + names[target];
    fs.writeFileSync(path.join(directory, name), testBytes);
    return [target, { source, version, acceptance: 'passed', publicDistribution: 'verified',
      evidence: "https://github.com/Chancecmh1019/Folia/actions/runs/1",
      files: [{ name, sha256, directInstall: {
        method: methods[target], result: "passed", sha256,
        evidence: "https://github.com/Chancecmh1019/Folia/actions/runs/2", environment: "synthetic fixture",
        userBuildTools: false, systemProtectionDisabled: false,
      } }] }];
  }));
  const valid = { source, version, tag: 'v' + version, channel: 'stable', targets };
  try {
    await verifyCoordinatedRelease(valid, { source, version, directory });
    assert.deepEqual(REQUIRED_TARGETS, ['web', 'windows', 'macos', 'linux', 'android']);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, ios: targets.android } },
      { source, version }), /Exactly five public targets/);
    for (const target of REQUIRED_TARGETS) {
      const missing = structuredClone(valid);
      delete missing.targets[target];
      assert.throws(() => checkManifest(missing, { source, version }), /Exactly five public targets/);
    }
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, macos: { ...targets.macos, version: '1.2.4' } } }, { source, version }), /macos: version mismatch/);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, android: { ...targets.android, source: 'b'.repeat(40) } } }, { source, version }), /android: source mismatch/);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, windows: { ...targets.windows, publicDistribution: 'internal' } } }, { source, version }), /public delivery not verified/);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, android: { ...targets.android, files: [{ name: 'Folia-1.2.3-android-debug.apk', sha256 }] } } }, { source, version }), /invalid public file name/);
    for (const name of ['Folia-1.2.3-android-arm64.ipa', 'Folia-1.2.3-android-arm64.xcarchive.zip']) {
      assert.throws(() => checkManifest({ ...valid, targets: {
        ...targets, android: { ...targets.android, files: [{ name, sha256 }] },
      } }, { source, version }), /invalid public file name/);
    }
    for (const [target, change, expected] of [
      ["macos", { method: "mounted-only" }, /exact downloadable artifact/],
      ["android", { method: "adb-install" }, /exact downloadable artifact/],
      ["web", { method: "source-build" }, /exact downloadable artifact/],
      ["android", { sha256: "c".repeat(64) }, /exact downloadable artifact/],
      ["windows", { userBuildTools: true }, /cannot require development tools/],
      ["macos", { systemProtectionDisabled: true }, /weakened system protections/],
    ]) {
      const invalid = structuredClone(valid);
      Object.assign(invalid.targets[target].files[0].directInstall, change);
      assert.throws(() => checkManifest(invalid, { source, version }), expected);
    }
    const aab = structuredClone(valid);
    aab.targets.android.files[0].name = "Folia-1.2.3-android.aab";
    assert.throws(() => checkManifest(aab, { source, version }), /unexpected format/);
    fs.appendFileSync(path.join(directory, targets.web.files[0].name), 'changed');
    await assert.rejects(verifyCoordinatedRelease(valid, { source, version, directory }), /checksum mismatch/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});


test('Dev is the only test channel, uses all targets, and carries forward its series history', () => {
  const { REQUIRED_TARGETS, checkManifest } = require('./verify-coordinated-release.cjs');
  const evidence = 'https://github.com/Chancecmh1019/Folia/actions/runs/1';
  const source = 'a'.repeat(40), sha256 = 'b'.repeat(64), version = '0.0.2-dev.2';
  const config = { web: ['served-production-build', '.tar.gz'], windows: ['windows-installer-ui', '-x64.exe'],
    macos: ['downloaded-dmg-first-launch', '-arm64.dmg'], linux: ['system-package-installer', '-x64.deb'],
    android: ['android-package-installer-ui', '.apk'] };
  const targets = Object.fromEntries(REQUIRED_TARGETS.map(name => [name, {
    source, version, acceptance: 'passed', publicDistribution: 'verified', evidence,
    files: [{ name: 'Folia-' + version + '-' + name + config[name][1], sha256,
      directInstall: { method: config[name][0], result: 'passed', sha256, evidence, environment: 'fixture',
        userBuildTools: false, systemProtectionDisabled: false } }],
  }]));
  const old = { id: 'local-playback', kind: 'feat' };
  const notice = { id: 'version-only-build', kind: 'scope', detail: Object.fromEntries(
    ['en', 'zh-TW', 'zh-CN', 'ja', 'ko'].map(locale => [locale, 'No new functional changes.']),
  ) };
  const previous = '0.0.2-dev.1';
  const repoNotes = { [previous]: { changes: [old] }, [version]: { changes: [old, notice] } };
  const plan = { source, version, tag: 'v' + version, channel: 'dev', versionOnly: true, targets };
  const verify = (p = plan, notesByVersion = repoNotes, releaseVersion = version) => checkManifest(p, { source, version: releaseVersion, notesByVersion });
  assert.doesNotThrow(() => verify());
  assert.throws(() => verify({ ...plan, tag: 'v0.0.2-beta.2' }), /tag must match/);
  for (const invalid of ['0.0.2-dev.0', '0.0.2-dev.02', '0.0.2-preview.2', '0.0.2-beta.2']) {
    assert.throws(() => verify(plan, repoNotes, invalid), /Expected X.Y.Z/);
  }
  assert.throws(() => verify({ ...plan, channel: 'stable' }), /channel disagree/);
  assert.throws(() => verify({ ...plan, targets: { web: targets.web } }), /Exactly five public targets/);
  assert.throws(() => verify(plan, { [version]: { changes: [old, notice] } }), /Missing localized notes/);
  assert.throws(() => verify(plan, { ...repoNotes, [version]: { changes: [notice] } }), /carry forward/);
  assert.throws(() => verify(plan, { ...repoNotes, [version]: { changes: [old] } }), /no-new-changes notice/);
  const added = { id: 'native-search', kind: 'feat' };
  assert.throws(() => verify(plan, { ...repoNotes, [version]: { changes: [old, added, notice] } }), /version-only build/);
  assert.doesNotThrow(() => verify({ ...plan, versionOnly: false }, { ...repoNotes, [version]: { changes: [old, added] } }));
  assert.doesNotThrow(() => verify({ ...plan, versionOnly: false, devNotesRemoved: [old.id] }, { ...repoNotes, [version]: { changes: [added] } }));
});
