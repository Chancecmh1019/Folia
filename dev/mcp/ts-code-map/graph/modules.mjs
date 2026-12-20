import fs from 'node:fs';
import path from 'node:path';
import { listFiles } from '../files.mjs';
import { scanModuleSpecifiers } from './specifiers.mjs';
// dev/mcp/ts-code-map/graph/modules.mjs

/**
 * 模組依賴圖。
 *
 * 每次呼叫都整個重建，不做快取也不落盤：全倉約 3500 個檔案按詞掃一遍 import 約 0.3s（冷啟動約 0.4s），
 * 比任何失效策略都便宜，而且**結構上不可能過期** —— 擺脫手維護索引正是這個 server 的目的。
 */

const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const RESOLVE_ORDER = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];
/**
 * Vite 的 `import.meta.glob('./x/*.ts')`。visualizer 模式、background、dev probe 全靠它自動註冊，
 * 不展開的話依賴圖會在 registry 這裡整個斷掉——而這正是最需要看清依賴的地方。
 */
const GLOB_CALL = /import\.meta\.glob(?:<[^>]*>)?\(\s*(\[[^\]]*\]|['"][^'"]+['"])/g;

/**
 * UI 層的種子。值匯入了這些包就是 UI 模組，由此沿依賴邊向上傳染。
 * 用途：分層檢查不能只看路徑——`components/visualizer/colorMix.ts` 零依賴純數學，
 * 住在 components 下面不代表它是 UI。
 */
const UI_PACKAGES = /^(react|react-dom)(\/|$)/;
export const edgeKey = (from, to) => `${from}\u0000${to}`;

/**
 * 儲存庫裡的別名（tsconfig paths 與 vite alias 一致）：`@` -> `src`；音源模組共用的純函式包 `@folia/folium-source-kit`
 * 與宿主的匿名歌詞保底包 `@folia/lyric-fallback` 只從入口取（packages/<包>/src/index.ts），所以整個說明符就是鍵，不帶子路徑。
 */
const ALIAS = {
    '@/': 'src/',
    '@folia/folium-source-kit': 'packages/folium-source-kit/src/index',
    '@folia/lyric-fallback': 'packages/lyric-fallback/src/index',
};

const addEdge = (map, from, to) => {
    if (!map.has(from)) map.set(from, new Set());
    map.get(from).add(to);
};

function resolveSpecifier(spec, fromFile, fileSet) {
    let base;
    if (spec.startsWith('.')) {
        base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
    } else {
        const alias = Object.keys(ALIAS).find(prefix => (prefix.endsWith('/') ? spec.startsWith(prefix) : spec === prefix));
        if (!alias) return null; // 裸包名 = 外部依賴，不進圖
        base = ALIAS[alias] + spec.slice(alias.length);
    }

    for (const suffix of RESOLVE_ORDER) {
        const candidate = base + suffix;
        if (fileSet.has(candidate)) return candidate;
    }
    // `./x.js` 在 bundler 解析下常常實際指向 `./x.ts`
    const swapped = base.replace(/\.(js|mjs|cjs)$/, '');
    if (swapped !== base) {
        for (const suffix of RESOLVE_ORDER) {
            if (fileSet.has(swapped + suffix)) return swapped + suffix;
        }
    }
    return null;
}

/** 把 glob 模式轉成正則。只需支援 `*`（不跨目錄）和 `**`（跨目錄）。 */
function globToRegExp(pattern) {
    let out = '';
    for (let i = 0; i < pattern.length; i++) {
        const char = pattern[i];
        if (char === '*') {
            if (pattern[i + 1] === '*') { out += '.*'; i++; if (pattern[i + 1] === '/') i++; }
            else out += '[^/]*';
        } else if (char === '.') out += '\\.';
        else if ('+?^${}()|[]\\'.includes(char)) out += `\\${char}`;
        else out += char;
    }
    return new RegExp(`^${out}$`);
}

