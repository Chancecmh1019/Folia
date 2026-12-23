import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';
import { locatePackage, packageEntry, packageNameOf } from './dependencies.mjs';
// dev/sources/bundle.mjs
// 一個音源模組的入口用 rolldown 打成一個檔案：client 打成 ESM 的 client.mjs，main 與 worker 打成 CommonJS 的
// index.cjs、<name>.cjs，ESM-only 的依賴另打成 vendor.<指紋>.mjs。依賴按 package.json 宣告的做法處理（dependencies.mjs），
// 由這裡的外掛在解析每個 import 時執行：沒宣告的包、宿主自己注入的庫、Node 內建模組進 client、electron，都是建置錯誤。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const KIT_ENTRY = path.join(ROOT, 'packages/folium-source-kit/src/index.ts');
const KIT_DIR = path.dirname(KIT_ENTRY);
/** 宿主的程式碼：音源模組不能 import 它們（和 Dedicatus D130 同一張表）。 */
const HOST_DIRS = [path.join(ROOT, 'src'), path.join(ROOT, 'electron'), path.join(ROOT, 'shared')];

/** 宿主給 client 注入的庫：模組的 bundle 裡不能再帶一份（方案 §12 第 7 條），用 folium 交給它的。 */
const HOST_PROVIDED = new Set(['react', 'react-dom', 'i18next', 'react-i18next', 'zustand']);
const NODE_BUILTINS = new Set(builtinModules);
const isNodeBuiltin = (specifier) => specifier.startsWith('node:') || NODE_BUILTINS.has(specifier) || NODE_BUILTINS.has(specifier.split('/')[0]);

const ASAR_PREFIX = '\0folia-asar:';
const VENDOR_PREFIX = '\0folia-vendor:';
const MISSING_PREFIX = '\0folia-missing:';
/*
 * main 與 worker 的 `@folia/source-deps`：一個綁在本模組 deps 歸檔上的 require（`depsRequire`）。上游要按路徑動手腳時用它：
 * `depsRequire.resolve('<包>/<檔案>')` 拿到歸檔裡那個檔案的路徑，再按路徑換 `require.cache` 的項、掛替身，或者按需
 * `depsRequire('<包>/<檔案>')`。字面寫的 import 只拿得到包匯出的東西，拿不到它在歸檔裡的路徑。
 */
export const SOURCE_DEPS = '@folia/source-deps';
const SOURCE_DEPS_ID = '\0folia-source-deps';
/*
 * main 與 worker 裡 vendor 檔案的佔位名：vendor 檔案在它們之後才打，打完按內容指紋起名（vendor.<指紋>.mjs），
 * build.mjs 再把佔位換成真名。檔名帶指紋，因為 require(esm) 載入的模組記在 Node 的 ESM 快取裡，清 require.cache
 * 清不掉，原地覆蓋的 vendor 檔案過載後仍是舊的（和 deps 歸檔名帶指紋同一個道理）。
 */
export const VENDOR_PLACEHOLDER = './__folia_vendor_file__.mjs';
/** vendor 檔案裡一個說明符的匯出名：十六進位制編碼，確定、是合法的識別符號。 */
export const vendorKey = (specifier) => `v_${Buffer.from(specifier, 'utf8').toString('hex')}`;

const isInside = (file, dir) => {
    const relative = path.relative(dir, file);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
};

/** The package.json of the package `file` is in (the nearest one above it that names a package), or null. */
const ownPackageOf = (file) => {
    for (let dir = path.dirname(file); dir !== path.dirname(dir); dir = path.dirname(dir)) {
        const manifest = path.join(dir, 'package.json');
        if (!fs.existsSync(manifest)) continue;
        try {
            const json = JSON.parse(fs.readFileSync(manifest, 'utf8'));
            if (typeof json?.name === 'string') return json;
        } catch {
            return null;
        }
    }
    return null;
};

/*
 * 打進 bundle 的包自己可選的依賴（peerDependenciesMeta 裡 optional、或 optionalDependencies 裡的），音源沒宣告、或沒裝時：ws 的
 * bufferutil、utf-8-validate 就是這樣，它在 try 裡 require，找不到就用自己的 JS 實現。原樣留一個裸 require 的話，
 * 開發版往上找得到儲存庫根的 node_modules、安裝包裡找不到，兩處行為不同；這裡換成一個一 require 就拋
 * MODULE_NOT_FOUND 的模組，兩處都走包自己“沒裝”的那條路。
 */
