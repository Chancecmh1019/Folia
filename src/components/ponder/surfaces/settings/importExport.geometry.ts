import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/settings/importExport.geometry.ts
// importExport.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 設定 · 儲存與備份裡「備份與匯入」那一組，座標系是那塊面板。
 *
 * 一排選「帶哪個主題」的小膠囊、一塊貼上用的文本框、底下一排按鈕（匯出、複製 JSON，
 * 右端單獨一顆匯入）。匯入那顆和別的按鈕隔開，因為它是唯一會改動本機設定的那顆。
 */
export const IMPORT_EXPORT_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.34, height: 0.07 },
    card: { left: 0.03, right: 0.03, top: 0.12, bottom: 0.02 },
    copy: { left: 0.06, right: 0.06, top: 0.16, height: 0.13 },
    themeChips: { left: 0.06, right: 0.06, top: 0.34, height: 0.10 },
    textarea: { left: 0.06, right: 0.06, top: 0.49, height: 0.26 },
    exportButtons: { left: 0.06, top: 0.80, width: 0.40, height: 0.11 },
    importButton: { right: 0.06, top: 0.80, width: 0.20, height: 0.11 },
    /** 以下屬於結果層：按下匯入之後先彈的那個逐項對照框。 */
    dialog: { left: 0.10, right: 0.10, top: 0.07, bottom: 0.07 },
    /** 相對 dialog：分組標題、可逐條勾選的改動行、以及總是攤開的衍生改動。 */
    dialogGroups: { left: 0.06, right: 0.06, top: 0.16, height: 0.44 },
    dialogDerived: { left: 0.06, right: 0.06, top: 0.64, height: 0.18 },
} satisfies Record<string, PonderRelativeRect>;
