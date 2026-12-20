// src/utils/libraryWallSeamDirection.ts
// bravais 資訊條的方向偏好（純資料，葉子層）：豎向（從塊與塊之間的豎縫裂開）、橫向（從塊行之間的橫縫裂開）、自動（按
// 視口的寬高比：豎著的螢幕用橫條，橫著的用豎縫）、自動（反向）（同一個判斷，結果反過來：豎著的螢幕用豎縫，橫著的用橫條）。
// store、設定分割槽、命令面板與 stage 共用這一份。
// 兩種「自動」只看視口形狀，不判斷是不是手機：豎著拿的平板、拉成豎長條的桌面視窗一樣算豎著的螢幕。高至少是寬的 1.1 倍才算豎著，
// 接近方形的視窗在拖動時不會來回換方向。

export type LibraryWallSeamDirection = 'auto' | 'auto-reverse' | 'vertical' | 'horizontal';

/** 設定分割槽與命令面板列出的順序。 */
export const LIBRARY_WALL_SEAM_DIRECTIONS: readonly LibraryWallSeamDirection[] = Object.freeze(['auto', 'auto-reverse', 'vertical', 'horizontal'] as const);

export const DEFAULT_LIBRARY_WALL_SEAM_DIRECTION: LibraryWallSeamDirection = 'auto';

export const isLibraryWallSeamDirection = (value: unknown): value is LibraryWallSeamDirection => (
    value === 'auto' || value === 'auto-reverse' || value === 'vertical' || value === 'horizontal'
);

/** 儲存或匯入的取值：認識的原樣返回，其餘回預設（自動）。 */
export const normalizeLibraryWallSeamDirection = (value: unknown): LibraryWallSeamDirection => (
    isLibraryWallSeamDirection(value) ? value : DEFAULT_LIBRARY_WALL_SEAM_DIRECTION
);

/** 各取值的介面名與說明（設定分割槽、命令面板 picker、匯入確認框共用）。 */
export const LIBRARY_WALL_SEAM_DIRECTION_TEXT: Readonly<Record<LibraryWallSeamDirection, { label: string; description: string }>> = Object.freeze({
    auto: { label: 'options.bravaisSeamDirectionAuto', description: 'options.bravaisSeamDirectionAutoDesc' },
    'auto-reverse': { label: 'options.bravaisSeamDirectionAutoReverse', description: 'options.bravaisSeamDirectionAutoReverseDesc' },
    vertical: { label: 'options.bravaisSeamDirectionVertical', description: 'options.bravaisSeamDirectionVerticalDesc' },
    horizontal: { label: 'options.bravaisSeamDirectionHorizontal', description: 'options.bravaisSeamDirectionHorizontalDesc' },
});

/** 「豎著的螢幕」：高 ≥ 寬 × 1.1（寬高比 ≤ 10 / 11）。 */
export const LIBRARY_WALL_PORTRAIT_QUERY = '(max-aspect-ratio: 10/11)';

/** 此刻資訊條該不該橫著開：自動時豎著的螢幕橫著開，自動（反向）時橫著的螢幕橫著開。 */
export const resolveLibraryWallSeamHorizontal = (direction: LibraryWallSeamDirection, portrait: boolean): boolean => {
    if (direction === 'auto') return portrait;
    if (direction === 'auto-reverse') return !portrait;
    return direction === 'horizontal';
};
