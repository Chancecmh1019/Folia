import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
// dev/sources/manifestCheck.mjs
// 儲存庫裡內建音源（sources/<id>/）的清單校驗：簽名檢查（test/unit/mod-system/sampleMods.test.ts）只掃 mods/，
// sources/ 不簽名（方案 §5.2），所以另有這一份。測試在 test/unit/sources/builtinManifests.test.ts，
// 它掃 sources/*/mod.json，並用建置夾具證明每條都會報。
//
// 一個內建音源目錄要滿足：
//   - mod.json 是合法的清單（electron/modSystem/manifest.cjs 的 validateManifest），folium 2，聲明瞭 sources；
//   - 模組 id 在受信表裡（electron/modSystem/builtinSources.cjs），目錄名是那一行的一個短音源 id；那一行不是 retired 或
//     external（這兩種沒有安裝包帶，儲存庫裡不該有它的目錄）；
//   - sources[] 的 id 正是那一行的短 id，一個不多一個不少（內建副本按 id 認領短 id，sourceOwnership.cjs）；
//   - 每個音源的名字（sources[].name）給了四種語言，或者是一個字串；
//   - locales/ 僅支援 en、ja、ko、zh-TW，四份都必須具備；
//   - 沒有 folium.sig.json（內建副本不簽名）。

const requireHere = createRequire(import.meta.url);
const { validateManifest } = requireHere('../../electron/modSystem/manifest.cjs');
const { BUILTIN_SOURCE_TABLE } = requireHere('../../electron/modSystem/builtinSources.cjs');

import { SOURCE_LANGUAGES } from './locales.mjs';

/** 一個內建音源目錄的問題（空的就是沒問題）。`table` 給測試換受信表用。 */
export const checkBuiltinSourceDir = (dir, { table = BUILTIN_SOURCE_TABLE } = {}) => {
    const problems = [];
    const dirName = path.basename(dir);
    const manifestFile = path.join(dir, 'mod.json');
    let raw;
    try {
        raw = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    } catch (error) {
        return [`mod.json 读不出来：${error.message}`];
    }
    const validation = validateManifest(raw);
    if (!validation.ok) problems.push(...validation.errors.map((error) => `mod.json：${error}`));
    if (raw.folium !== 2) problems.push('mod.json：folium 要是 2');
    const declared = Array.isArray(raw.sources) ? raw.sources : [];
    if (declared.length === 0) problems.push('mod.json：sources 要列出这个模组提供的音源');

    const row = typeof raw.id === 'string' && Object.hasOwn(table, raw.id) ? table[raw.id] : null;
    if (!row) {
        problems.push(`模组 id "${raw.id}" 不在受信表里（electron/modSystem/builtinSources.cjs）：内置音源的短 id 只由受信表认领`);
    } else {
        if (row.retired || row.external) problems.push(`受信表里 ${raw.id} 那一行标着 ${row.retired ? 'retired' : 'external'}：没有安装包带它，sources/ 里不该有它的目录`);
        if (!row.sources.includes(dirName)) problems.push(`目录名 "${dirName}" 不是受信表里 ${raw.id} 那一行的短音源 id（${row.sources.join('、')}）`);
        const ids = declared.map((entry) => entry?.id);
        const missing = row.sources.filter((id) => !ids.includes(id));
        const extra = ids.filter((id) => !row.sources.includes(id));
        if (missing.length > 0) problems.push(`sources 少了受信表里的 ${missing.join('、')}`);
        if (extra.length > 0) problems.push(`sources 多了受信表里没有的 ${extra.join('、')}`);
    }
    for (const entry of declared) {
        const name = entry?.name;
        if (typeof name === 'string') continue;
        const lacking = SOURCE_LANGUAGES.filter((language) => typeof name?.[language] !== 'string' || !name[language]);
        if (lacking.length > 0) problems.push(`音源 ${entry?.id} 的名字缺 ${lacking.join('、')}`);
        if (Object.keys(name ?? {}).some(language => !SOURCE_LANGUAGES.includes(language))) problems.push(`音源 ${entry?.id} 的名字含未支援的語言`);
    }

    const locales = path.join(dir, 'locales');
    if (fs.existsSync(locales)) {
        const files = fs.readdirSync(locales);
        const lacking = SOURCE_LANGUAGES.filter((language) => !files.includes(`${language}.json`));
        if (lacking.length > 0) problems.push(`locales/ 缺 ${lacking.map((language) => `${language}.json`).join('、')}`);
        if (files.some(file => file.endsWith('.json') && !SOURCE_LANGUAGES.includes(file.slice(0, -5)))) problems.push('locales/ 含未支援的語言');
    }
    if (fs.existsSync(path.join(dir, 'folium.sig.json'))) problems.push('内置副本不带签名文件（folium.sig.json）');
    return problems;
};

/**
 * `root` 下每個子目錄的問題：目錄名 → 問題。沒有問題的不列。sources/ 下的子目錄都該是音源目錄，沒有 mod.json 的
 * 也報（搬到一半的目錄不會被建置，也不會被測試夾具註冊，悄悄少一家）。
 */
export const checkBuiltinSources = (root, options) => {
    if (!fs.existsSync(root)) return new Map();
    const found = new Map();
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const dir = path.join(root, entry.name);
        if (!fs.existsSync(path.join(dir, 'mod.json'))) {
            found.set(entry.name, ['没有 mod.json']);
            continue;
        }
        const problems = checkBuiltinSourceDir(dir, options);
        if (problems.length > 0) found.set(entry.name, problems);
    }
    return found;
};
