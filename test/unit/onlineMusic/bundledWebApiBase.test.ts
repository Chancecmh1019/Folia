import { describe, expect, it } from 'vitest';
import { resolveBundledGuestCatalog, resolveBundledWebApiBase } from '@/services/onlineMusic/web/bundledWebApiBase';

describe('bundled Web audio endpoint configuration', () => {
    it('lets the site operator use a same-origin endpoint without changing the build', () => {
        expect(resolveBundledWebApiBase('/api/kugou/', 'https://legacy.example.test')).toBe('/api/kugou');
        expect(resolveBundledWebApiBase(undefined, '/api/qq/')).toBe('/api/qq');
        expect(resolveBundledWebApiBase(undefined, 'https://kugou.example.test/v1/')).toBe('https://kugou.example.test/v1');
    });

    it.each(['', '/api/../kugou', '/%2e%2e/music', '//untrusted.example.test', 'https://untrusted.example.test', '/api/kugou?token=example', '/api/kugou#bad', '/api\\kugou'])(
        'does not silently fall back to another backend for unsafe runtime value %s',
        value => expect(resolveBundledWebApiBase(value, '/api/qq')).toBe(''),
    );

    it('allows HTTP only from an HTTP page and rejects embedded credentials', () => {
        expect(resolveBundledWebApiBase(undefined, 'http://127.0.0.1:8080/kugou/', 'http:')).toBe('http://127.0.0.1:8080/kugou');
        expect(resolveBundledWebApiBase(undefined, 'http://127.0.0.1:8080/kugou/', 'https:')).toBe('');
        expect(resolveBundledWebApiBase(undefined, 'https://user:password@example.test')).toBe('');
        expect(resolveBundledWebApiBase(undefined, 'ftp://example.test')).toBe('');
    });
});


describe('bundled guest catalog runtime configuration', () => {
    it('allows an explicit runtime override and otherwise uses the deployment build flag', () => {
        expect(resolveBundledGuestCatalog(undefined, 'true')).toBe(true);
        expect(resolveBundledGuestCatalog(undefined, undefined)).toBe(false);
        expect(resolveBundledGuestCatalog(false, 'true')).toBe(false);
        expect(resolveBundledGuestCatalog(true, 'false')).toBe(true);
    });

    it('fails closed on malformed public configuration instead of treating it as consent', () => {
        for (const invalid of ['true', 1, {}, null]) expect(resolveBundledGuestCatalog(invalid, 'true')).toBe(false);
    });
});
