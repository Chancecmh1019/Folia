import { BRAVAIS_METRICS, getBravaisScale } from '../../../src/library/suites/bravais/bravaisConstants';
import type { PerfJob } from './perfConfig';
import { summarizePhase, type MountStats, type PerfResult } from './perfStats';
import type { PerfDriver, PerfStageCounters } from './PerfStageHost';

// dev/probes/bravais-perf/perfRun.ts
// 一輪測量：掛 stage（首屏）→ 預熱 → 運動 → 停穩，分階段記 rAF 間隔、長動畫幀（LoAF）與長任務；運動階段另記
// 磁貼渲染（dev 的 countRender，window.__renderCounts）、stage 的 React 提交（Profiler）、新掛進 DOM 的磁貼與塊底板、
// 已掛塊底板路徑的改寫（MutationObserver）與每次觸發時在動的磁貼數（內容層的指令碼動畫；讓位看 data-bravais-reflowing）。
// B12b：底板改為按塊 SVG 後，「遮罩重建」換成「塊底板重畫」（<path d> 被改寫的次數與塊）；縫開口補間會補裁剪，
// drift 不再需要先空走一圈。
// 幀取樣用原生 rAF：設了幀率限制時 utils/frameRateLimiter 會把 window.requestAnimationFrame 換成限流版。

type RenderCountWindow = Window & {
    __renderCounts?: Record<string, number>;
    __foliaNativeRequestAnimationFrame?: (callback: FrameRequestCallback) => number;
    __foliaNativeCancelAnimationFrame?: (handle: number) => void;
};

const nativeRaf = (callback: FrameRequestCallback) => {
    const frameWindow = window as RenderCountWindow;
    return (frameWindow.__foliaNativeRequestAnimationFrame ?? window.requestAnimationFrame).call(window, callback);
};
const nativeCancelRaf = (handle: number) => {
    const frameWindow = window as RenderCountWindow;
    (frameWindow.__foliaNativeCancelAnimationFrame ?? window.cancelAnimationFrame).call(window, handle);
};

/** 翻牌只在「視口 + 外擴」裡動（useBravaisDisplay 的 FLIP_OVERSCAN = 160 世界畫素，縫張開時左右各再讓出一個開口寬）。 */
const FLIP_OVERSCAN_WORLD = 160;
/** 一次觸發之後看幾幀的動畫：出場 / 轉出段在觸發那次提交裡一起建好（帶各自的 delay），幾幀內就能數全。 */
const ANIMATION_SAMPLE_FRAMES = 6;
/** 各場景的觸發間隔（毫秒）：翻牌 360ms + 錯開上限 420ms；整牆出場 280 + 錯開 340 + 入場 420；放大讓位 500ms。 */
const TRIGGER_INTERVAL_MS: Partial<Record<PerfJob['scenario'], number>> = { flip: 1500, tab: 1300, expand: 900 };

type LoafSample = { start: number; duration: number; blocking: number };

const readCounts = () => ({ ...((window as RenderCountWindow).__renderCounts ?? {}) });
const armCounts = () => { (window as RenderCountWindow).__renderCounts = {}; };

/**
 * 這一個動畫是不是在數的那種：翻牌 / 整牆出場入場是指令碼建的 WAAPI 動畫（內容層 element.animate）。CSS 過渡（換面時內容層的
 * 顏色 / 透明度過渡、懸停）不算——屏外只換不翻的磁貼也會因為換了類名起一段 CSS 過渡，算進來就把「屏外翻牌」誤報了。
 * 聚焦放大的讓位不是動畫物件（2026-10-09 起由 useBravaisReflowDriver 逐幀寫外框），按 data-bravais-reflowing 數。
 */
const animatedTileOf = (animation: Animation) => {
    const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
    if (!(target instanceof Element)) return null;
    const isCss = animation instanceof CSSTransition || animation instanceof CSSAnimation;
    return isCss ? null : target.closest('.bravais-tile');
};

