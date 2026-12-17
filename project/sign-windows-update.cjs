'use strict';

const { createHash, createPrivateKey, createPublicKey, sign } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { basename, join } = require('node:path');
const { verifyInstallManifest } = require('../electron/releaseInstallTrust.cjs');

async function createSignedWindowsUpdate({ version, filename, installer, signingKey, trustedKey }) {
  if (typeof version !== 'string' ||
      !/^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})(?:-dev\.(?:0|[1-9]\d{0,5}))?$/.test(version) ||
      filename !== `Folia-${version}-windows-x64-setup.exe`) throw new Error('Expected a versioned Windows x64 installer.');
  const key = createPrivateKey(signingKey);
  const trust = createPublicKey(trustedKey);
  const format = { format: 'der', type: 'spki' };
  if (key.asymmetricKeyType !== 'ed25519' || trust.asymmetricKeyType !== 'ed25519' ||
      !trust.export(format).equals(createPublicKey(key).export(format))) {
    throw new Error('The signing key does not match the trusted Ed25519 release key.');
  }
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of installer()) {
    if (!Buffer.isBuffer(chunk)) throw new Error('Expected binary installer data.');
    bytes += chunk.length;
    if (bytes > 1024 ** 3) throw new Error('Installer exceeds the update size limit.');
    hash.update(chunk);
  }
  const channel = version.includes('-dev.') ? 'prerelease' : 'release';
  const manifest = Buffer.from(JSON.stringify({
    format: 'folia-update-v1', repository: 'Chancecmh1019/Folia', version, channel,
    platform: 'win32', arch: 'x64', filename, bytes, sha256: hash.digest('hex'),
  }) + '\n');
  const signature = sign(null, manifest, key);
  verifyInstallManifest({ manifest, signature, publicKey: trustedKey, candidate: { version }, mode: channel, platform: 'win32', arch: 'x64' });
  return { manifest, signature };
}

async function main() {
  const [version, installer, trustedKeyFile, outputDir, ...extra] = process.argv.slice(2);
  const signingKeyFile = process.env.FOLIA_UPDATE_SIGNING_KEY_FILE;
  if (!version || !installer || !trustedKeyFile || !outputDir || !signingKeyFile || extra.length) {
    throw new Error('Usage: FOLIA_UPDATE_SIGNING_KEY_FILE=<private-key-path> node project/sign-windows-update.cjs <version> <installer> <trusted-public-key-file> <new-output-directory>');
  }
  const { manifest, signature } = await createSignedWindowsUpdate({
    version, filename: basename(installer), installer: () => createReadStream(installer),
    signingKey: await readFile(signingKeyFile), trustedKey: await readFile(trustedKeyFile),
  });
  await mkdir(outputDir);
  await writeFile(join(outputDir, 'folia-update-windows-x64.json'), manifest, { flag: 'wx' });
  await writeFile(join(outputDir, 'folia-update-windows-x64.sig'), signature, { flag: 'wx' });
}
if (require.main === module) main().catch(error => {
  console.error('Could not sign update metadata:', error.message);
  process.exitCode = 1;
});
module.exports = { createSignedWindowsUpdate };
