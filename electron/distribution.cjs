const manifest = require('../package.json');

function createDistributionConfig(packageManifest) {
  const publish = Array.isArray(packageManifest?.build?.publish)
    ? packageManifest.build.publish.find((entry) => entry?.provider === 'github')
    : null;
  const repository = Object.freeze({ owner: publish?.owner, repo: publish?.repo });
  const validSlug = /^[a-z0-9_.-]+$/i;
  if (![repository.owner, repository.repo].every((value) => typeof value === 'string' &&
    value !== '.' && value !== '..' && validSlug.test(value))) {
    throw new Error('The Folia distribution requires a valid GitHub release repository.');
  }
  const updatesEnabled = packageManifest.foliaDistributionUpdatesEnabled === true;
  return Object.freeze({
    repository,
    releasesUrl: `https://github.com/${repository.owner}/${repository.repo}/releases`,
    releaseChannel: (requestedChannel) => updatesEnabled ? requestedChannel : 'internal',
  });
}

module.exports = { createDistributionConfig, distributionConfig: createDistributionConfig(manifest) };
