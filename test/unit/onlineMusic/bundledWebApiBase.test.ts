import { describe, expect, it } from 'vitest';
import { resolveBundledWebApiBase } from '@/services/onlineMusic/web/bundledWebApiBase';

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
