'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BUILTIN_SOURCE_TABLE, BUILTIN_SOURCE_IDS, builtinModOfSource } = require('../electron/modSystem/builtinSources.cjs');

function ids(list, label) {
  assert(Array.isArray(list), label + ': expected a source ID list');
  assert(list.every(id => BUILTIN_SOURCE_IDS.includes(id)), label + ': unknown, external or retired source');
  assert.equal(new Set(list).size, list.length, label + ': duplicate source ID');
  return [...list].sort();
}

function localFile(root, relative) {
  assert(typeof relative === 'string' && relative.split('/').every(segment => /^[a-z0-9._-]+$/i.test(segment)
    && !['.', '..'].includes(segment)), 'Invalid bundled source path');
  const target = path.join(root, ...relative.split('/'));
  const canonical = fs.realpathSync(target);
  assert(canonical.startsWith(root + path.sep) && fs.statSync(canonical).isFile(), 'Missing or out-of-bundle source file');
  return canonical;
}

/** Verify packaging only. A listed source still requires startup and actual capability checks. */
function verifySourceInventory(manifest, root, expected) {
  const declared = ids(manifest?.foliaBundledSources, 'app.asar manifest');
  assert.deepEqual(declared, ids(expected, 'expected qualification profile'));
  const physical = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }) : [];
  const expectedDirs = [...new Set(declared)].sort();
  assert.deepEqual(physical.map(item => item.name).sort(), expectedDirs, 'bundled source directories');
  assert(physical.every(item => item.isDirectory() && !item.isSymbolicLink()), 'source directory is not local');
  if (!declared.length) return [];
  const parent = fs.realpathSync(root);
  return physical.map(({ name }) => {
    const location = path.join(parent, name);
    const modId = builtinModOfSource(name);
    const row = BUILTIN_SOURCE_TABLE[modId];
    const readJson = relative => JSON.parse(fs.readFileSync(localFile(location, relative), 'utf8'));
    const stamp = readJson('build.json');
    const mod = readJson('mod.json');
    assert.equal(stamp.modId, modId);
    assert.equal(mod.id, modId);
    assert.deepEqual(ids(mod.sources?.map(entry => entry.id), 'installed module'), ids(row.sources, 'trusted module'));
    assert(/^[0-9a-f]{16}$/.test(stamp.fingerprint), 'invalid bundle fingerprint');
    assert(Array.isArray(stamp.files) && stamp.files.includes('mod.json'), 'missing bundle file list');
    for (const file of stamp.files) localFile(location, file);
    for (const entry of [mod.main, mod.client].filter(Boolean)) {
      assert(stamp.files.includes(entry), 'entry point not in bundle file list');
    }
    return { sourceId: name, modId, fingerprint: stamp.fingerprint };
  }).sort((a, b) => a.sourceId.localeCompare(b.sourceId));
}

function verifyInstalledSourceInventory(resources, expected) {
  const asar = require('@electron/asar');
  const archive = path.join(resources, 'app.asar');
  const manifest = JSON.parse(asar.extractFile(archive, 'package.json').toString('utf8'));
  return verifySourceInventory(manifest, path.join(resources, 'builtin-mods'), expected);
}

module.exports = { verifySourceInventory, verifyInstalledSourceInventory };
