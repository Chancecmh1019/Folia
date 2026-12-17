'use strict';

const { createReadStream, createWriteStream } = require('node:fs');
const { mkdtemp, rename, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { verifyInstallManifest, verifyInstallerBytes } = require('./releaseInstallTrust.cjs');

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
  const asset = verifyInstallManifest(trust);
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

module.exports = { stageVerifiedWindowsUpdate };
