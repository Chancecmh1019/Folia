#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINT_TARGETS, spawnEslint } from './run.mjs';
// dev/dedicatus/eslint/eslint.mjs
// 直接呼叫隔離環境裡的 ESLint，引數原樣轉交；沒給路徑時檢查 LINT_TARGETS。
//   npm run lint:fix -- src/foo.ts   自動修復（必須給路徑：全倉一修就是十幾萬處縮排和引號）
//   npm run lint:prune               刪掉抑制檔案裡已經修好的條目：見 prune.mjs（預設只看這次改過的檔案）
//   node dev/dedicatus/eslint/eslint.mjs src/foo.ts   只看一個檔案，原樣的 ESLint 輸出

/** 後面跟一個值的 ESLint 選項：這個值不是要檢查的路徑。 */
const OPTIONS_WITH_VALUE = new Set([
    '-c', '--config', '-f', '--format', '-o', '--output-file', '--rule', '--fix-type', '--max-warnings',
    '--cache-location', '--cache-strategy', '--suppressions-location', '--ignore-pattern', '--parser', '--parser-options',
    '--plugin', '--global', '--env', '--resolve-plugins-relative-to', '--rulesdir', '--ext', '--report-unused-disable-directives-severity',
    '--report-unused-inline-configs', '--stats', '--concurrency', '--flag', '--suppress-rule',
]);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2);

let hasPath = false;
for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (OPTIONS_WITH_VALUE.has(arg)) i += 1;
    else if (!arg.startsWith('-')) hasPath = true;
}

if (!hasPath && args.includes('--fix')) {
    console.error('[Dedicatus] --fix 要给路径（例如 npm run lint:fix -- src/foo.ts）：不给路径会把全仓十几万处旧风格一起改掉。');
    process.exitCode = 2;
} else {
    const result = spawnEslint(root, hasPath ? args : [...args, ...LINT_TARGETS]);
    process.exitCode = result.status ?? 1;
}
