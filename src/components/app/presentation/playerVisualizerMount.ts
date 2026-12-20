// src/components/app/presentation/playerVisualizerMount.ts
// 播放頁 visualizer 什麼時候掛載（App 的背景層）。兩種情況下畫面被完全蓋住、visualizer 解除安裝以免在下面空轉：
// - Lattice：進入即解除安裝，退出動畫結束（hasLatticeExited）後才重新掛載；
// - 資料庫 stage 報告完全遮擋（B6b，bravais 的實色檔）：首頁完全顯示並且遮擋已經穩定（settled）後才解除安裝；
//   首頁不再顯示（回播放頁、面板蓋上）或 stage 改報 false 時立即重新掛載。設定彈窗蓋在首頁上時首頁仍顯示著
//   （半透明遮罩下面透出的是牆，不是播放頁，2026-10-09），所以不重新掛載。
// - 翻牌交接（資料庫牆 ↔ Lattice）：首頁牆有窗時，進 Lattice 在窗關上之前、回資料庫牆從首頁牆報「有窗」起，交接要求它掛著
//   （wallHandoffPresentation.keepsVisualizer），壓過上面兩條：窗關上之前背後不能是空的，窗開啟之前要已經裝好。
// 這裡只認 stage 的報告，不認識任何 suite id，也不讀 suite 的偏好。

type PlayerVisualizerMountInput = {
    currentView: string;
    hasLatticeExited: boolean;
    /** buildHomeSurfacePresentation 的 shouldRevealHomeSurface：首頁層看得見（設定彈窗蓋著時也算，面板蓋著時不算）。 */
    shouldRevealHomeSurface: boolean;
    /** 掛著的 stage 報告自己完全遮擋播放頁（selectLibraryOccludesPlayer）。 */
    libraryOccludesPlayer: boolean;
    /** 首頁實色蓋上之後的穩定標記（useLibraryOcclusionSettled）。 */
    hasLibraryOcclusionSettled: boolean;
    /** 翻牌交接要求 visualizer 掛著（首頁牆的窗還開著 / 馬上要開）。 */
    handoffKeepsVisualizer?: boolean;
};

/** visualizer 是否掛載。三項遮擋條件缺一不可，任何一項失效都立即恢復掛載；交接要求掛著時一定掛著。 */
export const shouldMountPlayerVisualizer = ({
    currentView,
    hasLatticeExited,
    shouldRevealHomeSurface,
    libraryOccludesPlayer,
    hasLibraryOcclusionSettled,
    handoffKeepsVisualizer = false,
}: PlayerVisualizerMountInput) => handoffKeepsVisualizer || (
    currentView !== 'lattice'
    && hasLatticeExited
    && !(shouldRevealHomeSurface && libraryOccludesPlayer && hasLibraryOcclusionSettled)
);
