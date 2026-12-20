import fs from 'node:fs';
import path from 'node:path';
// dev/dedicatus/storageKeys/scanStorageKeys.mjs
// 讀出儲存庫裡持久化的鍵（D507）：渲染程序的 localStorage / sessionStorage（含 `storage()?.getItem` 這類本地包裝）、
// storagePrimitives、providerStorage、useOneTimeHint，主程序 electron-store 的 store.get / set / delete / has，
// 以及渲染程序經 saveSettings 寫進主程序的鍵。
// 按文本掃描：鍵是字串字面量，或者 `const NAME = '字面量'` 定義的常量。常量先認本檔案的定義，
// 再認從相對路徑匯入的那個檔案的定義，最後才認全倉唯一的同名定義（同名不同值的常量各檔案都有：SESSION_KEY、STORAGE_KEY）。
// 模板字串、`NAME + 變數` 只記到變化部分之前的字首，寫成 `字首*`。
// 認不出的（變數拼的鍵、函式返回的鍵）不記。src/stores 和 tuning 經 helper 拼出來的鍵由 D501（storeContract 快照）管。

const SOURCE = /\.(ts|tsx|js|mjs|cjs)$/;
const SKIP = /(^|\/)(node_modules|dist|release)\/|\.test\.|\.spec\.|\.d\.ts$/;
const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '.js', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];

const listFiles = (root, dir) => {
    const full = path.join(root, dir);
    if (!fs.existsSync(full)) return [];
    return fs.readdirSync(full, { withFileTypes: true }).flatMap(entry => {
        const relative = path.posix.join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listFiles(root, relative);
        return SOURCE.test(entry.name) && !SKIP.test(relative) ? [relative] : [];
    });
};

/*
 * 渲染程序與主程序各自的檔案。Folium 2.0 的音源模組（sources/<id>/）：client/、core/ 在窗口裡跑，main/ 在主程序裡跑；
 * 平臺逐家從 src/、electron/ 搬過去（S5），兩邊都掃。音源 main 入口的 api.legacy.store.get/set/… 也是 store.xxx(鍵) 的寫法，
 * 照主程序的鍵認；client 的 folium.sources.pageStore(id).get/set(鍵) 落在 online_provider:<id>:<鍵>，和 providerStorage 是同一個
 * 鍵，記成 `provider:<id>:<鍵>`（PAGE_STORE_CALL，S5 補的）。
 */
const sideFiles = root => {
    const sources = listFiles(root, 'sources');
    const inMain = file => /^sources\/[^/]+\/main\//.test(file);
    return {
        rendererFiles: [...['src', 'shared'].flatMap(dir => listFiles(root, dir)), ...sources.filter(file => !inMain(file))],
        mainFiles: [...listFiles(root, 'electron'), ...sources.filter(inMain)],
    };
};

