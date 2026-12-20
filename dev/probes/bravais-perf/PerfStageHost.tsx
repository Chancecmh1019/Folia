import React, { Profiler, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_THEME } from '../../../src/services/baseThemes';
import type { LibrarySuiteStageProps } from '../../../src/library/core/suite/suite.contract';
import { useBravaisLayerRegistration } from '../../../src/library/suites/bravais/useBravaisLayerRegistration';
import BravaisStage from '../../../src/library/suites/bravais/BravaisStage';
import type { PerfJob } from './perfConfig';
import { buildCollectionLayers, buildHomeLayers, type PerfHomeTab } from './perfLayers';


/** 探針下面掛的 visualizer 自己決定畫不畫文字，不跟「牆後的畫面」的報告。 */
const NOOP_BACKDROP = () => { };
// dev/probes/bravais-perf/PerfStageHost.tsx
// 掛一份真實的 BravaisStage（與宿主 GridViewOverlayHost 給的 props 同形），把合成的首頁層 / 集合層推進 stage store，
// 並給測量迴圈一個驅動（PerfDriver）：滾輪平移走真實的 useWallPointerPan 滾輪處理；過濾進出、換頁籤就是換層描述
// （stage 按 decideDataUpdate / replace 自己決定怎麼翻）；聚焦放大是點磁貼內容層（真實的 activate → expand）。
// stage 子樹包在 React.Profiler 裡，提交次數與耗時記進外面給的計數器。

export type PerfDriver = {
    /** stage 根節點（section[data-library-stage="bravais"]）。 */
    root: () => HTMLElement | null;
    /** 一次滾輪平移（螢幕畫素；與觸控板 / 滾輪同一條路徑）。 */
    wheel: (dx: number, dy: number) => void;
    /** 集合層進 / 出過濾（有限態 ↔ 無限態）。 */
    toggleFilter: () => void;
    /** 首頁換頁籤（歌單 ↔ 專輯）。 */
    switchTab: () => void;
    /** 點另一個塊裡一張完整可見的曲目磁貼（展開聚焦卡）；找不到可點的返回 false。 */
    expandNext: () => boolean;
};

export type PerfStageCounters = { commits: number; commitMs: number };

type PerfStageHostProps = {
    job: PerfJob;
    covers: readonly string[];
    counters: PerfStageCounters;
    onOcclusion: (occludes: boolean) => void;
    onDriver: (driver: PerfDriver | null) => void;
};

const blockOf = (slotKey: string | undefined) => slotKey?.split(',').slice(0, 2).join(',') ?? '';

/**
 * 下一張要點的曲目磁貼的內容層：中心在視口裡（離四邊至少 60px、底邊讓開播放條的 140px）、中心不在縫上、不在當前展開的
 * 塊裡，取離視口中心最近的。用 element.click() 派發（不做命中測試），所以只要求「在視口裡」，展開後的相機 reveal 才不會
 * 走很遠。
 */
const findExpandTarget = (root: HTMLElement): HTMLElement | null => {
    const view = root.getBoundingClientRect();
    const seam = root.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
    const expandedBlock = blockOf(root.querySelector<HTMLElement>('[data-bravais-expanded]')?.dataset.bravaisSlot);
    const centerX = view.left + view.width / 2;
    const centerY = view.top + view.height / 2;
    let best: HTMLElement | null = null;
    let bestDistance = Infinity;
    root.querySelectorAll<HTMLElement>('.bravais-tile[data-library-entry]').forEach((tile) => {
        if (blockOf(tile.dataset.bravaisSlot) === expandedBlock) return;
        const rect = tile.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const inside = x > view.left + 60 && x < view.right - 60 && y > view.top + 60 && y < view.bottom - 140;
        // 只要求中心不在縫上：窄視口裡大磁貼常常有一兩畫素壓在縫邊，按整塊不相交算會一張都挑不出來。
        const clearOfSeam = !seam || seam.width < 1 || x < seam.left || x > seam.right;
        const distance = Math.hypot(x - centerX, y - centerY);
        if (inside && clearOfSeam && distance < bestDistance) {
            best = tile;
            bestDistance = distance;
        }
    });
    return (best as HTMLElement | null)?.querySelector<HTMLElement>('article') ?? null;
};

const PerfStageHost: React.FC<PerfStageHostProps> = ({ job, covers, counters, onOcclusion, onDriver }) => {
    const rootRef = useRef<HTMLDivElement>(null);
    const [filtered, setFiltered] = useState(false);
    const [tab, setTab] = useState<PerfHomeTab>('playlist');
    const onSelectTab = useCallback((key: string) => setTab(key === 'albums' ? 'albums' : 'playlist'), []);

    // 層描述只在條目數 / 封面變化時重建（真實 surface 也只在資料變化時換身份）。
    const home = useMemo(() => buildHomeLayers(job.items, covers, onSelectTab), [covers, job.items, onSelectTab]);
    const collection = useMemo(() => buildCollectionLayers(job.items, covers), [covers, job.items]);
    const onHome = job.scenario === 'tab';

    useBravaisLayerRegistration('home', home[tab]);
    useBravaisLayerRegistration('top', filtered ? collection.filtered : collection.all, !onHome);

    const navigation = useMemo<LibrarySuiteStageProps['navigation']>(() => (
        onHome ? { depth: 0, origin: null, activeType: null } : { depth: 1, origin: 'home', activeType: 'playlist' }
    ), [onHome]);

    useEffect(() => {
        const driver: PerfDriver = {
            root: () => rootRef.current?.querySelector<HTMLElement>('[data-library-stage="bravais"]') ?? null,
            wheel: (dx, dy) => {
                const field = rootRef.current?.querySelector('.bravais-field');
                field?.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, deltaMode: 0, bubbles: true, cancelable: true }));
            },
            toggleFilter: () => setFiltered(current => !current),
            switchTab: () => setTab(current => (current === 'playlist' ? 'albums' : 'playlist')),
            expandNext: () => {
                const root = driver.root();
                const target = root ? findExpandTarget(root) : null;
                target?.click();
                return Boolean(target);
            },
        };
        onDriver(driver);
        return () => onDriver(null);
    }, [onDriver]);

    const onRender = useCallback<React.ProfilerOnRenderCallback>((_id, _phase, actualDuration) => {
        counters.commits += 1;
        counters.commitMs += actualDuration;
    }, [counters]);

    return (
        <div ref={rootRef} className={`bperf-stage${job.seamBlur ? ' bperf-seam-blur' : ''}`}>
            <Profiler id="bravais-stage" onRender={onRender}>
                <BravaisStage
                    isInteractive
                    theme={DEFAULT_THEME}
                    isDaylight={false}
                    navigation={navigation}
                    reportPlayerOcclusion={onOcclusion}
                    reportPlayerBackdrop={NOOP_BACKDROP}
                />
            </Profiler>
        </div>
    );
};

// memo：探針自己的狀態（進度文字等）變了不該讓 stage 重渲染——否則 Profiler 量到的提交裡混著探針的。
export default React.memo(PerfStageHost);
