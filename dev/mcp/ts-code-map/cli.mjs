#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { listFiles, lastListSource } from './files.mjs';
import { resolveTsgoExe } from './lsp/exePath.mjs';
import { runMain } from './mcpClient.mjs';
// dev/mcp/ts-code-map/cli.mjs

/**
 * 不帶 MCP 客戶端也能調這些工具。
 *
 *   node dev/mcp/ts-code-map/cli.mjs list
 *   node dev/mcp/ts-code-map/cli.mjs doctor
 *   node dev/mcp/ts-code-map/cli.mjs find_symbol '{"query":"buildHomeModel"}'
 */

const [, , toolName, argsJson] = process.argv;

if (!toolName || toolName === '--help' || toolName === '-h') {
    console.log(`用法: node dev/mcp/ts-code-map/cli.mjs <tool|list|doctor> [JSON 引數]

  list    列出全部工具和說明
  doctor  檢查環境（tsgo 二進位制、git、rg），排查工具異常時先跑這個`);
    process.exit(toolName ? 0 : 2);
}

/** 環境自檢。工具行為異常時，先確認是環境問題還是程式碼問題。 */
function doctor() {
    const root = process.cwd();
    const probe = (label, fn) => {
        try {
            console.log(`  ✓ ${label}: ${fn()}`);
            return true;
        } catch (error) {
            console.log(`  ✗ ${label}: ${error.message}`);
            return false;
        }
    };

    console.log('ts-code-map 環境檢查\n');
    const tsgoOk = probe('tsgo 二進位制', () => resolveTsgoExe(root));
    const gitOk = probe('git', () => execFileSync('git', ['--version'], { encoding: 'utf8', timeout: 5000 }).trim());
    const rgOk = probe('ripgrep', () => execFileSync('rg', ['--version'], { encoding: 'utf8', timeout: 5000 }).split('\n')[0]);

    // 分開報總數和原始檔數：程式碼地圖只統計原始檔，兩個數字對不上會讓人以為清單錯了。
    const files = listFiles(root);
    const sources = files.filter(file => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file)).length;
    console.log(`  · 檔案清單: ${files.length} 個（其中源文件 ${sources} 個，來源 ${lastListSource()}）`);

    // 只報當前真實受影響的能力。原先這裡無條件列印三條「不可用會怎樣」，全綠時讀起來像三條故障。
    const problems = [];
    if (!tsgoOk) problems.push('tsgo 找不到 → 所有工具都用不了。跑 npm install 重灌 typescript。');
    if (!gitOk) problems.push('git 不可用 → change_context 用不了；檔案清單已退回檔案系統掃描，可能混進建置產物。');
    if (!rgOk) problems.push('rg 不可用 → search 的全文兜底改用純 JS 搜索，只是慢一些，結果一致。');

    if (problems.length === 0) {
        console.log('\n環境正常，全部工具可用。');
        return true;
    }
    console.log('\n需要處理：');
    for (const problem of problems) console.log(`  - ${problem}`);
    // 只有 tsgo 缺失是致命的，另外兩個都有退路——退出碼要能區分，便於指令碼判斷。
    return tsgoOk;
}

if (toolName === 'doctor') {
    process.exit(doctor() ? 0 : 1);
}

let args = {};
if (argsJson) {
    try {
        args = JSON.parse(argsJson);
    } catch (error) {
        console.error(`引數不是合法 JSON: ${argsJson}\n  ${error.message}`);
        process.exit(2);
    }
}

await runMain(async client => {
    if (toolName === 'list') {
        const { result } = await client.request('tools/list', {});
        for (const tool of result.tools) console.log(`${tool.name}\n  ${tool.description}\n`);
        return;
    }
    const { text, isError } = await client.callTool(toolName, args);
    console.log(text);
    if (isError) throw new Error('工具返回錯誤（見上）');
});
