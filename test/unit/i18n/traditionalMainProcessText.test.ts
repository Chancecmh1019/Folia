import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAst } from 'vite';
import { toTaiwanTraditional } from '../../../dev/i18n/localeTextRewrite.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

type Entry = string | ((...args: string[]) => string);
type LocaleTable = Record<string, Record<string, Entry>>;

type AstNode = { type: string; start: number; end: number; [key: string]: unknown };

/** 在一个文件里找 `const <name> = ...` 的初始值节点。 */
const findInit = (node: unknown, name: string): AstNode | null => {
    if (!node || typeof node !== 'object') {
        return null;
    }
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
    const init = findInit(parseAst(source, { lang: /\.tsx?$/.test(file) ? 'ts' : 'js' }), name);
    if (!init) {
        throw new Error(`${file} 里找不到 ${name}`);
    }
    // 只含字面量和只用参数的箭头函数（signIn.cjs 外面包了一层 Object.freeze），求值不会碰到别的绑定。
    return new Function(`return (${source.slice(init.start, init.end)});`)() as LocaleTable;
};

/** 函数条目用纯 ASCII 的实参调用再比，实参不会被转换，比出来的只是文案本身。 */
const render = (entry: Entry): string => (
    typeof entry === 'function' ? entry(...Array.from({ length: entry.length }, (_, index) => `arg${index}`)) : entry
);

describe('Folia Traditional Chinese module trust copy', () => {
    const table = readTable('electron/modSystem/approval.cjs', 'TRUST_DIALOG_LOCALE');

    it('is authored in Traditional Chinese without an active Simplified template', () => {
        expect(table).not.toHaveProperty('zh-CN');
        const text = Object.values(table['zh-TW']).map(render).join('\n');
        const convert = toTaiwanTraditional(text);
        expect(text).not.toMatch(/[你启权档网设读写发签审没数馈]/u);
        expect(convert).toContain('完整權限');
        expect(text).toContain('您信任');
    });
});

describe('Folia native application locale coverage', () => {
    const table = readTable('electron/main.cjs', 'mainLocale');
    const placeholders = (value: string) => (value.match(/\{[^}]+\}/g) ?? []).sort();
    it('ships only the four intended native UI catalogs', () => {
        expect(Object.keys(table).sort()).toEqual(['en', 'ja', 'ko', 'zh-TW']);
    });
    it.each(['zh-TW', 'ja', 'ko'])('provides each English menu/dialog key and interpolates it in %s', lang => {
        expect(Object.keys(table[lang]).sort()).toEqual(Object.keys(table.en).sort());
        for (const [key, value] of Object.entries(table.en)) {
            expect(render(table[lang][key]).trim(), key).not.toBe('');
            expect(placeholders(render(table[lang][key])), key).toEqual(placeholders(render(value)));
        }
    });
});
