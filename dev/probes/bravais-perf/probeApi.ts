import type { PerfRequest } from './perfConfig';
import type { aggregateResults, PerfResult } from './perfStats';

// dev/probes/bravais-perf/probeApi.ts
// window.__bravaisPerfProbe 的型別：探針（BravaisPerfProbe）實現它，元件用例與 test/manual/bravais-perf-probe.mjs 調它。
// 單獨放一個只有型別的檔案，用例 import 它不會把 React / stage 拉進 Node 側。

export type BravaisPerfProbeApi = {
    /** 封面生成好了，可以 run。 */
    ready: () => boolean;
    /** 按請求（預設用 URL 引數）跑一串任務，返回到目前為止的全部結果。正在跑時直接返回已有結果。 */
    run: (request?: PerfRequest) => Promise<PerfResult[]>;
    results: () => PerfResult[];
    /** 各組（條目數 × 場景 × 檔位）取中位數的結果表。 */
    rows: () => ReturnType<typeof aggregateResults>;
    /** 同一張表的 Markdown。 */
    table: () => string;
    busy: () => boolean;
    status: () => { busy: boolean; done: number; total: number; label: string };
};

declare global {
    interface Window {
        __bravaisPerfProbe?: BravaisPerfProbeApi;
    }
}
