'use strict';

const { createReadStream, createWriteStream } = require('node:fs');
const { mkdtemp, rename, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { compareVersions } = require('./updateChannels.cjs');
const { verifyInstallManifest, verifyInstallerBytes, windowsUpdateMetadataUrls, MAX_MANIFEST_BYTES } = require('./releaseInstallTrust.cjs');

async function fetchReleaseAsset(url, fetchAsset, signal) {
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetchAsset(url, { method: 'GET', redirect: 'manual', credentials: 'omit', signal });
    if (response.status === 200 && response.body) return response;
    await response.body?.cancel();
    if (![301, 302, 303, 307, 308].includes(response.status)) throw new Error('Update asset download failed.');
    const location = response.headers.get('location');
    if (!location) break;
    const target = new URL(location, url);
    if (target.origin !== 'https://release-assets.githubusercontent.com' || target.username || target.password) break;
    url = target.href;
  }
  throw new Error('Update asset redirected outside the supported release download path.');
}

// Returns a verified file in private staging, not an executable launch. Only
// caller-owned main-process code may hold this path or dispose the directory.
async function stageVerifiedWindowsUpdate({ trust, stagingRoot, fetchAsset = globalThis.fetch, signal }) {
    return stageReleaseDownload({ asset: verifyInstallManifest(trust), stagingRoot, fetchAsset, signal });
}

// A GitHub digest is sufficient to reveal a download, never to authorize execution.
async function stageReleaseDownload({ asset, stagingRoot, fetchAsset = globalThis.fetch, signal, progress }) {
  const downloadSignal = AbortSignal.any([AbortSignal.timeout(5 * 60 * 1000), ...(signal ? [signal] : [])]);
  downloadSignal.throwIfAborted();
  const dir = await mkdtemp(join(stagingRoot, 'folia-update-'));
  const dispose = () => rm(dir, { recursive: true, force: true });
  const part = join(dir, 'installer.part');
  try {
    const response = await fetchReleaseAsset(asset.url, fetchAsset, downloadSignal);
    let received = 0;
    const limit = new Transform({
      transform(chunk, _encoding, done) {
        received += chunk.length;
                if (received <= asset.bytes) progress?.(received, asset.bytes);
        done(received > asset.bytes ? new Error('Installer is larger than the signed size.') : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(part, { flags: 'wx', mode: 0o600 }), { signal: downloadSignal });
    await verifyInstallerBytes(createReadStream(part, { signal: downloadSignal }), asset);
    downloadSignal.throwIfAborted();
    const path = join(dir, asset.filename);
    await rename(part, path);
    return Object.freeze({ path, asset, dispose });
  } catch (error) {
    await dispose();
    throw error;
  }
}

async function readReleaseAsset(url, maxBytes, fetchAsset, signal) {
  const response = await fetchReleaseAsset(url, fetchAsset, signal);
  let total = 0;
  const chunks = [];
  for await (const chunk of Readable.fromWeb(response.body, { signal })) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Update metadata exceeds the maximum size.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

async function stagePublishedWindowsUpdate({
  candidate, currentVersion, mode, platform, arch, publicKey, stagingRoot, fetchAsset = globalThis.fetch, signal,
}) {
  const version = candidate?.version;
  const urls = windowsUpdateMetadataUrls(version);
  if (platform !== 'win32' || arch !== 'x64' || !publicKey ||
      !currentVersion || compareVersions(version, currentVersion) <= 0 ||
      (version.includes('-dev.') && mode !== 'prerelease')) {
    throw new Error('An in-app installation is not available for this release choice.');
  }
  // Metadata responses are bounded separately from the installer. Fetch sequentially
  // so a failed manifest lookup never continues in parallel to another asset.
  const metadataSignal = AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]);
  metadataSignal.throwIfAborted();
  const manifest = await readReleaseAsset(urls.manifest, MAX_MANIFEST_BYTES, fetchAsset, metadataSignal);
  const signature = await readReleaseAsset(urls.signature, 64, fetchAsset, metadataSignal);
  return stageVerifiedWindowsUpdate({ trust: { manifest, signature, publicKey, candidate: { version }, mode, platform, arch },
    stagingRoot, fetchAsset, signal });
}

module.exports = { stageReleaseDownload, stageVerifiedWindowsUpdate, stagePublishedWindowsUpdate };
