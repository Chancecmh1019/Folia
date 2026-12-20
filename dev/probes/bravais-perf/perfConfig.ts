import type { LumiereRenderQuality, VisualizerFrameRate } from '../../../src/types';

// dev/probes/bravais-perf/perfConfig.ts
// bravais 效能探針的引數與任務矩陣（純函式，不碰 DOM）：URL 引數 / window.__bravaisPerfProbe.run() 的請求 → 一串按順序跑的
// 任務（條目數 × 場景 × 透光檔 × 每塊窗數 × 縫 blur × 重複）。每輪重複把檔位順序輪換一格，減少預熱 / 溫度帶來的系統性偏差。

/**
 * 運動場景：
 * - idle：靜止；
 * - pan：大範圍往返拖動（經真實的滾輪處理，x 一個來回約 ±2.2 屏、y 兩個來回約 ±1.6 屏，跨過大量塊邊界，會重新裁剪）；
 * - drift：小範圍拖動（±110 / ±70px，停在已裁剪的範圍裡：塊底板隨世界層平移，不重畫底板、不重渲染磁貼的護欄）；
 * - flip：整面翻牌（每 1.5s 進出一次有限態過濾，從縫的兩側邊緣翻）；
 * - expand：連續聚焦放大（每 0.9s 點另一個塊裡的一張，新舊兩塊同時讓位重排）；
 * - tab：首頁整牆出場 / 入場（每 1.3s 換一次頁籤）。
 * tab 用首頁層（卡片），其餘用集合層（曲目），與真實應用裡各自出現的地方一致。
 */
export type PerfScenario = 'idle' | 'pan' | 'drift' | 'flip' | 'expand' | 'tab';
export const PERF_SCENARIOS: readonly PerfScenario[] = ['idle', 'pan', 'drift', 'flip', 'expand', 'tab'];
export const DEFAULT_PERF_SCENARIOS: readonly PerfScenario[] = ['idle', 'pan', 'flip', 'expand', 'tab'];

/**
 * 透光檔：solid / partial / clear 是 bravais 的三檔；solid-keep 是對照組——實色檔但 visualizer 仍掛著（今天 App 在實色檔
 * 首頁解除安裝 visualizer，這一組量的是「不解除安裝」要多付多少）。solid 照真實應用：stage 報遮擋後探針解除安裝 visualizer。
 */
export type PerfLook = 'solid' | 'solid-keep' | 'partial' | 'clear';
export const PERF_LOOKS: readonly PerfLook[] = ['solid', 'solid-keep', 'partial', 'clear'];

export type PerfJob = {
    items: number;
    look: PerfLook;
    /** 部分透明的每塊窗數（1–6）；其他檔為 0。 */
    windows: number;
    scenario: PerfScenario;
    /** 透明檔下縫的紙條是否 backdrop blur（與 bravais.css 的 has-seam-blur 同一條規則，見 probe.css）。 */
    seamBlur: boolean;
    /** 牆下面掛的 visualizer：'none' 或一個 visualizer 模式（預設繪光）。 */
    visualizer: string;
    quality: LumiereRenderQuality;
    /** visualizer 是否渲染歌詞文字。真實首頁不渲染（useVisualizerRendererModel 的 showText 只在播放頁為真），預設 false。 */
    showText: boolean;
    /** 全域性 visualizer 幀率限制（utils/frameRateLimiter，與設定「圖形 → 幀率限制」同一個開關；它會限住整頁的 rAF）。 */
    fpsCap: VisualizerFrameRate;
    seconds: number;
    warmupMs: number;
    settleMs: number;
    repeat: number;
};

export type PerfRequest = {
    items?: readonly number[];
    looks?: readonly PerfLook[];
    windows?: readonly number[];
    scenarios?: readonly PerfScenario[];
    seamBlur?: readonly boolean[];
    repeats?: number;
    seconds?: number;
    warmupMs?: number;
    settleMs?: number;
    visualizer?: string;
    quality?: LumiereRenderQuality;
    showText?: boolean;
    fpsCap?: VisualizerFrameRate;
};

export type PerfDefaults = Required<PerfRequest>;

const BUILTIN_DEFAULTS: PerfDefaults = {
    items: [500, 5000],
    looks: PERF_LOOKS,
    windows: [1, 3, 6],
    scenarios: DEFAULT_PERF_SCENARIOS,
    seamBlur: [false],
    repeats: 1,
    seconds: 6,
    warmupMs: 2500,
    settleMs: 1200,
    visualizer: 'lumiere',
    quality: 'full',
    showText: false,
    fpsCap: 'off',
};

const list = (value: string | null) => value?.split(',').map(part => part.trim()).filter(Boolean) ?? null;

