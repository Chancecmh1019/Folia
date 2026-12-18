import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/** Compare original catalog leaves, never the results of a fallback-enabled translation lookup. */
function leaves(node, parent = '', result = new Map()) {
    if (node !== null && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
            leaves(value, parent ? parent + '.' + key : key, result);
        }
    } else {
        result.set(parent, node);
    }
    return result;
}

const variables = text => (text.match(/\{\{[^}]+\}\}/g) ?? []).sort().join('\0');

export function compareLocaleCoverage(reference, candidate) {
    const expected = leaves(reference);
    const actual = leaves(candidate);
    const issues = { missing: [], blank: [], placeholders: [], extra: [] };
    const remainingBySection = {};
    for (const [key, source] of expected) {
        const value = actual.get(key);
        let problem;
        if (!actual.has(key)) problem = 'missing';
        else if (typeof value !== 'string' || (String(source).trim() && !value.trim())) problem = 'blank';
        else if (variables(String(source)) !== variables(value)) problem = 'placeholders';
        if (!problem) continue;
        issues[problem].push(key);
        const section = key.split('.')[0];
        remainingBySection[section] = (remainingBySection[section] ?? 0) + 1;
    }
    for (const key of actual.keys()) if (!expected.has(key)) issues.extra.push(key);
    return {
        total: expected.size,
        translated: expected.size - issues.missing.length - issues.blank.length - issues.placeholders.length,
        complete: Object.values(issues).every(keys => keys.length === 0),
        remainingBySection: Object.entries(remainingBySection).sort((a, b) => b[1] - a[1]),
        ...issues,
    };
}

async function main() {
    const base = new URL('../../src/i18n/locales/', import.meta.url);
    const [{ default: en }, { default: ja }, { default: ko }, { default: traditional }] = await Promise.all([
        import(new URL('en.ts', base)), import(new URL('ja.ts', base)), import(new URL('ko.ts', base)),
        import(new URL('zh-TW.ts', base)),
    ]);
    const report = Object.fromEntries(Object.entries({ 'zh-TW': traditional, ja, ko })
        .map(([lang, catalog]) => [lang, compareLocaleCoverage(en, catalog)]));
    if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else for (const [lang, row] of Object.entries(report)) {
        console.log(lang + ': ' + row.translated + '/' + row.total
            + ' keys; missing=' + row.missing.length + ', blank=' + row.blank.length
            + ', interpolation errors=' + row.placeholders.length + ', extra=' + row.extra.length
            + (row.complete ? ' [complete]' : ' [incomplete]'));
    }
    if (!process.argv.includes('--report') && Object.values(report).some(row => !row.complete)) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === pathToFileURL(fileURLToPath(import.meta.url)).href) {
    await main();
}
