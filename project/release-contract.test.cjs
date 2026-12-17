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
      assert.ok(content.includes('https://foliamusic-one.vercel.app/'), file + ': live Web entry absent');
    } else {
      assert.equal(content.split(`[${lastPublished.version}](${lastPublished.url})`).length - 1, 2);
    }
    const iosRows = content.split('\n').filter(line => line.startsWith('| iOS |'));
    assert.equal(iosRows.length, 1, file + ': missing or duplicate iOS development status');
    assert.doesNotMatch(iosRows[0], /\]\(|https?:/i, file + ': an unqualified iOS installer cannot be linked');
  }
});

test('iOS workflows qualify builds without publishing or handling signing credentials', () => {
  assert.ok(fs.existsSync(path.join(root, 'native/ios/Folia.xcodeproj/project.pbxproj')));
  const workflows = fs.readdirSync(path.join(root, '.github/workflows'));
  assert.deepEqual(workflows.filter(name => /^ios[-.]/i.test(name)).sort(),
    ['ios-device-archive.yml', 'ios-local-player.yml']);
  for (const name of ['ios-local-player.yml', 'ios-device-archive.yml']) {
    const source = load('.github/workflows/' + name);
    assert.match(source, /CODE_SIGNING_ALLOWED=NO/);
    assert.doesNotMatch(source, /secrets\.|contents:\s*write|gh release|pilot upload|notarytool/i);
  }
});

