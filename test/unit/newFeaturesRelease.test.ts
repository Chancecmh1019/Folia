import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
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
        ['zh-TW', '繁體中文'],
        ['zh-CN', '台湾繁体中文'],
        ['ja-JP', '日本語'],
        ['ko-KR', '한국어'],
    ])('uses the notes for the exact current version in %s', (language, example) => {
        expect(getReleaseNotes('0.8.4', language)?.sections[0]?.items[0]?.detail).toContain(example);
    });

    it('falls back only within the same version and localizes missing notes', () => {
        expect(getReleaseNotes('0.8.4', 'fr')).toEqual(getReleaseNotes('0.8.4', 'en'));
        expect(getMissingReleaseNotesMessage('zh-Hant')).toBe('目前沒有這個版本的發布說明。');
        expect(getMissingReleaseNotesMessage('ja-JP')).toContain('リリースノート');
    });
});

describe('bundled release-note data', () => {
    it('contains exact Dev notes and never substitutes them for another Dev build', () => {
        expect(getReleaseNotes('0.0.1-dev.1', 'zh-TW')?.intro).toContain('開發測試版');
        const stable = getReleaseNotes('0.0.1', 'en')!.sections.flatMap(section => section.items);
        const dev = getReleaseNotes('0.0.1-dev.1', 'en')!.sections.flatMap(section => section.items);
        expect(dev.map(item => item.id)).toEqual(expect.arrayContaining(stable.map(item => item.id)));
        expect(dev.find(item => item.id === 'mp3-id3-writeback')?.summary).toContain('on desktop');
        expect(stable.some(item => item.id === 'mp3-id3-writeback')).toBe(false);
        expect(getReleaseNotes('0.0.1-dev.2')).toBeNull();
    });

    for (const [version, release] of Object.entries(catalog.byVersion)) {
        it(`shares English titles and has complete explanations for ${version}`, () => {
            const picked = getReleaseNotes(version, 'en')!;
            const titles = picked.sections.flatMap(section => section.items.map(item => [item.id, item.code, item.summary]));
            expect(new Set(release.changes.map(item => item.id)).size).toBe(release.changes.length);
            expect(titles).toHaveLength(release.changes.length);
            for (const language of ['en', 'zh-TW', 'zh-CN', 'ja', 'ko'] as const) {
                expect(release.intro[language].trim()).not.toBe('');
                expect(release.changes.every(item => item.detail[language].trim())).toBe(true);
                const localized = getReleaseNotes(version, language)!;
                expect(localized.sections.flatMap(section => section.items.map(item => [item.id, item.code, item.summary]))).toEqual(titles);
                expect(localized.sections.every(section => section.title.trim())).toBe(true);
            }
        });
    }

    it('separates additions, fixes and limitations in Traditional Chinese', () => {
        const result = getReleaseNotes('0.0.1-web.preview.1', 'zh-Hant-TW')!;
        expect(result.sections.map(section => section.title)).toEqual(['新增功能', '問題修正', '發行範圍']);
        expect(result.sections[1].items[0]).toMatchObject({ code: 'fix(lyrics):', detail: expect.stringContaining('原有的逐字時間') });
        expect(result.sections[2].items[0].detail).toContain('不含原生安裝檔');
    });
});

describe('first stable release notes', () => {
    it('matches every public draft feature and fix, with the exact installed stable version', () => {
        const draft = readFileSync(new URL('../../project/release-drafts/v0.0.1.md', import.meta.url), 'utf8')
            .split('## Downloads and verification')[0]!;
        const expected = [...draft.matchAll(/^- `((?:feat|fix)\([a-z-]+\))`: (.+)$/gm)]
            .map(([, prefix, prose]) => [`${prefix}:`, prose!.split('. ')[0]!.replace(/\.$/, '')]);
        expect(expected).toHaveLength(30);
        const expectedEnglish = [...draft.matchAll(/^- `((?:feat|fix)\([a-z-]+\))`: (.+)$/gm)]
            .map(([, prefix, prose]) => [`${prefix}:`, prose]);
        const englishChanges = getReleaseNotes('0.0.1', 'en')!.sections
            .filter(section => section.kind !== 'scope').flatMap(section => section.items);
        expect(englishChanges.map(({ code, summary, detail }) => [code, `${summary}. ${detail}`])).toEqual(expectedEnglish);
        for (const locale of ['en', 'zh-TW', 'zh-CN', 'ja', 'ko']) {
            const notes = getReleaseNotes('0.0.1', locale)!;
            const changes = notes.sections.filter(section => section.kind !== 'scope').flatMap(section => section.items);
            expect(changes.map(({ code, summary }) => [code, summary])).toEqual(expected);
            expect(changes).toHaveLength(30);
        }
        expect(getReleaseNotes('0.0.1', 'zh-Hant-TW')?.intro).toContain('首個正式版');
        expect(getReleaseNotes('0.0.1-web.preview.6', 'zh-Hant-TW')).toBeNull();
        expect(getReleaseNotes('0.0.1-web.preview.5', 'zh-Hant-TW')?.intro).not.toContain('首個正式版');
    });
});
