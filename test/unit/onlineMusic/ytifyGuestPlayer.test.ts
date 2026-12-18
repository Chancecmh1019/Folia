import { describe, expect, it } from 'vitest';
import { ytifyGuestCopy } from '../../../src/components/app/search/YtifyGuestPlayerDialog';
import { buildYtifyGuestPage } from '../../../src/services/onlineMusic/web/ytifyGuestPlayer';

describe('experimental guest player isolation', () => {
    it('turns the listener’s text into a songs-only search on the fixed player origin', () => {
        const page = new URL(buildYtifyGuestPage('  PENTAGON & Coward 겁쟁이  '));
        expect(page.origin).toBe('https://ytify.pp.ua');
        expect(page.pathname).toBe('/');
        expect([...page.searchParams]).toEqual([['q', 'PENTAGON & Coward 겁쟁이'], ['f', 'song']]);
    });
    it.each(['https://example.test/?secret=x', 'one\ntwo', ' '.repeat(8), 'x'.repeat(101)])(
        'does not send invalid, URL or oversized input to the provider',
        input => expect(buildYtifyGuestPage(input)).toBe('https://ytify.pp.ua/'),
    );
    it.each(['zh-TW', 'en', 'ja', 'ko'])('provides the complete third-party playback disclosure in %s', locale => {
        const copy = ytifyGuestCopy(locale);
        expect(copy.title).toContain('ytify');
        expect(copy.description).toContain('Folia');
        expect(copy.description).toContain('ytify');
    });
});
