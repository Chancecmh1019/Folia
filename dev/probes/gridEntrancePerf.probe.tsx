import React from 'react';
import GridView from '../../src/library/suites/grid/collection/GridView';
import { createStaticCollectionResource } from '../../src/library/core/collection/resource/staticCollectionResource.service';
import type { CollectionResource } from '../../src/library/core/shared/resource.contract';
import { createScriptedPagingResource } from './gridEntrancePerf/scriptedPagingResource';
import type { CollectionMorphPlan } from '../../src/library/suites/grid/transitions/morphGeometry';
import { probeCentredCard } from '../../src/library/suites/grid/transitions/morphProbes';
import { picturesLookAlike } from '../../src/library/suites/grid/transitions/samePicture';
import { handOverStandIn } from '../../src/library/suites/grid/transitions/standInHandover';
import { registerOnlineMusicProvider } from '../../src/services/onlineMusic/providerRegistry';
import { registerCoverUrlRule } from '../../src/utils/coverUrl';
import type { UnifiedSong } from '../../src/types';
import type { OnlineMusicProvider } from '../../src/types/onlineMusic';
import type { ProbeDefinition } from './definition';

// 封面地址怎麼按尺寸要，現在由各音源模組登記（covers@1）；探針頁裡沒有音源，網易的圖就沒有規則，同一張圖的兩個
// 尺寸認不成一張（standInHandover 的「two addresses of one artwork」）。這裡照網易雲的圖床規則登記一份
// （真實的規則由接管網易雲的外部音源模組登記）：126.net 下的圖在 `param=<寬>y<高>` 裡要尺寸。
const isProbeNeteasePicture = (url: URL): boolean => url.hostname.endsWith('.126.net');
registerCoverUrlRule({
    provider: 'netease',
    sized: (url, size) => (isProbeNeteasePicture(url) ? `${url.origin}${url.pathname}?param=${size}y${size}` : null),
    identity: url => (/^p\d+\.music\.126\.net$/i.test(url.hostname) ? `netease:${url.pathname}` : null),
    original: (url) => {
        if (!isProbeNeteasePicture(url) || !url.searchParams.has('param')) return null;
        url.searchParams.delete('param');
        return url.toString();
    },
    requestedSize: url => (isProbeNeteasePicture(url) ? Number((url.searchParams.get('param') ?? '').split(/[xy]/i)[0]) || null : undefined),
});
// dev/probes/gridEntrancePerf.probe.tsx

/**
 * 大歌單開啟時的**真實**代價：掛的是真正的 GridView（外部提供 tracks，所以它不會去請求
 * provider），按按鈕時把網格掛上去（入場計劃由 morphPlan 這個 prop 給），然後用 PerformanceObserver +
 * rAF 取樣這一個視窗：
 *
 * - longtask：主執行緒被佔住超過 50ms 的塊（幀掉在這裡）
 * - 幀間隔的最差值與超過 32ms 的幀數（肉眼能看到的頓）
 *
 * 觀感相關的東西一個都不要改（曲線、時長、位移全保留），這個探針只負責給出「還有多少
 * 主執行緒時間被吃掉」的答案。數字直接寫在 data-probe-reading 上，由 component 用例斷言。
 *
 * 注意：這裡的卡片是真實 PolaroidCard（有封面、按鈕、陰影），所以 mount 成本是可信的；
 * 但它不經過首頁的 morph 合成層，只量「網格掛載 + 級聯入場」這一段 —— 那正是大歌單開啟時
 * 和動畫搶主執行緒的部分。
 */

const PLAYLIST = {
    source: 'online',
    providerId: 'netease',
    id: 'perf-playlist',
    name: 'Perf Playlist',
    type: 'playlist',
    coverUrl: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#3b5bdb"/></svg>')}`,
} as never;

/**
 * 生成一首歌：欄位形狀與 omni 返回的一致，封面用 data URI（把網路/解碼排除在測量之外）。
 * `picture` is a cover the card does show: the grid reads a track's cover off its album, so a
 * track made without one is drawn with the empty plate (which is what the measurements here
 * have always been taken with).
 */
