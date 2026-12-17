const manifest = require('../package.json');

function createDistributionConfig(packageManifest) {
  // electron-builder strips the build field before Electron reads package.json.
  const metadata = packageManifest?.foliaDistribution?.repository;
  const repository = Object.freeze({ owner: metadata?.owner, repo: metadata?.repo });
  const validSlug = /^[a-z0-9_.-]+$/i;
  if (![repository.owner, repository.repo].every((value) => typeof value === 'string' &&
    value !== '.' && value !== '..' && validSlug.test(value))) {
    throw new Error('The Folia distribution requires a valid GitHub release repository.');
  }
  const updatesEnabled = packageManifest.foliaDistributionUpdatesEnabled === true;
  return Object.freeze({
    repository,
    releaseDiscoveryEnabled: packageManifest?.foliaDistributionReleaseDiscoveryEnabled === true,
    releasesUrl: `https://github.com/${repository.owner}/${repository.repo}/releases`,
    releaseChannel: (requestedChannel) => updatesEnabled ? requestedChannel : 'internal',
  });
}

module.exports = { createDistributionConfig, distributionConfig: createDistributionConfig(manifest) };
