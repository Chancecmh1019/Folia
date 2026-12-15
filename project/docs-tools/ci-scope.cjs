'use strict';
const { execFileSync } = require('node:child_process');
function isDocumentationOnly(paths) {
  if (!Array.isArray(paths) || paths.length === 0) return false;
  return paths.every(path => typeof path === 'string'
    && !path.split('/').some(part => !part || part === '.' || part === '..')
    && (path === 'project/DOCUMENTATION_COVERAGE.json' || /^README(?:\.(?:en|ja|ko))?\.md$/.test(path)
      || /^docs\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_-]+(?:\.(?:en|ja|ko|zh-TW))?\.md$/.test(path)));
}

function isDocsOnlyPullRequest({ event, base, head, cwd }) {
  if (event !== 'pull_request' || !/^[a-f0-9]{40}$/.test(base ?? '') || !/^[a-f0-9]{40}$/.test(head ?? '')) return false;
  const git = args => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1024 * 1024 });
  try {
    // Use the exact inspected merge snapshot, not the latest branch name or
    // just the last commit. If checkout/base changed, run the normal checks.
    const parents = git(['show', '-s', '--format=%P', 'HEAD']).trim();
    if (parents !== base + ' ' + head) return false;
    const paths = git(['diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--']);
    if (!paths.endsWith('\0')) return false;
    return isDocumentationOnly(paths.slice(0, -1).split('\0'));
  } catch {
    return false;
  }
}
module.exports = { isDocumentationOnly, isDocsOnlyPullRequest };
