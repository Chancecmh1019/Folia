#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VENDOR_ENTRY, VENDOR_PLACEHOLDER, bundleEntry } from './bundle.mjs';
import {
    checkPinnedVersion, closureFiles, closureFingerprint, closureShape, dependencyClosure, locatePackage, packArchive, readSourcePackage,
} from './dependencies.mjs';
import { SOURCE_LANGUAGES } from './locales.mjs';
import { bundledSourceIds, isSourceDir, listSourceIds, selectSourceIds } from './selection.mjs';
// dev/sources/build.mjs
// 把儲存庫裡的音源模組（sources/<id>/）建置成能載入的模組目錄（dist-mods/<id>/），Folium 2.0 方案 §6.2。
// 開發版的模組系統把 dist-mods/ 當內建目錄（builtin 層級）讀，打包時 extraResources 把它放到
// resources/builtin-mods/。用法見 dev/sources/README.md：
//
//   npm run sources:build                      建置 sources/ 下的全部（或 FOLIA_BUNDLED_SOURCES 列的那些）
//   npm run sources:build -- --watch           先全量建置，再盯著原始檔，改了哪個只重建哪個
//   npm run sources:build -- --extra <目錄>    另外建置一個不在 sources/ 裡的音源目錄（測試夾具）
//   npm run sources:build -- --stamp <package.json>   把 foliaBundledSources 寫進那份 package.json
//
// 每個模組目錄的產物：mod.json、client.mjs、index.cjs、<worker>.cjs、vendor.<指紋>.mjs、deps.<指紋>.asar、
// Copy supported locale files and assets before writing the build stamp.
// 開發版的主程序盯著 build.json：它變了就差量過載（只過載這一個模組）。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const requireHere = createRequire(import.meta.url);
const { validateManifest } = requireHere('../../electron/modSystem/manifest.cjs');

export const DEFAULT_SOURCES_ROOT = path.join(ROOT, 'sources');
export const DEFAULT_OUT_ROOT = path.join(ROOT, 'dist-mods');
export const BUILD_STAMP = 'build.json';

const ENTRY_EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.mjs', '.cjs'];
const firstExisting = (base) => ENTRY_EXTENSIONS.map((extension) => `${base}${extension}`).find((file) => fs.existsSync(file)) ?? null;
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const log = (message) => console.log(`[sources] ${message}`);

/**
 * 把 `ids` 寫進 `packageJsonPath` 的 foliaBundledSources。安裝包不用它：electron-builder 打包時由上層配置
 * （build/bundledSources.mjs）按同一個 FOLIA_BUNDLED_SOURCES 寫進包裡的 package.json，儲存庫的 package.json 不改。
 * 這裡給自己擺的安裝佈局用（例如複製 Electron 發行目錄做的冒煙）。
 */
