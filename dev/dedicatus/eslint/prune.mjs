#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedFiles, resolveForkPoint } from './changed.mjs';
import { ensureRuntime } from './fixStyle.mjs';
import { LINT_TARGETS, isLintTarget, spawnEslint } from './run.mjs';
// dev/dedicatus/eslint/prune.mjs
// npm run lint:prune：修好舊違規以後，把 eslint-suppressions.json 裡記多了的條目刪掉（只刪不加），D002 讓跑的就是它。
// 預設只看這次改過的檔案（相對目標分支的分叉點，見 changed.mjs）：全倉跑一遍要 7 GB 記憶體，有的機器會 OOM。
// 已經不存在的檔案的條目 ESLint 總會一併刪掉。改了全倉都受影響的規則配置以後用 --all 全倉清一次。
//   npm run lint:prune                    只清這次改過的檔案
//   npm run lint:prune -- --all           全倉（要 7 GB 左右的記憶體）
//   npm run lint:prune -- --base <ref>    換目標分支

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function main(args) {
    let targets = LINT_TARGETS;
    if (!args.includes('--all')) {
        const point = resolveForkPoint(root, args);
        if ('error' in point) {
            console.error(point.error);
            console.error('[Dedicatus] 也可以用 npm run lint:prune -- --all 全仓清（要 7 GB 左右的内存）。');
            return 2;
        }
        targets = [...new Set(changedFiles(root, point.forkPoint).map(({ file }) => file).filter(isLintTarget))].sort();
        console.log(`[Dedicatus] 相对 ${point.base}（分叉点 ${point.forkPoint.slice(0, 9)}）改过 ${targets.length} 个代码文件，只清它们的抑制条目。`);
    }
    if (!ensureRuntime()) {
        console.error('[Dedicatus] ESLint 的隔离环境没装上，先手动跑 npm run lint:install。');
        return 2;
    }
    const file = path.join(root, 'eslint-suppressions.json');
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    // 沒有改過的程式碼檔案也跑一次（只給 package.json）：已經刪掉的檔案的條目照樣要清
    const result = spawnEslint(root, ['--prune-suppressions', ...(targets === LINT_TARGETS ? [] : ['--no-warn-ignored']), ...(targets.length > 0 ? targets : ['package.json'])], { capture: true });
    if (result.status === 2) {
        console.error(result.stderr || result.stdout || '[Dedicatus] ESLint 没跑起来。');
        return 2;
    }
    const after = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    console.log(after === before ? '[Dedicatus] 没有记多的条目。' : '[Dedicatus] 已删掉记多的抑制条目（eslint-suppressions.json），和代码一起提交。');
    return 0;
}

process.exitCode = main(process.argv.slice(2));
