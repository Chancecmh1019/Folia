import { describe, expect, it, vi } from 'vitest';
import { normalizeBuildCommit, parseGitHubRepo, resolveBuildKind, resolveBuildRepo, resolveDevBuildKindOverride, resolveSourceCommit, resolveFullSourceCommit, resolveWebBuildReceipt, shouldLookupCommitName } from '../../dev/build/buildIdentity.mjs';

// test/unit/buildIdentity.test.ts

const noOrigin = () => {
    throw new Error('not a git repository');
};

describe('parseGitHubRepo', () => {
    it('parses ssh and https GitHub remotes', () => {
        expect(parseGitHubRepo('git@github.com:chthollyphile/folia-major.git\n')).toBe('chthollyphile/folia-major');
        expect(parseGitHubRepo('https://github.com/someone/folia-fork')).toBe('someone/folia-fork');
        expect(parseGitHubRepo('https://github.com/someone/folia-fork.git/')).toBe('someone/folia-fork');
    });

    it('rejects non-GitHub or malformed remotes', () => {
        expect(parseGitHubRepo('https://gitlab.com/someone/folia')).toBeNull();
        expect(parseGitHubRepo('https://evilgithub.com/someone/folia')).toBeNull();
        expect(parseGitHubRepo('')).toBeNull();
        expect(parseGitHubRepo(undefined)).toBeNull();
    });
});

describe('resolveBuildRepo', () => {
    it('follows FOLIA_BUILD_REPO > GITHUB_REPOSITORY > Vercel > git origin', () => {
        const origin = () => 'git@github.com:local/clone.git';
        const vercel = { VERCEL_GIT_REPO_OWNER: 'vercel-owner', VERCEL_GIT_REPO_SLUG: 'vercel-repo' };

        expect(resolveBuildRepo({ FOLIA_BUILD_REPO: 'manual/override', GITHUB_REPOSITORY: 'gh/repo', ...vercel }, origin)).toBe('manual/override');
        expect(resolveBuildRepo({ GITHUB_REPOSITORY: 'gh/repo', ...vercel }, origin)).toBe('gh/repo');
        expect(resolveBuildRepo(vercel, origin)).toBe('vercel-owner/vercel-repo');
        expect(resolveBuildRepo({}, origin)).toBe('local/clone');
    });

    it('does not read git origin when an environment variable is set', () => {
        const origin = vi.fn(() => 'git@github.com:local/clone.git');
        resolveBuildRepo({ GITHUB_REPOSITORY: 'gh/repo' }, origin);
        expect(origin).not.toHaveBeenCalled();
    });

    it('skips values that would break the UA and falls back to unknown', () => {
        expect(resolveBuildRepo({ FOLIA_BUILD_REPO: 'bad value (x)', GITHUB_REPOSITORY: 'gh/repo' }, noOrigin)).toBe('gh/repo');
        expect(resolveBuildRepo({ VERCEL_GIT_REPO_OWNER: 'only-owner' }, noOrigin)).toBe('unknown');
        expect(resolveBuildRepo({}, noOrigin)).toBe('unknown');
    });
});

describe('normalizeBuildCommit', () => {
    it('keeps hex hashes and replaces anything else with dev', () => {
        expect(normalizeBuildCommit('537FA57')).toBe('537fa57');
        expect(normalizeBuildCommit('unknown, probably dev version')).toBe('dev');
        expect(normalizeBuildCommit('')).toBe('dev');
        expect(normalizeBuildCommit(undefined)).toBe('dev');
    });
});

