import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInstance } from 'i18next';

// Starts the real i18n config against a fake system language and storage, across simulated restarts.
const storage = new Map<string, string>();
const setItem = vi.fn((key: string, value: string) => storage.set(key, value));
const setAppLocale = vi.fn(async () => {});

function systemLanguage(language: string) {
    vi.stubGlobal('navigator', { language, languages: [language] });
}

async function start() {
    vi.resetModules();
    // Each launch needs a fresh instance; the externalized package otherwise keeps its singleton.
    vi.doMock('i18next', () => ({ default: createInstance() }));
    const config = await import('../../../src/i18n/config');
    if (!config.default.isInitialized) {
        await new Promise<void>(resolve => config.default.on('initialized', () => resolve()));
    }
    return config;
}

beforeEach(() => {
    storage.clear();
    vi.clearAllMocks();
    const localStorage = {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem,
        removeItem: (key: string) => storage.delete(key),
    };
    vi.stubGlobal('localStorage', localStorage);
    vi.stubGlobal('window', { localStorage, electron: { setAppLocale } });
    vi.stubGlobal('document', { documentElement: { lang: 'en' } });
    systemLanguage('zh-CN');
});

afterEach(() => {
    vi.doUnmock('i18next');
    vi.unstubAllGlobals();
});

describe('app language preference', () => {
    it.each([undefined, 'system'])('ignores and drops a stale i18nextLng=en at startup with preference %s', async preference => {
        storage.set('i18nextLng', 'en');
        if (preference) storage.set('folia_app_language', preference);
        const { default: i18n, readStoredAppLanguagePreference } = await start();
        expect(readStoredAppLanguagePreference()).toBe(preference ?? 'system');
        expect(i18n.resolvedLanguage).toBe('zh-TW');
        expect(document.documentElement.lang).toBe('zh-TW');
        expect(setAppLocale).toHaveBeenCalledWith('zh-TW');
        expect(storage.has('i18nextLng')).toBe(false);
        expect(setItem).not.toHaveBeenCalled();
    });

    it.each(['en', 'zh-TW', 'ja', 'ko'] as const)('keeps an explicit %s over the system language', async preference => {
        storage.set('folia_app_language', preference);
        storage.set('i18nextLng', 'zh-TW');
        const { default: i18n, readStoredAppLanguagePreference } = await start();
        expect(readStoredAppLanguagePreference()).toBe(preference);
        expect(i18n.resolvedLanguage).toBe(preference);
        expect(setItem).not.toHaveBeenCalled();
    });

    it.each([
        ['zh-HK', 'zh-TW'],
        ['zh-Hant-TW', 'zh-TW'],
        ['id-ID', 'en'],
        ['vi-VN', 'en'],
        ['fr-FR', 'en'],
        ['ja-JP', 'ja'],
        ['ko-KR', 'ko'],
    ])('starts a %s system in %s, the same bundle the follow-system switch picks', async (system, expected) => {
        systemLanguage(system);
        storage.set('folia_app_language', 'system');
        const { default: i18n, applyAppLanguagePreference } = await start();
        expect(i18n.resolvedLanguage).toBe(expected);
        expect(document.documentElement.lang).toBe(expected);
        await expect(applyAppLanguagePreference('system')).resolves.toBe(expected);
    });

    it.each([
        ['zh-TW', 'zh-TW'], ['zh-CN', 'zh-TW'], ['ja-JP', 'ja'], ['ko-KR', 'ko'],
        ['en-US', 'en'], ['fr-FR', 'en'], ['', 'en'],
    ])('follows %s on a fresh profile without saving a manual language', async (os, expected) => {
        systemLanguage(os);
        const { default: i18n, readStoredAppLanguagePreference } = await start();
        expect(readStoredAppLanguagePreference()).toBe('system');
        expect(i18n.resolvedLanguage).toBe(expected);
        expect(setItem).not.toHaveBeenCalled();
    });

    it.each([
        ['zh-CN', 'zh-TW'],
        ['zh-Hans', 'zh-TW'],
        ['in', 'en'],
        ['id-ID', 'en'],
        ['vi', 'en'],
        ['ja-JP', 'ja'],
        ['ko-KR', 'ko'],
    ])('migrates a retired %s preference to %s without loading its UI bundle', async (legacy, expected) => {
        storage.set('folia_app_language', legacy);
        const config = await start();
        expect(config.default.resolvedLanguage).toBe(expected);
        expect(document.documentElement.lang).toBe(expected);
        expect(setAppLocale).toHaveBeenLastCalledWith(expected);
        expect(storage.get('folia_app_language')).toBe(expected);
        expect(config.default.hasResourceBundle(legacy, 'translation')).toBe(false);
        expect((await start()).default.resolvedLanguage).toBe(expected);
    });

    it('returns to the system language after a manual switch without saving the detected result', async () => {
        const { default: i18n, applyAppLanguagePreference } = await start();
        await applyAppLanguagePreference('en');
        expect(i18n.resolvedLanguage).toBe('en');
        expect(storage.get('folia_app_language')).toBe('en');
        systemLanguage('zh-TW');
        await expect(applyAppLanguagePreference('system')).resolves.toBe('zh-TW');
        expect(i18n.resolvedLanguage).toBe('zh-TW');
        expect(storage.get('folia_app_language')).toBe('system');
        expect(setAppLocale).toHaveBeenLastCalledWith('zh-TW');
        expect(setItem.mock.calls.map(([key]) => key)).toEqual(['folia_app_language', 'folia_app_language']);
    });

    it.each(['ja', 'ko'] as const)('persists a manual %s selection across a fresh launch', async language => {
        systemLanguage('en-US');
        const first = await start();
        await expect(first.applyAppLanguagePreference(language)).resolves.toBe(language);
        expect(storage.get(first.APP_LANGUAGE_STORAGE_KEY)).toBe(language);
        expect(document.documentElement.lang).toBe(language);
        expect(setAppLocale).toHaveBeenLastCalledWith(language);
        const restarted = await start();
        expect(restarted.default.resolvedLanguage).toBe(language);
        const localized = restarted.default.t('options.perfCheck');
        expect(localized).toBe(language === 'ja' ? 'パフォーマンス測定' : '성능 테스트');
        expect(document.documentElement.lang).toBe(language);
        expect(setAppLocale).toHaveBeenLastCalledWith(language);
    });

    it('follows a changed system language on the next launch', async () => {
        storage.set('folia_app_language', 'system');
        expect((await start()).default.resolvedLanguage).toBe('zh-TW');
        systemLanguage('en-US');
        expect((await start()).default.resolvedLanguage).toBe('en');
        expect(setItem).not.toHaveBeenCalled();
    });
});
