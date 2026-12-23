import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
// dev/sources/dependencies.mjs
// 一個音源模組的 npm 依賴怎麼進建置產物（Folium 2.0 方案 §6.2 的依賴表）。每個依賴的做法由音源自己的
// package.json 宣告，腳本里不寫平臺 id：
//
//   "dependencies": { "<包>": "<版本>" },                 // 版本照 UPSTREAMS 的規矩釘死；file: 指本地目錄
//   "folia": { "dependencies": { "<包>": "asar" } }       // 不寫的是 bundle
//
//   bundle  打進入口的 bundle（index.cjs、worker 或 client.mjs）
//   asar    生產依賴閉包裝進模組目錄裡的 deps.<指紋>.asar，main / worker 入口用 createRequire 取；
//           給依賴真實檔案佈局的上游庫（改 require.cache、掃 module/ 目錄、按包內路徑掛鉤子）
//   vendor  ESM-only 的包，一起打成一個 vendor.<指紋>.mjs，main / worker 入口 require 它（Node 的 require(esm)）
//   native  原生件，不打包：留在應用裡，經 api.native.load(name) / api.native.path(name) 引用；
//           原始碼 import 它就是建置錯誤
//
// 歸檔名帶內容指紋：Electron 按路徑把 .asar 的檔案表快取到程序結束，原地換內容會讀到舊的表（方案 §13），
// 所以內容變了檔名就跟著變。

export const DEPENDENCY_MODES = Object.freeze(['bundle', 'asar', 'vendor', 'native']);

/** `@scope/name/sub` → `@scope/name`；`name/sub` → `name`。 */
export const packageNameOf = (specifier) => {
    const parts = specifier.split('/');
    return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/**
 * 讀音源目錄的 package.json，得出每個依賴的做法。錯誤一律丟擲，帶上是哪個包、怎麼改。
 * @returns {{ pkg: object, specs: Map<string, string>, modes: Map<string, string>, workers: Record<string, string> }}
 */
export const readSourcePackage = (sourceDir) => {
    const file = path.join(sourceDir, 'package.json');
    if (!fs.existsSync(file)) {
        return { pkg: {}, specs: new Map(), modes: new Map(), workers: {} };
    }
    const pkg = readJson(file);
    const specs = new Map(Object.entries(pkg.dependencies ?? {}));
    const folia = pkg.folia ?? {};
    const declared = folia.dependencies ?? {};
    const modes = new Map();
    for (const [name, mode] of Object.entries(declared)) {
        if (!specs.has(name)) {
            throw new Error(`${file}: ${name} is listed in folia.dependencies but missing from dependencies`);
        }
        if (!DEPENDENCY_MODES.includes(mode)) {
            throw new Error(`${file}: ${name} has unknown mode "${mode}". Expected ${DEPENDENCY_MODES.join(' / ')}`);
        }
        modes.set(name, mode);
    }
    for (const name of specs.keys()) {
        if (!modes.has(name)) modes.set(name, 'bundle');
    }
    const workers = folia.workers ?? {};
    for (const [name, entry] of Object.entries(workers)) {
        if (!/^[a-z][a-z0-9-]*$/.test(name) || name === 'index' || name === 'client' || name === 'vendor') {
            throw new Error(`${file}: invalid worker name "${name}". Start with a lowercase letter and use lowercase letters, digits and hyphens. Reserved names: index, client, vendor`);
        }
        if (typeof entry !== 'string' || !fs.existsSync(path.join(sourceDir, entry))) {
            throw new Error(`${file}: worker "${name}" entry ${entry} does not exist`);
        }
        // worker 的入口是音源自己的程式碼：在音源目錄裡面（不能指到宿主或別的音源去）。
        const relative = path.relative(sourceDir, path.resolve(sourceDir, entry));
        if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
            throw new Error(`${file}: worker "${name}" entry ${entry} is outside the source directory`);
        }
    }
    return { pkg, specs, modes, workers };
};

