'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { observeImport, readImportPhase } = require('./import-progress.cjs');

test('distinguishes native fixture traversal, storage, and view readiness without exposing paths', () => {
  assert.deepEqual(readImportPhase('[LocalMusic][Import] Traversed 2 relevant files in 4 ms.'), { phase: 'traversed', count: 2 });
  assert.deepEqual(readImportPhase('[LocalMusic][Import] Persisted 1 changed songs in 7 ms.'), { phase: 'persisted', count: 1 });
  assert.deepEqual(readImportPhase('[LocalMusic][Import] Finished importing "private/original" with 1/1 available songs.'), { phase: 'finished', count: 1, total: 1 });
  assert.deepEqual(readImportPhase('Failed to save imported songs: private/local/path'), { phase: 'persist-error' });
  assert.equal(readImportPhase('unrelated private provider output'), null);
});

test('observes only bounded known console events and detaches without touching the app', () => {
  const page = new EventEmitter();
  let now = 0;
  const trace = observeImport(page, () => ++now);
  for (let i = 0; i < 27; i++) page.emit('console', { text: () => '[LocalMusic][Import] Prepared 1 changed audio files' });
  trace.stop();
  page.emit('console', { text: () => '[LibraryHome] Failed to import local folder:' });
  assert.equal(trace.phases.length, 20);
  assert.deepEqual(trace.phases[0], { phase: 'prepared', count: 1, elapsedMs: 1 });
  assert.equal(page.listenerCount('console'), 0);
});