const isOptionalOf = (importer, name) => {
    const own = importer && !importer.startsWith('\0') ? ownPackageOf(importer) : null;
    return Boolean(own && (own.peerDependenciesMeta?.[name]?.optional === true || Object.hasOwn(own.optionalDependencies ?? {}, name)));
};

/**
 * 依賴規則的外掛。
 * kind：'client' | 'main'（main 與 worker 一樣）。
 * context：{ sourceDir, specs, modes, asarName（main 用到 asar 依賴時有）, vendorSpecifiers（收集 vendor 依賴的說明符）}
 */
const dependencyPolicy = (kind, context) => {
    const { sourceDir, specs, modes, vendorSpecifiers } = context;
    const fail = (message) => { throw new Error(message); };
    return {
        name: 'folia-source-dependencies',
        async resolveId(specifier, importer) {
            if (specifier.startsWith('\0')) return null;
            if (importer?.startsWith(VENDOR_PREFIX) && specifier === VENDOR_PLACEHOLDER) return { id: VENDOR_PLACEHOLDER, external: true };
            if (importer?.startsWith(ASAR_PREFIX) || importer?.startsWith(VENDOR_PREFIX)) return { id: specifier, external: true };
            /*
             * 不管是誰 import 的都不行的：electron、client 裡的 Node 內建模組和宿主注入的庫。打進 bundle 的依賴自己
             * import 它們也一樣（審查：只看音源自己的 import 時，一個依賴 react 的 UI 庫會把第二份 React 打進
             * client.mjs，一個 require('electron') 的包會把 npm 的 electron 樁打進 index.cjs）。
             */
            const bare = !specifier.startsWith('.') && !path.isAbsolute(specifier);
            if (bare && (specifier === 'electron' || specifier.startsWith('electron/'))) {
                fail(`Source modules must not import electron directly. Use the host api.* in main (${importer})`);
            }
            if (bare && kind === 'client' && isNodeBuiltin(specifier)) {
                fail(`The client runs in a browser without Node built-in ${specifier} (${importer})`);
            }
            if (bare && kind === 'client' && HOST_PROVIDED.has(packageNameOf(specifier))) {
                fail(`${packageNameOf(specifier)} is injected by the host. Use the client API instead of bundling a second copy (${importer})`);
            }
            // 依賴自己的其餘 import：它的事（打進 bundle 的包照 Node 的規矩找它的依賴）。宿主的檔案在 load 裡擋。
            const fromSource = !importer || isInside(importer, sourceDir) || isInside(importer, KIT_DIR);
            if (!fromSource) {
                if (bare && isNodeBuiltin(specifier)) return { id: specifier, external: true };
                if (bare && kind !== 'client' && isOptionalOf(importer, packageNameOf(specifier))) {
                    // 音源沒在 dependencies 裡宣告的可選依賴一律當沒裝（審查）：裝沒裝要看這臺機器上別的包帶沒帶進來，
                    // 產物不能跟著變，也不能悄悄打進一個沒釘版本、可能是原生的包。聲明瞭的照常找。
                    if (!specs.has(packageNameOf(specifier))) return `${MISSING_PREFIX}${specifier}`;
                    const resolved = await this.resolve(specifier, importer, { skipSelf: true });
                    return resolved && !resolved.external ? resolved : `${MISSING_PREFIX}${specifier}`;
                }
                return null;
            }
            if (specifier.startsWith('.') || path.isAbsolute(specifier)) {
                // 相對路徑也不能走出去拿宿主的程式碼（方案 §6.1；Dedicatus 的邊界規則在儲存庫裡另查一遍）。
                const resolved = await this.resolve(specifier, importer, { skipSelf: true });
                const file = resolved?.id;
                if (file && HOST_DIRS.some((dir) => isInside(file, dir))) fail(`Source modules must not import host code: ${specifier} (${importer})`);
                return resolved;
            }
            if (specifier.startsWith('@/')) fail(`Source modules must not import host code: ${specifier} aliases src/ (${importer})`);

            if (specifier === '@folia/folium-source-kit') return KIT_ENTRY;
            if (specifier === SOURCE_DEPS) {
                if (kind === 'client') fail(`${SOURCE_DEPS} is restricted to main and workers. Clients cannot use the deps archive (${importer})`);
                if (!context.asarName) fail(`${SOURCE_DEPS} binds require to the deps archive but this source declares no asar dependencies (${importer})`);
                return SOURCE_DEPS_ID;
            }
            if (specifier === '@folia/folium' || specifier.startsWith('@folia/folium/')) {
                fail(`${specifier} only exports types. Use import type (${importer})`);
            }
            if (specifier === 'electron' || specifier.startsWith('electron/')) {
                fail(`Source modules must not import electron directly. Use the host api.* in main (${importer})`);
            }
            if (isNodeBuiltin(specifier)) {
                if (kind === 'client') fail(`The client runs in a browser without Node built-in ${specifier} (${importer})`);
                return { id: specifier, external: true };
            }
            const name = packageNameOf(specifier);
            if (HOST_PROVIDED.has(name) && kind === 'client') {
                fail(`${name} is injected by the host. Use the client API instead of bundling a second copy (${importer})`);
            }
            if (!specs.has(name)) {
                fail(`${name} is missing from ${path.join(sourceDir, 'package.json')} dependencies (${importer})`);
            }
            const mode = modes.get(name);
            if (mode === 'native') {
                fail(`${name} is declared as native. Use api.native.load(name) or api.native.path(name) instead of importing it (${importer})`);
            }
            if (mode !== 'bundle' && kind === 'client') {
                fail(`${name} is declared as ${mode}, which is restricted to main. Client dependencies must be bundled (${importer})`);
            }
            if (mode === 'asar') return `${ASAR_PREFIX}${specifier}`;
            if (mode === 'vendor') {
                vendorSpecifiers.add(specifier);
                return `${VENDOR_PREFIX}${specifier}`;
            }
            // bundle：file: 的本地包自己定位，其餘交給 rolldown 按 Node 的規矩找。
            const spec = specs.get(name);
            if (typeof spec === 'string' && spec.startsWith('file:')) {
                const dir = locatePackage(name, spec, sourceDir);
                return packageEntry(dir, specifier.slice(name.length + 1), kind === 'client' ? ['browser', 'import', 'module'] : ['node', 'require']);
            }
            return null;
        },
        load(id) {
            // 不管經哪條路解析到的（依賴的相對路徑、file: 指到儲存庫裡、worker 入口），宿主的檔案都不進音源的 bundle。
            if (!id.startsWith('\0') && HOST_DIRS.some((dir) => isInside(id.replace(/\?.*$/, ''), dir))) {
                fail(`Source modules must not import host code: ${path.relative(ROOT, id)}`);
            }
            if (id.startsWith(MISSING_PREFIX)) {
                // CommonJS（用到 module），所以只在被 require 時才執行、才拋，拋在包自己的 try 裡。
                const message = `Cannot find module '${id.slice(MISSING_PREFIX.length)}'`;
                return `module.exports = (() => { const error = new Error(${JSON.stringify(message)}); error.code = 'MODULE_NOT_FOUND'; throw error; })();`;
            }
            if (id === SOURCE_DEPS_ID) {
                // 和 asar 依賴的虛擬模組同一個 require：模組目錄（__dirname）下的歸檔裡，從它的 node_modules 找起。
                return [
                    "const { createRequire } = require('node:module');",
                    "const { join } = require('node:path');",
                    `exports.depsRequire = createRequire(join(__dirname, ${JSON.stringify(context.asarName)}, 'node_modules', '_'));`,
                ].join('\n');
            }
            if (id.startsWith(ASAR_PREFIX)) {
                const specifier = id.slice(ASAR_PREFIX.length);
                if (!context.asarName) fail(`Internal error: ${specifier} requires a missing deps archive`);
                // 模組目錄裡的歸檔：入口檔案就在模組目錄下，__dirname 就是模組目錄。
                return [
                    "const { createRequire } = require('node:module');",
                    "const { join } = require('node:path');",
                    `module.exports = createRequire(join(__dirname, ${JSON.stringify(context.asarName)}, 'node_modules', '_'))(${JSON.stringify(specifier)});`,
                ].join('\n');
            }
            if (id.startsWith(VENDOR_PREFIX)) {
                const specifier = id.slice(VENDOR_PREFIX.length);
                // require(esm) 交回模組名稱空間；帶上 __esModule，預設匯入和具名匯入都按 ESM 的意思取。
                return `module.exports = { __esModule: true, ...require(${JSON.stringify(VENDOR_PLACEHOLDER)})[${JSON.stringify(vendorKey(specifier))}] };`;
            }
            return null;
        },
    };
};

