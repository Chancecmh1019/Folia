import React, { useEffect } from 'react';
import '../../src/i18n/config';
import GridViewOverlayHost from '../../src/library/app/GridViewOverlayHost';
import type { ProbeDefinition } from './definition';
import { ProbeControlPanel } from './libraryBehavior/ProbeControlPanel';
import {
    onProbeBackCollection,
    onProbePopCollectionTo,
    useLibraryProbeHarness,
} from './libraryBehavior/useLibraryProbeHarness';
import { usePaletteTypingStandIn } from './paletteTypingStandIn';
// dev/probes/libraryBehavior.probe.tsx

/**
 * 集合詳情的行為迴歸探針：掛真實的 GridViewOverlayHost（真實 GridView、導航 store、morph、命令
 * surface 註冊），資料來自兩個記憶體假 provider、本地曲庫 fixture 和 Navidrome 墊片。
 *
 * 它是重構期間的迴歸閘門：test/component/libraryBehavior.spec.ts 通過 window.__libraryProbe 驅動它，
 * 斷言請求賬、回撥賬和 surface 狀態，而不是畫素。手動點檢時左側面板能做同樣的事。
 *
 * 宿主區域套了一層 transform：GridView 是 `fixed inset-0`，transform 讓它以這塊區域為包含塊，
 * 不會蓋住左側面板。
 */
const LibraryBehaviorProbe: React.FC = () => {
    const harness = useLibraryProbeHarness();
    // 牆上打字交給 bravais 縫裡的過濾輸入位（命令面板那一支的替身，見 paletteTypingStandIn）。
    usePaletteTypingStandIn();

    // 手動點檢的直達：?suite=bravais&artist=artist-main 在就緒後切 suite、開啟那個歌手頁（與 window.__libraryProbe 同一條路）。
    const ready = harness.ready;
    useEffect(() => {
        if (!ready) return undefined;
        const params = new URLSearchParams(window.location.search);
        const suite = params.get('suite');
        const artist = params.get('artist');
        const api = window.__libraryProbe;
        if (!api || (!suite && !artist)) return undefined;
        if (suite) api.setSuite(suite as Parameters<typeof api.setSuite>[0]);
        const timer = artist ? window.setTimeout(() => api.openArtist(artist as Parameters<typeof api.openArtist>[0]), 600) : 0;
        return () => window.clearTimeout(timer);
    }, [ready]);

    return (
        <div className="fixed inset-0" style={{ backgroundColor: 'var(--bg-color)', color: 'var(--text-primary)' }}>
            <ProbeControlPanel harness={harness} />
            <div
                data-probe-host
                className="absolute inset-y-0 left-[300px] right-0 overflow-hidden"
                style={{ transform: 'translateZ(0)' }}
            >
                {harness.ready && (
                    <GridViewOverlayHost
                        surfaceProps={harness.surfaceProps}
                        onOpenCollection={harness.onOpenCollection}
                        onPushCollection={harness.onPushCollection}
                        onPopCollectionTo={onProbePopCollectionTo}
                        onBackCollection={onProbeBackCollection}
                        isInteractive
                    >
                        {() => (
                            <div data-probe-home className="flex h-full items-center justify-center text-sm opacity-50">
                                Probe home — open a fixture from the panel
                            </div>
                        )}
                    </GridViewOverlayHost>
                )}
            </div>
        </div>
    );
};

export default {
    id: 'libraryBehavior',
    title: '集合详情行为回归（真实 GridViewOverlayHost）',
    description: '假 provider + 本地/Navidrome fixture，覆盖分页、缓存、筛选、播放入队、编辑、导航恢复；重构期间每步跑的回归闸门。',
    Component: LibraryBehaviorProbe,
} satisfies ProbeDefinition;
