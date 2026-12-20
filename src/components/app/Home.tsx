import React, { useMemo } from 'react';
import GridViewOverlayHost from '../../library/app/GridViewOverlayHost';
import LibraryAccountHost from '../../library/app/LibraryAccountHost';
import { resolveLibrarySurface } from '../../library/registry';
import { useLibrarySuiteStore } from '../../library/core/suite/useLibrarySuiteStore';
import { useLibraryDirectoryBatchController } from '../../library/app/useLibraryDirectoryBatchController';
import { useLibraryHomeResources } from '../../library/app/useLibraryHomeResources';
import { createLibraryPlaybackPort } from '../../library/app/createLibraryPlaybackPort';
import type { HomeViewModel } from './home/buildHomeModel';
import { useFoliumHomeNavigation } from './home/useFoliumHomeNavigation';
import { closeFoliumHomeTab } from '../../mods/folium/registries/homeTabs';
import { FoliumHomePage } from './home/FoliumHomePage';
import { countRender } from '../../dev/renderCount';

// App-level entry for the home surface backed by a view model.
// 首頁 surface 經 Library registry 解析：選中的 suite 實現了首頁就用它，否則回退預設 suite（網格的 Grid3D）。
// 外殼只交出首頁模型與開啟集合的入口，不直接 import 任何 suite。
type AppHomeProps = {
    model: HomeViewModel;
    isHomeFullyHidden?: boolean;
    isInteractive?: boolean;
};

const Home: React.FC<AppHomeProps> = ({ model, isHomeFullyHidden, isInteractive = true }) => {
    countRender('Home');
    // 模組的首頁頁面：外殼只訂閱生成擴充套件頁籤必需的條目與選中態；頁面自己要的訂閱隨 FoliumHomePage 掛載。
    const { extraTabs, activeEntry } = useFoliumHomeNavigation();
    // 只在切換 suite 時變（開發版浮層）；同一個回退結果是同一個元件，首頁不會因此重新掛載。
    const suiteId = useLibrarySuiteStore(state => state.suite);
    // 目錄批次動作（本地資料夾 / 專輯 / 歌手的播放、入隊、建歌單、刪除、重掃）：首頁一個控制器，不隨渲染重建。
    const directoryActions = useLibraryDirectoryBatchController(model.surfaceProps);
    // 首頁資源（線上收藏專輯、電臺 feed、Navidrome 概覽、資料夾樹、匯入與開啟等首頁動作）：首頁一份，任何 suite 的
    // 首頁都訂閱同一份，換 suite 不重新請求；首頁整個藏起或解除安裝時才作廢（回來重新讀）。
    const homeResources = useLibraryHomeResources(model.surfaceProps, { active: !isHomeFullyHidden });
    // 首頁的播放埠（探索頁歌曲卡片上的速記簿與歌單選擇器用它）。
    const playback = useMemo(() => createLibraryPlaybackPort(model.surfaceProps), [model.surfaceProps]);
    if (isHomeFullyHidden) {
        return null;
    }

    const homeSurface = resolveLibrarySurface('home', suiteId);
    const HomeSurface = homeSurface.component;

    return (
        <>
            {/* 模組頁面開著時原生首頁整層 inert，並且自成層疊上下文（isolate）：集合層（GridView / GridMap / TUI 的
                z-[110]）、宿主對話方塊（z-[120]/[140]）、開發版 suite 切換浮層只在這一層裡比高低，整層壓在頁面（z-[60]）
                下面——集合開著時 openHomeTab 開啟的頁面不會被它蓋住。就地渲染的登入彈窗不在這一層裡，仍在頁面之上。 */}
            <div className={activeEntry ? 'absolute inset-0 isolate' : 'absolute inset-0'} inert={Boolean(activeEntry)}>
                <GridViewOverlayHost
                    surfaceProps={model.surfaceProps}
                    onOpenCollection={model.onOpenCollection}
                    onPushCollection={model.onPushCollection}
                    onPopCollectionTo={model.onPopCollectionTo}
                    onBackCollection={model.onBackCollection}
                    isInteractive={isInteractive && !activeEntry}
                >
                    {(openGridView, isHomeGridInteractive) => (
                        <React.Suspense fallback={null}>
                            <HomeSurface
                                {...model.surfaceProps}
                                account={model.account}
                                extraTabs={extraTabs}
                                onNativeTabSelected={closeFoliumHomeTab}
                                onOpenGridView={openGridView}
                                isInteractive={isHomeGridInteractive}
                                declaredActions={homeSurface.declaredActions}
                                directoryActions={directoryActions}
                                homeResources={homeResources}
                                playback={playback}
                            />
                        </React.Suspense>
                    )}
                </GridViewOverlayHost>
            </div>
            {activeEntry && (
                <FoliumHomePage entry={activeEntry} extraTabs={extraTabs}
                    account={model.account} surfaceProps={model.surfaceProps} />
            )}
            {/* 登入彈窗與切換確認框：壽命與首頁 surface 相同（首頁整個藏起時解除安裝），換 suite 不解除安裝。 */}
            <LibraryAccountHost
                account={model.account}
                theme={model.surfaceProps.theme}
                isInteractive={isInteractive}
            />
        </>
    );
};

// Memoised because App re-renders on every store write anywhere in the app, while `homeModel`
// only changes for the 35 values it is actually built from. Without this the whole home tree
// re-runs for a volume drag.
export default React.memo(Home);
