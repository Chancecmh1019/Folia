#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLINT_RULE_CODES } from '../codes.mjs';
import { changedFiles, resolveForkPoint } from './changed.mjs';
import { isLintTarget, readSuppressions, spawnEslint } from './run.mjs';
// dev/dedicatus/eslint/fixStyle.mjs
// npm run lint:fix-style：把這次改過的檔案的排版（縮排、引號、換行……）自動修好，開 PR 前跑一次。
// - 改過的檔案：相對目標分支的分叉點，含沒提交的改動和新檔案（目標分支怎麼找見 changed.mjs）；--base <ref> 可換；
// - 檔案本來就是舊風格的（抑制檔案裡記著某條風格規則）：只修沒記舊賬的那幾條，記了的不動，和 CI 只追究沒記舊賬的規則一致；
//   不然整個檔案會被重排，PR 的 diff 會很難看。改了名的檔案按改名前的路徑找舊賬；
// - 只做排版類修復（--fix-type layout）：只動空白和標點，不改程式碼的意思。剩下的問題要自己改，跑 npm run lint 看；
// - ESLint 的隔離環境（dev/dedicatus/lint）沒裝時先裝。

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** 風格類規則（D430–D432）：能自動修的只有它們。 */
const STYLE_RULES = Object.keys(ESLINT_RULE_CODES).filter(rule => /^D43[0-2]$/.test(ESLINT_RULE_CODES[rule]));

/**
 * 要修的檔案，按“哪些風格規則記著舊賬、這次不修”分組。全部風格規則都記著舊賬的檔案跳過。
 * @param {{ file: string, from?: string }[]} changed 改過的檔案（儲存庫相對路徑，正斜槓）；from 是改名前的路徑
 * @param {Record<string, Record<string, { count: number }>>} suppressions eslint-suppressions.json
 * @returns {{ groups: { files: string[], keep: string[] }[], skipped: string[] }} keep：這一組不修的規則
 */
export function pickStyleFixTargets(changed, suppressions) {
    const seen = new Set();
    const byKeep = new Map();
    const skipped = [];
    for (const { file, from } of [...changed].sort((a, b) => a.file.localeCompare(b.file))) {
        if (!isLintTarget(file) || seen.has(file)) continue;
        seen.add(file);
        const recorded = rule => Number(suppressions[file]?.[rule]?.count ?? 0) > 0 || (from !== undefined && Number(suppressions[from]?.[rule]?.count ?? 0) > 0);
        const keep = STYLE_RULES.filter(recorded);
        if (keep.length === STYLE_RULES.length) {
            skipped.push(file);
            continue;
        }
        const key = keep.join(',');
        if (!byKeep.has(key)) byKeep.set(key, { files: [], keep });
        byKeep.get(key).files.push(file);
    }
    return { groups: [...byKeep.values()], skipped };
}

/** ESLint 的隔離環境沒裝時先裝。 */
export const ensureRuntime = () => {
    if (fs.existsSync(path.join(root, 'dev/dedicatus/lint/node_modules/eslint'))) return true;
    console.log('[Dedicatus] 先装 ESLint 的隔离环境（npm run lint:install，第一次要一会儿）…');
    const result = spawnSync('npm', ['run', 'lint:install'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
    return result.status === 0;
};

function main(args) {
    const point = resolveForkPoint(root, args);
    if ('error' in point) {
        console.error(point.error);
        return 2;
    }
    const { base, forkPoint } = point;
    const changed = changedFiles(root, forkPoint);
    const { groups, skipped } = pickStyleFixTargets(changed, readSuppressions(root));
    const targets = groups.flatMap(group => group.files);
    console.log(`[Dedicatus] 相对 ${base}（分叉点 ${forkPoint.slice(0, 9)}）改过 ${changed.length} 个文件，其中 ${targets.length} 个代码文件要看排版。`);
    if (skipped.length > 0) console.log(`[Dedicatus] 跳过 ${skipped.length} 个旧风格的文件（风格旧账都还记着，不追究；整文件重排会让 diff 很难看）：${skipped.join('、')}`);
    if (targets.length === 0) return 0;
    if (!ensureRuntime()) {
        console.error('[Dedicatus] ESLint 的隔离环境没装上，先手动跑 npm run lint:install。');
        return 2;
    }
    const before = new Map(targets.map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
    const fixedSoFar = () => targets.filter(file => fs.readFileSync(path.join(root, file), 'utf8') !== before.get(file));
    let remaining = 0;
    for (const { files, keep } of groups) {
        // 記著舊賬的風格規則這一組不修；結果用 JSON 收起來不列印：剩下的不是排版問題，混在這裡看不清
        const off = keep.flatMap(rule => ['--rule', JSON.stringify({ [rule]: 'off' })]);
        const result = spawnEslint(root, [
            '--fix', '--fix-type', 'layout', '--no-warn-ignored', '--pass-on-unpruned-suppressions', ...off, '-f', 'json', ...files,
        ], { capture: true });
        if (result.status === 2 || !result.stdout) {
            console.error(result.stderr || '[Dedicatus] ESLint 没跑起来。');
            const fixed = fixedSoFar();
            if (fixed.length > 0) console.error(`[Dedicatus] 出错之前已经修好了这些文件的排版：${fixed.join('、')}`);
            return 2;
        }
        remaining += JSON.parse(result.stdout).reduce((sum, entry) => sum + entry.errorCount + entry.warningCount, 0);
    }
    const fixed = fixedSoFar();
    console.log(fixed.length > 0
        ? `[Dedicatus] 修好了 ${fixed.length} 个文件的排版（只动了空白和标点）：${fixed.join('、')}`
        : '[Dedicatus] 排版本来就没问题，什么都没改。');
    if (remaining > 0) console.log(`[Dedicatus] 这些文件还有 ${remaining} 个问题不是排版、不能自动修，跑 npm run lint 看。`);
    return 0;
}

const isEntry = () => {
    try {
        return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
    } catch {
        return false;
    }
};

if (isEntry()) process.exitCode = main(process.argv.slice(2));
