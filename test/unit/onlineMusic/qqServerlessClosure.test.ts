import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qqServerlessClosure.test.ts
// 三條部署 gate，都是為了避免「CI 綠 + 生產 404 / 部署被拒」這類只在真平臺才暴露的問題：
//   2. `./serverless` 的依賴閉包必須零 npm 包、零 `node:*`。
//      Cloudflare 可以靠 `nodejs_compat` 容忍 node 內建，previous host Edge 沒有對應開關，
//      閉包一旦混進 `node:*` 就是部署階段直接被拒 —— 那是最貴的發現時機。
//   3. 閉包裡的 `process.env.*` 必須由 Wrangler 編譯期 define 消掉；否則 bundle 會成功、
//      但 workerd 在初始化模組時才因 `process is not defined` 崩掉。

const repoRoot = path.resolve(__dirname, '../../..');
const packageRoot = path.join(repoRoot, 'node_modules/@yakult-green-tea/qq-music-api/dist-esm/src');
const serverlessEntry = path.join(packageRoot, 'serverless/index.js');
// Durable Object 從這條子路徑取得 MQTT 監聽器。根匯出 import 時會啟動 Koa server，Worker
// 碰不得，所以它必須是獨立入口 —— 也就必須獨立受同一套閉包約束。
const mqttEntry = path.join(packageRoot, 'serverless/mqtt.js');

// 靜態、有 `.js` 字尾的 ESM 產物，所以直接走匯入圖比起過一遍 bundler 更可靠：
// `--external` / alias 成空模組 / 改 dynamic import 都能騙過 bundler 的 metafile，騙不過這裡。
const IMPORT_SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*)['"]([^'"]+)['"]/g;
const PROCESS_ENV_REFERENCE = /\bprocess\.env\.([A-Z0-9_]+)/g;
const BUFFER_REFERENCE = /\bBuffer\s*(?:\.|\()/;

/** 從入口出發遍歷相對匯入，回傳（已訪問檔案, 非相對 specifier 集合）。 */
function walkImportGraph(entry: string): { files: string[]; external: string[] } {
    const seen = new Set<string>();
    const external = new Set<string>();
    const queue = [entry];

    while (queue.length > 0) {
        const current = queue.pop() as string;
        if (seen.has(current) || !existsSync(current)) continue;
        seen.add(current);

        const source = readFileSync(current, 'utf8');
        for (const [, specifier] of source.matchAll(IMPORT_SPECIFIER)) {
            if (specifier.startsWith('.')) {
                queue.push(path.resolve(path.dirname(current), specifier));
            } else {
                external.add(specifier);
            }
        }
    }

    return { files: [...seen], external: [...external] };
}

describe('QQ serverless deployment gates', () => {
    it.each([
        ['serverless', serverlessEntry],
        ['mqtt', mqttEntry],
    ])('reaches no npm package and no node builtin from the %s entry', (_name, entry) => {
        expect(existsSync(entry)).toBe(true);

        const { files, external } = walkImportGraph(entry);

        // 閉包不為空才說明遍歷真的走通了，否則這條 gate 會安靜地永遠為綠。
        expect(files.length).toBeGreaterThan(1);
        // 非相對匯入一個都不該有：既沒有 npm 包（Workers 裝不到），也沒有 `node:*`
        // （Cloudflare 能靠 nodejs_compat 容忍，previous host Edge 會在部署階段直接拒收）。
        expect(external).toEqual([]);
    });

    it('defines every process.env reference before Cloudflare evaluates the bundle', () => {
        const { files } = walkImportGraph(serverlessEntry);
        files.push(...walkImportGraph(mqttEntry).files);
        const references = new Set<string>();
        for (const file of files) {
            const source = readFileSync(file, 'utf8');
            for (const [, name] of source.matchAll(PROCESS_ENV_REFERENCE)) {
                references.add(`process.env.${name}`);
            }
        }

        const wranglerConfig = JSON.parse(readFileSync(path.join(repoRoot, 'wrangler.jsonc'), 'utf8')) as {
            define?: Record<string, string>;
        };
        const uncovered = [...references].filter(reference => !(reference in (wranglerConfig.define ?? {})));

        expect(references.size).toBeGreaterThan(0);
        expect(uncovered).toEqual([]);
    });

    it('installs the Buffer global the Cloudflare QQ request path needs', async () => {
        // MQTT codec 也是純 Buffer 的，而 Durable Object 與入口同在一個 bundle、同一個 isolate，
        // 所以 worker/bufferGlobal.ts 裝上的全域性同時管住了兩條路徑。worker/index.ts 隨入口載入它由 D114 查
        // （dev/dedicatus/closures.mjs）。
        const { files } = walkImportGraph(serverlessEntry);
        files.push(...walkImportGraph(mqttEntry).files);
        expect(files.some(file => BUFFER_REFERENCE.test(readFileSync(file, 'utf8')))).toBe(true);

        const holder = globalThis as { Buffer?: unknown };
        const original = holder.Buffer;
        let installed: unknown;
        delete holder.Buffer;
        try {
            vi.resetModules();
            await import('../../../worker/bufferGlobal.ts');
            installed = holder.Buffer;
        } finally {
            holder.Buffer = original;
        }
        expect(installed).toBe(original);
    });
});