/** 此刻在動的磁貼：讓位場景是掛著 data-bravais-reflowing 的外框，其餘是內容層上沒放完的指令碼動畫。 */
const animatedTiles = (root: HTMLElement, scenario: PerfJob['scenario']): Element[] => {
    if (scenario === 'expand') return [...root.querySelectorAll('.bravais-tile[data-bravais-reflowing]')];
    const tiles: Element[] = [];
    for (const animation of document.getAnimations()) {
        if (animation.playState === 'finished') continue;
        const tile = animatedTileOf(animation);
        if (tile) tiles.push(tile);
    }
    return tiles;
};

/**
 * 翻牌範圍在螢幕上的外擴（畫素）：世界外擴 × 縮放 + 縫的開口寬（縫張開時兩半各讓出半個開口，範圍兩側各寬一個開口），
 * 再留一格（格距 × 縮放）的容差：換層時起點落在離縫最近的 slot，相機可能在計劃翻牌之後的同一次提交裡挪一小段，
 * 計劃時還在範圍邊上的磁貼會被量成剛出界一點。護欄要抓的是「屏外整片在翻」，不是邊上的這一格。
 */
const animationMargin = (root: HTMLElement) => {
    const view = root.getBoundingClientRect();
    const scale = getBravaisScale(view.width);
    const seamWidth = root.querySelector('[data-bravais-seam]')?.getBoundingClientRect().width ?? 0;
    return { view, margin: (FLIP_OVERSCAN_WORLD + BRAVAIS_METRICS.cellSize + BRAVAIS_METRICS.gap) * scale + seamWidth };
};

/**
 * 記下此刻內容層 / 外框在動的磁貼（Map：磁貼 → 第一次看到時是否完全落在翻牌範圍之外）。在第一次看到時判斷位置：
 * 換層時相機可能隨後補間，過幾幀再量會把計劃時還在範圍裡的磁貼算成屏外。
 */
const sampleAnimatedTiles = (root: HTMLElement, seen: Map<Element, string | null>, scenario: PerfJob['scenario']) => {
    let bounds: ReturnType<typeof animationMargin> | null = null;
    for (const tile of animatedTiles(root, scenario)) {
        if (seen.has(tile) || !root.contains(tile)) continue;
        bounds ??= animationMargin(root);
        const { view, margin } = bounds;
        const rect = tile.getBoundingClientRect();
        const outside = rect.right < view.left - margin || rect.left > view.right + margin || rect.bottom < view.top - margin || rect.top > view.bottom + margin;
        // 屏外的記一條可讀的描述（slot、矩形、外擴），結果裡留一條給人查。
        seen.set(tile, outside
            ? `${(tile as HTMLElement).dataset.bravaisSlot} @ ${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}×${Math.round(rect.height)} margin ${Math.round(margin)} view ${Math.round(view.width)}×${Math.round(view.height)}`
            : null);
    }
};

const hasContentTile = (root: HTMLElement | null) => Boolean(root?.querySelector('[data-library-entry], [data-library-card]'));

const blockOfSlot = (slotKey: string | undefined) => slotKey?.split(',').slice(0, 2).join(',') ?? null;

export type PerfRunHooks = {
    /** 掛上這一輪的 stage，返回它的驅動（掛好之後才 resolve）。 */
    mount: () => Promise<PerfDriver>;
    counters: PerfStageCounters;
    signal: AbortSignal;
    onPhase: (phase: string) => void;
};

