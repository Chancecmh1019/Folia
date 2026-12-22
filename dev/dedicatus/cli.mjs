#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModuleGraph } from '../mcp/ts-code-map/graph/modules.mjs';
import {
    BASELINE_FILE,
    ESLINT_SUPPRESSIONS_FILE,
    baselineGrowthWithTransfers,
    compareWithBaseline,
    migrateBaseline as migrateKeys,
    loadBaseline,
    migrateBaseline,
    migrateSuppressions,
    parseBaseline,
    saveBaseline,
} from './baseline.mjs';
import { checkBoundaries } from './checks/boundaries.mjs';
import { checkClosures } from './checks/closures.mjs';
import { checkCycles } from './checks/cycles.mjs';
import { checkFoliumApi } from './checks/foliumApi.mjs';
import { checkForeignCredentials } from './checks/foreignCredentials.mjs';
import { checkI18nKeys } from './checks/i18nKeys.mjs';
import { checkImportPins } from './checks/importPins.mjs';
import { checkModIntegration } from './checks/modIntegration.mjs';
import { checkPlatformNames } from './checks/platformNames.mjs';
import { checkRepoHygiene } from './checks/repoHygiene.mjs';
import { cachedReader } from './checks/sourceText.mjs';
import { checkStartupWeight } from './checks/startupWeight.mjs';
import { checkStoreCoupling } from './checks/storeCoupling.mjs';
import { checkSuiteEntries } from './checks/suiteEntries.mjs';
import { checkNotes, NOTE_APPROVALS_FILE, newNoteApprovals } from './checks/notes.mjs';
import { CODE_PATTERN, DEFAULT_MODE, codeInfo } from './codes.mjs';
import { addedFiles, movedLines, parseDiff, renames, withUntracked, writtenLines } from './diff.mjs';
import { diffFrom, extractTree, hasRef, resolveBase, showAt, untrackedFiles } from './git.mjs';
import { levelOf, printGithub, printJson, printText } from './report.mjs';
// dev/dedicatus/cli.mjs
// Dedicatus 的命令列入口（npm run dedicatus）。預設跑模組圖檢查（分層邊界、迴圈依賴）並和基線對賬；
// 有比較基點時再查基線有沒有變大（D001）和 `@note` 有沒有被動（D506）；--lint / --all 跑 ESLint。
//
//   npm run dedicatus                        文本輸出；本機有 origin/main 時自動拿它當比較基點
//   npm run dedicatus -- --base <ref>        指定比較基點（CI 傳 PR 合併提交的第一個父提交）
//   npm run dedicatus -- --no-base           不和任何分支比
//   npm run dedicatus -- --json              JSON（Aeolian 用）
//   npm run dedicatus -- --github            GitHub 注解 + job summary（CI 用）
//   npm run dedicatus -- --prune             刪掉基線裡已經修好的條目（只刪不加）
//   npm run dedicatus -- --migrate-renames   挪了檔案以後，把基線和 ESLint 抑制裡的舊路徑換成新路徑
//   npm run dedicatus -- --adopt-moved       拆檔案以後，把新檔案裡搬過去的舊違規登記進基線和抑制（CI 核對只是搬家）
//   npm run dedicatus -- --lint              只跑 ESLint
//   npm run dedicatus -- --all               模組圖檢查 + ESLint
//   npm run dedicatus -- --show-known        連基線內的已知問題一起列
//
// 模式：report 照常輸出但退出碼恆為 0；enforce 有新的 error 就退出 1。預設見 codes.mjs，--mode 或環境變數 DEDICATUS_MODE 覆蓋。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const AUTO_BASE = 'origin/main';

/** 當前生效的模式；引數解析之前出錯時按環境變數和預設值算。 */
let activeMode = process.env.DEDICATUS_MODE ?? DEFAULT_MODE;