/**
 * 打一個入口，交回程式碼文本。只允許出一個檔案：動態 import 也內聯進來，引出資原始檔的寫法算錯。
 * kind：'client'（ESM，瀏覽器）| 'main'（CommonJS，Node，匯出只能是 default）| 'worker'（CommonJS，Node，不匯出）
 * | 'vendor'（ESM，Node）。
 */
export const bundleEntry = async ({ input, kind, context }) => {
    const warnings = [];
    const unresolved = [];
    const build = await rolldown({
        input,
        cwd: ROOT,
        platform: kind === 'client' ? 'browser' : 'node',
        tsconfig: false,
        resolve: {
            alias: { '@folia/folium-source-kit': KIT_ENTRY },
            conditionNames: kind === 'client' ? ['browser', 'import', 'module', 'default'] : ['node', kind === 'vendor' ? 'import' : 'require', 'default'],
        },
        plugins: [kind === 'vendor' ? vendorEntry(context) : dependencyPolicy(kind === 'client' ? 'client' : 'main', context)],
        logLevel: 'warn',
        onLog: (level, log) => {
            if (level !== 'warn') return;
            if (log.code === 'UNRESOLVED_IMPORT') unresolved.push(log.message);
            else warnings.push(log.message);
        },
    });
    try {
        const { output } = await build.generate({
            format: kind === 'main' || kind === 'worker' ? 'cjs' : 'esm',
            exports: kind === 'main' ? 'default' : 'auto',
            codeSplitting: false,
            sourcemap: false,
        });
        /*
         * 解析不到的 import，rolldown 只警告並當成外部模組留一個裸 require / import。開發版的 dist-mods/<id>/ 往上
         * 找得到儲存庫根的 node_modules，照樣能跑；安裝包裡的 resources/builtin-mods/<id>/ 往上沒有 node_modules，
         * 同一行就失敗了。所以算建置錯誤。rolldown 在 generate 裡才解析，所以在它之後看。
         */
        if (unresolved.length > 0) {
            throw new Error(`${input} has unresolved imports. Installed apps have no node_modules:\n${unresolved.join('\n')}`);
        }
        if (output.length !== 1 || output[0].type !== 'chunk') {
            throw new Error(`${input} produced ${output.length} files (${output.map((item) => item.fileName).join(', ')}). Each entry must produce one file`);
        }
        return { code: output[0].code, warnings };
    } finally {
        await build.close();
    }
};

