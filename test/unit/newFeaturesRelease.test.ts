import { describe, expect, it } from 'vitest';
import catalog from '../../src/components/modal/distributionReleaseNotes.json';
import { getReleaseNotes, getMissingReleaseNotesMessage } from '../../src/components/modal/newFeaturesRelease';

describe('independent release notes', () => {
    it('does not reuse an earlier release, stable notes for a beta, or an inherited property', () => {
        for (const version of [null, '', '0.8.5', '0.8.4-beta.1', '0.8.4-web.preview.1', 'constructor', '__proto__']) {
            expect(getReleaseNotes(version)).toBeNull();
        }
    });

    it.each([
        ['en-US', 'getting-started guide'],
        ['zh-TW', '臺灣繁體中文'],
        ['zh-CN', '台湾繁体中文'],
        ['ja-JP', '日本語'],
        ['ko-KR', '한국어'],
    ])('uses the notes for the exact current version in %s', (language, example) => {
        expect(getReleaseNotes('0.8.4', language)?.items[0]).toContain(example);
    });

    it('falls back only within the same version and localizes missing notes', () => {
        expect(getReleaseNotes('0.8.4', 'fr')).toEqual(getReleaseNotes('0.8.4', 'en'));
        expect(getMissingReleaseNotesMessage('zh-Hant')).toBe('目前沒有這個版本的發布說明。');
        expect(getMissingReleaseNotesMessage('ja-JP')).toContain('リリースノート');
    });
});

describe('bundled release-note data', () => {
    for (const [version, localized] of Object.entries(catalog.byVersion)) {
        it(`has an intro and consistent unique items in all five locales for ${version}`, () => {
            const expected = localized.en.items.length;
            expect(expected).toBeGreaterThan(0);
            for (const language of ['en', 'zh-TW', 'zh-CN', 'ja', 'ko'] as const) {
                const notes = localized[language];
                expect(notes.intro.trim()).not.toBe('');
                expect(notes.items).toHaveLength(expected);
                expect(notes.items.every(item => item.trim())).toBe(true);
                expect(new Set(notes.items).size).toBe(expected);
            }
        });
    }
});
