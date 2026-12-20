import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { SOURCE_LANGUAGES } from './locales.mjs';
import { listSourceIds, selectSourceIds } from './selection.mjs';

// dev/sources/webSourcePlugin.mjs
// 網頁版用的音源模組「包」（Folium 2.0 方案 §8）：網頁建置不載入模組，src/services/onlineMusic/web/<id>.ts 拿 sources/<id>/core
// 的 createSource 自己註冊（web/foliumWebSource.ts），它還要那個模組的清單和語言表。這個外掛以 Vite 虛擬模組
// `virtual:folia-source/<id>` 提供它們：`{ manifest, locales }`，manifest 是 sources/<id>/mod.json，locales 是 locales/ 下的每份
// 不簽入生成的檔案，改了 mod.json 或語言表不用再跑指令碼。vite.config.ts、vitest.config.ts、dev/perf/vite.config.ts 各掛一次。
//
// 另一個虛擬模組 `virtual:folia-web-sources` 是網頁版這次帶的平臺（src/services/onlineMusic/web/index.ts 的 WEB_SOURCES）：
// 有網頁版檔案（web/<id>.ts）的音源裡，建置引數 FOLIA_BUNDLED_SOURCES 選中的那些（selection.mjs；沒設是全部）。只 import
// 選中的 web/<id>.ts，沒選的那一家連同它的 sources/<id>/core 都不進網頁建置（方案 §8 的合規預案）。

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCES_DIR = path.resolve(HERE, '../../sources');
const WEB_DIR = path.resolve(HERE, '../../src/services/onlineMusic/web');
const { BUILTIN_SOURCE_IDS } = createRequire(import.meta.url)('../../electron/modSystem/builtinSources.cjs');

export const WEB_SOURCES_MODULE = 'virtual:folia-web-sources';
const RESOLVED_WEB_SOURCES = `\0${WEB_SOURCES_MODULE}`;

export const WEB_SOURCE_MODULE_PREFIX = 'virtual:folia-source/';
const RESOLVED_PREFIX = `\0${WEB_SOURCE_MODULE_PREFIX}`;

// 目錄名就是受信表裡的短 id：只認字母數字（不讓 `../` 之類走出 sources/）。
const SOURCE_ID = /^[a-zA-Z][a-zA-Z0-9]*$/;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** 一個音源目錄的 `{ manifest, locales }`；目錄或 mod.json 不在時報錯（寫錯了 id 是建置錯誤）。 */
export const readWebSourcePackage = (id, root = SOURCES_DIR) => {
    if (!SOURCE_ID.test(id)) throw new Error(`[folia-source] ${id} 不是音源目录名`);
    const dir = path.join(root, id);
    const manifestFile = path.join(dir, 'mod.json');
    if (!fs.existsSync(manifestFile)) throw new Error(`[folia-source] sources/${id}/mod.json 不存在`);
    const manifest = readJson(manifestFile);
    const localeDir = path.join(dir, typeof manifest.locales === 'string' ? manifest.locales : 'locales');
    const locales = {};
    if (fs.existsSync(localeDir)) {
        for (const file of fs.readdirSync(localeDir).filter((name) => name.endsWith('.json')).sort()) {
            const language = file.slice(0, -'.json'.length);
            if (SOURCE_LANGUAGES.includes(language)) locales[language] = readJson(path.join(localeDir, file));
        }
    }
    return { manifest, locales };
};

/**
 * 網頁版帶的平臺：有 core 和網頁版檔案（`webDir`/<id>.ts）的音源目錄裡 `bundled`（預設讀 FOLIA_BUNDLED_SOURCES）選中的，
 * 按受信表的順序（列表本來就按登入檔排，這裡只為結果穩定）。
 */
export const webSourceIds = ({ root = SOURCES_DIR, webDir = WEB_DIR, bundled = process.env.FOLIA_BUNDLED_SOURCES } = {}) => {
    // Chosen among every source (a desktop-only one is a valid choice), then those of them the web build has.
    const chosen = selectSourceIds(listSourceIds(root), bundled);
    const withWeb = chosen.filter((id) => fs.existsSync(path.join(root, id, 'core')) && fs.existsSync(path.join(webDir, `${id}.ts`)));
    const rank = (id) => (BUILTIN_SOURCE_IDS.includes(id) ? BUILTIN_SOURCE_IDS.indexOf(id) : BUILTIN_SOURCE_IDS.length);
    return withWeb.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};

/** `virtual:folia-web-sources` 的程式碼：每個 id 一行，import 它的 web/<id>.ts 的 registerWebSource。 */
export const webSourcesModuleCode = (ids, webDir = WEB_DIR) => {
    const imports = ids.map((id, index) => (
        `import { registerWebSource as register${index} } from ${JSON.stringify(path.join(webDir, `${id}.ts`).replace(/\\/g, '/'))};`
    ));
    const entries = ids.map((id, index) => `    { id: ${JSON.stringify(id)}, register: () => { register${index}(); } },`);
    return [...imports, 'export default [', ...entries, '];', ''].join('\n');
};

export const webSourcePlugin = ({ root = SOURCES_DIR, bundled = process.env.FOLIA_BUNDLED_SOURCES } = {}) => ({
    name: 'folia-web-source',
    enforce: 'pre',
    resolveId(id) {
        if (id === WEB_SOURCES_MODULE) return RESOLVED_WEB_SOURCES;
        return id.startsWith(WEB_SOURCE_MODULE_PREFIX) ? `\0${id}` : null;
    },
    load(id) {
        if (id === RESOLVED_WEB_SOURCES) return webSourcesModuleCode(webSourceIds({ root, bundled }));
        if (!id.startsWith(RESOLVED_PREFIX)) return null;
        const source = readWebSourcePackage(id.slice(RESOLVED_PREFIX.length), root);
        return `export default ${JSON.stringify(source)};\n`;
    },
    // 開發版裡改了某個音源的 mod.json 或語言表：它的虛擬模組失效，頁面整頁過載（sources/ 在專案根下，Vite 本來就盯著）。
    configureServer(server) {
        server.watcher.on('change', (changed) => {
            const relative = path.relative(root, changed).split(path.sep);
            if (relative.length < 2 || relative[0].startsWith('..')) return;
            if (relative[1] !== 'mod.json' && !(relative.length === 3 && relative[2].endsWith('.json'))) return;
            const module = server.moduleGraph.getModuleById(`${RESOLVED_PREFIX}${relative[0]}`);
            if (!module) return;
            server.moduleGraph.invalidateModule(module);
            server.ws.send({ type: 'full-reload' });
        });
    },
});

export default webSourcePlugin;
