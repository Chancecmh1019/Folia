const assert = require('node:assert/strict');
const { test } = require('node:test');
const manifest = require('../package.json');
const { createDistributionConfig, distributionConfig } = require('../electron/distribution.cjs');
const { resolveReleaseChannel, getUpdateProviderConfig, getUpdateDiscoveryConfig } = require('../electron/updateChannels.cjs');

test('desktop and packaging resolve to the independent GitHub release repository', () => {
  assert.deepEqual(distributionConfig.repository, { owner: 'Chancecmh1019', repo: 'Folia' });
  assert.equal(distributionConfig.releasesUrl, 'https://github.com/Chancecmh1019/Folia/releases');
});

test('saved preferences cannot enable installer feeds before release approval', () => {
  for (const selected of ['realeco', 'limo', 'cielo', 'internal', undefined]) {
    const channel = resolveReleaseChannel(manifest.version, distributionConfig.releaseChannel(selected));
    assert.equal(channel.id, 'internal');
    assert.equal(getUpdateProviderConfig(channel, distributionConfig.repository), null);
    assert.equal(getUpdateDiscoveryConfig(channel, distributionConfig.repository), null);
  }
});

test('explicit future activation preserves channel selection and remains on this distribution', () => {
  const config = createDistributionConfig({ ...manifest, foliaDistributionUpdatesEnabled: true });
  const channel = resolveReleaseChannel(manifest.version, config.releaseChannel('limo'));
  assert.match(getUpdateProviderConfig(channel, config.repository).url,
    /^https:\/\/github\.com\/Chancecmh1019\/Folia\/releases\/download\//);
});

test('independent discovery requests only the repository metadata, with no mirror fallback', async () => {
  const { discoverIndependentUpdateVersion } = require('../electron/updateCheckMirrors.cjs');
  const calls = [];
  const githubUrl = getUpdateDiscoveryConfig(resolveReleaseChannel(manifest.version, 'realeco'), distributionConfig.repository).url;
  const record = async (url) => { calls.push(url); return 'version: 0.8.5'; };
  assert.deepEqual(await discoverIndependentUpdateVersion({ githubUrl, readText: record }), { version: '0.8.5', via: 'github' });
  await assert.rejects(discoverIndependentUpdateVersion({
    githubUrl, readText: async (url) => { calls.push(url); throw new Error('offline'); },
  }), /offline/);
  for (const url of [
    githubUrl.replace('Chancecmh1019/Folia', 'chthollyphile/folia-major'),
    githubUrl.replace('github.com', 'mirror.example'),
    githubUrl + '?variant=preview',
  ]) {
    await assert.rejects(discoverIndependentUpdateVersion({ githubUrl: url, readText: record }), /Chancecmh1019/);
  }
  assert.deepEqual(calls, [githubUrl, githubUrl]);
});

test('invalid destinations fail closed', () => {
  for (const owner of [undefined, '', '..', 'example.org/path']) {
    assert.throws(() => createDistributionConfig({
      foliaDistribution: { repository: { owner, repo: 'Folia' } },
    }), /valid GitHub release repository/);
  }
});

test('packaged metadata works when electron-builder removes build configuration', () => {
  const { createDesktopIdentity, desktopIdentity } = require('../electron/desktopIdentity.cjs');
  const { assertIndependentDesktopIdentity } = require('../build/desktopIdentityGate.cjs');
  const { build, scripts, devDependencies, ...packaged } = manifest;
  assert.equal(packaged.build, undefined);
  assert.deepEqual(createDesktopIdentity(packaged), desktopIdentity);
  assert.deepEqual(createDistributionConfig(packaged).repository, distributionConfig.repository);
  assert.equal(createDistributionConfig(packaged).releaseChannel('limo'), 'internal');
  assert.throws(() => createDesktopIdentity({ ...packaged, foliaDistribution: undefined }), /runtime metadata/);
  assert.throws(() => assertIndependentDesktopIdentity({
    ...manifest, foliaDistribution: { ...manifest.foliaDistribution, appId: 'top.izuna.foliamajor' },
  }), /Desktop packaging blocked/);
  assert.throws(() => assertIndependentDesktopIdentity({
    ...manifest, build: { ...manifest.build, publish: [{ provider: 'github', owner: 'chthollyphile', repo: 'folia-major' }] },
  }), /Desktop packaging blocked/);
});

test('desktop runtime and portable launcher agree with the independent manifest', () => {
  const { desktopIdentity } = require('../electron/desktopIdentity.cjs');
  const { assertIndependentDesktopIdentity } = require('../build/desktopIdentityGate.cjs');
  const fs = require('node:fs');
  const path = require('node:path');
  assert.doesNotThrow(() => assertIndependentDesktopIdentity(manifest));
  assert.equal(desktopIdentity.appId, 'io.github.chancecmh1019.folia');
  assert.equal(desktopIdentity.mprisBusName, 'org.mpris.MediaPlayer2.io.github.chancecmh1019.folia');
  assert.equal(desktopIdentity.desktopEntry + '.desktop', manifest.desktopName);
  const entry = manifest.build.extraResources.find(({ to }) => to === 'linux/' + manifest.desktopName);
  const template = fs.readFileSync(path.join(__dirname, '..', entry.from), 'utf8');
  assert.ok(template.split(/\r?\n/).includes('Name=' + desktopIdentity.productName));
  assert.ok(template.split(/\r?\n/).includes('StartupWMClass=' + manifest.build.linux.executableName));
  const lock = require('../package-lock.json');
  assert.equal(lock.name, manifest.name);
  assert.equal(lock.packages[''].name, manifest.name);
});

test('desktop validation rejects upstream identity, uninstall cleanup and custom install paths', () => {
  const { assertIndependentDesktopIdentity } = require('../build/desktopIdentityGate.cjs');
  for (const change of [
    { appId: 'top.izuna.foliamajor' },
    { linux: { ...manifest.build.linux, executableName: 'folia-major' } },
    { nsis: { ...manifest.build.nsis, shortcutName: 'Folia' } },
    { nsis: { ...manifest.build.nsis, deleteAppDataOnUninstall: true } },
    { nsis: { ...manifest.build.nsis, allowToChangeInstallationDirectory: true } },
    { nsis: { ...manifest.build.nsis, guid: 'custom-guid' } },
  ]) {
    assert.throws(() => assertIndependentDesktopIdentity({
      ...manifest, build: { ...manifest.build, ...change },
    }), /Desktop packaging blocked/);
  }
});

test('valid manifest still cannot start packaging before native verification', async () => {
  const hook = require('../build/beforePack.cjs').default;
  await assert.rejects(hook({}), /pending native coexistence and uninstall validation/);
});

test('isolated Windows x64 qualification may run the native build hook', () => {
  const { isIsolatedWindowsQualification } = require('../build/desktopIdentityGate.cjs');
  const ref = 'refs/heads/engineering/windows-coexistence';
  const env = {
    GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted',
    GITHUB_REPOSITORY: 'Chancecmh1019/Folia', GITHUB_REF: ref,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/windows-coexistence.yml@' + ref,
    GITHUB_EVENT_NAME: 'push', FOLIA_WINDOWS_QUALIFICATION: '1', RUNNER_TEMP: String.raw`D:\runner\temp`,
  };
  const context = {
    electronPlatformName: 'win32', arch: 1,
    targets: [{ name: 'nsis' }],
    outDir: String.raw`D:\runner\temp\folia-player-qualification`,
    packager: { config: { publish: null }, info: { options: { publish: 'never' } } },
  };
  const allowed = (overrideCtx = {}, overrideEnv = {}) => isIsolatedWindowsQualification(
    { ...context, ...overrideCtx }, { ...env, ...overrideEnv }, 'win32', 'x64',
  );
  assert.equal(allowed(), true);
  const integrationRef = 'refs/heads/engineering/integration-playback';
  const workflowAt = (branchRef) => 'Chancecmh1019/Folia/.github/workflows/windows-coexistence.yml@' + branchRef;
  assert.equal(allowed({}, { GITHUB_REF: integrationRef, GITHUB_WORKFLOW_REF: workflowAt(integrationRef) }), true);
  assert.equal(allowed({}, { GITHUB_REF: integrationRef }), false);
  const mainRef = 'refs/heads/main';
  assert.equal(allowed({}, { GITHUB_REF: mainRef, GITHUB_WORKFLOW_REF: workflowAt(mainRef) }), false);
  const unrelatedRef = integrationRef + '-other';
  assert.equal(allowed({}, { GITHUB_REF: unrelatedRef, GITHUB_WORKFLOW_REF: workflowAt(unrelatedRef) }), false);
  assert.equal(allowed({}, { GITHUB_REF: integrationRef, GITHUB_WORKFLOW_REF: workflowAt(integrationRef), GITHUB_EVENT_NAME: 'workflow_dispatch' }), false);
  assert.equal(isIsolatedWindowsQualification(context, env, 'linux', 'x64'), false);
  assert.equal(allowed({}, { RUNNER_ENVIRONMENT: 'self-hosted' }), false);
  assert.equal(allowed({}, { GITHUB_EVENT_NAME: 'pull_request' }), false);
  assert.equal(allowed({}, { GITHUB_REF: 'refs/heads/main' }), false);
  assert.equal(allowed({}, { GITHUB_WORKFLOW_REF: undefined }), false);
  assert.equal(allowed({}, { FOLIA_WINDOWS_QUALIFICATION: undefined }), false);
  assert.equal(allowed({ targets: [{ name: 'nsis' }, { name: 'zip' }] }), false);
  assert.equal(allowed({ outDir: String.raw`D:\runner\temp\release` }), false);
  assert.equal(allowed({ packager: { config: { publish: null }, info: { options: {} } } }), false);
  assert.equal(allowed({ packager: { ...context.packager, config: {} } }), false);
});

test('Linux qualification permits only a hosted, internal x64 Debian build', () => {
  const { isIsolatedLinuxQualification } = require('../build/desktopIdentityGate.cjs');
  const branch = 'refs/heads/engineering/linux-deb-qualification';
  const env = {
    GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted',
    GITHUB_REPOSITORY: 'Chancecmh1019/Folia', GITHUB_REF: branch,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/linux-deb-qualification.yml@' + branch,
    GITHUB_EVENT_NAME: 'push', FOLIA_LINUX_QUALIFICATION: '1', RUNNER_TEMP: '/runner/temp',
  };
  const context = {
    electronPlatformName: 'linux', arch: 1, targets: [{ name: 'deb' }],
    outDir: '/runner/temp/folia-deb-qualification',
    packager: { config: { publish: null }, info: { options: { publish: 'never' } } },
  };
  const allowed = (c = {}, e = {}) => isIsolatedLinuxQualification({ ...context, ...c }, { ...env, ...e }, 'linux', 'x64');
  assert(allowed());
  for (const override of [
    { GITHUB_REF: 'refs/heads/main' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_WORKFLOW_REF: undefined }, { RUNNER_ENVIRONMENT: 'self-hosted' },
    { FOLIA_LINUX_QUALIFICATION: undefined }, { RUNNER_TEMP: 'relative' },
  ]) assert(!allowed({}, override));
  for (const override of [
    { arch: 3 }, { outDir: '/runner/temp/release' }, { targets: [{ name: 'rpm' }] },
    { targets: [{ name: 'deb' }, { name: 'rpm' }] }, { packager: { config: { publish: [] } } },
  ]) assert(!allowed(override));
  assert(!isIsolatedLinuxQualification(context, env, 'linux', 'arm64'));
});

test('macOS qualification permits only a hosted internal arm64 ad-hoc DMG build', () => {
  const { isIsolatedMacQualification } = require('../build/desktopIdentityGate.cjs');
  const ref = 'refs/heads/engineering/macos-dmg-qualification';
  const env = {
    GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted',
    GITHUB_REPOSITORY: 'Chancecmh1019/Folia', GITHUB_REF: ref,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/macos-dmg-qualification.yml@' + ref,
    GITHUB_EVENT_NAME: 'push', FOLIA_MACOS_QUALIFICATION: '1', CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    RUNNER_TEMP: '/runner/temp',
  };
  const packager = { config: { publish: null, mac: { identity: '-', notarize: false } }, info: { options: { publish: 'never' } } };
  const ctx = { electronPlatformName: 'darwin', arch: 3, targets: [{ name: 'dmg' }], outDir: '/runner/temp/folia-dmg-qualification', packager };
  const allowed = (c = {}, e = {}, arch = 'arm64') => isIsolatedMacQualification({ ...ctx, ...c }, { ...env, ...e }, 'darwin', arch);
  assert(allowed());
  assert(!allowed({}, {}, 'x64'));
  for (const override of [
    { GITHUB_REF: 'refs/heads/main' }, { GITHUB_EVENT_NAME: 'workflow_dispatch' },
    { RUNNER_ENVIRONMENT: 'self-hosted' }, { GITHUB_WORKFLOW_REF: undefined },
    { FOLIA_MACOS_QUALIFICATION: undefined }, { CSC_IDENTITY_AUTO_DISCOVERY: 'true' },
  ]) assert(!allowed({}, override));
  for (const override of [
    { targets: [{ name: 'zip' }] }, { arch: 1 }, { outDir: '/runner/temp/release' },
    { packager: { ...packager, config: { ...packager.config, mac: { identity: 'Developer ID', notarize: true } } } },
    { packager: { ...packager, info: { options: { publish: 'always' } } } },
  ]) assert(!allowed(override));
});

test('public release notices use only our published stable GitHub tag and do not expose asset URLs', async () => {
  const { readLatestOwnedStableRelease, getOwnedReleaseUrl } = require('../electron/releaseDiscovery.cjs');
  const { repository, releasesUrl } = distributionConfig;
  const tag = 'v0.0.2';
  const release = { tag_name: tag, draft: false, prerelease: false, published_at: '2026-12-16T00:00:00Z',
    html_url: `${releasesUrl}/tag/${tag}`, assets: [{ browser_download_url: 'https://unrelated.invalid/test.exe' }] };
  const calls = [];
  const read = (record) => readLatestOwnedStableRelease({ repository, releasesUrl, readText: async (url) => {
    calls.push(url);
    return JSON.stringify(record);
  } });
  assert.deepEqual(await read(release), { version: '0.0.2', updateUrl: release.html_url, via: 'github' });
  for (const patch of [
    { prerelease: true }, { draft: true }, { published_at: null }, { tag_name: 'v0.0.2-dev.2' },
    { tag_name: 'v00.0.2' }, { tag_name: 'latest' },
    { html_url: 'https://github.com/chthollyphile/folia-major/releases/tag/v0.0.2' },
  ]) {
    await assert.rejects(read({ ...release, ...patch }));
  }
  assert.ok(calls.every((url) => url === 'https://api.github.com/repos/Chancecmh1019/Folia/releases/latest'));
  assert.equal(getOwnedReleaseUrl(releasesUrl, '../issues'), releasesUrl);
  assert.equal(getOwnedReleaseUrl(releasesUrl, 'v0.0.2'), release.html_url);
});

test('no public stable means no startup prompt; a network failure is not a current-version result', async () => {
  const { readLatestOwnedStableRelease } = require('../electron/releaseDiscovery.cjs');
  for (const statusCode of [404, 403, 429, 500]) {
    const result = readLatestOwnedStableRelease({ ...distributionConfig, readText: async () => {
      throw Object.assign(new Error('API unavailable'), { statusCode });
    } });
    if (statusCode === 404) assert.equal(await result, null);
    else await assert.rejects(result, /API unavailable/);
  }
});

test('development discovery is explicit, selects the highest newer dev tag and fails closed on foreign release URLs', async () => {
  const { readOwnedDevRelease } = require('../electron/releaseDiscovery.cjs');
  const { releasesUrl } = distributionConfig;
  const entry = (tag_name, patch = {}) => ({
    tag_name, draft: false, prerelease: true, published_at: '2026-12-16T00:00:00Z',
    html_url: `${releasesUrl}/tag/${tag_name}`, ...patch,
  });
  const reviews = [
    entry('v0.0.1-dev.1'), entry('v0.0.2-dev.1'), entry('v0.0.2-dev.10'), entry('v0.0.2-dev.2'),
    entry('v0.0.4-dev.1', { draft: true }),
    entry('v0.0.5', { prerelease: false }),
    entry('v0.0.6-dev.1', { html_url: 'https://github.com/chthollyphile/folia-major/releases/tag/v0.0.6-dev.1' }),
    entry('v0.0.7-web.preview.1'),
    entry('v0.0.8-dev.1', { published_at: null }),
    entry('v0.0.9-dev.0'),
  ];
  const check = (installedVersion) => readOwnedDevRelease({ ...distributionConfig, installedVersion, readText: async url => {
    assert.equal(url, 'https://api.github.com/repos/Chancecmh1019/Folia/releases?per_page=50');
    return JSON.stringify(reviews);
  } });
  assert.deepEqual(await check('0.0.1'), {
    version: '0.0.2-dev.10',
    updateUrl: `${releasesUrl}/tag/v0.0.2-dev.10`,
  });
  assert.equal(await check('0.0.2'), null);
});
