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
    await assert.rejects(discoverIndependentUpdateVersion({ githubUrl: url, readText: record }), /Chancecmh1019/);
  }
  assert.deepEqual(calls, [githubUrl, githubUrl]);
});

test('invalid destinations fail closed', () => {
  for (const owner of [undefined, '', '..', 'example.org/path']) {
    assert.throws(() => createDistributionConfig({
      build: { publish: [{ provider: 'github', owner, repo: 'Folia' }] },
    }), /valid GitHub release repository/);
  }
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
