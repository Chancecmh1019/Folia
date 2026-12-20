import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dependencyClosure, packageNameOf, readSourcePackage } from './dependencies.mjs';
import { listSourceIds } from './selection.mjs';
// dev/sources/packaging.mjs
// 安裝包裡怎麼帶內建音源（Folium 2.0 方案 §6.2「打包」）：各音源自己帶著上游庫（deps 歸檔、打進 bundle、vendor），
// app.asar 裡不該再有一份。根 package.json 的 dependencies 仍然留著這些包（sources:build 從儲存庫根的 node_modules 取它們，
// previous host 與 Cloudflare 的 QQ 入口也在用），所以由這裡算出要從 app.asar 排除的包，交給 electron-builder 的上層配置
// （build/bundledSources.mjs）寫成 `files` 的排除規則。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// 宿主自己在主程序裡用的程式碼：electron-builder 照 package.json 的 files 放進 app.asar 的目錄。
const HOST_CODE_DIRS = ['electron', 'shared'];
const HOST_CODE_FILE = /\.(c|m)?js$/;
// require('x')、import('x')、import … from 'x'、export … from 'x'。
const SPECIFIER = /(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s+)(['"])([^'"\r\n]+)\1/g;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const NODE_BUILTINS = new Set(builtinModules);

const isInstalled = (root, name) => fs.existsSync(path.join(root, 'node_modules', name, 'package.json'));

const walkFiles = (dir) => {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const child = path.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walkFiles(child);
        return entry.isFile() && HOST_CODE_FILE.test(entry.name) ? [child] : [];
    });
};

/**
 * 宿主主程序程式碼（electron/、shared/）裡 require / import 的、裝在儲存庫根 node_modules 裡的包名。Node 內建模組、electron、
 * 相對路徑不算。根 dependencies 沒寫、靠提升才拿得到的包也會被找出來，排除時不會誤傷。
 */
export const hostRequiredPackages = (root = ROOT) => {
    const names = new Set();
    for (const dir of HOST_CODE_DIRS) {
        for (const file of walkFiles(path.join(root, dir))) {
            for (const match of fs.readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
                const specifier = match[2];
                if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) continue;
                const name = packageNameOf(specifier);
                if (name === 'electron' || name === 'original-fs' || NODE_BUILTINS.has(name)) continue;
                if (isInstalled(root, name)) names.add(name);
            }
        }
    }
    return [...names].sort();
};

/** `sources/` 下每個音源目錄宣告的依賴：包名 → [{ sourceId, mode }]。 */
export const sourceDeclaredPackages = (root = ROOT) => {
    const declared = new Map();
    for (const sourceId of listSourceIds(path.join(root, 'sources'))) {
        const { modes } = readSourcePackage(path.join(root, 'sources', sourceId));
        for (const [name, mode] of modes) declared.set(name, [...(declared.get(name) ?? []), { sourceId, mode }]);
    }
    return declared;
};

/**
 * app.asar 裡不放的包名（排好序）：音源自己帶著的上游庫（`sources/<id>/package.json` 宣告的依賴），連同只有它們才用到的
 * 那部分依賴閉包。留下的是宿主要的：根 dependencies 與 optionalDependencies 裡音源沒宣告的、宿主主程序程式碼 require 的
 * （例如 Spotify 聲明瞭 ws，宿主的 stageApi 也用它），和 `keepNative` 列的原生件（native 做法的包隨應用帶，經
 * api.native.load 由宿主載入）。按包名比：宿主的閉包裡出現過的名字一律不排除，不管哪個版本。
 * @param {{ root?: string, keepNative?: (name: string, owners: { sourceId: string, mode: string }[]) => boolean }} [options]
 */
export const upstreamPackageExclusions = ({ root = ROOT, keepNative = () => true } = {}) => {
    const rootPkg = readJson(path.join(root, 'package.json'));
    const rootSpecs = { ...rootPkg.dependencies, ...rootPkg.optionalDependencies };
    const declared = sourceDeclaredPackages(root);
    const hostRequired = new Set(hostRequiredPackages(root));
    const isHostPackage = (name) => {
        const owners = declared.get(name);
        if (!owners) return true;
        if (hostRequired.has(name)) return true;
        return owners.some((owner) => owner.mode === 'native') && keepNative(name, owners);
    };
    const hostRoots = [...new Set([...Object.keys(rootSpecs), ...hostRequired])]
        .filter((name) => isHostPackage(name) && isInstalled(root, name));
    const sourceRoots = [...declared.keys()].filter((name) => !isHostPackage(name) && isInstalled(root, name));
    const specs = new Map(Object.entries(rootSpecs));
    const namesOf = (closure) => new Set([...closure.values()].map((entry) => entry.name));
    const hostNames = namesOf(dependencyClosure(hostRoots, specs, root));
    return [...namesOf(dependencyClosure(sourceRoots, specs, root))].filter((name) => !hostNames.has(name)).sort();
};

/** electron-builder `files` 裡排除一個包（裝在 app.asar 的任何一層 node_modules 裡都算）的規則。 */
export const packageExclusionPattern = (name) => `!**/node_modules/${name}{,/**/*}`;
