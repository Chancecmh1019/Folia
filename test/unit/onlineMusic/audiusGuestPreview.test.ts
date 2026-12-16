// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { audiusGuestPreviewEnabled, webSourcesModuleCode } from '../../../dev/sources/webSourcePlugin.mjs';

afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
});

it.each([['production', '1'], ['guest-preview', undefined]])(
    'excludes Audius code in %s without the exact preview opt-in',
    (mode, flag) => {
        const enabled = audiusGuestPreviewEnabled(mode, { VITE_FOLIA_AUDIUS_GUEST_PREVIEW: flag });
        expect(webSourcesModuleCode([], undefined, enabled)).not.toContain('audiusGuestPreview');
    },
);

it('registers a searchable, account-free, stream-only source through the web player registry', async () => {
    const enabled = audiusGuestPreviewEnabled('guest-preview', { VITE_FOLIA_AUDIUS_GUEST_PREVIEW: '1' });
    expect(webSourcesModuleCode([], undefined, enabled)).toContain('audiusGuestPreview.ts');
    const item = {
        id: 'Test123', title: 'Guest Song', user: { name: 'Artist' },
        duration: 75, permalink: '/artist/guest-song', is_available: true,
        is_streamable: true, is_unlisted: false, is_stream_gated: false,
        stream_conditions: null, access: { stream: true },
    };
    const mockFetch = vi.fn(async (input: URL) => Response.json({
        data: input.pathname.endsWith('/search') ? [item] : item,
    }));
    vi.stubGlobal('fetch', mockFetch);
    const { audiusGuestPreview } = await import('@/services/onlineMusic/web/audiusGuestPreview');
    const { getOnlineMusicProvider, isProviderStreamOnly } = await import('@/services/onlineMusic/providerRegistry');
    const { declaredParticipants } = await import('@/services/onlineMusic/crossSource');
    audiusGuestPreview.register();
    const provider = getOnlineMusicProvider('audius');
    expect(provider?.capabilities.auth).toBeFalsy();
    expect(declaredParticipants('search')).toContainEqual(expect.objectContaining({ sourceId: 'audius', access: 'anonymous' }));
    const songs = await provider?.search?.searchSongs('Guest Song', 20, 0);
    expect(songs?.items).toHaveLength(1);
    const song = songs!.items[0];
    expect(song.name).toBe('Guest Song');
    expect(isProviderStreamOnly(song)).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
        expect.objectContaining({ origin: 'https://api.audius.co' }),
        expect.objectContaining({ credentials: 'omit' }),
    );
});
