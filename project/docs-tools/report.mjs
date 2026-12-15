import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const repository = new URL('../../', import.meta.url);
const readJson = file => JSON.parse(readFileSync(new URL(file, repository), 'utf8'));

export function reportCoverage(inventory, coverage) {
  const reviewedPaths = new Set();
  const pendingTopics = [];
  let reviewedTopics = 0;
  for (const document of coverage.documents) {
    const complete = document.status === 'reviewed'
      && coverage.languages.every(locale => {
        const translation = document.translations[locale];
        return translation?.status === 'reviewed' && typeof translation.path === 'string' && translation.path.length > 0;
      });
    if (!complete) {
      pendingTopics.push(document.id);
      continue;
    }
    reviewedTopics++;
    for (const locale of coverage.languages) reviewedPaths.add(document.translations[locale].path);
  }
  const remainingSimplifiedSignals = [];
  const needsScopeReview = [];
  let reviewedBaselineFiles = 0;
  for (const entry of inventory.files) {
    if (reviewedPaths.has(entry.file)) reviewedBaselineFiles++;
    else if (entry.status === 'simplified-signal') remainingSimplifiedSignals.push(entry.file);
    else if (entry.status === 'protected-review') needsScopeReview.push({ file: entry.file, reason: entry.reason });
  }
  return {
    baselineRevision: inventory.commit,
    reviewedTopics,
    reviewedBaselineFiles,
    pendingTopics: pendingTopics.sort(),
    remainingSimplifiedSignals: remainingSimplifiedSignals.sort(),
    needsScopeReview: needsScopeReview.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0),
    note: 'Baseline signals require manual triage; these are not current language findings. Files outside complete four-language groups, including editorial templates, are not credited. Scope-review entries are not approved exceptions.',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const coverage = readJson('project/DOCUMENTATION_COVERAGE.json');
  const report = reportCoverage(readJson(coverage.baselineInventory), coverage);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