export const stampBundledSources = (packageJsonPath, ids) => {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    pkg.foliaBundledSources = ids;
    fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`);
};

export { bundledSourceIds, listSourceIds, selectSourceIds };

const listFilesUnder = (dir) => {
    const found = [];
    const walk = (relative) => {
        for (const entry of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
            const child = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) walk(child);
            else if (entry.isFile()) found.push(child);
        }
    };
    walk('');
    return found.sort();
};

/*
 * 讀並核對音源目錄的 mod.json：Folium 2 的音源類模組；入口欄位與原始碼目錄對得上（有 client/ 就得寫 "client.mjs"，
 * 有 main/ 就得寫 "index.cjs"，有 locales/、assets/ 就得寫同名目錄），反過來寫了的目錄也得在。
 */
const readSourceManifest = (sourceDir, entries) => {
    const file = path.join(sourceDir, 'mod.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const problems = [];
    const validation = validateManifest(raw);
    if (!validation.ok) problems.push(...validation.errors);
    if (raw.folium !== 2) problems.push('mod.folium 必須是 2（音源模組只給 Folium 2）');
    if (!Array.isArray(raw.sources) || raw.sources.length === 0) problems.push('mod.sources 要列出這個模組提供的音源');
    const expect = (field, present, value) => {
        if (present && raw[field] !== value) problems.push(`Directory ${field}/ exists. mod.${field} must be "${value}"`);
        if (!present && raw[field] !== undefined && raw[field] !== null) problems.push(`mod.${field} declares "${raw[field]}" without a matching entry or directory`);
    };
    expect('client', Boolean(entries.client), 'client.mjs');
    expect('main', Boolean(entries.main), 'index.cjs');
    expect('locales', fs.existsSync(path.join(sourceDir, 'locales')), 'locales');
    expect('assets', fs.existsSync(path.join(sourceDir, 'assets')), 'assets');
    if (problems.length > 0) throw new Error(`${file}:\n  ${problems.join('\n  ')}`);
    return raw;
};

// Source catalogs are authored directly in the four supported languages.
const localeOutputs = (sourceDir) => {
    const dir = path.join(sourceDir, 'locales');
    if (!fs.existsSync(dir)) return [];
    const names = fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort();
    if (!names.includes('zh-TW.json')) throw new Error(`${dir} needs a Traditional Chinese catalog`);
    return names.filter(name => SOURCE_LANGUAGES.includes(name.slice(0, -5))).map(name => ({
        name: 'locales/' + name, data: fs.readFileSync(path.join(dir, name)),
    }));
};

/** 一個音源目錄的原始碼入口：client/index.*、main/index.*、package.json 的 folia.workers。 */
const sourceEntries = (sourceDir, workers) => ({
    client: firstExisting(path.join(sourceDir, 'client', 'index')),
    main: firstExisting(path.join(sourceDir, 'main', 'index')),
    workers: Object.entries(workers).map(([name, entry]) => ({ name, input: path.join(sourceDir, entry) })),
});

/** 產物寫出：內容沒變的不重寫（mtime 不動），返回這次實際改了的檔案。 */
const writeIfChanged = (file, data) => {
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (fs.existsSync(file) && fs.readFileSync(file).equals(buffer)) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, buffer);
    fs.renameSync(temporary, file);
    return true;
};

const readStamp = (outDir) => {
    try {
        return JSON.parse(fs.readFileSync(path.join(outDir, BUILD_STAMP), 'utf8'));
    } catch {
        return null;
    }
};

/*
 * 建置一個音源目錄到 `outRoot/<目錄名>/`。`cache`（watch 時跨次保留）記著依賴閉包的結構和歸檔名：
 * 結構沒變就不重算內容指紋，也不重新打歸檔。返回的 `archive` 是 deps 歸檔的規模與這次花的時間（沒有歸檔時是 null）：
 * `packed` 說這次是不是真打了（false 是沿用已有的同名歸檔），`closureMs` 是算閉包、檔案表和指紋，`packMs` 是打包。
 * @returns {Promise<{ id: string, modId: string, outDir: string, fingerprint: string, changed: string[], warnings: string[],
 *   archive: { name: string, bytes: number, packages: number, files: number, packed: boolean, closureMs: number, packMs: number } | null }>}
 */
export const buildSource = async (sourceDir, { outRoot = DEFAULT_OUT_ROOT, cache = new Map() } = {}) => {
    const id = path.basename(sourceDir);
    const outDir = path.join(outRoot, id);
    const { specs, modes, workers } = readSourcePackage(sourceDir);
    const entries = sourceEntries(sourceDir, workers);
    const manifest = readSourceManifest(sourceDir, entries);
    if (!entries.client) throw new Error(`${sourceDir}: client/index.ts is required for registration`);

    for (const [name, spec] of specs) {
        const dir = locatePackage(name, spec, sourceDir);
        if (dir) checkPinnedVersion(name, spec, dir);
        else if (modes.get(name) !== 'native') throw new Error(`${name} is not installed in node_modules above ${sourceDir}`);
    }

    const outputs = [];
    const asarRoots = [...modes].filter(([, mode]) => mode === 'asar').map(([name]) => name);
    let asarName = null;
    let archive = null;
    if (asarRoots.length > 0) {
        if (!entries.main && entries.workers.length === 0) throw new Error(`${sourceDir}: asar dependencies (${asarRoots.join(', ')}) require a main or worker entry`);
        const closureStartedAt = performance.now();
        const closure = dependencyClosure(asarRoots, specs, sourceDir);
        const shape = closureShape(closure);
        const known = cache.get(id);
        let fileCount = known?.files ?? 0;
        let packMs = 0;
        let packed = false;
        if (known?.shape === shape && fs.existsSync(path.join(outDir, known.asarName))) {
            asarName = known.asarName;
        } else {
            const files = closureFiles(closure);
            fileCount = files.length;
            asarName = `deps.${closureFingerprint(files)}.asar`;
            if (!fs.existsSync(path.join(outDir, asarName))) {
                fs.mkdirSync(outDir, { recursive: true });
                const temporary = path.join(outDir, `.${asarName}.${process.pid}.tmp`);
                const packStartedAt = performance.now();
                await packArchive(files, temporary);
                fs.renameSync(temporary, path.join(outDir, asarName));
                packMs = Math.round(performance.now() - packStartedAt);
                packed = true;
            }
            cache.set(id, { shape, asarName, files: fileCount });
        }
        const bytes = fs.statSync(path.join(outDir, asarName)).size;
        const closureMs = Math.round(performance.now() - closureStartedAt) - packMs;
        archive = { name: asarName, bytes, packages: closure.size, files: fileCount, packed, closureMs, packMs };
        if (packed) {
            log(`${id}: ${asarName}（${closure.size} 個包、${fileCount} 個檔案、${(bytes / 1048576).toFixed(1)} MB，閉包 ${closureMs} ms、打包 ${packMs} ms）`);
        }
    }

    const warnings = [];
    const vendorSpecifiers = new Set();
    const context = { sourceDir, specs, modes, asarName, vendorSpecifiers };
    const bundle = async (input, kind, name) => {
        const result = await bundleEntry({ input, kind, context });
        warnings.push(...result.warnings.map((warning) => `${name}: ${warning}`));
        outputs.push({ name, data: Buffer.from(result.code) });
    };
    // main 與 worker 先打：它們用到的 vendor 說明符收齊了才打 vendor 檔案。
    if (entries.main) await bundle(entries.main, 'main', 'index.cjs');
    for (const worker of entries.workers) await bundle(worker.input, 'worker', `${worker.name}.cjs`);
    if (vendorSpecifiers.size > 0) {
        // vendor 檔案按內容指紋起名，再把 main 與 worker 裡的佔位換成它（bundle.mjs 的 VENDOR_PLACEHOLDER）。
        const result = await bundleEntry({ input: VENDOR_ENTRY, kind: 'vendor', context });
        warnings.push(...result.warnings.map((warning) => `vendor: ${warning}`));
        const vendorName = `vendor.${sha256(result.code).slice(0, 16)}.mjs`;
        const placeholder = JSON.stringify(VENDOR_PLACEHOLDER);
        for (const output of outputs) output.data = Buffer.from(output.data.toString('utf8').split(placeholder).join(JSON.stringify(`./${vendorName}`)));
        outputs.push({ name: vendorName, data: Buffer.from(result.code) });
    }
    await bundle(entries.client, 'client', 'client.mjs');

    outputs.push(...localeOutputs(sourceDir));
    const assets = path.join(sourceDir, 'assets');
    if (fs.existsSync(assets)) {
        outputs.push(...listFilesUnder(assets).map((name) => ({ name: `assets/${name}`, data: fs.readFileSync(path.join(assets, name)) })));
    }
    if (fs.existsSync(path.join(sourceDir, 'README.md'))) outputs.push({ name: 'README.md', data: fs.readFileSync(path.join(sourceDir, 'README.md')) });
    outputs.push({ name: 'mod.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`) });

    // 寫出：先所有產物，再刪上次有、這次沒有的（刪不掉的是開著的舊歸檔，下次再刪），最後寫 build.json。
    const changed = outputs.filter((output) => writeIfChanged(path.join(outDir, ...output.name.split('/')), output.data)).map((output) => output.name);
    const files = [...outputs.map((output) => output.name), ...(asarName ? [asarName] : [])].sort();
    const previous = readStamp(outDir);
    const stale = [...new Set([...(previous?.files ?? []), ...fs.readdirSync(outDir).filter((name) => /^(deps\.[0-9a-f]+\.asar|vendor\.[0-9a-f]+\.mjs)$/.test(name))])]
        .filter((name) => !files.includes(name));
    for (const name of stale) {
        try {
            fs.rmSync(path.join(outDir, ...name.split('/')), { force: true });
        } catch (error) {
            log(`${id}: 舊檔案 ${name} 還刪不掉（多半是開著的應用還讀著它），下次建置再刪：${error.code ?? error.message}`);
        }
    }
    const hash = crypto.createHash('sha256');
    for (const output of [...outputs].sort((a, b) => (a.name < b.name ? -1 : 1))) hash.update(`${output.name}\0${sha256(output.data)}\n`);
    if (asarName) hash.update(`${asarName}\n`);
    const fingerprint = hash.digest('hex').slice(0, 16);
    const stamp = { fingerprint, modId: manifest.id, source: path.relative(ROOT, sourceDir).split(path.sep).join('/'), files };
    if (previous?.fingerprint !== fingerprint || JSON.stringify(previous?.files) !== JSON.stringify(files)) {
        writeIfChanged(path.join(outDir, BUILD_STAMP), `${JSON.stringify(stamp, null, 2)}\n`);
    }
    return { id, modId: manifest.id, outDir, fingerprint, changed: previous?.fingerprint === fingerprint ? [] : changed, warnings, archive };
};

