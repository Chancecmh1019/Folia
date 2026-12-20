import type { LibrarySuiteId } from './suite.contract';

// src/library/core/suite/libraryStage.ts
// 集合宿主的分層呈現規則（B1）：開啟集合 / 歌手層時，首頁要不要藏起、要不要墊中性背景板。純函式，宿主
// （library/app/GridViewOverlayHost）按 registry 解析的結果呼叫，單測直接喂 id。

export type LibraryLayerPresentationInput = {
    /** 導航棧裡有沒有開啟的集合 / 歌手層。 */
    hasOpenLayer: boolean;
    /** 掛載著的 stage 屬於哪套 suite（resolveLibraryStage 的結果；沒有 stage 為 null）。 */
    stageSuiteId: LibrarySuiteId | null;
    /** 實際渲染當前層（集合或歌手頁，回退時是預設 suite）的 suite。 */
    layerSuiteId: LibrarySuiteId;
};

export type LibraryLayerPresentation = {
    /** 集合層之下墊 `--bg-color` 的中性背景板。 */
    showBackdrop: boolean;
    /** 首頁容器加 visibility: hidden（aria-hidden 與 pointer-events 不歸這裡管，開啟集合時照舊關掉）。 */
    hideHome: boolean;
};

const HOME_ONLY: LibraryLayerPresentation = Object.freeze({ showBackdrop: false, hideHome: false });
const STAGE_LAYER: LibraryLayerPresentation = Object.freeze({ showBackdrop: false, hideHome: false });
const OVERLAY_LAYER: LibraryLayerPresentation = Object.freeze({ showBackdrop: true, hideHome: true });

/**
 * 當前層由帶 stage 的 suite 渲染（掛著的 stage 正是它的）時，畫面由 stage 負責：不墊背景板、不藏首頁
 * （stage 夾在首頁與背景板之間，背景板會把它蓋住）。其它情況與沒有 stage 時完全一樣：打開了層就墊背景板、藏首頁。
 * 比較的是 suite id 而不只是「有沒有 stage」：當前層回退到預設 suite 時，掛著的 stage 不是它的，背景板照常。
 */
export const resolveLibraryLayerPresentation = ({
    hasOpenLayer,
    stageSuiteId,
    layerSuiteId,
}: LibraryLayerPresentationInput): LibraryLayerPresentation => {
    if (!hasOpenLayer) return HOME_ONLY;
    return stageSuiteId !== null && stageSuiteId === layerSuiteId ? STAGE_LAYER : OVERLAY_LAYER;
};