/** 本檔案 `const NAME = '字面量'` 的定義。 */
const ownConstants = text => {
    const values = new Map();
    for (const match of text.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*=\s*(['"])([^'"]+)\2/g)) {
        if (!values.has(match[1])) values.set(match[1], match[3]);
    }
    return values;
};

/** 本檔案從相對路徑匯入的名字 → { from: 那個檔案, name: 它在那邊的名字 }（ES 的具名匯入和 CJS 的解構 require）。 */
const importedNames = (root, file, text) => {
    const names = new Map();
    const add = (list, specifier) => {
        if (!specifier.startsWith('.')) return;
        const base = path.posix.join(path.posix.dirname(file), specifier);
        const from = RESOLVE_SUFFIXES.map(suffix => base + suffix).find(candidate => fs.existsSync(path.join(root, candidate)) && fs.statSync(path.join(root, candidate)).isFile());
        if (!from) return;
        for (const part of list.split(',')) {
            const [original, local = original] = part.replace(/\btype\s+/, '').split(/\s+as\s+|\s*:\s*/).map(name => name.trim());
            if (original) names.set(local, { from, name: original });
        }
    };
    for (const match of text.matchAll(/\bimport\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) add(match[1], match[2]);
    for (const match of text.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g)) add(match[1], match[2]);
    return names;
};

/**
 * 常量的解析器：本檔案 → 匯入來源 → 全倉唯一。
 * @returns {(file: string, name: string) => string | null}
 */
const constantResolver = (root, files) => {
    const texts = new Map(files.map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
    const own = new Map([...texts].map(([file, text]) => [file, ownConstants(text)]));
    const imports = new Map([...texts].map(([file, text]) => [file, importedNames(root, file, text)]));
    const unique = new Map();
    const conflicted = new Set();
    for (const values of own.values()) {
        for (const [name, value] of values) {
            if (unique.has(name) && unique.get(name) !== value) conflicted.add(name);
            unique.set(name, value);
        }
    }
    for (const name of conflicted) unique.delete(name);
    const resolve = (file, name, seen = new Set()) => {
        if (seen.has(`${file}#${name}`)) return null;
        seen.add(`${file}#${name}`);
        const local = own.get(file)?.get(name);
        if (local !== undefined) return local;
        const imported = imports.get(file)?.get(name);
        if (imported && own.has(imported.from)) return resolve(imported.from, imported.name, seen);
        return unique.get(name) ?? null;
    };
    return { texts, resolve };
};

/** 一個鍵引數的寫法 → 鍵（或 `字首*`）；認不出返回 null。 */
const keyOf = (raw, file, resolve) => {
    const text = raw.trim();
    const literal = /^(['"])([^'"]*)\1$/.exec(text);
    if (literal) return literal[2];
    const template = /^`([^`$]*)(\$\{)?/.exec(text);
    if (template) return template[2] ? `${template[1]}*` : template[1];
    if (/^[A-Za-z_$][\w$]*$/.test(text)) return resolve(file, text);
    const prefixed = /^([A-Za-z_$][\w$]*)\s*\+/.exec(text);
    if (prefixed) {
        const prefix = resolve(file, prefixed[1]);
        return prefix === null ? null : `${prefix}*`;
    }
    return null;
};

const RENDERER_CALLS = [
    // 鍵在第一個引數。`storage()?.getItem`、`storage.getItem` 是各檔案對 localStorage 的本地包裝。
    /\b(?:localStorage|sessionStorage|storage(?:\(\))?)\??\.(?:getItem|setItem|removeItem)\(\s*([^,)]+)/g,
    /\b(?:getStoredBoolean|setStoredBoolean|getStoredString|setStoredString|removeStoredKey|useOneTimeHint)\(\s*([^,)]+)/g,
];
/** providerStorage：鍵是“平臺:鍵”。 */
const PROVIDER_CALL = /\b(?:readProviderSessionValue|writeProviderSessionValue|removeProviderSessionValue)\(\s*([^,)]+),\s*([^,)]+)/g;
/**
 * 渲染程序經 `window.electron.saveSettings(鍵, 值)` 寫進主程序 electron-store 的鍵：主程序那邊是通用的
 * `store.set(key, value)`，掃不出鍵名，只能在這裡認（2026-11-08 演習：#668 直接讀已有的 STAGE_MODE_SOURCE 被當成新鍵）。
 */
/**
 * 音源模組的同步頁面儲存（folium.sources.pageStore，落在 providerStorage 的同一個鍵）：`….pageStore(id).set(鍵, 值)`，
 * 或者先存進變數 `const store = folium.sources.pageStore(id)` 再 `store.get(鍵)`。id 是字面量或常量；認不出時，檔案在
 * sources/<目錄>/ 裡就用目錄名（內建音源的目錄名就是短音源 id，內建清單校驗管這一條）。
 */
const PAGE_STORE_CALL = /\bpageStore\(\s*([^)]*?)\s*\)\s*\.(?:get|set)\(\s*([^,)]+)/g;
const PAGE_STORE_BINDING = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[\w$.?]*pageStore\(\s*([^)]*?)\s*\)/g;
/** `name.get(鍵)` / `name.set(鍵, …)` for a variable that holds a page store. */
const pageStoreUses = name => new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\s*\\.(?:get|set)\\(\\s*([^,)]+)`, 'g');

/** 一個 pageStore 呼叫的音源 id：引數認得出就用它，否則用 sources/<目錄>/ 的目錄名。 */
const pageStoreSourceOf = (raw, file, resolve) => (
    (raw ? keyOf(raw, file, resolve) : null) ?? /^sources\/([^/]+)\//.exec(file)?.[1] ?? null
);

const MAIN_FROM_RENDERER_CALL = /\bsaveSettings\??\.?\(\s*([^,)]+)/g;
const MAIN_CALL = /\bstore\.(?:get|set|delete|has)\(\s*([^,)]+)/g;
/** 鍵的讀寫本身就在這些檔案裡（引數是變數），不當成鍵的出處。 */
const HELPER_FILES = new Set(['src/stores/storagePrimitives.ts', 'src/services/onlineMusic/providerStorage.ts', 'src/hooks/useOneTimeHint.ts']);

/**
 * @returns {string[]} 排好序的鍵，寫成 `web:鍵`、`provider:平臺:鍵`、`main:鍵`
 */
export function scanStorageKeys(root) {
    const { rendererFiles, mainFiles } = sideFiles(root);
    const { texts, resolve } = constantResolver(root, [...rendererFiles, ...mainFiles]);
    const keys = new Set();
    for (const file of rendererFiles) {
        if (HELPER_FILES.has(file)) continue;
        const text = texts.get(file);
        for (const pattern of RENDERER_CALLS) {
            for (const match of text.matchAll(pattern)) {
                const key = keyOf(match[1], file, resolve);
                if (key) keys.add(`web:${key}`);
            }
        }
        for (const match of text.matchAll(PROVIDER_CALL)) {
            const provider = keyOf(match[1], file, resolve);
            const key = keyOf(match[2], file, resolve);
            if (provider && key) keys.add(`provider:${provider}:${key}`);
        }
        for (const match of text.matchAll(PAGE_STORE_CALL)) {
            const source = pageStoreSourceOf(match[1], file, resolve);
            const key = keyOf(match[2], file, resolve);
            if (source && key) keys.add(`provider:${source}:${key}`);
        }
        for (const binding of text.matchAll(PAGE_STORE_BINDING)) {
            const source = pageStoreSourceOf(binding[2], file, resolve);
            if (!source) continue;
            for (const match of text.matchAll(pageStoreUses(binding[1]))) {
                const key = keyOf(match[1], file, resolve);
                if (key) keys.add(`provider:${source}:${key}`);
            }
        }
        for (const match of text.matchAll(MAIN_FROM_RENDERER_CALL)) {
            const key = keyOf(match[1], file, resolve);
            if (key) keys.add(`main:${key}`);
        }
    }
    for (const file of mainFiles) {
        for (const match of texts.get(file).matchAll(MAIN_CALL)) {
            const key = keyOf(match[1], file, resolve);
            if (key) keys.add(`main:${key}`);
        }
    }
    return [...keys].sort();
}

/** store 裡常見的本地包裝：`readStored(KEY)`、`writeStored(KEY, …)`、`readStoredFlag(KEY)`。 */
const STORE_HELPER_CALL = /\b(?:readStored\w*|writeStored\w*)\(\s*([^,)]+)/g;

/**
 * 幾個檔案各自讀寫的 localStorage 鍵（D511 用：外觀 store 的持久化欄位）。除了 scanStorageKeys 認的寫法，
 * 還認 store 檔案裡的本地包裝（readStored / writeStored），以及檔案裡定義的 `const …KEY… = '字面量'`。
 * @returns {Map<string, string[]>} 檔案 → 排好序的鍵
 */
export function storageKeysInFiles(root, files) {
    const { rendererFiles, mainFiles } = sideFiles(root);
    const all = [...rendererFiles, ...mainFiles];
    const { texts, resolve } = constantResolver(root, all);
    return new Map(files.map(file => {
        const text = texts.get(file) ?? '';
        const keys = new Set();
        for (const pattern of [...RENDERER_CALLS, STORE_HELPER_CALL]) {
            for (const match of text.matchAll(pattern)) {
                const key = keyOf(match[1], file, resolve);
                if (key) keys.add(key);
            }
        }
        for (const match of text.matchAll(/\bconst\s+[A-Z0-9_]*KEY[A-Z0-9_]*\s*=\s*(['"])([^'"]+)\1/g)) keys.add(match[2]);
        return [file, [...keys].sort()];
    }));
}