/** 展開一個檔案裡的所有 import.meta.glob，返回它實際會拉進來的檔案。 */
function resolveGlobs(text, fromFile, files) {
    const targets = [];
    GLOB_CALL.lastIndex = 0;
    let match;
    while ((match = GLOB_CALL.exec(text)) !== null) {
        const raw = match[1];
        const patterns = raw.startsWith('[')
            ? [...raw.matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1])
            : [raw.slice(1, -1)];
        for (const pattern of patterns) {
            if (pattern.startsWith('!')) continue;
            const base = pattern.startsWith('.')
                ? path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), pattern))
                : pattern.replace(/^\//, '');
            const re = globToRegExp(base);
            for (const candidate of files) {
                if (candidate !== fromFile && re.test(candidate)) targets.push(candidate);
            }
        }
    }
    return targets;
}

export function buildModuleGraph(root) {
    const tracked = listFiles(root).filter(f => SOURCE_EXT.test(f));
    const fileSet = new Set(tracked);

    const forward = new Map();
    const reverse = new Map();
    const typeOnly = new Set();
    const globEdges = new Set();
    const uiSeeds = new Set();
    const dynamic = new Set();
    let unresolved = 0;

    for (const file of tracked) {
        let text;
        try {
            text = fs.readFileSync(path.join(root, file), 'utf8');
        } catch {
            continue;
        }
        // `import type { X } from` 只在編譯期存在，執行時沒有這條依賴，不該和值匯入混為一談。
        // 動態 import() 在依賴上同樣成立，但只有靜態那條是**急切**的：動態的那條由 bundler 切成獨立 chunk，
        // 不進首屏。區分它才能回答「這個模組開機要拉多少」。
        // 一對檔案之間全是 `import type`（型別位置的 import() 也算）才算僅型別：同一個模組既 `import type`
        // 又值匯入（含動態 import()、glob）很常見，那條邊在執行時照樣成立，標成僅型別的話分層檢查和 UI 傳染都會跳過它。
        // `dynamic` 同理只標“全是動態 import()”的邊：同一個模組另有靜態值匯入（或經 glob 急切拉進來）時，
        // 這條邊在載入期照樣執行，迴圈依賴檢查（dev/dedicatus/checks/cycles.mjs）不能把它當成懶載入跳過。
        const valueTargets = new Set();
        const eagerTargets = new Set();
        for (const { specifier: spec, typeOnly: isTypeImport, dynamic: isDynamic } of scanModuleSpecifiers(text, file)) {
            if (UI_PACKAGES.test(spec) && !isTypeImport) uiSeeds.add(file);
            const target = resolveSpecifier(spec, file, fileSet);
            if (!target) {
                if (spec.startsWith('.') || spec.startsWith('@/')) unresolved++;
                continue;
            }
            if (target === file) continue;
            addEdge(forward, file, target);
            addEdge(reverse, target, file);
            if (isTypeImport) typeOnly.add(edgeKey(file, target));
            else {
                valueTargets.add(target);
                if (!isDynamic) eagerTargets.add(target);
            }
            if (isDynamic) dynamic.add(edgeKey(file, target));
        }

        for (const target of resolveGlobs(text, file, tracked)) {
            addEdge(forward, file, target);
            addEdge(reverse, target, file);
            globEdges.add(edgeKey(file, target));
            valueTargets.add(target);
            // 儲存庫裡的 import.meta.glob 都是 eager 的，按急切載入算。
            eagerTargets.add(target);
        }
        for (const target of valueTargets) typeOnly.delete(edgeKey(file, target));
        for (const target of eagerTargets) dynamic.delete(edgeKey(file, target));
    }

    return { files: tracked, fileSet, forward, reverse, typeOnly, dynamic, globEdges, uiSeeds, unresolved };
}

/** 從一組起點沿 forward 或 reverse 走 depth 層，返回 rel -> 命中層數。 */
export function closure(graph, starts, direction, depth) {
    const edges = direction === 'reverse' ? graph.reverse : graph.forward;
    const seen = new Map();
    let frontier = [...starts];
    for (let level = 1; level <= depth && frontier.length > 0; level++) {
        const next = [];
        for (const node of frontier) {
            for (const neighbour of edges.get(node) ?? []) {
                if (seen.has(neighbour) || starts.includes(neighbour)) continue;
                seen.set(neighbour, level);
                next.push(neighbour);
            }
        }
        frontier = next;
    }
    return seen;
}
