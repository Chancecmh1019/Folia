import { describe, expect, it, vi } from 'vitest';
import type { ProviderAccountSummary } from '@/types/onlineMusic';

// test/unit/search/searchSources.test.ts
// 搜索页的来源：当前平台总在最前；其余在线平台只列已登录的和不需要登录的（未配置的不列）；本地有歌才列，
// Navidrome 配好了才列。

// The hook beside the rule reads the Navidrome switch at import; the rule itself is pure.
vi.mock('@/services/navidromeService', () => ({ getNavidromeConfig: () => null, isNavidromeEnabled: () => false }));

const { getSearchSourceNotice, resolveSearchSources, shouldShowSearchNoResults } = await import('@/components/app/search/searchSources');

const provider = (providerId: string, overrides: Partial<ProviderAccountSummary> = {}): ProviderAccountSummary => ({
    providerId,
    displayName: providerId,
    shortName: providerId,
    availability: { configured: true },
    requiresAccount: true,
    status: 'anonymous',
    user: null,
    collections: [],
    hydration: 'ready',
    freshness: 'fresh',
    ...overrides,
} as ProviderAccountSummary);

const providers = [
    provider('netease', { status: 'authenticated' }),
    provider('qq'),
    provider('kugou', { status: 'authenticated' }),
    provider('spotify', { status: 'authenticated', availability: { configured: false } }),
    provider('folium.mod.source', { requiresAccount: false }),
];

describe('search sources', () => {
    it('lists the current platform first, then the signed-in and accountless ones, then the library sources that can be searched', () => {
        expect(resolveSearchSources({ providers, activeProviderId: 'netease', hasLocalSongs: true, navidromeReady: true }))
            .toEqual(['netease', 'kugou', 'folium.mod.source', 'local', 'navidrome']);
    });

    it('lists the current platform even when nobody is signed in to it', () => {
        expect(resolveSearchSources({ providers, activeProviderId: 'qq', hasLocalSongs: false, navidromeReady: false }))
            .toEqual(['qq', 'netease', 'kugou', 'folium.mod.source']);
    });

    it('offers the managed Web QQ guest catalog without moving the active playable source', () => {
        expect(resolveSearchSources({ providers, activeProviderId: 'folium.mod.source', hasLocalSongs: false,
            navidromeReady: false, qqGuestCatalogOnly: true }))
            .toEqual(['folium.mod.source', 'netease', 'qq', 'kugou']);
        const missing = provider('qq', { availability: { configured: false } });
        expect(resolveSearchSources({ providers: [missing, providers[4]], activeProviderId: 'folium.mod.source',
            hasLocalSongs: false, navidromeReady: false, qqGuestCatalogOnly: true })).not.toContain('qq');
    });

    it('leaves out the local library without songs and Navidrome that is not set up', () => {
        const sources = resolveSearchSources({ providers, activeProviderId: 'kugou', hasLocalSongs: false, navidromeReady: false });
        expect(sources).not.toContain('local');
        expect(sources).not.toContain('navidrome');
        // A platform that is not signed in, or not configured, is not offered.
        expect(sources).not.toContain('qq');
        expect(sources).not.toContain('spotify');
    });

    // A Folium 2 source without search@1 (S4 desktop test: its tab opened on no results): not listed, not even as the
    // current platform.
    it('leaves out a platform that has no search, the current one too', () => {
        const canSearch = (providerId: string) => providerId !== 'folium.mod.source' && providerId !== 'qq';
        expect(resolveSearchSources({ providers, activeProviderId: 'netease', hasLocalSongs: true, navidromeReady: false, canSearch }))
            .toEqual(['netease', 'kugou', 'local']);
        expect(resolveSearchSources({ providers, activeProviderId: 'qq', hasLocalSongs: false, navidromeReady: false, canSearch }))
            .toEqual(['netease', 'kugou']);
    });
});


describe('Web search source readiness', () => {
    it('distinguishes missing service and unsupported browser without blocking guest search', () => {
        const missing = provider('kugou', { availability: { configured: false, reason: 'not-configured' } });
        const unsupported = provider('ytm', { availability: { configured: false, reason: 'runtime-unavailable' } });
        expect(getSearchSourceNotice(missing, 'web')).toBe('backend-missing');
        expect(getSearchSourceNotice(unsupported, 'web')).toBe('runtime-unavailable');
        expect(getSearchSourceNotice(missing, 'desktop')).toBe('backend-missing');
        expect(getSearchSourceNotice(unsupported, 'desktop')).toBe('runtime-unavailable');
        expect(resolveSearchSources({ providers: [missing], activeProviderId: 'kugou', hasLocalSongs: true, navidromeReady: false }))
            .toEqual(['kugou', 'local']);
    });

    it('only offers the sign-in hint for a known signed-out account source', () => {
        expect(getSearchSourceNotice(provider('qq'), 'web', 'account')).toBe('sign-in-required');
        expect(getSearchSourceNotice(provider('qq'), 'web', 'anonymous')).toBeNull();
        expect(getSearchSourceNotice(provider('qq'), 'web', 'account', true)).toBe('playback-sign-in-required');
        expect(getSearchSourceNotice(provider('qq'), 'web', 'account', true, true)).toBe('playback-sign-in-required');
        expect(getSearchSourceNotice(provider('qq'), 'web', 'account', true, false)).toBe('playback-backend-missing');
        expect(getSearchSourceNotice(provider('qq', {status: 'authenticated'}), 'web', 'account', true, false)).toBe('playback-backend-missing');
        expect(getSearchSourceNotice(provider('qq'), 'desktop', 'account', true, false)).toBe('sign-in-required');
        expect(getSearchSourceNotice(provider('qq'), 'desktop', 'account', true)).toBe('sign-in-required');
        expect(getSearchSourceNotice(provider('kugou'), 'desktop', 'anonymous')).toBeNull();
        expect(getSearchSourceNotice(provider('qq', { status: 'authenticated' }), 'desktop', 'account')).toBeNull();
        expect(getSearchSourceNotice(provider('qq', { status: 'authenticated' }), 'web', 'account', true)).toBeNull();
        expect(getSearchSourceNotice(provider('qq', { availability: { configured: false } }), 'web', 'account', true)).toBe('backend-missing');
        expect(getSearchSourceNotice(provider('qq', { status: 'unknown' }), 'web', 'account')).toBeNull();
        expect(getSearchSourceNotice(provider('qq', { status: 'authenticated' }), 'web', 'account')).toBeNull();
        expect(getSearchSourceNotice(undefined, 'web')).toBeNull();
    });
});

describe('search empty state', () => {
    it('does not report an unavailable or account-gated catalog as empty', () => {
        expect(shouldShowSearchNoResults('backend-missing')).toBe(false);
        expect(shouldShowSearchNoResults('runtime-unavailable')).toBe(false);
        expect(shouldShowSearchNoResults('sign-in-required')).toBe(false);
        expect(shouldShowSearchNoResults('playback-sign-in-required')).toBe(true);
        expect(shouldShowSearchNoResults('playback-backend-missing')).toBe(true);
        expect(shouldShowSearchNoResults(undefined)).toBe(true);
    });
});