/** 建置指令碼自己產出的模組目錄：帶 build.json。清理只碰這種。 */
const builtDirsIn = (outRoot) => (fs.existsSync(outRoot)
    ? fs.readdirSync(outRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(outRoot, entry.name, BUILD_STAMP)))
        .map((entry) => entry.name)
    : []);

/**
 * 全量建置：`root` 下選中的音源（selectSourceIds）加上 `extra` 裡的目錄。`prune` 時把 `outRoot` 裡這次沒建置、
 * 卻是本指令碼產出的模組目錄刪掉（帶 build.json 的才算），產物目錄就和這次的選擇一致。
 * @param {{ root?: string, outRoot?: string, extra?: string[], bundled?: string, prune?: boolean, cache?: Map<string, { shape: string, asarName: string, files: number }> }} [options]
 */
export const buildSources = async ({
    root = DEFAULT_SOURCES_ROOT, outRoot = DEFAULT_OUT_ROOT, extra = [], bundled = process.env.FOLIA_BUNDLED_SOURCES, prune = true, cache = new Map(),
} = {}) => {
    const selected = selectSourceIds(listSourceIds(root), bundled);
    const dirs = [...selected.map((id) => path.join(root, id)), ...extra.map((dir) => path.resolve(dir))];
    const names = dirs.map((dir) => path.basename(dir));
    const duplicate = names.find((name, index) => names.indexOf(name) !== index);
    if (duplicate) throw new Error(`Duplicate source directory: ${duplicate}`);
    fs.mkdirSync(outRoot, { recursive: true });
    const results = [];
    for (const dir of dirs) results.push(await buildSource(dir, { outRoot, cache }));
    if (prune) {
        // 先整個改名成點開頭的目錄（模組系統的發現跳過點目錄）再刪：要麼整個挪開，要麼原樣不動，不留刪了一半、
        // 沒有 build.json 的目錄。上次沒刪完的點目錄這次再刪。
        for (const name of builtDirsIn(outRoot).filter((name) => !names.includes(name))) {
            try {
                fs.renameSync(path.join(outRoot, name), path.join(outRoot, `.${name}.stale-${process.pid}`));
                log(`${name}: 這次不帶，刪掉舊產物`);
            } catch (error) {
                // 開著的應用還讀著它的歸檔（Windows 上改不了有開啟檔案的目錄）：這次原樣留著，下次建置再刪。
                log(`${name}: 這次不帶，舊產物還挪不開（多半是開著的應用還讀著它），下次建置再刪：${error.code ?? error.message}`);
            }
        }
        for (const entry of fs.readdirSync(outRoot, { withFileTypes: true })) {
            if (!entry.isDirectory() || !/^\..+\.stale-\d+$/.test(entry.name)) continue;
            try {
                fs.rmSync(path.join(outRoot, entry.name), { recursive: true, force: true });
            } catch {
                // 還有檔案開著：下次再刪。
            }
        }
    }
    return { results, bundledIds: bundledSourceIds(results.filter((result) => selected.includes(result.id)).map((result) => result.modId)) };
};

