import { execFileSync } from 'node:child_process';

// test/manual/chromiumProcessMemory.mjs

/**
 * 按程序取樣一棵 Chromium 程序樹的工作集，按 --type= 分類（renderer / gpu-process / browser / utility…）。
 * 從 visualizer-memory-probe.mjs 抽出來給多個手動臺架共用（bravais-perf-probe.mjs 也用它比較實色檔解除安裝 visualizer
 * 前後的 GPU 程序記憶體）。
 *
 * 為什麼按程序而不是隻看 JS 堆：canvas backing store、合成層和 GPU 資源不會完整反映在 performance.memory /
 * Runtime.getHeapUsage 裡。這裡的數字只能縮小範圍（更像 renderer、gpu-process 還是 browser），不能單獨證明分配源。
 */

/**
 * 按 user-data-dir 的唯一名字（marker）圈出這次啟動的整棵 Chromium 程序樹，
 * 避免把機器上其它 Chrome 也算進來。返回一個函式，每次呼叫讀一遍原始的 `位元組|型別` 行。
 */
export const createProcessSampler = (marker) => {
    if (process.platform === 'win32') {
        const script = `Get-CimInstance Win32_Process`
            + ` | Where-Object { $_.CommandLine -like '*${marker}*' }`
            + ` | ForEach-Object {`
            + ` $m = [regex]::Match($_.CommandLine, '--type=([a-zA-Z-]+)');`
            + ` $t = if ($m.Success) { $m.Groups[1].Value } else { 'browser' };`
            + ` '{0}|{1}' -f $_.WorkingSetSize, $t }`;
        return () => execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
    }

    return () => {
        const out = execFileSync('ps', ['-eo', 'rss=,args='], { encoding: 'utf8' });
        return out
            .split('\n')
            .filter(line => line.includes(marker))
            .map(line => {
                const rssKb = Number(line.trim().split(/\s+/)[0]);
                const type = /--type=([a-zA-Z-]+)/.exec(line)?.[1] ?? 'browser';
                return `${rssKb * 1024}|${type}`;
            })
            .join('\n');
    };
};

/** 讀一次並按型別彙總（MB）。 */
export const sampleByType = (readRaw) => {
    const byType = {};
    let total = 0;
    for (const line of readRaw().trim().split(/\r?\n/)) {
        if (!line) continue;
        const [bytes, type] = line.split('|');
        const mb = Number(bytes) / 1048576;
        if (!Number.isFinite(mb)) continue;
        byType[type || 'browser'] = (byType[type || 'browser'] ?? 0) + mb;
        total += mb;
    }
    return { total, byType };
};
