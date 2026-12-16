'use strict';

// CI fixture: only report known phases and counts, never local filenames,
// provider data, full console strings, or exception stack traces.
function readImportPhase(message) {
  const patterns = [
    ['traversed', /^\[LocalMusic\]\[Import\] Traversed (\d+) relevant files/],
    ['indexed', /^\[LocalMusic\]\[Import\] Indexed (\d+) lyric files/],
    ['prepared', /^\[LocalMusic\]\[Import\] Prepared (\d+) changed audio files/],
    ['persisted', /^\[LocalMusic\]\[Import\] Persisted (\d+) changed songs/],
    ['finished', /^\[LocalMusic\]\[Import\] Finished importing ".+" with (\d+)\/(\d+) available songs/],
  ];
  for (const [phase, pattern] of patterns) {
    const match = pattern.exec(message);
    if (match) return { phase, count: Number(match[1]), ...(match[2] ? { total: Number(match[2]) } : {}) };
  }
  if (message.startsWith('[LibraryHome] Failed to import local folder:')) return { phase: 'action-error' };
  if (message.startsWith('Failed to import file ')) return { phase: 'metadata-error' };
  if (message.startsWith('Failed to save imported songs:')) return { phase: 'persist-error' };
  return null;
}

function observeImport(page, now = () => performance.now()) {
  const start = now();
  const phases = [];
  const listener = message => {
    const phase = readImportPhase(message.text());
    if (!phase || phases.length >= 20) return;
    phases.push({ ...phase, elapsedMs: Math.round(now() - start) });
  };
  page.on('console', listener);
  return { phases, stop: () => page.off('console', listener) };
}

module.exports = { readImportPhase, observeImport };
