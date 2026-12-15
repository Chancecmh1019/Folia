import { execFileSync } from 'node:child_process';
import { Converter } from 'opencc-js';

const sourceRevision = process.argv[2] || 'HEAD';
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
process.chdir(root);
const commit = execFileSync('git', ['rev-parse', '--verify', `${sourceRevision}^{commit}`], { encoding: 'utf8' }).trim();
const tracked = execFileSync('git', ['ls-tree', '-r', '-z', '--name-only', commit], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).split('\0').filter(Boolean);
const traditional = Converter({ from: 'cn', to: 'tw' });
const cjk = /[\p{Script=Han}]/u;
const simpleText = /(?:\.mdx?|\.rst|\.txt|\.adoc|\.html?)$/i;
const officialTemplate = /^\.github\/(?:ISSUE_TEMPLATE\/.*\.(?:yml|yaml)|pull_request_template\.(?:yml|yaml))$/i;
const notice = /(?:^|\/)(?:licen[cs]e|copying|copyright|notice|third[-_ ]party[-_ ]licenses|contributors)(?:\.|$)/i;

const results = [];
for (const file of tracked) {
  if (!simpleText.test(file) && !officialTemplate.test(file) && !notice.test(file)) continue;
  const text = execFileSync('git', ['show', `${commit}:${file}`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  let reason = null;
  if (notice.test(file)) reason = 'legal-or-contributor-record';
  else if (/^(test|tests)\/|(?:^|\/)(?:fixtures|vendor|third[_-]party|node_modules)\//i.test(file)) reason = 'fixture-or-vendored';
  else if (/\.html?$/i.test(file) && !file.startsWith('public/guide/')) reason = 'runtime-html';
  else if (/^\.github\/triage\/prompts\//.test(file)) reason = 'automation-prompt-not-public-documentation';
  // Remove code and quoted examples from language detection. Do not regenerate the text.
  const prose = text.replace(/^\s*```[^\n]*\n[\s\S]*?^\s*```/gm, '')
    .replace(/`[^`\n]*`/g, '').replace(/https?:\/\/[^\s)>]+/g, '').replace(/<[^>]+>/g, '')
    .split('\n').filter(line => !/^\s*>/.test(line)).join('\n');
  let language = /(?:^|[/.])ja(?:[.]|$)/i.test(file) ? 'ja' : /(?:^|[/.])ko(?:[.]|$)/i.test(file) ? 'ko' :
    /(?:^|[/.])en(?:[.]|$)/i.test(file) ? 'en' : /(?:^|\.)zh-TW\./i.test(file) ? 'zh-TW' : null;
  if (!language && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(prose) && /<html\s[^>]*lang=["']ja/i.test(text)) language = 'ja';
  if (!language && /[\p{Script=Hangul}]/u.test(prose) && /<html\s[^>]*lang=["']ko/i.test(text)) language = 'ko';
  const han = [...prose].filter(char => cjk.test(char));
  const uniqueSimplified = [...new Set(han.filter(char => traditional(char) !== char))].sort();
  const status = reason ? 'protected-review' : language === 'ja' || language === 'ko' ? 'localized-review' :
    uniqueSimplified.length >= 3 ? 'simplified-signal' : uniqueSimplified.length ? 'mixed-or-uncertain' :
    han.length ? 'han-no-simplified-signal' : 'no-han-signal';
  results.push({ file, status, ...(reason ? { reason } : {}), ...(language ? { language } : {}),
    ...(uniqueSimplified.length ? { distinctiveCharacters: uniqueSimplified.length } : {}) });
}
const totals = {};
for (const { status } of results) totals[status] = (totals[status] || 0) + 1;
process.stdout.write(JSON.stringify({ commit, methodology: 'Initial automated triage only; verify prose and scope manually before translating. Protected rows are inventory categories, not blanket approval to omit other technical documentation.', totals, files: results }, null, 2) + '\n');
