import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// dev/dedicatus/eslint/sourcePlatforms.mjs
// 內建平臺的 id 和名字，在讀 lint 配置時從 sources/*/mod.json 取（D124 用）：加一家平臺不用改任何名單。
// id 是模組 id 和它宣告的音源 id；名字是 mod.json 裡各語言的名字，去掉末尾的通稱（“音樂”“Music”……），
// 這樣“網易雲音樂”也攔得住“網易雲”。去掉以後太短（拉丁字母不到 3 個、漢字不到 2 個）的用全名，免得攔住普通的詞。
// 受信表（electron/modSystem/builtinSources.cjs）裡不隨包的行（retired、external）沒有目錄，只有它們的音源 id 算進來：
// 接管它們的模組仍用這個 id，宿主照樣不該點名。

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** 名字末尾的通稱：不是哪一家平臺自己的詞。 */
const GENERIC_TAIL = /\s*(?:音樂|音乐|音源|Music Source|Music|Source)$/i;

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 不帶 i 標誌的“不分大小寫”：後面那個“不跟小寫字母”的判斷要分大小寫。 */
const anyCase = text => [...text].map(char => (/[a-z]/i.test(char) ? `[${char.toLowerCase()}${char.toUpperCase()}]` : escapeRegExp(char))).join('');

const distinctivePart = name => {
    const short = name.replace(GENERIC_TAIL, '').trim();
    const longEnough = /^[\x20-\x7e]*$/.test(short) ? short.replace(/[^A-Za-z]/g, '').length >= 3 : short.length >= 2;
    return longEnough ? short : name.trim();
};

/**
 * sources/ 下每個模組的 id、音源 id 和名字。
 * @returns {{ ids: string[], names: string[] }}
 */
export function readSourcePlatforms(root = REPO) {
    const dir = path.join(root, 'sources');
    const ids = new Set();
    const names = new Set();
    for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
        const file = path.join(dir, entry.name, 'mod.json');
        if (!entry.isDirectory() || !fs.existsSync(file)) continue;
        const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
        const namesOf = value => (typeof value === 'string' ? [value] : Object.values(value ?? {}).filter(item => typeof item === 'string'));
        if (typeof manifest.id === 'string') ids.add(manifest.id);
        for (const name of namesOf(manifest.name)) names.add(distinctivePart(name));
        for (const source of Array.isArray(manifest.sources) ? manifest.sources : []) {
            if (typeof source.id === 'string') ids.add(source.id);
            for (const name of namesOf(source.name)) names.add(distinctivePart(name));
        }
    }
    const table = path.join(root, 'electron/modSystem/builtinSources.cjs');
    if (fs.existsSync(table)) {
        const { BUILTIN_SOURCE_TABLE } = createRequire(import.meta.url)(table);
        for (const row of Object.values(BUILTIN_SOURCE_TABLE)) for (const id of row.sources) ids.add(id);
    }
    return { ids: [...ids].sort(), names: [...names].sort() };
}

/**
 * 認出平臺 id 或名字的正則原始碼（給 esquery 的 `/…/` 用，裡面不能有 `/`）。id 和名字都不分大小寫、前面不挨著字母；
 * 後面不跟小寫字母（`netease`、`NETEASE_X`、`neteaseLogin` 都算，`spotifyish` 不算）。漢字的名字出現就算。
 */
export function platformWordPattern({ ids, names }) {
    const latin = [...new Set([...ids, ...names.filter(name => /^[\x20-\x7e]+$/.test(name))].map(word => word.toLowerCase()))]
        .sort((a, b) => b.length - a.length);
    const other = names.filter(name => !/^[\x20-\x7e]+$/.test(name)).sort((a, b) => b.length - a.length);
    const parts = [];
    if (latin.length > 0) parts.push(`(?<![A-Za-z])(?:${latin.map(word => anyCase(word).replace(/ /g, '\\s+')).join('|')})(?![a-z])`);
    if (other.length > 0) parts.push(other.map(word => escapeRegExp(word).replace(/ /g, '\\s*')).join('|'));
    return parts.join('|');
}
