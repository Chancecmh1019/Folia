'use strict';

const { appendFileSync } = require('node:fs');

const expandedRefs = new Set([
  'engineering/windows-folia-branding',
  'engineering/dev2-parity-validation',
  'fix/folia-player-desktop',
  'review/dev3-source-localization',
].map(name => `refs/heads/${name}`));

const onlineRefs = new Set([
  'refs/heads/engineering/windows-upstream-parity',
  'refs/heads/engineering/store-traditional-and-identity',
]);

function sourceProfile(ref) {
  const expandedSmoke = expandedRefs.has(ref);
  const onlineSmoke = expandedSmoke || onlineRefs.has(ref);
  return {
    expandedSmoke,
    onlineSmoke,
    profile: expandedSmoke ? 'expanded-smoke' : onlineSmoke ? 'online-smoke' : 'local-only',
    sources: expandedSmoke ? 'qq,kugou,ytm,bodian,fnmusic,lxmusic' : onlineSmoke ? 'qq,kugou,ytm' : '',
    fallback: onlineSmoke ? 'qq,kugou,netease' : '',
  };
}

if (require.main === module) {
  const { profile, sources, fallback } = sourceProfile(process.env.GITHUB_REF);
  appendFileSync(process.env.GITHUB_ENV,
    `FOLIA_WINDOWS_SOURCE_PROFILE=${profile}\nFOLIA_BUNDLED_SOURCES=${sources}\nFOLIA_LYRIC_FALLBACK_PLATFORMS=${fallback}\n`);
}

module.exports = { sourceProfile };
