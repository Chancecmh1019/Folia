import { describeLook, perfGroupKey, type PerfJob } from './perfConfig';

// dev/probes/bravais-perf/perfStats.ts
// 一輪測量的讀數型別與彙總（純函式）：rAF 間隔 → fps / 分位數 / 長幀數；多次重複 → 每組取中位數的結果表。
// rAF 間隔反映的是主執行緒 + 合成器交付幀的節奏，不是 GPU 耗時；GPU 佔用要在工作管理員 / DevTools 裡另看（見 README）。

export type PhaseStats = {
    frames: number;
    fps: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
    max: number;
    over20: number;
    /** 超過 33.4ms（兩幀 @60Hz）的幀：肉眼可見的頓。 */
    over33: number;
    /** 長動畫幀（LoAF，>50ms 的一幀）數量與阻塞時長合計 / 最大一幀時長。 */
    loafCount: number;
    loafBlockingMs: number;
    loafMaxMs: number;
};

export type MountStats = {
    /** 從掛載 stage 到第一張有內容的磁貼出現在 DOM 裡。 */
    firstTileMs: number;
    /** 預熱階段（含掛載與首屏翻入）最長的一幀間隔、最長的長任務 / 長動畫幀。 */
    worstFrameMs: number;
    longTaskMaxMs: number;
    loafMaxMs: number;
    /** 預熱結束時掛著的磁貼數（虛擬化：與條目數無關，上限 400）。 */
    tiles: number;
};

export type PerfCounts = {
    /** 運動階段 BravaisTile 函式體執行次數（StrictMode 下掛載 / 更新都是兩次）。 */
    tileRenders: number;
    /**
     * 運動階段塊底板的重畫次數（B12b 起底板按塊畫）：已掛著的塊底板 <path d> 被改寫的次數（MutationObserver，含聚焦卡
     * 讓位期間的逐幀重畫；不含新掛的塊）。拖動 / 補掛只新掛塊，不該有重畫。
     */
    plateRedraws: number;
    /** 被重畫過的塊數（去重）。 */
    plateRedrawBlocks: number;
    /** 其中不是「這一輪裡展開過 / 收起過聚焦卡」的塊：應為 0（只重畫放大的塊）。 */
    strayPlateRedraws: number;
    /** 運動階段新掛進 DOM 的塊底板。 */
    platesAdded: number;
    /** 運動階段 stage 子樹的 React 提交次數與 actualDuration 合計（React.Profiler）。 */
    stageCommits: number;
    stageCommitMs: number;
    /** 運動階段新掛進 DOM 的磁貼（重新裁剪帶進來的）。 */
    tilesAdded: number;
};

export type PerfAnimation = {
    /** 運動階段觸發了幾次（翻牌、換頁籤、放大）。 */
    triggers: number;
    /** 一次觸發裡內容層有 WAAPI 動畫的磁貼數，取各次的最大值（翻牌上限 FLIP_MAX_TILES = 400）。 */
    peakAnimated: number;
    /** 其中完全落在「視口 + 翻牌外擴」之外的磁貼數（應為 0：屏外的只換不翻）。 */
    maxOffscreen: number;
    /** 第一張被算成屏外的磁貼（slot、矩形、外擴），排查用。 */
    offscreenExample?: string;
};

export type PerfResult = {
    job: PerfJob;
    mount: MountStats;
    motion: PhaseStats;
    settle: PhaseStats;
    counts: PerfCounts;
    animation: PerfAnimation;
    tiles: { peak: number; windows: number };
    /** performance.memory（只有 Chromium 有，粒度粗；GPU 紋理不在裡面）。 */
    memory: { usedMB: number; totalMB: number } | null;
    /** 運動階段結束時牆下面有沒有 visualizer 的 canvas（實色檔應當沒有）。 */
    visualizerMounted: boolean;
    viewport: string;
};

const percentile = (sorted: readonly number[], q: number) => sorted[Math.floor((sorted.length - 1) * q)] ?? 0;

