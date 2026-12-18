import { describe, expect, it } from 'vitest';
import { resolvePonderActionUrl } from '../../../src/services/ponder/ponderActionUrl';

describe('host-independent Folia guide', () => {
    it('keeps the browser on its own deployment but not on a desktop file origin', () => {
        expect(resolvePonderActionUrl('/guide/', false, 'https://folia-one.pages.dev'))
            .toBe('https://folia-one.pages.dev/guide/');
        expect(resolvePonderActionUrl('/guide/', true, 'https://example.com'))
            .toBe('https://github.com/Chancecmh1019/Folia#readme');
        expect(resolvePonderActionUrl('/guide/', false, 'null'))
            .toBe('https://github.com/Chancecmh1019/Folia#readme');
    });
    it('does not change other tutorial links', () => {
        expect(resolvePonderActionUrl('https://example.com/manual', false, 'https://folia-one.pages.dev'))
            .toBe('https://example.com/manual');
    });
});
