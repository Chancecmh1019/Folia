import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
// dev/sources/selection.mjs
// 這次帶哪些內建音源（Folium 2.0 方案 §6.2 的 FOLIA_BUNDLED_SOURCES）：建置（build.mjs）、electron-builder 的上層配置
// （build/bundledSources.mjs、packaging.mjs）和網頁建置（webSourcePlugin.mjs）都從這裡取，選法只有一份。不 import 打包器，
// electron-builder 讀配置時也能載入它。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const requireHere = createRequire(import.meta.url);
const { BUILTIN_SOURCE_TABLE } = requireHere('../../electron/modSystem/builtinSources.cjs');

export const SOURCES_ROOT = path.join(ROOT, 'sources');

/** 一個目錄是不是音源目錄：有 mod.json。 */
export const isSourceDir = (dir) => fs.existsSync(path.join(dir, 'mod.json'));

/** `root` 下的音源目錄名（排好序）；目錄不存在時是空的。 */
export const listSourceIds = (root = SOURCES_ROOT) => {
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && isSourceDir(path.join(root, entry.name)))
        .map((entry) => entry.name)
        .sort();
};

/*
 * 這次帶哪些：FOLIA_BUNDLED_SOURCES 沒設是全部；設成空是一個都不帶；否則是逗號隔開的目錄名（就是音源的短 id），
 * 不在 sources/ 裡的報錯（拼錯了不能悄悄少帶一個）。
 */
export const selectSourceIds = (available, bundled = process.env.FOLIA_BUNDLED_SOURCES) => {
    if (bundled === undefined) return [...available];
    const wanted = bundled.split(',').map((id) => id.trim()).filter(Boolean);
    const unknown = wanted.filter((id) => !available.includes(id));
    if (unknown.length > 0) {
        throw new Error(`FOLIA_BUNDLED_SOURCES 里的 ${unknown.join('、')} 不在 sources/ 里（有的是：${available.join('、') || '无'}）`);
    }
    return available.filter((id) => wanted.includes(id));
};

/**
 * 安裝包的 `foliaBundledSources`：建置了的那些模組在受信表（electron/modSystem/builtinSources.cjs）裡那一行的短音源 id。
 * 不在受信表裡的模組不算內建音源（它的音源是 folium.<模組 id>.<名字>）。
 */
export const bundledSourceIds = (modIds) => [...new Set(modIds.flatMap((modId) => (
    Object.hasOwn(BUILTIN_SOURCE_TABLE, modId) ? BUILTIN_SOURCE_TABLE[modId].sources : []
)))];

/** 音源目錄 `dir` 的模組 id（mod.json 的 id）。 */
export const sourceModId = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'mod.json'), 'utf8')).id;
