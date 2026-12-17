const assert = require('node:assert/strict');
const { test } = require('node:test');
const manifest = require('../package.json');
const { createDistributionConfig, distributionConfig } = require('../electron/distribution.cjs');
const { resolveReleaseChannel, getUpdateProviderConfig, getUpdateDiscoveryConfig } = require('../electron/updateChannels.cjs');

test('desktop and packaging resolve to the independent GitHub release repository', () => {
  assert.deepEqual(distributionConfig.repository, { owner: 'Chancecmh1019', repo: 'Folia' });
  assert.equal(distributionConfig.releasesUrl, 'https://github.com/Chancecmh1019/Folia/releases');
});

test('saved preferences cannot enable automatic or manual discovery before release approval', () => {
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
    await assert.rejects(discoverIndependentUpdateVersion({ githubUrl: url, readText: record }), /Folia project/);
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
  assert.equal(desktopIdentity.appId, 'app.folia.player');
  assert.equal(desktopIdentity.mprisBusName, 'org.mpris.MediaPlayer2.app.folia.player');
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
    { win: { ...manifest.build.win, executableName: 'Folia Player' } },
    { mac: { ...manifest.build.mac, executableName: 'Folia Player' } },
    { nsis: { ...manifest.build.nsis, menuCategory: undefined } },
    { nsis: { ...manifest.build.nsis, createDesktopShortcut: true } },
    { nsis: { ...manifest.build.nsis, deleteAppDataOnUninstall: true } },
    { nsis: { ...manifest.build.nsis, allowToChangeInstallationDirectory: true } },
    { nsis: { ...manifest.build.nsis, guid: 'custom-guid' } },
  ]) {
    assert.throws(() => assertIndependentDesktopIdentity({
      ...manifest, build: { ...manifest.build, ...change },
    }), /Desktop packaging blocked/);
  }
});

test('both desktop executables use Folia while the Windows install folder stays isolated', () => {
  assert.equal(manifest.build.win.executableName, 'Folia');
  assert.equal(manifest.build.mac.executableName, 'Folia');
  const installer = require('node:fs').readFileSync(require('node:path').join(__dirname, '../build/installer.nsh'), 'utf8');
  assert.match(installer, /^!define APP_FILENAME "Folia Player"$/m);
});

test('Windows installer never terminates a process by a shared executable name', () => {
  const installer = require('node:fs').readFileSync(require('node:path').join(__dirname, '../build/installer.nsh'), 'utf8');
  const check = /!macro customCheckAppRunning([\s\S]*?)!macroend/.exec(installer)?.[1];
  assert.ok(check);
  assert.doesNotMatch(check, /taskkill|Stop-Process|_CHECK_APP_RUNNING/i);
  assert.match(check, /Get-CimInstance -ClassName Win32_Process -ErrorAction Stop/);
  assert.match(check, /\$\$targets -contains \$\$p\.ExecutablePath/);
  assert.match(check, /if \(!\$\$p\.ExecutablePath\) \{ exit 3 \}/);
  assert.match(check, /SetErrorLevel 2/);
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
  const devRef = 'refs/heads/release/desktop-0.0.1-dev.2';
  const dev = { GITHUB_REF: devRef,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/windows-coexistence.yml@' + devRef };
  assert(allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2' }));
  assert(!allowed({}, dev));
  assert(!allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.2-dev.1' }));
  assert(!allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2', GITHUB_EVENT_NAME: 'pull_request' }));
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
  const devRef = 'refs/heads/release/desktop-0.0.1-dev.2';
  const dev = { GITHUB_REF: devRef,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/linux-deb-qualification.yml@' + devRef };
  assert(allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2' }));
  assert(!allowed({}, dev));
  assert(!allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.2-dev.1' }));
  assert(!allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2', GITHUB_EVENT_NAME: 'pull_request' }));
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
  const feedbackRef = 'refs/heads/engineering/macos-feedback-qualification';
  const feedback = { GITHUB_REF: feedbackRef,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/macos-dmg-qualification.yml@' + feedbackRef };
  assert(allowed({}, feedback));
  const devRef = 'refs/heads/release/desktop-0.0.1-dev.2';
  const dev = { GITHUB_REF: devRef,
    GITHUB_WORKFLOW_REF: 'Chancecmh1019/Folia/.github/workflows/macos-dmg-qualification.yml@' + devRef };
  assert(allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2' }));
  assert(!allowed({}, dev));
  assert(!allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.2-dev.1' }));
  assert(!allowed({}, { ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2', GITHUB_EVENT_NAME: 'pull_request' }));
  assert(!allowed({}, { ...feedback, GITHUB_WORKFLOW_REF: env.GITHUB_WORKFLOW_REF }));
  assert(!allowed({ targets: [{ name: 'zip' }] }, feedback));
  assert(!allowed({}, { ...feedback, RUNNER_ENVIRONMENT: 'self-hosted' }));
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

test('Windows Dev qualification retains all six modules only for the exact Dev 2 lane', () => {
  const { windowsSourceProfile } = require('./windows-fixtures/qualify-player.cjs');
  const dev = { GITHUB_REF: 'refs/heads/release/desktop-0.0.1-dev.2', FOLIA_DESKTOP_DEV_QUALIFICATION: '0.0.1-dev.2' };
  assert.deepEqual(windowsSourceProfile(dev), {
    expandedSmoke: true, onlineSmoke: true, name: 'expanded-smoke',
    sources: 'qq,kugou,ytm,bodian,fnmusic,lxmusic', lyrics: 'qq,kugou,netease',
  });
  assert.equal(windowsSourceProfile({ ...dev, FOLIA_DESKTOP_DEV_QUALIFICATION: '' }).name, 'local-only');
  assert.equal(windowsSourceProfile({ ...dev, GITHUB_REF: 'refs/heads/release/0.0.1-dev.2' }).name, 'local-only');
  assert.equal(windowsSourceProfile({ GITHUB_REF: 'refs/heads/engineering/windows-upstream-parity' }).name, 'online-smoke');
  assert.equal(windowsSourceProfile({ GITHUB_REF: 'refs/heads/engineering/windows-folia-branding' }).name, 'expanded-smoke');
});

test('installed playback fixture dismisses a visible version note and setup using the UI before a real library click', async () => {
  const { openLibraryAfterOnboarding } = require('./windows-fixtures/offline-playback.cjs');
  const calls = [];
  const ready = { filter() { return this; }, first() { return this; }, waitFor: async () => {}, press: async (key) => { calls.push(key); } };
  const notes = { isVisible: async () => calls.length === 0, getByRole() {
    return { filter() { return this; }, first() { return this; }, click: async () => { calls.push('close'); } };
  } };
  const setup = { isVisible: async () => calls.length === 1, getByTestId() { return { or: () => ready }; } };
  const page = {
    locator: () => ({ click: async () => { calls.push('library'); } }),
    getByRole: (_role, opts) => { assert.match('版本更新', opts.name); return notes; },
    getByTestId: () => setup,
  };
  await openLibraryAfterOnboarding(page);
  assert.deepEqual(calls, ['close', 'Enter', 'library']);
});