const parseFpsCap = (value: string | null): VisualizerFrameRate | null => {
    if (value === null) return null;
    if (value === 'off') return 'off';
    const parsed = Number(value);
    return parsed === 60 || parsed === 90 || parsed === 120 ? parsed : null;
};

/** URL 引數 → 預設請求（預設用內建預設）。非法值丟掉、回預設，不拋錯：探針是給人手敲 URL 的。 */
export const readPerfDefaults = (search: string): PerfDefaults => {
    const params = new URLSearchParams(search);
    const numbers = (key: string) => list(params.get(key))?.map(Number).filter(value => Number.isFinite(value) && value > 0) ?? null;
    const items = numbers('items');
    const windows = numbers('windows')?.map(value => Math.min(6, Math.max(1, Math.round(value))));
    const looks = list(params.get('looks'))?.filter((value): value is PerfLook => (PERF_LOOKS as readonly string[]).includes(value));
    const scenarios = list(params.get('scenarios'))?.filter((value): value is PerfScenario => (PERF_SCENARIOS as readonly string[]).includes(value));
    const seamBlur = list(params.get('blur'))?.map(value => value === '1' || value === 'true');
    const number = (key: string, fallback: number) => {
        const value = Number(params.get(key));
        return params.has(key) && Number.isFinite(value) && value > 0 ? value : fallback;
    };
    const quality = params.get('quality');
    return {
        items: items?.length ? items : BUILTIN_DEFAULTS.items,
        looks: looks?.length ? looks : BUILTIN_DEFAULTS.looks,
        windows: windows?.length ? windows : BUILTIN_DEFAULTS.windows,
        scenarios: scenarios?.length ? scenarios : BUILTIN_DEFAULTS.scenarios,
        seamBlur: seamBlur?.length ? seamBlur : BUILTIN_DEFAULTS.seamBlur,
        repeats: Math.round(number('repeats', BUILTIN_DEFAULTS.repeats)),
        seconds: number('seconds', BUILTIN_DEFAULTS.seconds),
        warmupMs: number('warmup', BUILTIN_DEFAULTS.warmupMs),
        settleMs: number('settle', BUILTIN_DEFAULTS.settleMs),
        visualizer: params.get('vis') ?? BUILTIN_DEFAULTS.visualizer,
        quality: quality === 'balanced' || quality === 'low' || quality === 'full' ? quality : BUILTIN_DEFAULTS.quality,
        showText: params.has('text') ? params.get('text') === '1' : BUILTIN_DEFAULTS.showText,
        fpsCap: parseFpsCap(params.get('fps')) ?? BUILTIN_DEFAULTS.fpsCap,
    };
};

type PerfVariant = { look: PerfLook; windows: number; seamBlur: boolean };

/** 檔位 × 窗數 × 縫 blur 的組合：窗數只對部分透明有意義，blur 只對透明檔有意義（實色檔的縫是實色紙條）。 */
const expandVariants = (request: PerfDefaults): PerfVariant[] => {
    const variants: PerfVariant[] = [];
    for (const look of request.looks) {
        const blurs = look === 'solid' || look === 'solid-keep' ? [false] : [...new Set(request.seamBlur)];
        const windows = look === 'partial' ? [...new Set(request.windows)] : [0];
        for (const seamBlur of blurs) for (const count of windows) variants.push({ look, windows: count, seamBlur });
    }
    return variants;
};

/** 請求 → 按順序跑的任務。重複之間輪換檔位順序（與 latticePerformance / bravaisVeil 臺架同一做法）。 */
export const buildPerfJobs = (request: PerfDefaults): PerfJob[] => {
    const variants = expandVariants(request);
    const jobs: PerfJob[] = [];
    for (let repeat = 0; repeat < request.repeats; repeat += 1) {
        for (const items of request.items) {
            for (const scenario of request.scenarios) {
                for (let index = 0; index < variants.length; index += 1) {
                    const variant = variants[(index + repeat) % variants.length]!;
                    jobs.push({
                        items,
                        ...variant,
                        scenario,
                        visualizer: request.visualizer,
                        quality: request.quality,
                        showText: request.showText,
                        fpsCap: request.fpsCap,
                        seconds: request.seconds,
                        warmupMs: request.warmupMs,
                        settleMs: request.settleMs,
                        repeat: repeat + 1,
                    });
                }
            }
        }
    }
    return jobs;
};

/** 結果表裡同一組（各次重複取中位數）的鍵。 */
export const perfGroupKey = (job: PerfJob) => (
    `${job.items}|${job.scenario}|${job.look}|${job.windows}|${job.seamBlur ? 1 : 0}`
);

/** 檔位的人讀名：partial·3、clear+blur。 */
export const describeLook = (job: Pick<PerfJob, 'look' | 'windows' | 'seamBlur'>) => (
    `${job.look}${job.look === 'partial' ? `·${job.windows}` : ''}${job.seamBlur ? '+blur' : ''}`
);
