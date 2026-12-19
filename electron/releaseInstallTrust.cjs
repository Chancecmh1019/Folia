'use strict';

const { createHash, createPublicKey, verify } = require('node:crypto');

// This protocol is separate from discovery: an uploaded checksum is not authorization
// to run an installer. Trust must come from a release key pinned in the installed app.
const { repository: REPOSITORY } = require('./projectRepository.cjs');
const FORMAT = 'folia-update-v1';
const MAX_INSTALLER_BYTES = 1024 ** 3;
const MAX_MANIFEST_BYTES = 4096;
const TARGETS = Object.freeze({
  'win32:x64': 'windows-x64-setup.exe',
});
const VERSION = /^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})(?:-dev\.(?:0|[1-9]\d{0,5}))?$/;

function windowsUpdateMetadataUrls(version) {
  if (typeof version !== 'string' || !VERSION.test(version)) throw new Error('Invalid update release version.');
  const base = `https://github.com/${REPOSITORY}/releases/download/v${version}/folia-update-windows-x64`;
  return { manifest: `${base}.json`, signature: `${base}.sig` };
}

function verifyInstallManifest({ manifest, signature, publicKey, candidate, mode, platform, arch }) {
  if (!Buffer.isBuffer(manifest) || manifest.length < 1 || manifest.length > MAX_MANIFEST_BYTES ||
      !Buffer.isBuffer(signature) || signature.length !== 64 || !publicKey) {
    throw new Error('Signed update metadata is unavailable.');
  }

  const key = createPublicKey(publicKey);
  if (key.asymmetricKeyType !== 'ed25519' || !verify(null, manifest, key, signature)) {
    throw new Error('Update metadata signature did not match the pinned release key.');
  }

  const body = JSON.parse(manifest.toString('utf8'));
  const { version, channel, filename, bytes, sha256 } = body;
  const target = TARGETS[`${platform}:${arch}`];
  if (typeof version !== 'string' || !VERSION.test(version) || !target) {
    throw new Error('Update does not match the selected platform or version.');
  }
  const expectedChannel = version.includes('-dev.') ? 'prerelease' : 'release';
  // Preserve the exact version already shown to the user. Channel changes must
  // invalidate the selected candidate before downloading or launching anything.
  if (body.format !== FORMAT || body.repository !== REPOSITORY || version !== candidate?.version ||
      channel !== expectedChannel || (channel === 'prerelease' && mode !== 'prerelease') ||
      body.platform !== platform || body.arch !== arch || filename !== `Folia-${version}-${target}` ||
      !Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_INSTALLER_BYTES ||
      typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error('Update manifest does not match the selected release asset.');
  }

  return Object.freeze({ version, filename, bytes, sha256,
    url: `https://github.com/${REPOSITORY}/releases/download/v${version}/${filename}` });
}

async function verifyInstallerBytes(stream, { bytes, sha256 }) {
  const hash = createHash('sha256');
  let total = 0;
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) throw new Error('Expected binary installer data.');
    total += chunk.length;
    if (total > bytes) throw new Error('Installer is larger than the signed size.');
    hash.update(chunk);
  }
  if (total !== bytes || hash.digest('hex') !== sha256) {
    throw new Error('Installer does not match the signed size and checksum.');
  }
}

module.exports = { verifyInstallManifest, verifyInstallerBytes, windowsUpdateMetadataUrls, MAX_MANIFEST_BYTES };