/** 從 `fromDir` 往上找 node_modules/<name>（Node 的查詢順序），找不到回 null。 */
const findInNodeModules = (name, fromDir) => {
    let dir = fromDir;
    for (;;) {
        const candidate = path.join(dir, 'node_modules', name);
        if (fs.existsSync(path.join(candidate, 'package.json'))) return fs.realpathSync(candidate);
        const parent = path.dirname(dir);
        if (parent === dir) return null;
        dir = parent;
    }
};

/**
 * 包 `name` 在磁碟上的目錄：版本寫成 `file:<路徑>` 的是相對 `ownerDir`（寫這一行的 package.json 所在目錄）的
 * 本地目錄；其餘按 Node 的規矩從 `ownerDir` 往上找。
 */
export const locatePackage = (name, spec, ownerDir) => {
    if (typeof spec === 'string' && spec.startsWith('file:')) {
        const dir = path.resolve(ownerDir, spec.slice('file:'.length));
        if (!fs.existsSync(path.join(dir, 'package.json'))) {
            throw new Error(`${name}: ${spec} does not contain package.json`);
        }
        return fs.realpathSync(dir);
    }
    return findInNodeModules(name, ownerDir);
};

/**
 * 釘死的版本要和裝著的一致（UPSTREAMS.md：平臺用的庫釘死版本）。`file:` 和寫成範圍的不核對。
 */
export const checkPinnedVersion = (name, spec, dir) => {
    if (typeof spec !== 'string' || !/^\d+\.\d+\.\d+([-+].*)?$/.test(spec)) return;
    const installed = readJson(path.join(dir, 'package.json')).version;
    if (installed !== spec) {
        throw new Error(`${name}: package.json pins ${spec} but ${installed} is installed. Run npm install before building`);
    }
};

/*
 * 包目錄在歸檔裡的位置：npm 裝的包保留它在 node_modules 裡的相對路徑（巢狀的 node_modules/a/node_modules/b 原樣留著，
 * 這樣同名不同版本各在各的位置）；本地目錄（file:）的包放在 node_modules/<名字>。
 */
const stagePathOf = (name, dir) => {
    const segments = dir.split(path.sep);
    const first = segments.indexOf('node_modules');
    if (first >= 0) return segments.slice(first).join('/');
    return `node_modules/${name}`;
};

/**
 * `roots`（asar 做法的包名）的生產依賴閉包：dependencies、optionalDependencies（裝著的才算）、
 * peerDependencies（裝著的才算）。
 * @returns {Map<string, { name: string, dir: string, version: string }>} 歸檔裡的位置 → 包
 */
export const dependencyClosure = (roots, specs, sourceDir) => {
    const closure = new Map();
    const visit = (name, spec, ownerDir, required) => {
        const dir = locatePackage(name, spec, ownerDir);
        if (!dir) {
            if (required) throw new Error(`${name} is not installed in node_modules above ${ownerDir}`);
            return;
        }
        const stagePath = stagePathOf(name, dir);
        const known = closure.get(stagePath);
        if (known) {
            if (known.dir !== dir) throw new Error(`${name}: archive path ${stagePath} maps to both ${known.dir} and ${dir}`);
            return;
        }
        const pkg = readJson(path.join(dir, 'package.json'));
        closure.set(stagePath, { name, dir, version: pkg.version ?? '0.0.0' });
        for (const [child, childSpec] of Object.entries(pkg.dependencies ?? {})) visit(child, childSpec, dir, true);
        for (const [child, childSpec] of Object.entries(pkg.optionalDependencies ?? {})) visit(child, childSpec, dir, false);
        for (const [child, childSpec] of Object.entries(pkg.peerDependencies ?? {})) {
            if (!pkg.peerDependenciesMeta?.[child]?.optional || locatePackage(child, childSpec, dir)) visit(child, childSpec, dir, false);
        }
    };
    for (const name of roots) visit(name, specs.get(name), sourceDir, true);
    return closure;
};

/** 包目錄裡要進歸檔的檔案（相對路徑，排好序）：巢狀的 node_modules 另算，.git 不要。 */
const packageFiles = (dir) => {
    const found = [];
    const walk = (relative) => {
        for (const entry of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
            if (entry.name === 'node_modules' || entry.name === '.git') continue;
            const child = relative ? `${relative}/${entry.name}` : entry.name;
            const stat = fs.statSync(path.join(dir, child));
            if (stat.isDirectory()) walk(child);
            else if (stat.isFile()) found.push(child);
        }
    };
    walk('');
    return found.sort();
};

