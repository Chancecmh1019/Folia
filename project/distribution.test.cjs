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

test('invalid destinations fail closed', () => {
  for (const owner of [undefined, '', '..', 'example.org/path']) {
    assert.throws(() => createDistributionConfig({
      build: { publish: [{ provider: 'github', owner, repo: 'Folia' }] },
    }), /valid GitHub release repository/);
  }
});