/*
 * Build once, then rebuild the changed source or all sources when a shared input changes.
 * 建置出錯只打出來，接著盯（開發時改到一半的程式碼不該讓它停下）。返回停止函式。
 */
/** @param {{ root?: string, outRoot?: string, extra?: string[], bundled?: string }} [options] */
export const watchSources = async (options = {}) => {
    const { root = DEFAULT_SOURCES_ROOT, outRoot = DEFAULT_OUT_ROOT, extra = [], bundled = process.env.FOLIA_BUNDLED_SOURCES } = options;
    const cache = new Map();
    const report = (result) => {
        result.warnings.forEach((warning) => log(`${result.id}: ${warning}`));
        log(result.changed.length > 0 ? `${result.id}: built (${result.fingerprint}, changed: ${result.changed.join(', ')})` : `${result.id}: unchanged`);
    };
    try {
        const { results } = await buildSources({ root, outRoot, extra, bundled, cache });
        results.forEach(report);
    } catch (error) {
        log(`Build failed: ${error.message}`);
    }
    const extraDirs = extra.map((dir) => path.resolve(dir));
    const dirOf = (id) => extraDirs.find((dir) => path.basename(dir) === id) ?? path.join(root, id);
    const pending = new Set();
    let timer = null;
    let running = Promise.resolve();
    const flush = () => {
        const ids = [...pending];
        pending.clear();
        running = running.then(async () => {
            for (const id of ids) {
                if (!isSourceDir(dirOf(id))) continue;
                if (!extraDirs.includes(dirOf(id)) && !selectSourceIds(listSourceIds(root), bundled).includes(id)) continue;
                try {
                    report(await buildSource(dirOf(id), { outRoot, cache }));
                } catch (error) {
                    log(`${id}: build failed: ${error.message}`);
                }
            }
        });
    };
    const touch = (ids) => {
        ids.forEach((id) => pending.add(id));
        clearTimeout(timer);
        timer = setTimeout(flush, 150);
    };
    const everything = () => [...listSourceIds(root), ...extraDirs.map((dir) => path.basename(dir))];
    const watchers = [];
    const watchDir = (dir, idOf) => {
        if (!fs.existsSync(dir)) return;
        watchers.push(fs.watch(dir, { recursive: true }, (_event, filename) => {
            if (!filename) return;
            const ids = idOf(filename.split(/[\\/]/));
            if (ids.length > 0) touch(ids);
        }));
    };
    watchDir(root, (parts) => (parts.length > 1 ? [parts[0]] : []));
    extraDirs.forEach((dir) => watchDir(dir, () => [path.basename(dir)]));
    watchDir(path.join(ROOT, 'packages/folium-source-kit/src'), everything);
    log(`盯着 ${path.relative(ROOT, root) || '.'}${extraDirs.length > 0 ? ` 和 ${extraDirs.length} 個另加的目錄` : ''}，改了檔案只重建那一個`);
    return () => {
        clearTimeout(timer);
        watchers.forEach((watcher) => watcher.close());
        return running;
    };
};

