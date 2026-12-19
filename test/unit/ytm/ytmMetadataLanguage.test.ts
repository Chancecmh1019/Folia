import { describe, expect, it, vi } from 'vitest';
import type { FoliumSettingAccess, FoliumSourceError } from '@folia/folium';
import { connectYtmMetadataLanguage, metadataLanguageOf } from '../../../sources/ytm/client/ytmMetadataLanguage';
import { connectYtmTransport, requestYtm, type YtmTransportEnv } from '../../../sources/ytm/client/ytmTransport';

function fixture(initial = 'auto') {
    let language = initial;
    let changed: () => void;
    const settings: FoliumSettingAccess = {
        schema: [],
        get: () => ({ language }),
        set: values => { language = String(values.language); changed(); },
        reset: () => { language = 'auto'; changed(); },
        onChange: listener => { changed = listener; return () => {}; },
    };
    const apply = vi.fn<(value: string) => Promise<void>>().mockResolvedValue();
    const locale = connectYtmMetadataLanguage(settings, apply);
    const call = vi.fn().mockResolvedValue({ ok: true, data: 'accepted' });
    connectYtmTransport({
        call: call as YtmTransportEnv['call'],
        error: (code, message) => Object.assign(new Error(message), { code }) as FoliumSourceError,
        metadataLanguage: locale,
    });
    return { settings, apply, locale, call };
}

describe('YouTube Music metadata preference', () => {
    it('falls back to the app language for an invalid saved setting', () => {
        for (const value of [null, '', '__proto__', 'constructor', 'jp', 'xx']) {
            expect(metadataLanguageOf(value)).toBe('auto');
        }
    });

    it('serializes changes and restores the last selection without blocking playback', async () => {
        const { settings, apply, locale, call } = fixture();
        let release!: () => void;
        apply.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
        settings.set({ language: 'ja' });
        await vi.waitFor(() => expect(apply).toHaveBeenCalledWith('ja'));
        settings.reset();
        const catalog = requestYtm('search_songs', { query: 'x' });
        expect(await requestYtm('audio', { id: 'testId00001' })).toBe('accepted');
        expect(call.mock.calls.map(args => args[1])).toEqual(['audio']);
        release();
        expect(await catalog).toBe('accepted');
        expect(locale.selected()).toBe('auto');
        expect(apply.mock.calls).toEqual([['ja'], ['auto']]);
    });

    it('rejects an old localized read instead of applying it after a preference change', async () => {
        const { settings, call } = fixture();
        let finish!: (value: unknown) => void;
        call.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        const old = requestYtm('song_detail', { id: 'testId00001' });
        settings.set({ language: 'ja' });
        finish({ ok: true, data: { id: 'testId00001', name: 'English title' } });
        await expect(old).rejects.toMatchObject({ code: 'unavailable' });
        await expect(requestYtm('song_detail', { id: 'testId00001' })).resolves.toBe('accepted');
    });

    it.each([['ja', 'ja'], ['ko', 'ko'], ['zh-TW', 'zh-TW'], ['zh-CN', 'zh-TW'], ['en', 'en']])('applies the saved %s preference as %s without changing authentication', async (language, expected) => {
        const { apply, call } = fixture(language);
        await expect(requestYtm('login_status')).resolves.toBe('accepted');
        await expect(requestYtm('search_songs', { query: 'x' })).resolves.toBe('accepted');
        expect(apply.mock.calls).toEqual([[expected]]);
        expect(call.mock.calls.map(args => args[1])).toEqual(['login_status', 'search_songs']);
    });
});
