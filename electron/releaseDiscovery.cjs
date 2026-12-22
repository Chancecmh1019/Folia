'use strict';

const { compareVersions } = require('./updateChannels.cjs');

const { repository, projectUrl } = require('./projectRepository.cjs');
const API = `https://api.github.com/repos/${repository}/releases?per_page=50`;
const RELEASES = `${projectUrl}/releases`;
const TAG = /^v(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-dev\.(0|[1-9]\d{0,5}))?$/;
const platforms = {
  'win32:x64': 'windows-x64-setup.exe',
  'darwin:arm64': 'macos-arm64.dmg',
  'darwin:x64': 'macos-x64.dmg',
  'linux:x64': 'linux-x64.deb',
};

function normalizeReleaseMode(value) {
  // Never migrate the upstream rolling channel into consent for our prereleases.
  return value === 'prerelease' ? 'prerelease' : 'release';
}

function defaultReleaseMode(value, version) {
    if (value === undefined && /-dev\.\d+$/.test(version)) return 'prerelease';
    return normalizeReleaseMode(value);
}

function ownReleaseUrl(version) {
  const tag = `v${version}`;
  return TAG.test(tag) ? `${RELEASES}/tag/${tag}` : RELEASES;
}

function selectPublishedRelease(releases, { mode, platform, arch, version }) {
  if (!Array.isArray(releases)) throw new Error('GitHub did not return a release list.');
  const suffix = platforms[`${platform}:${arch}`];
  if (!suffix) return null;
  let latest = null;
  for (const release of releases) {
    const tag = release?.tag_name;
    if (typeof tag !== 'string' || !TAG.test(tag) || release?.draft !== false ||
        typeof release?.published_at !== 'string' || !Number.isFinite(Date.parse(release.published_at))) continue;
    const candidate = tag.slice(1);
    const isDevelopment = candidate.includes('-dev.');
    if (release.prerelease !== isDevelopment || (isDevelopment && normalizeReleaseMode(mode) !== 'prerelease')) continue;
    if (compareVersions(candidate, version) <= 0 || (latest && compareVersions(candidate, latest.version) <= 0)) continue;
    const assets = Array.isArray(release.assets) ? release.assets : [];
        const validAsset = name => assets.find(asset =>
      asset?.state === 'uploaded' && asset.name === name &&
      Number.isSafeInteger(asset.size) && asset.size > 0 &&
      asset.browser_download_url === `${RELEASES}/download/${tag}/${name}`);
    if (!validAsset(`Folia-${candidate}-${suffix}`) || !validAsset('SHA256SUMS.txt')) continue;
    latest = { version: candidate, url: ownReleaseUrl(candidate), via: 'github' };
        const asset = validAsset(`Folia-${candidate}-${suffix}`);
        if (asset.size <= 1024 ** 3 && typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest)) {
            latest.download = { url: asset.browser_download_url, bytes: asset.size, filename: asset.name, sha256: asset.digest.slice(7) };
        }
  }
  return latest;
}

async function discoverPublishedRelease({ readText, ...options }) {
  const raw = await readText(API, AbortSignal.timeout(15000), {
    Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
  });
  return selectPublishedRelease(JSON.parse(raw), options);
}
module.exports = { defaultReleaseMode, supportsDownload: (platform, arch) => !!platforms[platform + ':' + arch], discoverPublishedRelease, normalizeReleaseMode, ownReleaseUrl, selectPublishedRelease };
