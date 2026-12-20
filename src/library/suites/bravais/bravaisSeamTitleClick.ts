// src/library/suites/bravais/bravaisSeamTitleClick.ts
// 點縫裡的豎排標題切換開口（設計稿 §5「開口等級」）：完整資訊條上點標題區域收成書脊，書脊上點豎排標題展開回完整資訊條。
// 這裡是純規則：一次點選算不算「點標題」。鍵盤啟用（Enter / Space，click 的 detail 為 0）總是算；指標點按時，按下到
// 鬆開挪動超過閾值（在標題上拖了一段，像是想拖選文字）或此刻有落在標題裡的文字選區，就不算。

/** 按下到鬆開挪動超過它就當成拖動，不切換（px）。 */
export const BRAVAIS_SEAM_TITLE_DRAG_PX = 4;

export type BravaisSeamTitleClick = {
    /** click 事件的 detail：0 = 鍵盤啟用。 */
    detail: number;
    /** 按下時的指標位置（主鍵按下才有；沒記到為 null）。 */
    down: { x: number; y: number } | null;
    /** click 時的指標位置。 */
    at: { x: number; y: number };
    /** 此刻有沒有落在標題區域裡的、非空的文字選區。 */
    hasSelection: boolean;
};

/** 這一下點選要不要切換開口。 */
export const shouldToggleSeamFromTitle = ({ detail, down, at, hasSelection }: BravaisSeamTitleClick): boolean => {
    if (detail === 0) return true;
    if (hasSelection) return false;
    if (!down) return true;
    return Math.hypot(at.x - down.x, at.y - down.y) <= BRAVAIS_SEAM_TITLE_DRAG_PX;
};
