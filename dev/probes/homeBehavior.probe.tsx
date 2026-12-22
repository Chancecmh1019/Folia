import React, { useMemo } from 'react';
import '../../src/i18n/config';
import Home from '../../src/components/app/Home';
import type { ProbeDefinition } from './definition';
import {
    isProbeSandbox,
    useHomeProbeEnvironment,
    useHomeProbeModel,
    type HomeProbeLibrary,
} from './homeBehavior/useHomeProbeHarness';
import { usePaletteTypingStandIn } from './paletteTypingStandIn';
import { WallToolsHostContext } from '../../src/components/wall/wallToolsHost';
import { PROBE_WALL_TOOLS_HOST } from './homeBehavior/probeWallToolsHost';
// dev/probes/homeBehavior.probe.tsx

/**
 * 首頁與目錄（GridMap）的行為迴歸探針：掛真實的 `Home`（GridViewOverlayHost → registry 解析出的首頁
 * surface，網格 suite 下就是 Grid3D），所以首頁三類來源、GridMap、批次面板和從首頁開啟的集合詳情都在覆蓋內。
 * 資料來自首頁檔的兩個假 provider（兩個已登入賬戶）、沙盒 IndexedDB 裡的本地曲庫種子和 Navidrome 墊片。
 *
 * 它是 P3 的迴歸閘門：test/component/homeBehavior.spec.ts 通過 window.__homeProbe 驅動它，斷言請求賬、
 * 回撥賬、服務呼叫賬與宿主收到的集合描述。只在沙盒模式執行（測試瀏覽器裡自動開啟；手動開啟要加 `&sandbox`），
 * 因為它要往 IndexedDB 寫種子。
 *
 * 宿主區域套了一層 transform：GridMap、GridView 都是 `fixed inset-0`，transform 讓它們以這塊區域為包含塊。
 * 牆面工具的宿主（真 App 在 WallToolsDockHost 上提供）這裡用只記賬的假宿主（probeWallToolsHost）包在 Home 外面。
 */
const HomeProbeStage: React.FC<{ library: HomeProbeLibrary }> = ({ library }) => {
    const { model, mountKey } = useHomeProbeModel(library);
    return (
        <WallToolsHostContext.Provider value={PROBE_WALL_TOOLS_HOST}>
            <Home key={mountKey} model={model} />
        </WallToolsHostContext.Provider>
    );
};

const HomeBehaviorProbe: React.FC = () => {
    const sandbox = useMemo(isProbeSandbox, []);
    const library = useHomeProbeEnvironment(sandbox);
    // 牆上打字交給 bravais 縫裡的過濾輸入位（命令面板那一支的替身，見 paletteTypingStandIn）。
    usePaletteTypingStandIn();

    return (
        <div
            data-probe-host
            className="fixed inset-0 overflow-hidden"
            style={{ transform: 'translateZ(0)', backgroundColor: 'var(--bg-color)', color: 'var(--text-primary)' }}
        >
            {!sandbox && (
                <div className="flex h-full items-center justify-center text-sm opacity-60">
                    homeBehavior 需要沙盒模式：在地址上加 &amp;sandbox（會寫入本頁的 IndexedDB）。
                </div>
            )}
            {sandbox && library && <HomeProbeStage library={library} />}
        </div>
    );
};

export default {
    id: 'homeBehavior',
    title: '首頁與目錄行為迴歸（真實 Home / Grid3D / GridMap）',
    description: '首頁檔假 provider + 本地 / Navidrome 种子，覆蓋條目、開啟、GridMap 篩選、批量、隱藏、匯入；P3 每步跑的迴歸閘門。',
    Component: HomeBehaviorProbe,
} satisfies ProbeDefinition;