test('public-release policy requires six coordinated targets without advertising unavailable iOS builds', () => {
  for (const file of policyFiles) {
    const content = load(file);
    assert.match(content, /iOS/, file + ': missing iOS development status');
    assert.doesNotMatch(content, /https?:\/\/[^\s)]+\.ipa\b/i, file + ': unqualified iOS download');
    for (const platform of ['Web', 'Windows', 'macOS', 'Linux', 'Android', 'iOS']) {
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
  const targets = Object.fromEntries(REQUIRED_TARGETS.filter(target => target !== 'ios').map(target => {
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
  targets.ios = {
    source, version, acceptance: 'passed', publicDistribution: 'verified',
    evidence: 'https://github.com/Chancecmh1019/Folia/actions/runs/3', files: [],
    appStore: {
      appId: '123456789', bundleId: 'app.folia.player', storefront: 'tw', status: 'available',
      url: 'https://apps.apple.com/tw/app/id123456789', buildNumber: '5', marketingVersion: version,
      signing: 'apple-distribution', submissionSha256: sha256, xcodeMajor: 26, sdkMajor: 26,
      directInstall: { method: 'ios-app-store-on-device', result: 'passed', buildNumber: '5',
        evidence: 'https://github.com/Chancecmh1019/Folia/actions/runs/4', environment: 'synthetic test device receipt',
        userBuildTools: false, systemProtectionDisabled: false },
    },
  };
  const valid = { source, version, channel: 'stable', targets };
  try {
    await verifyCoordinatedRelease(valid, { source, version, directory });
    assert.deepEqual(REQUIRED_TARGETS, ['web', 'windows', 'macos', 'linux', 'android', 'ios']);
    assert.throws(() => checkManifest({ ...valid, targets: { ...targets, ios: targets.android } },
      { source, version }), /App Store delivery/);
    for (const target of REQUIRED_TARGETS) {
      const missing = structuredClone(valid);
      delete missing.targets[target];
      assert.throws(() => checkManifest(missing, { source, version }), /Exactly six public targets/);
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
    for (const [change, message] of [
      [{ storefront: 'us' }, /Taiwan App Store/],
      [{ marketingVersion: '1.2.4' }, /exact build/],
      [{ url: 'https://testflight.apple.com/join/123456' }, /canonical Taiwan/],
      [{ url: 'https://apps.apple.com/tw/app/id987654321' }, /canonical Taiwan/],
      [{ signing: 'unsigned' }, /signed submission/],
      [{ sdkMajor: 18 }, /supported Xcode and iOS SDK/],
      [{ directInstall: { ...targets.ios.appStore.directInstall, buildNumber: '6' } }, /exact build/],
    ]) {
      const invalid = structuredClone(valid);
      Object.assign(invalid.targets.ios.appStore, change);
      assert.throws(() => checkManifest(invalid, { source, version }), message);
    }
    const devVersion = version + '-dev.1';
    const dev = structuredClone(valid);
    dev.version = devVersion;
    dev.channel = 'prerelease';
    for (const item of Object.values(dev.targets)) {
      item.version = devVersion;
      for (const file of item.files) file.name = file.name.replace(version, devVersion);
    }
    delete dev.targets.ios.appStore;
    dev.targets.ios.testFlight = {
      appId: '123456789', bundleId: 'app.folia.player', status: 'external-available',
      url: 'https://testflight.apple.com/join/AbCd1234', source,
      buildNumber: '27', marketingVersion: version, distributionVersion: devVersion,
      signing: 'apple-distribution', submissionSha256: sha256, xcodeMajor: 26, sdkMajor: 26,
      evidence: 'https://github.com/Chancecmh1019/Folia/actions/runs/14',
      directInstall: { method: 'ios-testflight-install', result: 'passed', buildNumber: '27', source, version: devVersion,
        evidence: 'https://github.com/Chancecmh1019/Folia/actions/runs/15',
        environment: 'synthetic contract fixture', userBuildTools: false, systemProtectionDisabled: false },
    };
    assert.doesNotThrow(() => checkManifest(dev, { source, version: devVersion }));
    assert.throws(() => checkManifest({ ...dev, channel: 'stable' }, { source, version: devVersion }), /Channel/);
    assert.throws(() => checkManifest(dev, { source, version: version + '-beta.1' }), /Expected X.Y.Z/);
    for (const [patch, problem] of [
      [{ status: 'internal-only' }, /TestFlight build and source/],
      [{ distributionVersion: version }, /TestFlight build and source/],
      [{ source: 'b'.repeat(40) }, /TestFlight build and source/],
      [{ url: 'https://example.org/join/AbCd1234' }, /canonical shareable TestFlight/],
      [{ signing: 'unsigned' }, /signed TestFlight/],
      [{ directInstall: { ...dev.targets.ios.testFlight.directInstall, version } }, /normal TestFlight installation/],
      [{ directInstall: { ...dev.targets.ios.testFlight.directInstall, source: 'b'.repeat(40) } }, /normal TestFlight installation/],
      [{ directInstall: { ...dev.targets.ios.testFlight.directInstall, method: 'simulator' } }, /normal TestFlight installation/],
    ]) {
      const invalid = structuredClone(dev);
      Object.assign(invalid.targets.ios.testFlight, patch);
      assert.throws(() => checkManifest(invalid, { source, version: devVersion }), problem);
    }
    const wrongAppleLane = structuredClone(dev);
    wrongAppleLane.targets.ios.appStore = valid.targets.ios.appStore;
    assert.throws(() => checkManifest(wrongAppleLane, { source, version: devVersion }), /cannot stand in/);
    const aab = structuredClone(valid);
    aab.targets.android.files[0].name = "Folia-1.2.3-android.aab";
    assert.throws(() => checkManifest(aab, { source, version }), /unexpected format/);
    fs.appendFileSync(path.join(directory, targets.web.files[0].name), 'changed');
    await assert.rejects(verifyCoordinatedRelease(valid, { source, version, directory }), /checksum mismatch/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('only the first-party Dev 1 mobile workflows package the exact PR head', () => {
  const names = ['android-local-player', 'ios-local-player', 'ios-device-archive'];
  for (const name of names) {
    const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', name + '.yml'), 'utf8');
    const source = workflow.match(/EXPECTED_SOURCE: ([^\n]+)/)?.[1];
    assert.equal(source, "${{ (github.event_name == 'pull_request' && github.repository == 'Chancecmh1019/Folia' && github.event.pull_request.head.repo.full_name == github.repository && github.head_ref == 'release/0.0.1-dev.1') && github.event.pull_request.head.sha || github.sha }}");
    assert.match(workflow, /ref: \$\{\{ env\.EXPECTED_SOURCE \}\}/);
    assert.match(workflow, /test "\$\(git rev-parse HEAD\)" = "\$EXPECTED_SOURCE"/);
    assert.match(workflow, /"\$EXPECTED_SOURCE" > .*SOURCE_COMMIT/);
    assert.match(workflow, /name: folia-.*-\$\{\{ env\.EXPECTED_SOURCE \}\}/);
    assert.doesNotMatch(workflow, /pull_request_target|\bsecrets\./);
  }
});

test('Android release-test provenance uses the verified checkout rather than the PR merge SHA', () => {
  const stage = load('native/android/ci/stage-release-test.sh');
  assert.match(stage, /git rev-parse HEAD.*EXPECTED_SOURCE/);
  assert.match(stage, /"\$EXPECTED_SOURCE" > "\$out\/SOURCE_COMMIT"/);
  assert.doesNotMatch(stage, /\$GITHUB_SHA/);
});