/** 跑一輪，返回讀數。中途 abort 時 reject AbortError。解除安裝由呼叫方負責（finally 裡換下一輪或清空）。 */
export const runPerfJob = (job: PerfJob, { mount, counters, signal, onPhase }: PerfRunHooks): Promise<PerfResult> => new Promise((resolve, reject) => {
    const loafs: LoafSample[] = [];
    const longTasks: LoafSample[] = [];
    const observers: PerformanceObserver[] = [];
    const observe = (type: string, sink: LoafSample[]) => {
        try {
            const observer = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    sink.push({ start: entry.startTime, duration: entry.duration, blocking: (entry as PerformanceEntry & { blockingDuration?: number }).blockingDuration ?? 0 });
                }
            });
            observer.observe({ type, buffered: false });
            observers.push(observer);
        } catch {
            // 不支援這類條目（非 Chromium）：只看幀間隔。
        }
    };
    observe('long-animation-frame', loafs);
    observe('longtask', longTasks);

    let raf = 0;
    let mutation: MutationObserver | null = null;
    const cleanup = () => {
        nativeCancelRaf(raf);
        observers.forEach(observer => observer.disconnect());
        mutation?.disconnect();
    };
    const abort = () => {
        cleanup();
        reject(new DOMException('Stopped', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });

    const mountedAt = performance.now();
    armCounts();
    onPhase('mount');
    void mount().then((driver) => {
        if (signal.aborted) return;
        let phase: 'warmup' | 'motion' | 'settle' = 'warmup';
        let phaseStart = mountedAt;
        let last = mountedAt;
        let frames: number[] = [];
        let firstTileMs = -1;
        let mountStats: MountStats | null = null;
        let motion: PerfResult['motion'] | null = null;
        let counts: PerfResult['counts'] | null = null;
        let tilesAdded = 0;
        let platesAdded = 0;
        let plateRedraws = 0;
        const redrawnBlocks = new Set<string>();
        /** 這一輪裡展開過聚焦卡的塊（收起時那一塊也會重畫一次）。 */
        const expandedBlocks = new Set<string>();
        let tilesPeak = 0;
        let windowsPeak = 0;
        let nextTriggerAt = 0;
        let triggers = 0;
        let sampleFramesLeft = 0;
        let animated = new Map<Element, string | null>();
        let offscreenExample: string | undefined;
        let peakAnimated = 0;
        let maxOffscreen = 0;
        let visualizerMounted = false;
        const width = window.innerWidth;
        const height = window.innerHeight;
        let panOffset = { x: 0, y: 0 };

        /** 一次觸發的動畫數完：記峰值與屏外數。 */
        const closeAnimationSample = () => {
            peakAnimated = Math.max(peakAnimated, animated.size);
            const offscreen = [...animated.values()].filter((value): value is string => value !== null);
            maxOffscreen = Math.max(maxOffscreen, offscreen.length);
            offscreenExample ??= offscreen[0];
            animated = new Map();
        };

        const startMotion = (now: number, root: HTMLElement) => {
            const warmupFrames = frames;
            const warmupLongTasks = longTasks.filter(entry => entry.start >= mountedAt);
            const warmupLoafs = loafs.filter(entry => entry.start >= mountedAt);
            mountStats = {
                firstTileMs,
                worstFrameMs: warmupFrames.reduce((max, value) => Math.max(max, value), 0),
                longTaskMaxMs: warmupLongTasks.reduce((max, entry) => Math.max(max, entry.duration), 0),
                loafMaxMs: warmupLoafs.reduce((max, entry) => Math.max(max, entry.duration), 0),
                tiles: root.querySelectorAll('.bravais-tile').length,
            };
            phase = 'motion';
            phaseStart = now;
            frames = [];
            loafs.length = 0;
            armCounts();
            counters.commits = 0;
            counters.commitMs = 0;
            const noteExpanded = () => {
                const block = blockOfSlot(root.querySelector<HTMLElement>('[data-bravais-expanded]')?.dataset.bravaisSlot);
                if (block) expandedBlocks.add(block);
            };
            noteExpanded();
            mutation = new MutationObserver((records) => {
                for (const record of records) {
                    if (record.type === 'attributes') {
                        if (record.attributeName === 'd') {
                            const block = (record.target as Element).closest<SVGElement>('[data-bravais-plate-block]')?.dataset.bravaisPlateBlock;
                            if (block) {
                                plateRedraws += 1;
                                redrawnBlocks.add(block);
                            }
                        } else {
                            noteExpanded();
                        }
                        continue;
                    }
                    record.addedNodes.forEach((node) => {
                        if (!(node instanceof Element)) return;
                        if (node.classList.contains('bravais-tile')) tilesAdded += 1;
                        else if (node.matches('[data-bravais-plate-block]')) platesAdded += 1;
                    });
                }
            });
            mutation.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['d', 'data-bravais-expanded'] });
            onPhase('motion');
        };

        /** 沿軌跡平移到 progress（0–1）處：x 一個來回、y 兩個來回，回到起點。 */
        const panTo = (progress: number) => {
            // pan：振幅約 ±2.2 / ±1.6 屏（跨越大量塊邊界，會重新裁剪）；drift：縮到 ±110 / ±70px，停在已裁剪的範圍裡。
            const [ax, ay] = job.scenario === 'pan' ? [2.2 * width, 1.6 * height] : [110, 70];
            const next = { x: ax * Math.sin(progress * Math.PI * 2), y: ay * Math.sin(progress * Math.PI * 4) };
            driver.wheel(panOffset.x - next.x, panOffset.y - next.y);
            panOffset = next;
        };

        const drive = (elapsed: number, progress: number) => {
            if (job.scenario === 'pan' || job.scenario === 'drift') {
                panTo(progress);
                return;
            }
            const interval = TRIGGER_INTERVAL_MS[job.scenario];
            if (!interval || elapsed < nextTriggerAt) return;
            nextTriggerAt = elapsed + interval;
            if (job.scenario === 'flip') driver.toggleFilter();
            else if (job.scenario === 'tab') driver.switchTab();
            else if (job.scenario === 'expand' && !driver.expandNext()) return;
            triggers += 1;
            sampleFramesLeft = ANIMATION_SAMPLE_FRAMES;
            animated = new Map();
        };

        const tick = (now: number) => {
            if (signal.aborted) return;
            const root = driver.root();
            frames.push(now - last);
            last = now;
            if (firstTileMs < 0 && hasContentTile(root)) firstTileMs = now - mountedAt;
            const elapsed = now - phaseStart;
            if (root && sampleFramesLeft > 0) {
                sampleAnimatedTiles(root, animated, job.scenario);
                sampleFramesLeft -= 1;
                if (sampleFramesLeft === 0) closeAnimationSample();
            }
            if (phase === 'warmup' && elapsed >= job.warmupMs && root && firstTileMs >= 0) {
                startMotion(now, root);
            } else if (phase === 'motion') {
                const progress = Math.min(1, elapsed / (job.seconds * 1000));
                drive(elapsed, progress);
                if (root && frames.length % 8 === 0) {
                    tilesPeak = Math.max(tilesPeak, root.querySelectorAll('.bravais-tile').length);
                    windowsPeak = Math.max(windowsPeak, root.querySelectorAll('.bravais-tile[data-bravais-kind="window"]').length);
                }
                if (progress === 1) {
                    if (sampleFramesLeft > 0) closeAnimationSample();
                    sampleFramesLeft = 0;
                    motion = summarizePhase(frames, loafs);
                    const renderCounts = readCounts();
                    counts = {
                        tileRenders: renderCounts.BravaisTile ?? 0,
                        plateRedraws,
                        plateRedrawBlocks: redrawnBlocks.size,
                        strayPlateRedraws: [...redrawnBlocks].filter(block => !expandedBlocks.has(block)).length,
                        platesAdded,
                        stageCommits: counters.commits,
                        stageCommitMs: counters.commitMs,
                        tilesAdded,
                    };
                    mutation?.disconnect();
                    mutation = null;
                    visualizerMounted = Boolean(document.querySelector('[data-perf-visualizer] canvas'));
                    phase = 'settle';
                    phaseStart = now;
                    frames = [];
                    loafs.length = 0;
                    onPhase('settle');
                }
            } else if (phase === 'settle' && elapsed >= job.settleMs) {
                const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
                const result: PerfResult = {
                    job,
                    mount: mountStats!,
                    motion: motion!,
                    settle: summarizePhase(frames, loafs),
                    counts: counts!,
                    animation: { triggers, peakAnimated, maxOffscreen, offscreenExample },
                    tiles: { peak: tilesPeak, windows: windowsPeak },
                    memory: memory ? { usedMB: memory.usedJSHeapSize / 1048576, totalMB: memory.totalJSHeapSize / 1048576 } : null,
                    visualizerMounted,
                    viewport: `${width}×${height}@${window.devicePixelRatio}`,
                };
                signal.removeEventListener('abort', abort);
                cleanup();
                resolve(result);
                return;
            }
            raf = nativeRaf(tick);
        };
        raf = nativeRaf(tick);
    }, (error) => {
        signal.removeEventListener('abort', abort);
        cleanup();
        reject(error);
    });
});