/** 一段 rAF 間隔 + 長動畫幀 → 階段讀數。 */
export const summarizePhase = (frames: readonly number[], loafs: readonly { duration: number; blocking: number }[]): PhaseStats => {
    const sorted = [...frames].sort((a, b) => a - b);
    const total = frames.reduce((sum, value) => sum + value, 0);
    return {
        frames: frames.length,
        fps: total > 0 ? (frames.length * 1000) / total : 0,
        mean: total / Math.max(1, frames.length),
        p50: percentile(sorted, 0.5),
        p95: percentile(sorted, 0.95),
        p99: percentile(sorted, 0.99),
        max: sorted.at(-1) ?? 0,
        over20: frames.filter(value => value > 20).length,
        over33: frames.filter(value => value > 33.4).length,
        loafCount: loafs.length,
        loafBlockingMs: loafs.reduce((sum, value) => sum + value.blocking, 0),
        loafMaxMs: loafs.reduce((max, value) => Math.max(max, value.duration), 0),
    };
};

export const median = (values: readonly number[]) => {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

/** 結果表的一行：同一組（條目數 × 場景 × 檔位）各次重複的中位數。 */
export type PerfRow = {
    key: string;
    items: number;
    scenario: string;
    look: string;
    runs: number;
    fps: number;
    p95: number;
    p99: number;
    over33: number;
    loaf: number;
    plateRedraws: number;
    platesAdded: number;
    tileRenders: number;
    stageCommits: number;
    peakAnimated: number;
    firstTileMs: number;
    mountLongTaskMs: number;
    heapMB: number | null;
    visualizer: string;
};

export const aggregateResults = (results: readonly PerfResult[]): PerfRow[] => {
    const groups = new Map<string, PerfResult[]>();
    for (const result of results) {
        const key = perfGroupKey(result.job);
        groups.set(key, [...(groups.get(key) ?? []), result]);
    }
    return [...groups.entries()].map(([key, runs]) => {
        const first = runs[0]!.job;
        const pick = (read: (result: PerfResult) => number) => median(runs.map(read));
        const heaps = runs.map(result => result.memory?.usedMB).filter((value): value is number => value !== undefined);
        const mounted = runs.filter(result => result.visualizerMounted).length;
        return {
            key,
            items: first.items,
            scenario: first.scenario,
            look: describeLook(first),
            runs: runs.length,
            fps: pick(result => result.motion.fps),
            p95: pick(result => result.motion.p95),
            p99: pick(result => result.motion.p99),
            over33: pick(result => result.motion.over33),
            loaf: pick(result => result.motion.loafCount),
            plateRedraws: pick(result => result.counts.plateRedraws),
            platesAdded: pick(result => result.counts.platesAdded),
            tileRenders: pick(result => result.counts.tileRenders),
            stageCommits: pick(result => result.counts.stageCommits),
            peakAnimated: pick(result => result.animation.peakAnimated),
            firstTileMs: pick(result => result.mount.firstTileMs),
            mountLongTaskMs: pick(result => Math.max(result.mount.longTaskMaxMs, result.mount.loafMaxMs)),
            heapMB: heaps.length ? median(heaps) : null,
            visualizer: first.visualizer === 'none' ? 'none' : `${mounted}/${runs.length}`,
        };
    });
};

const fixed = (value: number, digits = 1) => value.toFixed(digits);

/** 結果表 → Markdown（複製進交接記錄 / 報告）。 */
export const formatPerfTable = (rows: readonly PerfRow[]) => {
    const header = '| 條目 | 場景 | 檔位 | 次數 | fps | p95 | p99 | >33ms | LoAF | 底板重畫 | 新挂底板 | 磁貼渲染 | stage 提交 | 動畫磁貼峰值 | 首塊 ms | 首屏長任務 ms | JS 堆 MB | visualizer |';
    const divider = `|${' --- |'.repeat(18)}`;
    const lines = rows.map(row => `| ${row.items} | ${row.scenario} | ${row.look} | ${row.runs} | ${fixed(row.fps)} | ${fixed(row.p95)} | ${fixed(row.p99)} | ${fixed(row.over33, 0)} | ${fixed(row.loaf, 0)} | ${fixed(row.plateRedraws, 0)} | ${fixed(row.platesAdded, 0)} | ${fixed(row.tileRenders, 0)} | ${fixed(row.stageCommits, 0)} | ${fixed(row.peakAnimated, 0)} | ${fixed(row.firstTileMs, 0)} | ${fixed(row.mountLongTaskMs, 0)} | ${row.heapMB === null ? '—' : fixed(row.heapMB, 0)} | ${row.visualizer} |`);
    return [header, divider, ...lines].join('\n');
};
