// dev/build/buildIdentity.mjs
// 建置期解析「這份建置來自哪個儲存庫、哪個 commit」，寫進請求 AMLL TTML DB 官方 API 的 UA，
// 方便上游區分官方建置和 fork（#515）。
// GitHub keeps the repository ID stable across account renames.
export const OFFICIAL_BUILD_REPO_ID = '1496164571';

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/i;

// 解析 GitHub 遠端地址，支援 git@github.com:owner/repo.git 與 https://github.com/owner/repo(.git)
export function parseGitHubRepo(remoteUrl) {
  // 主機名前必須是開頭、@ 或 /，避免 evilgithub.com 之類的域名被當成 GitHub
  const match = String(remoteUrl ?? '').trim().match(/(?:^|[@/])github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i);
  return match && REPO_PATTERN.test(match[1]) ? match[1] : null;
}

// 按優先順序取第一個合法的儲存庫名；都拿不到返回 'unknown'。
// readOriginUrl 只在前面的環境變數都沒有時才呼叫（本地建置），失敗視為拿不到。
export function resolveBuildRepo(env, readOriginUrl) {
  const candidates = [
    () => env.FOLIA_BUILD_REPO,
    () => env.GITHUB_REPOSITORY,
    () => parseGitHubRepo(readOriginUrl()),
  ];

  for (const candidate of candidates) {
    let value;
    try {
      value = candidate()?.trim();
    } catch {
      value = undefined;
    }
    if (value && REPO_PATTERN.test(value)) {
      return value;
    }
  }
  return 'unknown';
}

// Archive-based deployments have no .git directory. A validated source SHA can be supplied
// by the deployment job; prefer the commit reported by an actual Git-connected build.
export function resolveSourceCommit(env, readGitCommit) {
  for (const key of [...(env.WORKERS_CI === '1' ? ['WORKERS_CI_COMMIT_SHA'] : []), ...(env.CF_PAGES === '1' ? ['CF_PAGES_COMMIT_SHA'] : []), 'FOLIA_SOURCE_COMMIT']) {
    const value = String(env[key] ?? '').trim();
    if (/^[a-f0-9]{40}$/i.test(value) && !/^0+$/.test(value)) return value.slice(0, 7).toLowerCase();
  }
  try {
    const value = normalizeBuildCommit(readGitCommit());
    return value === 'dev' || /^0+$/.test(value) ? '' : value.slice(0, 7);
  } catch {
    return '';
  }
}

// Full immutable revision for build receipts and About. A short or absent value
// cannot identify an exact build; never promote it into a full revision.
export function resolveFullSourceCommit(env, readGitCommit) {
  const full = raw => {
    const value = String(raw ?? '').trim();
    return /^[a-f0-9]{40}$/i.test(value) && !/^0+$/.test(value) ? value.toLowerCase() : null;
  };
  return (env.WORKERS_CI === '1' ? full(env.WORKERS_CI_COMMIT_SHA) : null)
    ?? (env.CF_PAGES === '1' ? full(env.CF_PAGES_COMMIT_SHA) : null)
    ?? full(env.FOLIA_SOURCE_COMMIT) ?? (() => {
    try { return full(readGitCommit()); } catch { return null; }
  })();
}

export function resolveWebBuildReceipt(env, version, sourceCommit) {
  return {
    version, sourceCommit,
    platform: 'web',
    deployment: ['production', 'preview', 'development'].includes(env.FOLIA_DEPLOYMENT_ENV)
      ? env.FOLIA_DEPLOYMENT_ENV : 'unspecified',
  };
}

// UA 裡的 commit 只接受十六進位制短雜湊；拿不到時 vite.config 的兜底值含空格逗號，不能直接放進 UA
export function normalizeBuildCommit(commitHash) {
  const value = String(commitHash ?? '').trim();
  return COMMIT_PATTERN.test(value) ? value.toLowerCase() : 'dev';
}

// Commit nicknames are optional. Do not disclose build metadata in default build or preview.
export function shouldLookupCommitName(env, hash) {
  return env.FOLIA_COMMIT_NAME_LOOKUP === 'on' && COMMIT_PATTERN.test(hash) && !/^0+$/.test(hash);
}

// 建置類別：
// - self-hosted：文件裡給出的自部署方式——Docker 映象（gateway.Dockerfile 設了 APP_RELEASE_CHANNEL=docker，
//   官方 CI 推的映象也算，因為服務是使用者自己託管的）、Cloudflare（Pages / Workers Builds）；
// - official：本儲存庫 GitHub Actions 建置的（桌面版 release、nightly、canary）；
// - unofficial：其餘一切——fork 的 CI、本地建置、他人打包。
// host 是自部署平臺（docker / cloudflare），其他類別為 null。
// 環境變數能被手動偽造，這個標記防的是「別人打包後把問題意見回饋到本儲存庫」，不是防惡意冒充。
export function resolveBuildKind(env) {
  if (env.APP_RELEASE_CHANNEL?.trim().toLowerCase() === 'docker') return { kind: 'self-hosted', host: 'docker' };
  if (env.CF_PAGES === '1' || env.WORKERS_CI === '1') return { kind: 'self-hosted', host: 'cloudflare' };
  if (env.GITHUB_ACTIONS === 'true' && String(env.GITHUB_REPOSITORY_ID ?? '').trim() === OFFICIAL_BUILD_REPO_ID) {
    return { kind: 'official', host: null };
  }
  return { kind: 'unofficial', host: null };
}

// 開發伺服器專用的建置類別覆蓋：FOLIA_DEV_BUILD_KIND=official|self-hosted|unofficial，只在 vite serve 下生效。
// 給 Playwright 這類要釘住某條意見回饋分支的場景用（vitest.config 同樣把 __BUILD_KIND__ 釘成 official）；
// vite build 一律忽略它，產物的類別仍只由 resolveBuildKind 決定，別人打包時拿它冒充不了官方。
// 不需要覆蓋時返回 null。
export function resolveDevBuildKindOverride(command, env) {
  if (command !== 'serve') return null;
  const kind = env.FOLIA_DEV_BUILD_KIND?.trim().toLowerCase();
  return kind === 'official' || kind === 'self-hosted' || kind === 'unofficial' ? { kind, host: null } : null;
}
