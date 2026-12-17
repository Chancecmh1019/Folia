import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAst } from 'vite';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const MAIN_TABLES = [
    ['electron/main.cjs', 'mainLocale'],
    ['electron/modSystem/approval.cjs', 'TRUST_DIALOG_LOCALE'],
    ['electron/modSystem/safeStart.cjs', 'SAFE_START_LOCALE'],
    ['sources/spotify/main/signIn.cjs', 'PAGE_TEXT'],
] as const;

type Entry = string | ((...args: string[]) => string);
type LocaleTable = Record<string, Record<string, Entry>>;
type AstNode = { type: string; start: number; end: number; [key: string]: unknown };

const findInit = (node: unknown, name: string): AstNode | null => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
        for (const child of node) {
            const found = findInit(child, name);
            if (found) return found;
        }
        return null;
    }
    const current = node as AstNode;
    if (current.type === 'VariableDeclarator' && (current.id as { name?: string })?.name === name) {
        return current.init as AstNode;
    }
    for (const [key, child] of Object.entries(current)) {
        if (key === 'type' || key === 'loc' || key === 'range' || key === 'parent') continue;
        const found = findInit(child, name);
        if (found) return found;
    }
    return null;
};

const readTable = (file: string, name: string): LocaleTable => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const init = findInit(parseAst(source, { lang: 'js' }), name);
    if (!init) throw new Error(`${file} missing ${name}`);
    return new Function(`return (${source.slice(init.start, init.end)});`)() as LocaleTable;
};

describe.each(MAIN_TABLES)('main process table %s %s', (file, name) => {
    const table = readTable(file, name);

    it('maintains English and Traditional Chinese parity in native copy', () => {
        expect(Object.keys(table['zh-TW']).sort()).toEqual(Object.keys(table.en).sort());
        if (name === 'mainLocale') {
            expect(Object.keys(table).sort()).toEqual(['en', 'ja', 'ko', 'zh-TW']);
        }
    });
});
