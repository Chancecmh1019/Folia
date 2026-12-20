// src/components/app/presentation/buildHomeSurfacePresentation.ts

type BuildHomeSurfacePresentationInput = {
    currentView: string;
    isSettingsModalOpen: boolean;
    isPanelOpen: boolean;
    /** 翻牌交接進 Lattice 期間（wallHandoffPresentation.keepsHome）：首頁層留著、保持顯示，Lattice 疊在上面落下來。 */
    keepsHomeForHandoff?: boolean;
};

// Derives independent mount and visibility state for the Home surface.
// 三個值各管一件事：
// - shouldKeepHomeMounted：首頁外殼掛著（為假 350ms 後 Home 返回 null，surface / stage 一起解除安裝）；
// - shouldRevealHomeSurface：首頁層看得見（visibility / 整層 opacity）；
// - shouldShowHomeSurface：首頁可互動（isInteractive、pointer-events）。
// 設定彈窗蓋在首頁上時（2026-10-09，使用者要求）：首頁照常顯示在半透明遮罩下面、只是不可互動——資料庫原地留著，
// 關掉設定不重新淡入，bravais 實色牆也繼續遮擋 visualizer（見 playerVisualizerMount）。
export const buildHomeSurfacePresentation = ({
    currentView,
    isSettingsModalOpen,
    isPanelOpen,
    keepsHomeForHandoff = false,
}: BuildHomeSurfacePresentationInput) => {
    // Overlays may hide Home while it is active, but must not remount it from the player view.
    const shouldKeepHomeMounted = currentView === 'home' || keepsHomeForHandoff;
    const shouldShowHomeSurface = currentView === 'home' && !isSettingsModalOpen && !isPanelOpen;
    // 顯示比可互動多兩種情況：設定彈窗蓋著首頁（牆在遮罩下面看得見），交接進 Lattice 時首頁牆還看得見；兩者都不接輸入。
    const shouldRevealHomeSurface = (currentView === 'home' && !isPanelOpen) || keepsHomeForHandoff;

    return {
        shouldKeepHomeMounted,
        shouldShowHomeSurface,
        shouldRevealHomeSurface,
    };
};
