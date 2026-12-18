'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { verifySourceInventory } = require('./installed-source-inventory.cjs');

function fixture(t, source = 'appleMusic', modId = 'apple-music') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folia-installed-source-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, source);
  fs.mkdirSync(dir);
  const mod = { id: modId, sources: [{ id: source }], client: 'client.mjs' };
  const stamp = { modId, files: ['mod.json', 'client.mjs'], fingerprint: '0102030405060708' };
  for (const [name, data] of Object.entries({ 'mod.json': mod, 'build.json': stamp, 'client.mjs': 'export {}' })) {
    fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  }
  return { root, dir, stamp };
}

test('compares the packaged short source id with the resource manifest and reports its module id', t => {
  const { root } = fixture(t);
  assert.deepEqual(verifySourceInventory({ foliaBundledSources: ['appleMusic'] }, root, ['appleMusic']), [
    { sourceId: 'appleMusic', modId: 'apple-music', fingerprint: '0102030405060708' },
  ]);
});

test('fails if declared resources are missing, extra, or still include a retired source', t => {
  const { root, dir } = fixture(t);
  assert.throws(() => verifySourceInventory({ foliaBundledSources: ['qishui'] }, root, ['qishui']), /retired/);
  assert.throws(() => verifySourceInventory({ foliaBundledSources: ['appleMusic','appleMusic'] }, root, ['appleMusic']), /duplicate/);
  assert.throws(() => verifySourceInventory({ foliaBundledSources: [] }, root, []), /directories/);
  assert.throws(() => verifySourceInventory({}, root, []), /expected a source ID list/);
  fs.unlinkSync(path.join(dir, 'client.mjs'));
  assert.throws(() => verifySourceInventory({ foliaBundledSources: ['appleMusic'] }, root, ['appleMusic']), /ENOENT/);
});

test('rejects out-of-directory paths in bundle inventories', t => {
  const { root, dir, stamp } = fixture(t);
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify({ ...stamp, files: ['mod.json','../secret'] }));
  assert.throws(() => verifySourceInventory({ foliaBundledSources: ['appleMusic'] }, root, ['appleMusic']), /Invalid bundled source path/);
});
