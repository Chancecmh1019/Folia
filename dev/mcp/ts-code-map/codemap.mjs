#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaOf } from './format.mjs';
import { findBoundaryEdges } from '../../dedicatus/checks/boundaries.mjs';
import { buildModuleGraph } from './graph/modules.mjs';
// dev/mcp/ts-code-map/codemap.mjs

/**
 * 從編譯器推匯出的程式碼地圖生成器。
 *
 * 存在的理由：手維護的路徑表必然過期（這個儲存庫的 skill 裡曾同時存在 7 處死引用，
 * visualizer 模式清單也少了兩個）。地圖改成生成的之後，過期在結構上就不可能發生——
 * `codemap-sync` workflow 在 main 上重新生成，有 diff 就提交。
 *
 * 輸出必須是確定性的：所有集合都排序，否則每次 push 都會產生一個假的同步提交。
 *
 * 光排序還不夠——**精確計數本身就是噪聲源**。近 60 個 main 提交裡有 10 個是同步提交，
 * 因為任何一個新檔案都會動「區域分佈」的數字，任何一條 import 都會動「樞紐模組」的數字，
 * 而 15 名附近的計數密集到 28/28/28/27/26/26/26，隨便一改就換位。這些提交沒有一條
 * 傳達了「結構變了」，它們只是把計數器往前撥了一格。
 *
 * 所以這份檔案裡所有的量都**向下取整到 2 的冪**（`magnitude`），排序也按量級而不是精確值，
 * 名次因此不會因為相鄰兩個數字互換而抖動。要精確數字的場合本來就不該讀這份快照，
 * 該問 `cli.mjs`——它是按需查詢的，沒有被提交的問題。
 */

/**
 * 不超過 n 的最大 2 的冪。數量級是這份地圖唯一需要表達的精度：知道 `types.ts` 在 512 這一檔、
 * 而次高的樞紐在 64 這一檔，才是"改它波及面最大"的意思；534 和 533 的區別不是。
 */
const magnitude = n => (n < 1 ? 0 : 2 ** Math.floor(Math.log2(n)));

/**
 * 文本排序，按 UTF-16 碼元。**不能用 `localeCompare`**：它的結果取決於執行環境的 ICU
 * collation，中文區域名和英文區域名的相對順序在開發機（zh_CN）和 CI（ubuntu 預設）上是
 * 反的——`其他` / `types` 同檔時一臺機器排前一臺排後，於是每次 push 都被 CI 改回去，
 * 正好是這次要消掉的那種假同步提交。碼元序難看但在哪兒都一樣，這裡要的就是這個。
 *
 * 精確計數時代這個坑碰不到：兩個名字只要計數不同就輪不到比字串。改成按量級分檔之後
 * 平局變成常態，它才浮出來。
 */
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** 樞紐的門檻也取 2 的冪，和展示的檔位同一套刻度；當前落在這條線以上的有 11 個模組。 */
const HUB_MIN_DEPS = 32;

// 分層邊界規則與檢查在 dev/dedicatus（rules.mjs、checks/boundaries.mjs），這裡只取結果寫進地圖。

function collect(root) {
    const graph = buildModuleGraph(root);

    const areas = new Map();
    for (const file of graph.files) areas.set(areaOf(file), (areas.get(areaOf(file)) ?? 0) + 1);

    // 按量級排序、量級內按路徑：精確計數只用來選人和分檔，不參與排序，否則 37 和 36 互換
    // 就會重排整張表。也不再切前 N 名——名次在密集區抖得最厲害，門檻是穩定的，名次不是。
    const hubs = [...graph.reverse]
        .map(([file, deps]) => ({ file, tier: magnitude(deps.size), count: deps.size }))
        .filter(h => h.count >= HUB_MIN_DEPS)
        .sort((a, b) => b.tier - a.tier || byText(a.file, b.file));

    const SEP = String.fromCharCode(0);
    const registries = new Map();
    for (const key of graph.globEdges) {
        const [from, to] = key.split(SEP);
        if (!registries.has(from)) registries.set(from, []);
        registries.get(from).push(to);
    }

    const { violations, misplaced } = findBoundaryEdges(graph);

    return { areas, hubs, registries, violations, misplaced };
}

