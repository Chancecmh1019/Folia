import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { reportCoverage } from './report.mjs';

test('credits only complete four-language groups and does not infer scope exemptions', () => {
  const inventory = {
    commit: 'baseline',
    files: [
      { file: 'old.md', status: 'simplified-signal' },
      { file: 'partial.md', status: 'simplified-signal' },
      { file: 'LICENSE', status: 'protected-review', reason: 'legal-record' },
    ],
  };
  const complete = Object.fromEntries(['zh-TW', 'en', 'ja', 'ko'].map(language => [
    language, { status: 'reviewed', path: language === 'zh-TW' ? 'old.md' : `old.${language}.md` },
  ]));
  const coverage = {
    languages: ['zh-TW', 'en', 'ja', 'ko'],
    documents: [
      { id: 'complete', status: 'reviewed', translations: complete },
      { id: 'partial', status: 'reviewed', translations: { 'zh-TW': { path: 'partial.md', status: 'reviewed' } } },
    ],
  };
  const result = reportCoverage(inventory, coverage);
  assert.equal(result.baselineRevision, 'baseline');
  assert.equal(result.reviewedTopics, 1);
  assert.equal(result.reviewedBaselineFiles, 1);
  assert.deepEqual(result.pendingTopics, ['partial']);
  assert.deepEqual(result.remainingSimplifiedSignals, ['partial.md']);
  assert.deepEqual(result.needsScopeReview, [{ file: 'LICENSE', reason: 'legal-record' }]);
});

test('the migrated desktop lyrics guide is not still counted as a legacy topic', () => {
  const load = name => JSON.parse(readFileSync(new URL(`../${name}.json`, import.meta.url), 'utf8'));
  const result = reportCoverage(load('DOCUMENTATION_INVENTORY'), load('DOCUMENTATION_COVERAGE'));
  assert.ok(result.pendingTopics.includes('folium-api'));
  assert.ok(!result.pendingTopics.includes('lyrics-api'));
  assert.ok(!result.remainingSimplifiedSignals.includes('docs/lyric-api.md'));
});
