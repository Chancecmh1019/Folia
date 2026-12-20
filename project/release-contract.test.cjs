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
  assert.equal(build.appId, 'app.folia.player');
  assert.equal(manifest.foliaDistributionUpdatesEnabled, false);
  assert.equal(build.nsis.deleteAppDataOnUninstall, true);
});

test('NSIS ships the intended four languages and a localized safety prompt in each', () => {
  assert.deepEqual(manifest.build.nsis.installerLanguages, ['en_US', 'zh_TW', 'ja_JP', 'ko_KR']);
  const installer = load('build/installer.nsh');
  const lines = [...installer.matchAll(/^LangString foliaInstallerInsideInstDir (\d+) "([^"]+)"$/gm)];
  assert.deepEqual(lines.map(line => Number(line[1])).sort((a, b) => a - b), [1028, 1033, 1041, 1042]);
  for (const [, , copy] of lines) assert.ok(copy.includes('$INSTDIR'));
});

test('the exact application version has complete localized release notes', () => {
  const entries = JSON.parse(load('src/components/modal/distributionReleaseNotes.json'));
  const release = entries.byVersion[manifest.version];
  assert.ok(release, 'Write notes for the exact package.json version, including any prerelease suffix');
  if (manifest.version === '0.0.1-dev.2') {
    for (const id of ['four-renderer-languages', 'profile-path', 'settings-and-rendering', 'release-channel', 'web-source-limits', 'soundcloud-public-links', 'installer-language-resources', 'qq-alias-before-fallback', 'editable-metadata-query', 'bundled-source-inventory']) {
      assert.ok(release.changes.some(item => item.id === id), 'Missing dev.2 change: ' + id);
    }
  }
  const expectedLanguages = ['en', 'zh-TW', 'ja', 'ko'];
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

test('README languages point to current public downloads, never retired tags', () => {
  const { lastPublished, retiredWebPreviews = [] } = JSON.parse(load('project/RELEASE_STATE.json'));
  const { release } = JSON.parse(load('project/STATE.json'));
  const index = 'https://github.com/Chancecmh1019/Folia/releases';
  if (lastPublished === null) {
    assert.equal(release, null);
  } else {
    assert.match(lastPublished.version, /^v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/);
    assert.equal(lastPublished.url, `${index}/tag/${lastPublished.version}`);
    assert.ok(!retiredWebPreviews.some(({ version }) => version === lastPublished.version));
    assert.equal(release.tag, lastPublished.version);
  }
  for (const file of languageReadmes) {
    const content = load(file);
    const publishedLinks = content.match(/https:\/\/github\.com\/Chancecmh1019\/Folia\/releases\/tag\/[0-9A-Za-z.-]+/g) ?? [];
    assert.deepEqual(publishedLinks, lastPublished === null ? [] : [lastPublished.url, lastPublished.url], file + ': stale release link');
    if (lastPublished === null) {
      assert.ok(content.split(`(${index})`).length >= 3, file + ': no impartial download link');
      assert.ok(content.includes('https://folia-one.pages.dev/'), file + ': live Web entry absent');
    } else {
      assert.equal(content.split(`[${lastPublished.version}](${lastPublished.url})`).length - 1, 2);
    }
    for (const platform of ['Web', 'Windows', 'macOS', 'Linux']) assert.ok(content.includes(platform));
  }
});

test('only supported release workflows and native assets remain', () => {
  assert.ok(!fs.existsSync(path.join(root, 'native/android')));
  assert.ok(!fs.existsSync(path.join(root, 'native/ios')));
  assert.deepEqual(fs.readdirSync(path.join(root, '.github/workflows')).filter(n => /^(android|ios)[-.]/i.test(n)), []);
});

test('public-release policy requires four coordinated targets', () => {
  for (const file of policyFiles) {
    const content = load(file);
    for (const platform of ['Web', 'Windows', 'macOS', 'Linux']) {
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
    linux: 'linux-x64.deb' };
  const methods = { web: "served-production-build", windows: "windows-installer-ui",
    macos: "downloaded-dmg-first-launch", linux: "system-package-installer" };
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
  const valid = { source, version, channel: 'stable', targets };
  try {
    await verifyCoordinatedRelease(valid, { source, version, directory });
    assert.deepEqual(REQUIRED_TARGETS, ['web', 'windows', 'macos', 'linux']);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, extra: targets.web } }, { source, version }), /Exactly four public targets/);
    for (const target of REQUIRED_TARGETS) {
      const missing = structuredClone(valid);
      delete missing.targets[target];
      assert.throws(() => checkManifest(missing, { source, version }), /Exactly four public targets/);
    }
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, macos: { ...targets.macos, version: '1.2.4' } } }, { source, version }), /macos: version mismatch/);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, linux: { ...targets.linux, source: 'b'.repeat(40) } } }, { source, version }), /linux: source mismatch/);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, windows: { ...targets.windows, publicDistribution: 'internal' } } }, { source, version }), /public delivery not verified/);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, linux: { ...targets.linux, files: [{ name: 'Folia-1.2.3-linux-debug.deb', sha256 }] } } }, { source, version }), /invalid public file name/);
    for (const name of ['Folia-1.2.3-linux-x64.ipa', 'Folia-1.2.3-linux-x64.xcarchive.zip']) {
      assert.throws(() => checkManifest({ ...valid, targets: {
        ...targets, linux: { ...targets.linux, files: [{ name, sha256 }] },
      } }, { source, version }), /invalid public file name/);
    }
    for (const [target, change, expected] of [
      ["macos", { method: "mounted-only" }, /exact downloadable artifact/],
      ["web", { method: "source-build" }, /exact downloadable artifact/],
      ["windows", { userBuildTools: true }, /cannot require development tools/],
      ["macos", { systemProtectionDisabled: true }, /weakened system protections/],
    ]) {
      const invalid = structuredClone(valid);
      Object.assign(invalid.targets[target].files[0].directInstall, change);
      assert.throws(() => checkManifest(invalid, { source, version }), expected);
    }
    const devVersion = version + '-dev.1';
    const dev = structuredClone(valid);
    dev.version = devVersion;
    dev.channel = 'prerelease';
    for (const item of Object.values(dev.targets)) {
      item.version = devVersion;
      for (const file of item.files) file.name = file.name.replace(version, devVersion);
    }
    assert.doesNotThrow(() => checkManifest(dev, { source, version: devVersion }));
    assert.throws(() => checkManifest({ ...dev, channel: 'stable' }, { source, version: devVersion }), /Channel/);
    assert.throws(() => checkManifest(dev, { source, version: version + '-beta.1' }), /Expected X.Y.Z/);
    const wrongFormat = structuredClone(valid);
    wrongFormat.targets.linux.files[0].name = "Folia-1.2.3-linux.zip";
    assert.throws(() => checkManifest(wrongFormat, { source, version }), /unexpected format/);
    fs.appendFileSync(path.join(directory, targets.web.files[0].name), 'changed');
    await assert.rejects(verifyCoordinatedRelease(valid, { source, version, directory }), /checksum mismatch/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('the Web metadata and bundled Linux instructions use Taiwan Traditional Chinese', () => {
  assert.match(load('index.html'), /<meta name="description" content="Folia 是一款支援 AI 主題生成的動態歌詞播放器。"/);
  const instructions = load('packaging/linux/README-LINUX.txt');
  assert.match(instructions, /Folia Player Linux 可攜版使用說明/);
  assert.doesNotMatch(instructions, /[携压缩启说创图执径码规选择转将应软溃]/u);
  assert.ok(manifest.build.extraResources.some(item => item.from === 'packaging/linux/README-LINUX.txt'
    && item.to === 'linux/README-LINUX.txt'));
  for (const literal of [
    '__APP_PATH__', '__ICON_PATH__', '~/.local/share/applications/folia-player.desktop',
    'FOLIA_LINUX_GRAPHICS_MODE=swiftshader ./folia-player',
    'FOLIA_LINUX_GRAPHICS_MODE=software ./folia-player',
    'FOLIA_LINUX_VULKAN=1 ./folia-player --ozone-platform=x11',
  ]) assert.ok(instructions.includes(literal), literal);
});

test('published-facing Folia branding does not display account attribution outside legal notices', () => {
  assert.equal(manifest.name, 'folia-player');
  assert.equal(manifest.author, undefined);
  assert.equal(manifest.build.deb.maintainer, 'Folia Player');
  assert.equal(manifest.build.rpm.maintainer, 'Folia Player');
  for (const file of languageGuides) {
    const visibleText = load(file).replace(/<[^>]+>/g, '');
    assert.doesNotMatch(visibleText, /chancecmh1019|chthollyphile/i, file);
  }
  const help = load('src/components/modal/settings/pages/HelpPage.tsx');
  assert.match(help, /onClick=\{\(\) => openOutsideLink\(PROJECT_URL\)\}>\s*Folia Player\s*</);
  assert.match(help, /const PROJECT_URL = FOLIA_PROJECT_URL;/);
  const bundled = manifest.build.extraResources.map(item => item.to);
  assert.ok(bundled.includes('LICENSE') && bundled.includes('NOTICE'));
  assert.match(load('NOTICE'), /chthollyphile/);
});

test('current markdown, GitHub draft and installed notes share the same change list', () => {
  const entry = JSON.parse(load('src/components/modal/distributionReleaseNotes.json')).byVersion[manifest.version];
  const documents = [
    ['en', 'updates/latest.en.md'],
    ['zh-TW', 'updates/latest.zh-TW.md'],
    ['ja', 'updates/latest.ja.md'],
    ['ko', 'updates/latest.ko.md'],
    ['en', `project/release-drafts/v${manifest.version}.md`],
  ];
  const tick = String.fromCharCode(96);
  for (const [locale, file] of documents) {
    const markdown = load(file);
    assert.ok(markdown.includes(entry.intro[locale]), file);
    for (const { kind, scope, summary, detail } of entry.changes) {
      assert.ok(markdown.includes(tick + kind + '(' + scope + '):' + tick + ' ' + summary + '\n  ' + detail[locale]), file + ': ' + summary);
    }
    assert.equal(markdown.split('\n').filter(line => ['feat', 'fix', 'scope'].some(kind => line.startsWith('- ' + tick + kind + '('))).length, entry.changes.length, file);
  }
});
