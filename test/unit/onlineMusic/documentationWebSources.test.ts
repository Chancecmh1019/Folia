import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readExternalWebSourceConfig } from '@/services/onlineMusic/web/externalWebSourceConfig';

it.each(['', '.en', '.ja', '.ko'])('validates the documented web source example (%s)', suffix => {
    const url = new URL(`../../../docs/folium/web-sources${suffix}.md`, import.meta.url);
    const text = readFileSync(url, 'utf8');
    const value = text.match(/^VITE_FOLIA_WEB_SOURCES=(.+)$/m)?.[1];
    expect(value).toBeDefined();
    expect(readExternalWebSourceConfig({
        runtime: undefined,
        build: value,
        baseUrl: 'https://folia.example/',
    })).toEqual([{
        module: 'https://source.example/_folia/web.mjs',
        apiBase: 'https://source.example',
    }]);
});