function render({ areas, hubs, registries, violations, misplaced }) {
    const out = [];
    out.push('# 程式碼地圖');
    out.push('');
    out.push('<!-- 這份檔案由 `npm run codemap` 生成，不要手改。CI 會重新生成並比對。 -->');
    out.push('');
    out.push('全部內容由 TypeScript 編譯器和模組圖推導，不是人工維護的清單。');
    out.push('想知道某個具體符號在哪，用 `node dev/mcp/ts-code-map/cli.mjs search \'{"query":"..."}\'`。');
    out.push('');
    out.push('檔案裡所有的量都只給**數量級**（向下取整到 2 的冪，寫作 `512+`），排序也按量級。');
    out.push('這是有意的：精確計數會讓每個新檔案、每條 import 都產生一次同步提交，而那些提交');
    out.push('沒有一條說明結構變了。要精確數字就問 `cli.mjs`，它是按需查詢、不進版本庫的。');
    out.push('');

    out.push('## 區域分佈');
    out.push('');
    out.push('| 區域 | 檔案數量級 |');
    out.push('| --- | --- |');
    const areaTiers = [...areas].map(([area, count]) => [area, magnitude(count)]);
    for (const [area, tier] of areaTiers.sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))) {
        out.push(`| ${area} | ${tier}+ |`);
    }
    out.push('');

    out.push('## 樞紐模組');
    out.push('');
    out.push(`被 ${HUB_MIN_DEPS} 個以上模組依賴的檔案。改動它們波及面最大，讀程式碼時也最值得先看。`);
    out.push('');
    out.push('| 被依賴量級 | 模組 |');
    out.push('| --- | --- |');
    for (const hub of hubs) out.push(`| ${hub.tier}+ | \`${hub.file}\` |`);
    out.push('');

    out.push('## 動態註冊點');
    out.push('');
    out.push('這些地方用 `import.meta.glob` 自動發現成員，**清單隨目錄變化，不要手寫**。');
    out.push('以下是當前的完整展開：');
    out.push('');
    for (const [registry, members] of [...registries].sort((a, b) => byText(a[0], b[0]))) {
        // 不寫成員數：清單就在下面，數一下就有，而寫出來等於每加一個成員都多改一行。
        out.push(`### \`${registry}\``);
        out.push('');
        for (const member of [...members].sort(byText)) out.push(`- \`${member}\``);
        out.push('');
    }

    out.push('## 分層邊界違規');
    out.push('');
    out.push('規則是人定的（見 `dev/dedicatus/rules.mjs`），拿真實的值匯入圖去比對；行首是 Dedicatus 的程式碼（`npm run dedicatus`）。');
    out.push('`import type` 不算——它在執行時不存在。');
    out.push('');
    if (violations.length === 0) {
        out.push('當前沒有違規。');
    } else {
        out.push('下面這些邊的依賴方向本身就是錯的：');
        out.push('');
        for (const v of violations) out.push(`- ${v.code} \`${v.from}\` → \`${v.to}\`  —— ${v.why}`);
    }
    out.push('');

    if (misplaced.length > 0) {
        out.push('### 目錄歸屬存疑');
        out.push('');
        out.push('這些邊命中了規則，但目標模組在執行時根本不含 UI（不傳遞依賴 react）。');
        out.push('依賴方向沒問題，是文件住在了 UI 目錄（`src/components/`、`src/library/` 的 suites / app）下面。修法是移動檔案，不是改依賴。');
        out.push('');
        for (const v of misplaced) out.push(`- D190 \`${v.from}\` → \`${v.to}\``);
        out.push('');
    }

    return `${out.join('\n')}\n`;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const outputPath = path.join(root, 'docs/CODEMAP.md');
const rendered = render(collect(root));

if (process.argv.includes('--check')) {
    const existing = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';
    if (existing === rendered) {
        console.log('docs/CODEMAP.md 是最新的。');
        process.exit(0);
    }
    console.error('docs/CODEMAP.md 與程式碼不一致。跑 `npm run codemap` 重新生成並提交。');
    process.exit(1);
}

fs.writeFileSync(outputPath, rendered);
console.log(`已寫入 docs/CODEMAP.md (${Buffer.byteLength(rendered)} 位元組)`);