/**
 * 閉包裡每個檔案：歸檔裡的路徑與原始檔。原生件（.node）進不了歸檔（Electron 載入不了 asar 裡的 .node），
 * 遇到就報錯，讓音源把那個包宣告成 native。
 */
export const closureFiles = (closure) => {
    const files = [];
    for (const [stagePath, entry] of [...closure.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
        for (const relative of packageFiles(entry.dir)) {
            if (relative.endsWith('.node')) {
                throw new Error(`${entry.name}: ${relative} is a native binary. Declare its package as native instead of asar`);
            }
            files.push({ archivePath: `${stagePath}/${relative}`, from: path.join(entry.dir, relative) });
        }
    }
    return files;
};

/** 閉包內容的指紋：每個檔案的歸檔路徑和內容。前 16 位十六進位制進檔名。 */
export const closureFingerprint = (files) => {
    const hash = crypto.createHash('sha256');
    for (const file of files) {
        hash.update(file.archivePath);
        hash.update('\0');
        hash.update(crypto.createHash('sha256').update(fs.readFileSync(file.from)).digest());
    }
    return hash.digest('hex').slice(0, 16);
};

/*
 * 閉包的結構：每個包的位置、版本、目錄；不在 node_modules 裡的本地包（file:）再加上每個檔案的大小與修改時間，
 * 它們常常改內容不改版本。watch 時結構沒變就不重算內容指紋、不重打歸檔。
 */
export const closureShape = (closure) => JSON.stringify([...closure.entries()].map(([stagePath, entry]) => [
    stagePath, entry.version, entry.dir,
    entry.dir.split(path.sep).includes('node_modules') ? null : packageFiles(entry.dir).map((relative) => {
        const stat = fs.statSync(path.join(entry.dir, relative));
        return `${relative}:${stat.size}:${Math.round(stat.mtimeMs)}`;
    }),
]).sort());

const requireHere = createRequire(import.meta.url);

/**
 * 把 `files` 打成 `archive`（@electron/asar）。先擺進系統臨時目錄裡的一個新目錄，打完刪掉它（只刪自己建的這個）。
 */
export const packArchive = async (files, archive) => {
    const asar = requireHere('@electron/asar');
    const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'folia-source-deps-'));
    try {
        for (const file of files) {
            const target = path.join(staging, ...file.archivePath.split('/'));
            fs.mkdirSync(path.dirname(target), { recursive: true });
            fs.copyFileSync(file.from, target);
        }
        await asar.createPackage(staging, archive);
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
};

/**
 * 讀一個包的入口：exports 裡有這個子路徑（`./<子路徑>`，或者沒有子路徑時的 `.`）就按 `conditions` 挑；沒有子路徑時
 * 再看 main、index.js；exports 裡沒有的子路徑直接拼。給 file: 包和 vendor 檔案的入口用（`googlevideo/sabr-stream`
 * 這樣的子路徑只寫在 exports 裡）。
 */
export const packageEntry = (dir, subpath, conditions) => {
    const pkg = readJson(path.join(dir, 'package.json'));
    const pick = (target) => {
        if (typeof target === 'string') return target;
        if (target && typeof target === 'object') {
            for (const condition of [...conditions, 'default']) {
                if (condition in target) {
                    const picked = pick(target[condition]);
                    if (picked) return picked;
                }
            }
        }
        return null;
    };
    const map = pkg.exports && typeof pkg.exports === 'object' && Object.keys(pkg.exports).some((key) => key.startsWith('.')) ? pkg.exports : null;
    if (subpath) {
        const exported = map && map[`./${subpath}`] !== undefined ? pick(map[`./${subpath}`]) : null;
        return path.join(dir, exported ?? subpath);
    }
    const exported = pkg.exports === undefined ? null : pick(map ? map['.'] : pkg.exports);
    return path.join(dir, exported ?? pkg.main ?? 'index.js');
};