describe('resolveBuildKind', () => {
    const upstreamCi = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'chthollyphile/folia-major' };

    it('only treats GitHub Actions runs of the upstream repository as official', () => {
        expect(resolveBuildKind(upstreamCi)).toEqual({ kind: 'official', host: null });
    });

    it('treats the documented deployments as self-hosted, including official Docker images', () => {
        expect(resolveBuildKind({ ...upstreamCi, APP_RELEASE_CHANNEL: 'docker' })).toEqual({ kind: 'self-hosted', host: 'docker' });
        expect(resolveBuildKind({ APP_RELEASE_CHANNEL: 'docker' })).toEqual({ kind: 'self-hosted', host: 'docker' });
        expect(resolveBuildKind({ VERCEL: '1', VERCEL_GIT_REPO_OWNER: 'someone', VERCEL_GIT_REPO_SLUG: 'folia-major' })).toEqual({ kind: 'self-hosted', host: 'vercel' });
        expect(resolveBuildKind({ CF_PAGES: '1' })).toEqual({ kind: 'self-hosted', host: 'cloudflare' });
        expect(resolveBuildKind({ WORKERS_CI: '1' })).toEqual({ kind: 'self-hosted', host: 'cloudflare' });
    });

    it('marks fork CI and local builds as unofficial', () => {
        expect(resolveBuildKind({ GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'someone/folia-major' }).kind).toBe('unofficial');
        expect(resolveBuildKind({ GITHUB_REPOSITORY: 'chthollyphile/folia-major' }).kind).toBe('unofficial');
        expect(resolveBuildKind({ FOLIA_BUILD_REPO: 'chthollyphile/folia-major' }).kind).toBe('unofficial');
        expect(resolveBuildKind({}).kind).toBe('unofficial');
    });
});

describe('resolveDevBuildKindOverride', () => {
    it('pins the dev server to the requested kind', () => {
        expect(resolveDevBuildKindOverride('serve', { FOLIA_DEV_BUILD_KIND: 'official' })).toEqual({ kind: 'official', host: null });
        expect(resolveDevBuildKindOverride('serve', { FOLIA_DEV_BUILD_KIND: ' Unofficial ' })).toEqual({ kind: 'unofficial', host: null });
        expect(resolveDevBuildKindOverride('serve', { FOLIA_DEV_BUILD_KIND: 'self-hosted' })).toEqual({ kind: 'self-hosted', host: null });
    });

    it('never applies to builds, and ignores unknown or missing values', () => {
        // 打包产物的类别只由 resolveBuildKind 决定：这个变量冒充不了官方构建。
        expect(resolveDevBuildKindOverride('build', { FOLIA_DEV_BUILD_KIND: 'official' })).toBeNull();
        expect(resolveDevBuildKindOverride('serve', { FOLIA_DEV_BUILD_KIND: 'trusted' })).toBeNull();
        expect(resolveDevBuildKindOverride('serve', {})).toBeNull();
    });
});

describe('shouldLookupCommitName', () => {
    it('does not disclose the commit nickname lookup by default or when explicitly off', () => {
        expect(shouldLookupCommitName({}, 'abcdef1')).toBe(false);
        expect(shouldLookupCommitName({ FOLIA_COMMIT_NAME_LOOKUP: 'off' }, 'abcdef1')).toBe(false);
        expect(shouldLookupCommitName({ REQUIRE_COMMIT_NAME: 'true' }, 'abcdef1')).toBe(false);
    });

    it('accepts a real hexadecimal commit only with explicit opt-in', () => {
        const env = { FOLIA_COMMIT_NAME_LOOKUP: 'on' };
        expect(shouldLookupCommitName(env, 'abcdef1')).toBe(true);
        expect(shouldLookupCommitName(env, '0000000')).toBe(false);
        expect(shouldLookupCommitName(env, 'abcdef1?extra')).toBe(false);
    });
});

