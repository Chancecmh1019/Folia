import type { CSSProperties } from 'react';

// src/components/app/presentation/playerVisualizerBackdrop.ts
// 首頁牆後面透出來的播放頁 visualizer 怎麼畫（bravais「牆後的畫面」設定，設計稿 §11）。資料庫 stage 經契約的
// reportPlayerBackdrop 報兩個開關（useLibraryPlayerOcclusionStore 的 selectLibraryPlayerBackdrop），App 只認報告、
// 不認識 suite，也不讀 suite 的偏好：
// - 歌詞文字：visualizer 的 showText 原來只在播放頁為真（首頁的 visualizer 不畫文字，省開銷、首頁不花）；stage 報了
//   lyrics 時首頁顯示著（不被面板蓋住；設定彈窗蓋著時首頁仍顯示在遮罩下面，照畫，牆後的畫面不隨設定開關變）也畫。
//   播放頁不受影響（設定彈窗蓋著時不畫）。
// - 模糊：visualizer 那一層（player-visual-surface）加一層 CSS filter 的模糊。只在首頁牆顯示著時（含設定彈窗蓋著、
//   進 Lattice 的交接期間，牆的窗還開著）；回播放頁立即撤掉（過渡 300ms）。選它而不是 backdrop-filter：一次合成層的模糊、開銷與透光處
//   的多少無關；backdrop-filter 要先把背後的畫面拷出來、而且每個窗 / 縫各算一遍。
// stage 只在牆或縫真的透著時才報 true，完全實色時 visualizer 本來就解除安裝了。

/** 模糊半徑。夠大（≥ 20px）時合成器的模糊會先降取樣，開銷基本不隨半徑漲。 */
export const LIBRARY_BACKDROP_BLUR_PX = 24;

/** visualizer 畫不畫歌詞文字：播放頁照舊（設定彈窗蓋住時不畫）；首頁顯示著（設定彈窗蓋著也算）且 stage 報了 lyrics 時也畫。 */
export const resolveVisualizerShowText = ({
    currentView,
    isSettingsModalOpen,
    isPanelOpen,
    backdropLyrics,
}: {
    currentView: string;
    isSettingsModalOpen: boolean;
    isPanelOpen: boolean;
    backdropLyrics: boolean;
}): boolean => (
    (currentView === 'player' && !isSettingsModalOpen)
    || (currentView === 'home' && !isPanelOpen && backdropLyrics)
);

/** visualizer 那一層要不要模糊：首頁牆露著（buildHomeSurfacePresentation 的 shouldRevealHomeSurface）且 stage 報了 blur。 */
export const resolveVisualizerBackdropBlur = ({
    shouldRevealHomeSurface,
    backdropBlur,
}: {
    shouldRevealHomeSurface: boolean;
    backdropBlur: boolean;
}): boolean => shouldRevealHomeSurface && backdropBlur;

const BLURRED: CSSProperties = Object.freeze({ filter: `blur(${LIBRARY_BACKDROP_BLUR_PX}px)`, transition: 'filter 300ms ease' });
const SHARP: CSSProperties = Object.freeze({ transition: 'filter 300ms ease' });

/** player-visual-surface 的內聯樣式（引用穩定，不讓 App 每次渲染都換一個 style 物件）。 */
export const visualizerBackdropStyle = (blurred: boolean): CSSProperties => (blurred ? BLURRED : SHARP);