const parseArgs = (argv) => {
    const options = { watch: false, extra: [], stamp: null, root: DEFAULT_SOURCES_ROOT, outRoot: DEFAULT_OUT_ROOT };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        const value = () => {
            const next = argv[index + 1];
            if (next === undefined) throw new Error(`${arg} requires a path`);
            index += 1;
            return next;
        };
        if (arg === '--watch') options.watch = true;
        else if (arg === '--extra') options.extra.push(value());
        else if (arg === '--stamp') options.stamp = value();
        else if (arg === '--root') options.root = path.resolve(value());
        else if (arg === '--out') options.outRoot = path.resolve(value());
        else throw new Error(`Unknown argument ${arg}`);
    }
    return options;
};

const main = async () => {
    const options = parseArgs(process.argv.slice(2));
    if (options.watch) {
        await watchSources(options);
        return;
    }
    const { results, bundledIds } = await buildSources(options);
    for (const result of results) {
        result.warnings.forEach((warning) => log(`${result.id}: ${warning}`));
        log(`${result.id}: ${result.changed.length > 0 ? `built (${result.fingerprint})` : 'unchanged'}`);
    }
    if (results.length === 0) log(`${path.relative(ROOT, options.root)} 裡沒有要建置的音源`);
    if (options.stamp) {
        stampBundledSources(options.stamp, bundledIds);
        log(`foliaBundledSources = ${JSON.stringify(bundledIds)} → ${options.stamp}`);
    }
};

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
    main().catch((error) => {
        console.error(`[sources] ${error.message}`);
        process.exitCode = 1;
    });
}
