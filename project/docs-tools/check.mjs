import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => readFileSync(path.resolve(root, file), 'utf8');
const languages = ['zh-TW', 'en', 'ja', 'ko'];
const coverage = JSON.parse(read('project/DOCUMENTATION_COVERAGE.json'));
const issues = [];
const reviewed = new Map();
const count = { links: 0, reviewed: 0 };
const report = (file, msg) => issues.push(`${file}: ${msg}`);
const emoji = /\p{Emoji_Presentation}|\uFE0F|[#*0-9]\u20E3/u;
const simplifiedPhrase = /简体中文|软件下载|文件夹|代码仓库|网络错误|播放器设置|设置面板|运行环境|本地音乐|本地歌曲|贡献指南|用户数据|系统设置|浏览器访问|预发布说明|更新说明|报告问题/u;
const upstreamRelease = /https?:\/\/github\.com\/chthollyphile\/folia-major\/releases(?:\/|\b)/iu;
const editorialSources = [
  '.github/ISSUE_TEMPLATE/功能建议.md', '.github/ISSUE_TEMPLATE/报告问题.md',
  '.github/release-draft-template.md', '.github/release-candidate-template.md',
];
const headingSlug = text => text.toLowerCase().replace(/<[^>]+>/g, '')
  .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').trim().replace(/\s+/g, '-');

if (JSON.stringify(coverage.languages) !== JSON.stringify(languages) || coverage.referenceLanguage !== languages[0]) {
  report('coverage', 'expected exactly zh-TW, en, ja and ko (in that order)');
}
const concepts = new Set();
for (const doc of coverage.documents) {
  if (concepts.has(doc.id)) report('coverage', `duplicate document ID: ${doc.id}`);
  concepts.add(doc.id);
  if (doc.status !== 'reviewed') continue;
  if (doc.sourceLanguage !== languages[0] || !/^[0-9a-f]{40}$/.test(doc.verifiedSourceRevision)) {
    report(doc.id, 'reviewed document lacks a zh-TW source and full source revision');
  }
  for (const language of languages) {
    const entry = doc.translations[language];
    if (entry?.status !== 'reviewed' || !entry?.path) {
      report(doc.id, `missing reviewed ${language} counterpart`);
      continue;
    }
    if (reviewed.has(entry.path)) report(doc.id, `duplicate canonical file: ${entry.path}`);
    reviewed.set(entry.path, { language, group: doc });
  }
}
for (const file of editorialSources) reviewed.set(file, { language: 'zh-TW', group: null });

for (const [file, { language, group }] of reviewed) {
  let text;
  try { text = read(file); } catch { report(file, 'file not found'); continue; }
  count.reviewed++;
  if (emoji.test(text)) report(file, 'emoji is not allowed in official documentation');
  const regionalLabel = /臺灣繁體中文|台灣繁體中文|Traditional Chinese \(Taiwan\)|Taiwan(?:ese)? Traditional Chinese|台湾繁体字中国語|繁体字中国語（台湾）|대만 번체 중국어/iu;
  if (regionalLabel.test(text)) report(file, 'use Traditional Chinese or 繁體中文 as the display label, without a region');

  if (upstreamRelease.test(text)) report(file, 'upstream Releases must not be used as a download source');
  const prose = text.replace(/^```[^\n]*\n[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/\]\([^)]+\)/g, ']').replace(/(?:href|src)="[^"]*"/g, '');
  if (language === 'zh-TW' && simplifiedPhrase.test(prose)) report(file, `possible Simplified Chinese wording: ${prose.match(simplifiedPhrase)[0]}`);
  // Link destinations were removed for language checks; re-read them from the original editorial text.
  const source = text.replace(/^```[^\n]*\n[\s\S]*?^```/gm, '').replace(/<!--[\s\S]*?-->/g, '');
  const refs = [...source.matchAll(/\]\(([^\s)]+)(?:\s+['"][^)]*)?\)/g),
    ...source.matchAll(/(?:href|src)=(?:["'])([^"']+)(?:["'])/g)].map(match => match[1]);
  const resolved = new Set();
  for (const raw of new Set(refs)) {
    const value = raw.replace(/^<|>$/g, '');
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\{\{)/i.test(value)) continue;
    count.links++;
    const [relative, anchor] = value.split('#');
    let destination;
    try { destination = path.resolve(root, path.dirname(file), decodeURIComponent(relative.split('?')[0] || path.basename(file))); }
    catch { report(file, `invalid link encoding: ${raw}`); continue; }
    const local = path.relative(root, destination);
    if (local.startsWith('..') || path.isAbsolute(local)) { report(file, `link escapes repository: ${raw}`); continue; }
    try { statSync(destination); } catch { report(file, `missing local link or image: ${raw}`); continue; }
    resolved.add(local.split(path.sep).join('/'));
    if (anchor && /\.(?:md|html?)$/i.test(local)) {
      let targetText;
      try { targetText = read(local); } catch { report(file, `unreadable fragment: ${raw}`); continue; }
      const target = decodeURIComponent(anchor);
      const ids = [...targetText.matchAll(/(?:id|name)=["']([^"']+)["']/g)].map(match => match[1]);
      const headings = [...targetText.matchAll(/^#{1,6}\s+(.+)$/gm)].map(match => headingSlug(match[1]));
      if (!ids.includes(target) && !headings.includes(target)) report(file, `missing heading or id: ${raw}`);
    }
  }
  if (group) for (const language2 of languages) {
    const peer = group.translations[language2].path;
    if (peer !== file && !resolved.has(peer)) report(file, `missing navigation to ${language2}: ${peer}`);
  }
  if (/\.html?$/i.test(file)) {
    const tag = text.match(/<html\b[^>]*\blang=["']([^"']+)["']/i)?.[1];
    if (tag !== language || !/<title>[^<]+<\/title>/i.test(text) || !/<main(?:\s[^>]*)?>/i.test(text)) {
      report(file, 'expected matched language, nonempty title and main content');
    }
  }
}
if (issues.length) {
  for (const issue of issues) console.error(issue);
  process.exitCode = 1;
} else {
  console.log(`Documentation checks passed: ${count.reviewed} reviewed files, ${count.links} local references.`);
}