const makeTrack = (index: number, picture?: string) => ({
    id: 1_000_000 + index,
    name: `Track ${index}`,
    artists: [{ id: 7, name: 'Probe Artist' }],
    album: { id: 9, name: 'Probe Album', ...(picture ? { coverUrl: picture } : {}) },
    duration: 180000,
    coverUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#2f9e44"/><text x="32" y="40" font-size="20" text-anchor="middle" fill="#fff">${index % 10}</text></svg>`)}`,
}) as never;

// 探針裡的歌沒寫來源，按老形狀算在 PLAYLIST.providerId 名下。卡片會看「這首歌的來源此刻在不在」（不在的置灰），
// 探針不裝模組，這裡登記一個只有名字的音源，讓這些歌和真實頁面裡一樣算作來源在。
const probeProvider: OnlineMusicProvider = {
    id: 'netease', displayName: 'Perf probe',
    capabilities: {
        search: false, playback: false, lyrics: false, auth: false, userLibrary: false, playlists: true, albums: false,
        artists: false, recommendations: false, mutations: false, wordByWordLyrics: false, explore: false,
    },
    normalizeSong: raw => raw as UnifiedSong,
};
registerOnlineMusicProvider(probeProvider);

const THEME = { primaryColor: '#4f8cf7', secondaryColor: '#4f8cf7', accentColor: '#4f8cf7' } as never;
const ENTRANCE_PLAN = { kind: 'cascade' } as const;
const LANDING_COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#3b5bdb"/></svg>')}`;

type PerfReading = {
    longTaskTotal: number;
    longTaskMax: number;
    longTaskCount: number;
    frames: number;
    worstFrame: number;
    slowFrames: number;
    /** 掛載了多少張卡片：渲染環是「視口附近的卡」，大歌單不該改變它。 */
    cards: number;
};

/**
 * What the handover of the stand-in to the centred card is tested with
 * (test/component/standInHandover.spec.ts). All absent, the page is as it always was.
 */
interface GridEntrancePerfProbeProps {
    /** The picture of the first track (the card the page is centred on): a URL the test serves, late or never. */
    firstCover?: string;
    /** Every track carries the picture that flies in, as the tracks of an album do. */
    albumCover?: boolean;
    /** How long after "open-landing" the flight has landed (its plan is taken back). */
    landingMs?: number;
    /** How many tracks the page opens with; 0 is a page that has stopped reading with none. */
    tracksAtFirst?: number;
    /** The tracks come this long after "open-landing"; the page is reading until then. Absent, they are there from the start. */
    tracksAfterMs?: number;
    /** The picture that flies in, where it is not to be the probe's own blue one: a URL the test serves. */
    flownCover?: string;
}

/** A resource that is still reading, with no track yet (`tracksAfterMs`): the stand-in is then the page's loading card. */
const createReadingResource = (key: string): CollectionResource => {
    const resource = createStaticCollectionResource(key, []);
    const reading = { ...resource.getSnapshot(), status: 'loading' as const };
    return { ...resource, getSnapshot: () => reading };
};

/** One commit of the grid: when React began to render for it, and how long it worked on that. */
type GridCommit = { startedAt: number; renderMs: number };

