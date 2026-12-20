import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAL_MODELS, FORMAL_MODEL_DIR, FORMAL_MODEL_SUFFIX } from '../dedicatus/formalModels.mjs';
import { resolveBase } from '../dedicatus/git.mjs';
import { buildModuleGraph, edgeKey } from '../mcp/ts-code-map/graph/modules.mjs';
import { selectChangedModels } from './selectChangedModels.mjs';
// dev/formal/changedModels.mjs
// `npm run test:formal:changed [-- <ref>] [--dry-run]`：只跑被改動波及的形式模型。
// 改動 = <ref>（預設 origin/main）和 HEAD 的合併基點到工作區的 diff，加上還沒 git add 的新檔案。
// 先列印選了哪些模型、各自為什麼，再交給 vitest；什麼都沒選中就說明原因、正常退出。CI 照舊跑全量 `npm run test:formal`。
//
// 沒用 vitest 自帶的 `--changed`：它看不到 createRequire 載入的 .cjs，不認登記表，
// 選不出來時說不出為什麼，一個都沒選中時還要另加 --passWithNoTests；模組圖用程式碼地圖那份（全倉約 0.3s）。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const git = args => execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
}).split('\n').filter(Boolean);

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const ref = args.find(arg => !arg.startsWith('--')) ?? 'origin/main';

let base;
try {
    base = resolveBase(root, ref);
} catch (error) {
    console.error(error.message);
    process.exit(2);
}

// --no-renames：改名的檔案新舊兩個名字都算改動。
const changed = [...new Set([
    ...git(['diff', '--name-only', '--no-renames', base]),
    ...git(['ls-files', '--others', '--exclude-standard']),
])];

const graph = buildModuleGraph(root);
const models = graph.files.filter(file => file.startsWith(FORMAL_MODEL_DIR) && file.endsWith(FORMAL_MODEL_SUFFIX)).sort();
const { all, selected } = selectChangedModels({
    changed,
    models,
    registry: FORMAL_MODELS,
    forward: graph.forward,
    isTypeOnly: (from, to) => graph.typeOnly.has(edgeKey(from, to)),
    modelDir: FORMAL_MODEL_DIR,
    modelSuffix: FORMAL_MODEL_SUFFIX,
});

console.log(`比较基点 ${ref}（${base.slice(0, 9)}），改动 ${changed.length} 个文件。`);
let filters;
if (all) {
    console.log(`全跑 ${models.length} 个模型：${all}。`);
    filters = [FORMAL_MODEL_DIR];
} else if (selected.length === 0) {
    console.log(changed.length === 0
        ? '没有改动，不跑模型。'
        : '没有模型被波及：改动的文件不在任何模型的导入闭包里，也不是登记表里的模块。');
    process.exit(0);
} else {
    console.log(`选中 ${selected.length}/${models.length} 个模型：`);
    for (const { model, reasons } of selected) {
        console.log(`  ${model}`);
        for (const reason of reasons) console.log(`    - ${reason}`);
    }
    filters = selected.map(entry => entry.model);
}

if (dryRun) process.exit(0);

const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitest, 'run', '-c', 'vitest.config.ts', ...filters], { cwd: root, stdio: 'inherit' });
process.exit(result.status ?? 1);