function parseArgs(argv) {
    const options = { format: 'text', base: undefined, prune: false, migrate: false, adopt: false, lint: false, all: false, showKnown: false, mode: null };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--json') options.format = 'json';
        else if (arg === '--github') options.format = 'github';
        else if (arg === '--base') {
            options.base = argv[++i];
            if (!options.base) throw new Error('--base 後面要跟一個 git ref');
        } else if (arg === '--no-base') options.base = null;
        else if (arg === '--prune') options.prune = true;
        else if (arg === '--migrate-renames') options.migrate = true;
        else if (arg === '--adopt-moved') options.adopt = true;
        else if (arg === '--lint') options.lint = true;
        else if (arg === '--all') options.all = true;
        else if (arg === '--show-known') options.showKnown = true;
        else if (arg === '--mode') options.mode = argv[++i];
        else if (arg === '') continue;
        else throw new Error(`不認識的引數：${arg}`);
    }
    // --all 不論和 --lint 誰先誰後都是兩樣都跑；只有 --lint 時才只跑 ESLint。
    options.runGraph = options.all || !options.lint;
    options.runLint = options.all || options.lint;
    return options;
}

/** 比較基點和這次的 diff（含還沒 git add 的新檔案）。沒指定時本機有 origin/main 就用它。 */
function loadDiffContext(options) {
    const ref = options.base === undefined ? (hasRef(root, AUTO_BASE) ? AUTO_BASE : null) : options.base;
    if (!ref) return { base: null, files: [], written: null, moved: new Map(), renameMap: new Map(), newFiles: new Set(), touched: new Set() };
    const base = resolveBase(root, ref);
    const files = withUntracked(parseDiff(diffFrom(root, base)), untrackedFiles(root));
    const touched = new Set(files.flatMap(file => [file.oldPath, file.newPath]).filter(Boolean));
    return { base, files, written: writtenLines(files), moved: movedLines(files), renameMap: renames(files), newFiles: addedFiles(files), touched };
}

/** 工作區的檔案文本，一次執行裡每個檔案只讀一次（幾項檢查各自要讀一大片 src）。 */
const readWorkspace = cachedReader(root);

/**
 * 模組圖上的全部檢查：分層邊界、迴圈依賴、模組接入點、首屏重型包，以及登記表驅動的幾項（入口閉包 D114、點名檔案的
 * import 規矩 D201 / D208–D211、suite 入口 D309、store 之間的依賴 D313）。結果都能進基線。dir 是這張圖對應的程式碼目錄。
 */
const graphFindings = (graph, dir = root) => {
    const read = dir === root ? readWorkspace : cachedReader(dir);
    return [
        ...checkBoundaries(graph), ...checkCycles(graph), ...checkModIntegration(graph), ...checkStartupWeight(dir, graph),
        ...checkClosures(dir, graph, { read }), ...checkImportPins(dir, graph, { read }), ...checkSuiteEntries(dir, graph, { read }),
        ...checkStoreCoupling(graph),
    ];
};

/** 比較基點上的模組圖檢查結果（key 已按這次的改名換成新路徑），以及那時的基線。 */
const BASE_TREE_PATHS = ['src', 'electron', 'dev', 'test', 'shared', 'worker', 'api-ts', 'api'];
function baseGraphState(context) {
    const tree = extractTree(root, context.base, BASE_TREE_PATHS);
    try {
        const graph = buildModuleGraph(tree.dir);
        const keys = graphFindings(graph, tree.dir).map(finding => finding.key);
        return { findings: new Set(migrateKeys(keys, context.renameMap)), readOld: file => {
            const full = path.join(tree.dir, file);
            return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : showAt(root, context.base, file);
        }, cleanup: tree.cleanup };
    } catch (error) {
        tree.cleanup();
        throw error;
    }
}