export const VENDOR_ENTRY = '\0folia-vendor-entry';

/** vendor 檔案的入口原始碼：每個說明符一個名稱空間匯出。 */
export const vendorEntrySource = (specifiers) => [...specifiers].sort()
    .map((specifier) => `export * as ${vendorKey(specifier)} from ${JSON.stringify(specifier)};`)
    .join('\n');

/*
 * vendor 檔案的入口（虛擬模組，列出 main 與 worker 用到的 vendor 說明符）。file: 的本地包自己定位，
 * 其餘從音源目錄按 Node 的規矩找。
 */
function vendorEntry({ sourceDir, specs, vendorSpecifiers }) {
    return {
        name: 'folia-source-vendor',
        resolveId(specifier, importer) {
            if (specifier === VENDOR_ENTRY) return VENDOR_ENTRY;
            if (importer !== VENDOR_ENTRY) return null;
            const name = packageNameOf(specifier);
            const spec = specs.get(name);
            const dir = locatePackage(name, spec, sourceDir);
            if (!dir) throw new Error(`${name} is not installed in node_modules above ${sourceDir}`);
            return packageEntry(dir, specifier.slice(name.length + 1), ['node', 'import', 'module']);
        },
        load(id) {
            return id === VENDOR_ENTRY ? vendorEntrySource(vendorSpecifiers) : null;
        },
    };
}
