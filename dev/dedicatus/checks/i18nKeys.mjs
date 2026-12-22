import vm from 'node:vm';
import { listFiles } from '../../mcp/ts-code-map/files.mjs';
import { readText } from './sourceText.mjs';
// dev/dedicatus/checks/i18nKeys.mjs
// D448：src/ 裡交給 t() 的每個字面量鍵，在 zh-CN（打進包裡的兜底語言）裡都有文案。沒有的鍵會原樣出現在介面、
// 系統媒體面板或提示裡（"ui.unknownArtist"）。執行時拼出來的鍵（拼接、模板串）和自己給了 defaultValue 的呼叫不查。

export const LOCALE_FILE = 'src/i18n/locales/zh-TW.ts';
const LOCALES_DIR = 'src/i18n/locales/';
const SOURCE = /^src\/.*\.tsx?$/;
// t('a.b') 或 t('a.b', …)：第一個引數整個是一個字面量，至少帶一個點。
const LITERAL_CALL = /\bt\(\s*'([a-zA-Z][\w-]*(?:\.[\w-]+)+)'\s*([,)])/g;

/**
 * 語言檔案是 `export default { … } as const;`，裡面是一個只有字串的物件字面量：取出那個物件。讀不出來返回 null。
 * 先按 JSON 讀（去掉行尾多出來的逗號；字串裡不會有換行，所以“逗號、換行、收尾括號”只會是多餘的逗號）；
 * 寫法不是 JSON（單引號、不帶引號的鍵、註釋）時放進空的沙箱裡當表示式求值。
 */
export function parseLocale(text) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) return null;
    const body = text.slice(start, end + 1);
    try {
        return JSON.parse(body.replace(/,(\s*\n\s*[}\]])/g, '$1'));
    } catch {
        try {
            const value = vm.runInNewContext(`(${body})`, Object.create(null), { timeout: 2000 });
            return value !== null && typeof value === 'object' ? value : null;
        } catch {
            return null;
        }
    }
}

const lookup = (locale, key) => key.split('.').reduce(
    (node, part) => (node !== null && typeof node === 'object' ? node[part] : undefined),
    locale,
);
// 複數的鍵存成 key_one / key_other。
const hasText = (locale, key) => lookup(locale, key) !== undefined || lookup(locale, `${key}_other`) !== undefined;

/** 一個檔案里語言表沒有的字面量鍵，帶行號。 */
export function missingKeysIn(text, locale) {
    if (!text.includes('t(')) return [];
    const missing = [];
    for (const match of text.matchAll(LITERAL_CALL)) {
        const key = match[1];
        if (match[2] === ',' && /^[^)]*defaultValue/.test(text.slice(match.index + match[0].length))) continue;
        if (!hasText(locale, key)) missing.push({ key, line: text.slice(0, match.index).split('\n').length });
    }
    return missing;
}

/** @param {{ files?: string[], read?: (file: string) => string | null }} [options] */
export function checkI18nKeys(root, { files = listFiles(root), read = file => readText(root, file) } = {}) {
    const localeText = read(LOCALE_FILE);
    if (localeText === null) return [];
    const locale = parseLocale(localeText);
    if (!locale) {
        return [{ code: 'D448', file: LOCALE_FILE, message: '讀不出這份語言表（要是 `export default { … }`，裡面一個物件字面量）：t() 的鍵這次沒法核對', key: 'D448:locale-unreadable' }];
    }
    /** @type {{ code: string, file: string, line?: number, message: string, key: string }[]} */
    const findings = [];
    for (const file of files) {
        if (!SOURCE.test(file) || file.startsWith(LOCALES_DIR)) continue;
        const text = read(file);
        if (text === null) continue;
        for (const { key, line } of missingKeysIn(text, locale)) {
            findings.push({ code: 'D448', file, line, message: `t('${key}') 的鍵不在 zh-CN 里：每個語言檔案一起加上，或者改成已有的鍵`, key: `D448:${file}:${key}` });
        }
    }
    return findings;
}
