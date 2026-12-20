import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createProcessSampler, sampleByType } from './chromiumProcessMemory.mjs';

// test/manual/visualizer-memory-probe.mjs

/**
 * 取樣單個 visualizer 長跑時的實際記憶體佔用。
 *
 * 為什麼不只看 JS 堆：canvas backing store、合成層和 GPU 資源不會完整反映在
 * `Runtime.getHeapUsage` 中。這裡按程序採工作集，並按 Chromium 的 --type= 分類，用來
 * 判斷增長更接近 renderer、gpu-process 還是 browser；該資料只能縮小範圍，不能單獨證明
 * 具體分配源。
 *
 * 前置：另開一個終端跑 `npm run dev -- --port 4173`。
 *
 * 用法：
 *   npm run manual:visualizer-memory -- --vis pendolo --seconds 150
 *   npm run manual:visualizer-memory -- --vis monet --dpr 2 --headed
 *   npm run manual:visualizer-memory -- --vis pendolo --query "&heavy=1&switch=5"
 *
 * 注意 --headed：無頭模式沒有真正的 GPU 合成，gpu-process 那一欄基本沒意義。
 * 要對比 GPU 記憶體必須開 --headed（預設已開）。
 */

const parseArgs = () => {
    const args = process.argv.slice(2);
    const options = {
        vis: 'pendolo',
        seconds: 150,
        interval: 15,
        port: '4173',
        dpr: 2,
        width: 1920,
        height: 1080,
        query: '',
        headed: true,
    };
    for (let i = 0; i < args.length; i += 1) {
        const key = args[i];
        if (key === '--headless') { options.headed = false; continue; }
        if (key === '--headed') { options.headed = true; continue; }
        const value = args[i + 1];
        if (value === undefined || !key.startsWith('--')) continue;
        i += 1;
        switch (key) {
            case '--vis': options.vis = value; break;
            case '--seconds': options.seconds = Number(value); break;
            case '--interval': options.interval = Number(value); break;
            case '--port': options.port = value; break;
            case '--dpr': options.dpr = Number(value); break;
            case '--width': options.width = Number(value); break;
            case '--height': options.height = Number(value); break;
            case '--query': options.query = value; break;
            default: console.warn(`[visualizer-memory] 未知参数 ${key}`);
        }
    }
    return options;
};

// createProcessSampler / sampleByType 在 ./chromiumProcessMemory.mjs（按 user-data-dir 圈出本次啟動的程序樹、按 --type= 分類彙總）。

const options = parseArgs();
const userDataDir = mkdtempSync(path.join(tmpdir(), 'folia-vismem-'));
const marker = path.basename(userDataDir);
const readRaw = createProcessSampler(marker);

const context = await chromium.launchPersistentContext(userDataDir, {
    headless: !options.headed,
    args: ['--no-sandbox'],
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: options.dpr,
});

const page = context.pages()[0] ?? await context.newPage();
page.on('pageerror', error => console.error('[pageerror]', error.message));
page.on('console', message => {
    if (message.type() === 'error') console.error('[console.error]', message.text());
});

const url = `http://127.0.0.1:${options.port}/dev-probe.html`
    + `?probe=visualizerMemory&vis=${encodeURIComponent(options.vis)}${options.query}`;
console.log(`[visualizer-memory] ${url}`);
console.log(`[visualizer-memory] ${options.width}x${options.height} @ dpr ${options.dpr}, ${options.headed ? 'headed' : 'headless'}`);
await page.goto(url);
await page.waitForSelector('[data-probe-id="visualizerMemory"]');

// 前幾秒是著色器編譯、字型載入和紋理預熱，讀數沒有參考價值。
await new Promise(resolve => setTimeout(resolve, 8000));

const rows = [];
const startedAt = Date.now();
while ((Date.now() - startedAt) / 1000 < options.seconds) {
    const sample = sampleByType(readRaw);
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    rows.push({ seconds, ...sample });
    const detail = Object.entries(sample.byType)
        .map(([type, mb]) => `${type}=${mb.toFixed(0)}`)
        .join(' ');
    console.log(`t=${seconds}s total=${sample.total.toFixed(0)}MB  ${detail}`);
    await new Promise(resolve => setTimeout(resolve, options.interval * 1000));
}

const first = rows[0];
const last = rows.at(-1);
if (first && last) {
    console.log(`\n== ${options.vis}${options.query} ==`);
    console.log(`total ${first.total.toFixed(0)} -> ${last.total.toFixed(0)} MB over ${last.seconds - first.seconds}s`);
    for (const type of Object.keys(last.byType)) {
        console.log(`   ${type}: ${(first.byType[type] ?? 0).toFixed(0)} -> ${last.byType[type].toFixed(0)} MB`);
    }
}

await context.close();
