import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
// dev/mcp/ts-code-map/lsp/exePath.mjs

/**
 * 定位 TypeScript 7 的原生 Go 二進位制。
 *
 * 邏輯照抄 node_modules/typescript/lib/getExePath.js —— 那個檔案沒有出現在 typescript 的
 * exports map 裡，import 不進來，只能復刻。二進位制隨平臺分包釋出，名字固定是 tsc（不是 tsgo，
 * 釋出包的 bin 名決定的）。
 */
export function resolveTsgoExe(root) {
    const require = module.createRequire(path.join(root, 'package.json'));
    const platformPackage = `@typescript/typescript-${process.platform}-${process.arch}`;

    let exeDir;
    try {
        exeDir = path.join(path.dirname(require.resolve(`${platformPackage}/package.json`)), 'lib');
    } catch {
        throw new Error(
            `找不到 ${platformPackage}。要麼當前平臺不受支援，要麼 node_modules 裡缺這個包（先跑 npm install）。`,
        );
    }

    let exe = path.join(exeDir, 'tsc');
    if (process.platform === 'win32') {
        exe += '.exe';
        // Windows 的 MAX_PATH 是 260；接近上限時要切到擴充套件長度路徑語法。
        if (exe.length >= 248) exe = `\\\\?\\${exe}`;
    }

    if (!fs.existsSync(exe)) {
        throw new Error(`二進位制不存在：${exe}`);
    }
    return exe;
}