/** 挪了檔案以後，把基線和 ESLint 抑制裡的舊路徑換成新路徑（不增不減）。 */
function migrateRenames(context) {
    if (!context.base) throw new Error('--migrate-renames 需要比較基點（--base <ref>，或本機有 origin/main）');
    if (context.renameMap.size === 0) {
        console.error('[Dedicatus] 和比較基點比沒有改名的檔案，不用遷移。');
        return;
    }
    saveBaseline(root, migrateBaseline(loadBaseline(root), context.renameMap));
    const suppressionsPath = path.join(root, ESLINT_SUPPRESSIONS_FILE);
    if (fs.existsSync(suppressionsPath)) {
        const raw = fs.readFileSync(suppressionsPath, 'utf8');
        const migrated = migrateSuppressions(JSON.parse(raw), context.renameMap);
        fs.writeFileSync(suppressionsPath, JSON.stringify(migrated, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
    }
    console.error(`[Dedicatus] 已按 ${context.renameMap.size} 個改名遷移 ${BASELINE_FILE} 和 ${ESLINT_SUPPRESSIONS_FILE}。`);
}

/** 拆檔案以後：把新檔案裡現有的違規登記進基線和 ESLint 抑制，再刪掉別處記多了的。只是搬家，CI 會按挪過來的行核對。 */
async function adoptMoved(context) {
    if (!context.base) throw new Error('--adopt-moved 需要比較基點（--base <ref>，或本機有 origin/main）');
    const files = [...context.newFiles];
    if (files.length === 0) {
        console.error('[Dedicatus] 和比較基點比沒有新建的檔案，不用登記。');
        return;
    }
    const graph = buildModuleGraph(root);
    const current = graphFindings(graph);
    const present = new Set(current.map(finding => finding.key));
    const adopted = current.filter(finding => context.newFiles.has(finding.file)).map(finding => finding.key);
    saveBaseline(root, [...loadBaseline(root).filter(key => present.has(key)), ...adopted]);
    const { adoptSuppressions, scopedLintTargets } = await import('./eslint/run.mjs');
    const linted = adoptSuppressions(root, files, scopedLintTargets(context.files));
    console.error(`[Dedicatus] 已登記 ${adopted.length} 條基線、${linted} 個檔案的 ESLint 抑制，並刪掉了記多的條目。`);
}

/** 比較基點上沒有某個記賬檔案時的提醒（warning，不阻斷）。 */
const staleBaseWarning = (base, file) => ({
    code: 'D004',
    level: 'warning',
    file,
    message: `比較基點 ${base.slice(0, 9)} 上還沒有 ${file}：基點可能太舊（本機先 git fetch 再跑，或者用 --base 指定），這次沒查它有沒有變大（D001）`,
    key: `D004:${file}:stale-base`,
});

/** 模組圖檢查：邊界 + 環，和基線對賬；有比較基點時再查基線增長與 @note。 */
function runGraphChecks(options, context) {
    const graph = buildModuleGraph(root);
    const findings = graphFindings(graph);
    const entries = loadBaseline(root);
    const comparison = compareWithBaseline(findings, entries);
    const baseState = context.base ? baseGraphState(context) : null;
    try {
        return finishGraphChecks(options, context, entries, comparison, baseState);
    } finally {
        baseState?.cleanup();
    }
}

function finishGraphChecks(options, context, entries, comparison, baseState) {
    // --prune 刪掉所有已經修好的條目，包括目標分支上就已經過期的；報 D002 時才只追究這次的。
    const allStale = [...comparison.stale];
    const baseText = context.base ? showAt(root, context.base, BASELINE_FILE) : null;
    const baseEntries = baseText === null ? null : parseBaseline(baseText);
    if (baseState) {
        // 目標分支上就已經有的問題不算這次的（目標分支自己的 CI 會報）。
        comparison.fresh = comparison.fresh.filter(finding => !baseState.findings.has(finding.key));
        if (baseEntries) {
            const staleAtBase = new Set(migrateKeys(baseEntries, context.renameMap).filter(key => !baseState.findings.has(key)));
            comparison.stale = comparison.stale.filter(key => !staleAtBase.has(key));
        }
    }

    if (options.prune && allStale.length > 0) {
        const stale = new Set(allStale);
        entries = entries.filter(key => !stale.has(key));
        saveBaseline(root, entries);
        console.error(`[Dedicatus] 已從 ${BASELINE_FILE} 刪掉 ${allStale.length} 條已經修好的條目。`);
        comparison.stale = [];
    }

    const fresh = [...comparison.fresh];
    for (const key of comparison.stale) {
        fresh.push({ code: 'D002', file: BASELINE_FILE, message: `已經修好、但還在基線裡：${key}（跑 npm run dedicatus -- --prune；挪了檔案的話跑 --migrate-renames）`, key: `D002:${key}` });
    }
    for (const key of comparison.unknown) {
        fresh.push({ code: 'D003', file: BASELINE_FILE, message: `基線條目的程式碼不存在或已廢棄：${key}`, key: `D003:${key}` });
    }

    // 7xx（單測讀檔案、形式化模型、規則文件）只讀工作區，不進基線，有沒有比較基點都查。
    fresh.push(...checkRepoHygiene(root));
    // 平臺點名的行數（D123）和 t() 的字面量鍵（D448）同樣只讀工作區、不進基線。--prune 順帶把 D123 登記表裡偏高的數字降下來。
    fresh.push(...checkPlatformNames(root, { prune: options.prune, read: readWorkspace }), ...checkI18nKeys(root, { read: readWorkspace }));

    if (context.base) {
        // 基點上沒有基線檔案：基點太舊（本機的 origin/main 沒 fetch），D001 沒法查，要明說而不是悄悄跳過（2026-11-08 雲端實測）
        if (baseEntries === null) fresh.push(staleBaseWarning(context.base, BASELINE_FILE));
        const { growth } = baselineGrowthWithTransfers(entries, baseEntries, context.renameMap, context.newFiles);
        for (const key of growth) {
            fresh.push({ code: 'D001', file: BASELINE_FILE, message: `基線新增了條目：${key}（基線只減不增，修掉違規而不是登記它）`, key: `D001:${key}` });
        }
        const readBase = baseState?.readOld ?? (file => showAt(root, context.base, file));
        const readCurrent = file => (fs.existsSync(path.join(root, file)) ? fs.readFileSync(path.join(root, file), 'utf8') : null);
        const noteApprovals = newNoteApprovals(readCurrent(NOTE_APPROVALS_FILE), showAt(root, context.base, NOTE_APPROVALS_FILE));
        fresh.push(...checkNotes(context.files, readBase, noteApprovals));
        fresh.push(...checkForeignCredentials(context.files));
        fresh.push(...checkFoliumApi(context.files, { readBase, readCurrent }));
    }

    return { fresh, known: comparison.known };
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    activeMode = options.mode ?? activeMode;
    if (!['report', 'enforce'].includes(activeMode)) throw new Error(`模式只能是 report 或 enforce，收到 ${activeMode}`);

    const context = loadDiffContext(options);
    if (options.migrate) {
        migrateRenames(context);
        return;
    }
    if (options.adopt) {
        await adoptMoved(context);
        return;
    }

    const fresh = [];
    const known = [];
    if (options.runGraph) {
        const graph = runGraphChecks(options, context);
        fresh.push(...graph.fresh);
        known.push(...graph.known);
    }
    if (options.runLint) {
        const { runEslint } = await import('./eslint/run.mjs');
        const lint = await runEslint(root, context);
        fresh.push(...lint.fresh);
        known.push(...lint.known);
    }

    for (const finding of fresh) {
        if (!CODE_PATTERN.test(finding.code) || !codeInfo(finding.code)) {
            throw new Error(`檢查產生了未登記的程式碼 ${finding.code}（${finding.file}）：先在 codes.mjs 登記`);
        }
    }

    const hasError = fresh.some(finding => levelOf(finding) === 'error');
    const exitCode = activeMode === 'enforce' && hasError ? 1 : 0;
    const result = { mode: activeMode, base: context.base, fresh, known, knownCount: known.length, exitCode };
    if (options.format === 'json') printJson(result);
    else if (options.format === 'github') printGithub(result);
    else printText(result, { showKnown: options.showKnown });
    process.exitCode = exitCode;
}

main().catch(error => {
    // 工具自己壞了（引數、配置、基線檔案格式、找不到比較基點、ESLint 沒跑完或沒裝）：D004，退出碼 2，不能顯示成“通過”
    // （2026-11-08 雲端實測：被 OOM 殺掉的 lint 只留一條 D004，退出碼卻是 0，代理以為過了）。
    // 只有 GitHub Actions 上的 report 模式例外：模組圖檢查在必需的 “Run unit tests” 任務裡，工具自己的故障不擋 PR，註解照樣標紅。
    const text = String(error?.message ?? error);
    console.error(`[Dedicatus] D004 配置或執行出錯：${text}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=D004::${text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
    process.exitCode = process.env.GITHUB_ACTIONS && activeMode === 'report' ? 0 : 2;
});