describe('resolveSourceCommit', () => {
    const archiveSha = '2d535a2d99c27a451b4c0bece3c37d0d2565e8e3';
    const connectedSha = '156932dd8deba8ad2a12ecfc32a9546d99f86900';

    it('retains source identity in archives and prefers Git-connected Vercel metadata', () => {
        const unavailable = vi.fn(noOrigin);
        expect(resolveSourceCommit({ FOLIA_SOURCE_COMMIT: archiveSha }, unavailable)).toBe('2d535a2');
        expect(resolveSourceCommit({ FOLIA_SOURCE_COMMIT: archiveSha, VERCEL_GIT_COMMIT_SHA: connectedSha }, unavailable)).toBe('156932d');
        expect(unavailable).not.toHaveBeenCalled();
    });

    it('ignores malformed and zero values and omits source when git is absent', () => {
        expect(resolveSourceCommit({ FOLIA_SOURCE_COMMIT: '0'.repeat(40) }, () => 'a9e8af438')).toBe('a9e8af4');
        expect(resolveSourceCommit({ VERCEL_GIT_COMMIT_SHA: 'foo' }, noOrigin)).toBe('');
    });
});


describe('public Web build receipt', () => {
    const connected = 'a'.repeat(40);
    const archive = 'b'.repeat(40);
    it('uses the full Vercel revision, then the verified archive revision, then Git HEAD', () => {
        expect(resolveFullSourceCommit({ VERCEL_GIT_COMMIT_SHA: connected, FOLIA_SOURCE_COMMIT: archive }, () => '')).toBe(connected);
        expect(resolveFullSourceCommit({ VERCEL_GIT_COMMIT_SHA: 'a'.repeat(7), FOLIA_SOURCE_COMMIT: archive }, () => connected)).toBe(archive);
        expect(resolveFullSourceCommit({}, () => connected.toUpperCase() + '\n')).toBe(connected);
    });
    it('does not invent a full SHA or include environment secrets', () => {
        const unknown = resolveFullSourceCommit({ FOLIA_SOURCE_COMMIT: '0'.repeat(40) }, () => 'a9e8af4');
        expect(unknown).toBeNull();
        expect(resolveWebBuildReceipt({ VERCEL: '1', VERCEL_ENV: 'production', QQ_SESSION_SECRET: 'should-not-appear' }, '0.0.1-dev.2', unknown))
            .toEqual({ version: '0.0.1-dev.2', sourceCommit: null, platform: 'web', deployment: 'production' });
        expect(resolveWebBuildReceipt({ VERCEL_ENV: 'production' }, '0.0.1', connected).deployment).toBe('unspecified');
    });
});

describe('Cloudflare Workers build identity', () => {
    const connected = 'a1'.repeat(20);
    const supplied = 'c5'.repeat(20);
    it('prefers a full Workers Builds SHA, including when a checkout is absent', () => {
        const env = { WORKERS_CI: '1', WORKERS_CI_COMMIT_SHA: connected.toUpperCase(), FOLIA_SOURCE_COMMIT: supplied };
        expect(resolveFullSourceCommit(env, () => { throw Error('no checkout'); })).toBe(connected);
        expect(resolveSourceCommit(env, () => '')).toBe(connected.slice(0, 7));
    });
    it('does not produce a full receipt from short, zero, or non-CI identifiers', () => {
        expect(resolveFullSourceCommit({ WORKERS_CI: '1', WORKERS_CI_COMMIT_SHA: 'a12c567' }, () => '')).toBeNull();
        expect(resolveFullSourceCommit({ WORKERS_CI: '1', WORKERS_CI_COMMIT_SHA: '0'.repeat(40), FOLIA_SOURCE_COMMIT: supplied }, () => '')).toBe(supplied);
        expect(resolveFullSourceCommit({ WORKERS_CI_COMMIT_SHA: connected }, () => '')).toBeNull();
    });
});

describe('Cloudflare Pages identity', () => {
    it('uses the exact Pages provider commit only for an actual Pages build', () => {
        const sha = 'b7'.repeat(20);
        expect(resolveFullSourceCommit({ CF_PAGES: '1', CF_PAGES_COMMIT_SHA: sha }, () => '')).toBe(sha);
        expect(resolveSourceCommit({ CF_PAGES: '1', CF_PAGES_COMMIT_SHA: sha }, () => '')).toBe(sha.slice(0, 7));
        expect(resolveFullSourceCommit({ CF_PAGES_COMMIT_SHA: sha }, () => '')).toBeNull();
    });
});
