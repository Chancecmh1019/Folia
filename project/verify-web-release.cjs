'use strict';

// Offline preflight: this process never invokes GitHub or creates a release.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createReadStream, lstatSync, readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const notes = require('../src/components/modal/distributionReleaseNotes.json');
const { version } = require('../package.json');

const webTag = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)-web\.preview\.(?:0|[1-9]\d*)$/;
const SHA = /^[a-f0-9]{40}$/;
const sectionKinds = ['feat', 'fix', 'scope'];
const repoUrl = 'https://github.com/Chancecmh1019/Folia';

function verifyVersion(tag, manifestVersion) {
  assert(webTag.test(tag), 'Expected a versioned Web preview tag');
  assert.equal(tag, 'v' + manifestVersion, 'Release tag does not match package.json.version');
  const release = Object.hasOwn(notes.byVersion, manifestVersion) ? notes.byVersion[manifestVersion] : null;
  assert(release?.intro.en?.trim() && release.intro['zh-TW']?.trim(), 'Exact version is missing bilingual release notes');
  assert(release.changes.some(item => item.kind === 'scope'), 'Release notes must state package scope');
  for (const item of release.changes) {
    assert(sectionKinds.includes(item.kind) && item.summary?.trim(), 'Invalid release note heading');
    assert(item.detail?.en?.trim() && item.detail['zh-TW']?.trim(), 'Release item is missing a bilingual explanation');
  }
  return release;
}

function renderNotes(tag, source, release) {
  const lines = [`# Folia Web Preview · ${tag}`, '', `Source: [\`${source.slice(0, 12)}\`](${repoUrl}/tree/${source})`, ''];
  if (release.compareFrom) {
    assert(webTag.test(release.compareFrom) && release.compareFrom !== tag, 'Invalid previous Web release tag');
    lines.push(`[Compare with ${release.compareFrom}](${repoUrl}/compare/${release.compareFrom}...${source})`, '');
  }
  lines.push(release.intro.en, '');
  for (const kind of sectionKinds) {
    const items = release.changes.filter(item => item.kind === kind);
    if (!items.length) continue;
    lines.push('## ' + notes.sections[kind].en, '');
    for (const item of items) lines.push(`- **\`${item.kind}(${item.scope}):\` ${item.summary}**. ${item.detail.en}`);
    lines.push('');
  }
  return lines.join('\n');
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function verifyCandidate({ tag, source, dir, expectedSource, manifestVersion = version }) {
  // The version gate intentionally runs before touching a candidate, or even resolving its path.
  const release = verifyVersion(tag, manifestVersion);
  assert(SHA.test(source), 'Expected an exact lowercase source commit');
  assert.equal(source, expectedSource(), 'Source revision must be the checked-out commit');
  const archive = `Folia-${manifestVersion}-web.tar.gz`;
  const members = [archive, 'SOURCE_COMMIT', 'SHA256SUMS.txt'];
  assert.deepEqual(readdirSync(dir).sort(), members.slice().sort(), 'Expected exact versioned candidate assets only');
  for (const name of members) assert(lstatSync(path.join(dir, name)).isFile(), 'Candidate assets must be regular files');
  assert.equal(readFileSync(path.join(dir, 'SOURCE_COMMIT'), 'utf8'), source + '\n', 'Source receipt does not match');
  const receipt = readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8');
  const expected = [archive, 'SOURCE_COMMIT'].map(async name => `${await digest(path.join(dir, name))}  ${name}\n`);
  assert.equal(receipt, (await Promise.all(expected)).join(''), 'Artifact digest or receipt names do not match');
  const tarArgs = ['-xOzf', path.resolve(dir, archive)];
  const readEmbedded = name => execFileSync('tar', [...tarArgs, name], { encoding: 'utf8', timeout: 30_000, maxBuffer: 128 * 1024 });
  assert.equal(readEmbedded('Folia-web/SOURCE_COMMIT'), source + '\n', 'Embedded build source does not match');
  assert.match(readEmbedded('Folia-web/dist/index.html'), /<html(?:\s|>)/i, 'Missing Web app entry');
  return { archive, markdown: renderNotes(tag, source, release) };
}

if (require.main === module) {
  const [tag, source, dir] = process.argv.slice(2);
  const expectedSource = () => execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  verifyCandidate({ tag, source, dir, expectedSource }).then(
    result => process.stdout.write(result.markdown),
    error => { console.error(error.message); process.exitCode = 1; },
  );
}
module.exports = { verifyCandidate, verifyVersion };
