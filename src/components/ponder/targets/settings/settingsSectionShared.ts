import type { PonderAnchorSource, PonderRelativeRect, PonderSurfaceKind } from '../../../../types/ponder';

// src/components/ponder/targets/settings/settingsSectionShared.ts
// 設定面板裡一組的錨點寫法。
//
// 檔名不是 *.target.ts：登入檔用 glob 收目標，共用件混進去會被當成缺 default export
// 的目標直接拋錯。

/** 一組設定：一塊居中的合成面板。寬高各組自己給，因為它們行數差得遠。 */
export const settingsPanel = (
    surfaceKind: PonderSurfaceKind,
    labelKey: string,
    rect: { top: number; width: number; height: number },
): PonderAnchorSource => ({
    kind: 'synthetic',
    rect: { left: 0.5, top: rect.top, width: rect.width, height: rect.height, anchorX: 'center' },
    role: 'surface',
    surfaceKind,
    labelKey,
});

/** 面板裡的一塊區域：只給幾何和落點，框不畫 —— 合成介面已經把它畫出來了。 */
export const settingsRegion = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);
