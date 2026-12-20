import fs from 'node:fs';
import path from 'node:path';
// dev/dedicatus/appearanceCodecKeys.mjs
// 從 src/utils/appearanceCodec.ts 讀出外觀配置碼的“欄位 → 短鍵”對照（D512），和 visualConfigTransfer 匯入時認的欄位（D511）。
// 按文本讀：`minified.vm = config.visualizerMode`、`n: t.name`（compressX 函數里）、`lightIntensity: 'li'`（*_SHORT_KEYS 表）。

const CODEC = 'src/utils/appearanceCodec.ts';
const TRANSFER = 'src/components/modal/settings/pages/storage/visualConfigTransfer.ts';

/**
 * 每一對寫成 `<作用域>.<欄位>=<短鍵>`：作用域是 config（頂層）、compress 函式名，或 *_SHORT_KEYS 表名。
 * @returns {string[]} 排好序
 */
export function readCodecShortKeys(root) {
    const lines = fs.readFileSync(path.join(root, CODEC), 'utf8').split('\n');
    const pairs = new Set();
    let scope = null;
    for (const line of lines) {
        const opens = /^(?:export )?const (compress\w+|\w+_SHORT_KEYS) = /.exec(line);
        if (opens) scope = opens[1];
        else if (/^(?:export )?(?:const|function) /.test(line)) scope = null;
        // 新欄位按型別寫成 `(minified as ConfigFields).x = (config as ConfigFields).y`，一樣認
        const top = /\bminified(?: as \w+\))?\.(\w+) = .*?\bconfig(?: as \w+\))?\.(\w+)/.exec(line);
        if (top) {
            pairs.add(`config.${top[2]}=${top[1]}`);
            continue;
        }
        if (!scope) continue;
        const field = scope.endsWith('_SHORT_KEYS')
            ? /^\s+(\w+): '(\w+)',?$/.exec(line)
            : /^\s+(\w+): \w+\??\.(\w+)\b/.exec(line);
        if (!field) continue;
        // *_SHORT_KEYS 是“欄位: 短鍵”，compress 函數里是“短鍵: 來源.欄位”
        pairs.add(scope.endsWith('_SHORT_KEYS') ? `${scope}.${field[1]}=${field[2]}` : `${scope}.${field[2]}=${field[1]}`);
    }
    return [...pairs].sort();
}

/** compressConfig 頂層編碼的欄位。 */
export const readEncodedConfigFields = root => new Set(readCodecShortKeys(root)
    .filter(pair => pair.startsWith('config.'))
    .map(pair => pair.slice('config.'.length, pair.indexOf('='))));

/** applyImportedConfig 認的欄位（`has('欄位')`）。 */
export const readImportedConfigFields = root => new Set([...fs.readFileSync(path.join(root, TRANSFER), 'utf8').matchAll(/\bhas\('(\w+)'\)/g)].map(match => match[1]));
