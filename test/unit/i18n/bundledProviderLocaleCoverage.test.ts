import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FoliumCommandDef } from '@folia/folium';
import { createLxCommands } from '../../../sources/lxmusic/client/lxCommands';
import { resolveFoliumLabel } from '../../../src/mods/params/params';
import { toTraditionalLocale } from '../../../dev/sources/locales.mjs';

function read(source: string, locale: string): unknown {
    return JSON.parse(readFileSync(new URL(`../../../sources/${source}/locales/${locale}.json`, import.meta.url), 'utf8'));
}
function entries(value: unknown, keys: string[] = []): [string, string][] {
    if (typeof value === 'string') return [[keys.join('.'), value]];
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Expected a localized string or namespace at ${keys.join('.')}`);
    }
    return Object.entries(value).flatMap(([key, child]) => entries(child, [...keys, key]));
}
const placeholders = (value: string) => (value.match(/\{\{[^}]+\}\}/gu) ?? []).sort();

describe.each(['appleMusic', 'bodian', 'fnmusic', 'kugou', 'lxmusic', 'qq', 'spotify', 'ytm'])('bundled source %s', source => {
    it('keeps identical nested keys and substitutions in all four UI languages', () => {
        const en = new Map(entries(read(source, 'en')));
        const dictionaries = {
            'zh-TW': toTraditionalLocale(read(source, 'zh-CN')),
            ja: read(source, 'ja'),
            ko: read(source, 'ko'),
        };
        for (const [locale, catalog] of Object.entries(dictionaries)) {
            const localized = new Map(entries(catalog));
            expect([...localized.keys()].sort(), locale).toEqual([...en.keys()].sort());
            for (const [key, str] of localized) {
                expect(str.trim(), `${locale}:${key}`).not.toBe('');
                expect(placeholders(str), `${locale}:${key}`).toEqual(placeholders(en.get(key)!));
            }
        }
    });
});


it.each(['zh-TW', 'en', 'ja', 'ko'])('the LX command palette and guidance agree in %s', locale => {
    const registered: FoliumCommandDef[] = [];
    const update = createLxCommands({
        transport: { async request() { throw new Error('Unexpected provider request'); } },
        register(definition) {
            registered.push(definition);
            return { id: `lxmusic:${definition.id}`, unregister() {} };
        },
        translate: key => key,
        onState: () => {},
    });
    const scripts = ['a', 'b'].map(id => ({
        id, name: id, version: '1.0', author: 'fixture', fileName: `${id}.js`, platforms: ['tx', 'kg'],
    }));
    update({ scripts, activeId: 'a', platform: 'tx', platforms: ['tx', 'kg'] });
    expect(registered.map(definition => definition.id)).toEqual(['import-script', 'select-script', 'remove-script', 'search-platform']);
    for (const definition of registered) {
        expect(Object.keys(definition.label ?? {}).sort()).toEqual(['en', 'ja', 'ko', 'zh-TW']);
        expect(resolveFoliumLabel(definition.label, locale, '')).not.toBe('');
    }
    if (locale === 'ja' || locale === 'ko') {
        const translations = new Map(entries(read('lxmusic', locale)));
        expect(translations.get('availability.noScript')).toContain(resolveFoliumLabel(registered[0].label, locale, ''));
    }
});
