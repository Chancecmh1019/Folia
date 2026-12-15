'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { certificateTable } = require('./upstream-provenance.cjs');

function peFixture({ magic = 0x10b, address = 0, length = 0 } = {}) {
  const b = Buffer.alloc(512);
  b.write('MZ');
  b.writeUInt32LE(64, 60);
  b.writeUInt32LE(0x4550, 64);
  b.writeUInt16LE(160, 84);
  b.writeUInt16LE(magic, 88);
  const start = 88 + (magic === 0x10b ? 96 : 112);
  b.writeUInt32LE(16, start - 4);
  b.writeUInt32LE(address, start + 32);
  b.writeUInt32LE(length, start + 36);
  return b;
}
const inspect = b => certificateTable(async (length, offset) => b.subarray(offset, offset + length), b.length);

test('an unsigned PE32 or PE32+ is not marked as having a publisher signature', async () => {
  assert.equal(await inspect(peFixture()), 'absent');
  assert.equal(await inspect(peFixture({ magic: 0x20b })), 'absent');
});
test('a certificate table alone does not verify any publisher', async () => {
  assert.equal(await inspect(peFixture({ address: 384, length: 32 })), 'present-unverified');
});
test('missing, truncated and invalid directory cannot be mistaken for unsigned valid PE', async () => {
  await assert.rejects(inspect(Buffer.alloc(20)), /Truncated/);
  await assert.rejects(inspect(Buffer.alloc(64)), /Invalid DOS/);
  await assert.rejects(inspect(peFixture({ address: 504, length: 16 })), /Invalid certificate range/);
  await assert.rejects(inspect(peFixture({ address: 0, length: 16 })), /Invalid certificate range/);
});