const GridEntrancePerfProbe: React.FC<GridEntrancePerfProbeProps> = ({
    firstCover, albumCover = false, landingMs = 500, tracksAtFirst = 2000, tracksAfterMs, flownCover = LANDING_COVER,
}) => {
    const [trackCount, setTrackCount] = React.useState(tracksAtFirst);
    // For a test: what a host measures before it backs out of a page (to measure in
    // mid-handover), and the comparison of two pictures and the handover itself (to put
    // pictures and cards of its own to).
    React.useEffect(() => {
        const hooks = window as unknown as {
            __probeCentredCard?: typeof probeCentredCard;
            __picturesLookAlike?: typeof picturesLookAlike;
            __handOverStandIn?: typeof handOverStandIn;
        };
        hooks.__probeCentredCard = probeCentredCard;
        hooks.__picturesLookAlike = picturesLookAlike;
        hooks.__handOverStandIn = handOverStandIn;
    }, []);
    // The tracks have not come yet (`tracksAfterMs`).
    const [isReading, setIsReading] = React.useState(false);
    // Every commit of the grid since it was last opened, for a test to read.
    const noteCommit = React.useCallback<React.ProfilerOnRenderCallback>((_id, _phase, actualDuration, _baseDuration, startTime) => {
        ((window as unknown as { __gridCommits?: GridCommit[] }).__gridCommits ??= []).push({ startedAt: startTime, renderMs: actualDuration });
    }, []);
    const [runId, setRunId] = React.useState(0);
    const [entrance, setEntrance] = React.useState(true);
    const [running, setRunning] = React.useState(false);
    const [reading, setReading] = React.useState<PerfReading | null>(null);
    // 分頁模式：曲目像線上大歌單那樣分頁到達（見 scriptedPagingResource），量分頁過程中的幀成本。
    const [paging, setPaging] = React.useState(false);
    const [pagingResource, setPagingResource] = React.useState<CollectionResource | null>(null);
    const tracks = React.useMemo(
        () => Array.from({ length: trackCount }, (_, index) => makeTrack(index, albumCover ? LANDING_COVER : index === 0 ? firstCover : undefined)),
        [albumCover, firstCover, trackCount],
    );
    // 曲目從靜態資源來（不發請求），與真實宿主給網格的形態一致；還沒讀到時是一個讀著的資源。
    const staticResource = React.useMemo(() => createStaticCollectionResource('probe:perf', tracks), [tracks]);
    const readingResource = React.useMemo(() => createReadingResource('probe:perf'), []);
    const resource = paging ? pagingResource : isReading ? readingResource : staticResource;
    React.useEffect(() => () => pagingResource?.dispose(), [pagingResource]);

    // 「有封面飛來」的那種開啟：計劃是 'morph'、帶著飛來的那張圖，半秒後計劃收回（真實轉場落地
    // 時就是這樣）。undefined = 不是這種開啟。
    const [landingPlan, setLandingPlan] = React.useState<CollectionMorphPlan | null | undefined>(undefined);

    const start = () => {
        setReading(null);
        setRunning(false);
        setLandingPlan(undefined);
        // 分頁資源在每次開啟時新建：分頁從開啟那一刻開始，正好落在測量窗口裡。
        setPagingResource(paging ? createScriptedPagingResource(`probe:paging:${runId + 1}`, tracks) : null);
        // 每次換 key 重新掛載，模擬一次「開啟」
        setRunId(current => current + 1);
    };

    // When the page was told that the flight had landed, on the page's own clock: in the commit
    // that takes the plan back, right after the grid's own effects of that commit. A test times
    // the handover from here (the click that opens the page is not on the page's clock).
    React.useLayoutEffect(() => {
        if (landingPlan === null) {
            (window as unknown as { __landedAt?: number }).__landedAt ??= performance.now();
        }
    }, [landingPlan]);

    const startLanding = () => {
        start();
        (window as unknown as { __gridCommits?: GridCommit[] }).__gridCommits = [];
        (window as unknown as { __landedAt?: number }).__landedAt = undefined;
        setLandingPlan({ kind: 'morph', coverUrl: flownCover, title: 'Clicked Card' });
        setTimeout(() => setLandingPlan(current => (current ? null : current)), landingMs);
        if (tracksAfterMs !== undefined) {
            setIsReading(true);
            setTimeout(() => setIsReading(false), tracksAfterMs);
        }
    };

    // 開著測量的視窗：網格掛載 + 級聯入場的前 1.6 秒。
    React.useEffect(() => {
        if (runId === 0) return;
        setRunning(true);

        const longTasks: number[] = [];
        const observer = typeof PerformanceObserver === 'function'
            ? new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    longTasks.push(entry.duration);
                }
            })
            : null;
        try {
            observer?.observe({ entryTypes: ['longtask'] });
        } catch {
            // longtask 不被支援時退化成只看幀
        }

        const frameGaps: number[] = [];
        let last = performance.now();
        let raf = 0;
        const startedAt = last;
        const tick = (now: number) => {
            frameGaps.push(now - last);
            last = now;
            if (now - startedAt < 1600) {
                raf = requestAnimationFrame(tick);
                return;
            }
            observer?.disconnect();
            const sorted = [...frameGaps].sort((a, b) => a - b);
            setReading({
                longTaskTotal: longTasks.reduce((sum, value) => sum + value, 0),
                longTaskMax: longTasks.length > 0 ? Math.max(...longTasks) : 0,
                longTaskCount: longTasks.length,
                frames: frameGaps.length,
                worstFrame: sorted.length > 0 ? sorted[sorted.length - 1] : 0,
                // 32ms ≈ 兩幀：低於這個數的抖動肉眼基本看不出來
                slowFrames: frameGaps.filter(gap => gap > 32).length,
                cards: document.querySelectorAll('[data-folia-grid-item-id]').length,
            });
            setRunning(false);
        };
        raf = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(raf);
            observer?.disconnect();
        };
    }, [entrance, runId]);

    const buttonClass = 'rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10';

    return (
        <div className="min-h-screen bg-zinc-900 text-zinc-200">
            {/* 工具條必須在網格之上：GridView 是 fixed inset-0 z-[110]，否則連按鈕都點不到。 */}
            <div className="flex flex-wrap items-center gap-2 p-4" style={{ position: 'relative', zIndex: 200 }}>
                <button type="button" data-probe-action="open" className={buttonClass} onClick={start} disabled={running}>
                    開啟 {trackCount} 首的歌單並測量
                </button>
                <button type="button" data-probe-action="open-landing" className={buttonClass} onClick={startLanding} disabled={running}>
                    按「有封面飛來」開啟（放出替身卡）
                </button>
                {/* 對照組：同樣的網格、同樣的掛載成本，但不給入場計劃（卡片走網格自帶的入場：原地翻進來）。
                    兩者的差就是「級聯入場」比它多吃掉的主執行緒時間。 */}
                <button
                    type="button"
                    data-probe-entrance={entrance ? 'on' : 'off'}
                    className={buttonClass}
                    onClick={() => setEntrance(current => !current)}
                >
                    入場動畫：{entrance ? '开' : '关（对照组）'}
                </button>
                <button
                    type="button"
                    data-probe-paging={paging ? 'on' : 'off'}
                    className={buttonClass}
                    onClick={() => { setPaging(current => !current); setReading(null); }}
                >
                    曲目到達：{paging ? '分页（150 + 每 100ms 1000 首）' : '一次给全'}
                </button>
                {[500, 2000, 5000].map(count => (
                    <button
                        key={count}
                        type="button"
                        data-probe-size={count}
                        className={buttonClass}
                        onClick={() => { setTrackCount(count); setReading(null); }}
                    >
                        {count} 首
                    </button>
                ))}
                <span className="text-xs text-zinc-400" data-probe-reading={reading ? JSON.stringify(reading) : ''}>
                    {reading
                        ? `longtask ${reading.longTaskTotal.toFixed(0)}ms / 最大 ${reading.longTaskMax.toFixed(0)}ms ×${reading.longTaskCount}；掉帧 ${reading.slowFrames} 帧，最差 ${reading.worstFrame.toFixed(0)}ms；卡片 ${reading.cards}`
                        : (running ? '测量中…' : '待测量')}
                </span>
            </div>

            {/* 高度固定，讓網格有一塊穩定的視口 */}
            <div style={{ position: 'relative', height: 'calc(100vh - 64px)' }}>
                {runId > 0 ? (
                    <React.Profiler id="grid" onRender={noteCommit}>
                        <GridView
                            key={runId}
                            title="Perf Playlist"
                            mode="tracks"
                            collection={PLAYLIST}
                            resource={resource}
                            theme={THEME}
                            isDaylight={false}
                            isInteractive
                            onBack={() => {}}
                            onDone={() => {}}
                            // "open": the cards' entrance is what is measured, by a plan of kind
                            // 'cascade' (no cover flies to the page, so it puts up no stand-in);
                            // the control group gets no plan at all.
                            // "open-landing": the plan of a page a cover flies to ('morph'), and
                            // none once the flight has landed.
                            morphPlan={landingPlan === undefined ? (entrance ? ENTRANCE_PLAN : null) : landingPlan}
                        />
                    </React.Profiler>
                ) : null}
            </div>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'gridEntrancePerf',
    title: '大歌单打开的帧预算（真实 GridView）',
    description: '挂真实的 GridView + 2000/5000 首外部 tracks，测 longtask 与掉帧，用于判断级联入场的单帧成本。',
    Component: GridEntrancePerfProbe,
};

export default definition;
