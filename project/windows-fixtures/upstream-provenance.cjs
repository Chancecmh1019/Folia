'use strict';

const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { open } = require('node:fs/promises');

// The exact v0.8.4 upstream release asset, not a wildcard or a movable latest URL.
const upstreamAsset = Object.freeze({
  url: 'https://github.com/chthollyphile/folia-major/releases/download/v0.8.4/Folia-Setup-0.8.4.exe',
  size: 249295691,
  sha256: '7246d370add35219510ac1dd9dc79e9e532d486f9e8cee0762c6cb0e321b5d22',
});

async function certificateTable(readAt, size) {
  async function read(length, offset) {
    if (offset < 0 || offset + length > size) throw new Error('Truncated PE header');
    const bytes = await readAt(length, offset);
    if (bytes.length !== length) throw new Error('Truncated PE header');
    return bytes;
  }
  const dos = await read(64, 0);
  if (dos.toString('ascii', 0, 2) !== 'MZ') throw new Error('Invalid DOS header');
  const peOffset = dos.readUInt32LE(60);
  if (peOffset < 64) throw new Error('Invalid PE header offset');
  const pe = await read(24, peOffset);
  if (pe.readUInt32LE(0) !== 0x4550) throw new Error('Invalid PE signature');
  const optional = await read(pe.readUInt16LE(20), peOffset + 24);
  if (optional.length < 2) throw new Error('Missing optional header');
  const magic = optional.readUInt16LE(0);
  const directories = magic === 0x10b ? 96 : magic === 0x20b ? 112 : 0;
  if (!directories || optional.length < directories + 40 || optional.readUInt32LE(directories - 4) < 5) {
    throw new Error('Missing certificate directory');
  }
  const offset = optional.readUInt32LE(directories + 32);
  const bytes = optional.readUInt32LE(directories + 36);
  if (offset === 0 && bytes === 0) return 'absent';
  if (!offset || bytes < 8 || offset % 8 || offset + bytes > size) throw new Error('Invalid certificate range');
  return 'present-unverified';
}

async function inspectUpstreamAsset(path) {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size !== upstreamAsset.size) throw new Error('Unexpected upstream asset size');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path, { fd: file.fd, autoClose: false, start: 0 })) hash.update(chunk);
    if (hash.digest('hex') !== upstreamAsset.sha256) throw new Error('Unexpected upstream asset SHA-256');
    const embeddedCertificate = await certificateTable(async (length, offset) => {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await file.read(buffer, 0, length, offset);
      return buffer.subarray(0, bytesRead);
    }, info.size);
    return { ...upstreamAsset, embeddedCertificate, trustedPublisherVerified: false };
  } finally {
    await file.close();
  }
}
if (require.main === module) {
  inspectUpstreamAsset(process.argv[2]).then(
    result => console.log(JSON.stringify(result)),
    error => { console.error(error.message); process.exitCode = 1; },
  );
}
module.exports = { certificateTable };
