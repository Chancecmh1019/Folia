import path from 'node:path';
import { scanModuleSpecifiers } from '../../mcp/ts-code-map/graph/specifiers.mjs';
import { IMPORT_PINS } from '../importPins.mjs';
import { readText } from './sourceText.mjs';
// dev/dedicatus/checks/importPins.mjs
// 點名檔案的 import 規矩（D201 的包、D208–D211）：登記表在 dev/dedicatus/importPins.mjs。按檔案裡寫的說明符查，
// 所以看得見模組圖裡沒有的目標（npm 包、src/assets 下不是程式碼的檔案）。

/** 說明符解析成儲存庫內路徑（不帶 .ts / .tsx，不管檔案在不在）；裸包名原樣。 */
export const specifierTarget = (file, specifier) => {
    if (specifier.startsWith('@/')) return `src/${specifier.slice(2)}`;
    if (!specifier.startsWith('.')) return specifier;
    return path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)).replace(/\.tsx?$/, '');
};

/** 一個檔案的全部說明符，帶解析出的目標；讀不到檔案是 null。read 是讀文本的函式（儲存庫相對路徑 → 文本或 null）。 */
export function readSpecifiers(read, file) {
    const text = read(file);
    if (text === null) return null;
    return scanModuleSpecifiers(text, file).map(entry => ({ ...entry, target: specifierTarget(file, entry.specifier) }));
}

/**
 * @param {string} root 程式碼目錄
 * @param {{ files: string[] }} graph 只用它的檔案清單
 * @param {{ pins?: typeof IMPORT_PINS, read?: (file: string) => string | null }} [options]
 */
export function checkImportPins(root, graph, { pins = IMPORT_PINS, read = file => readText(root, file) } = {}) {
    const findings = [];
    const known = new Set(graph.files);
    const scanned = new Map();
    const specifiersOf = (file) => {
        if (!scanned.has(file)) scanned.set(file, readSpecifiers(read, file));
        return scanned.get(file);
    };
    const missing = (code, file) => findings.push({
        code,
        file: 'dev/dedicatus/importPins.mjs',
        message: `登记的 ${file} 不在了（或者不再被这条规则选中）：文件挪了就改登记，否则这条规则不管事`,
        key: `${code}:${file}:missing`,
    });

    for (const pin of pins) {
        const files = Array.isArray(pin.files) ? pin.files : graph.files.filter(pin.files);
        for (const file of Array.isArray(pin.files) ? pin.files : pin.present ?? []) {
            if (!known.has(file) || !files.includes(file)) missing(pin.code, file);
        }
        for (const file of files) {
            const specifiers = specifiersOf(file);
            if (!specifiers) continue;
            const counted = specifiers.filter(entry => pin.scope === 'all' || !entry.typeOnly);
            for (const target of new Set(counted.map(entry => entry.target))) {
                if (!pin.forbidden(target, file)) continue;
                findings.push({ code: pin.code, file, to: target, message: pin.why, key: `${pin.code}:${file}->${target}` });
            }
            for (const required of pin.requires ?? []) {
                if (counted.some(entry => entry.target === required)) continue;
                findings.push({ code: pin.code, file, message: `${pin.why}（应当 import ${required}）`, key: `${pin.code}:${file}:requires:${required}` });
            }
        }
    }
    return findings;
}
