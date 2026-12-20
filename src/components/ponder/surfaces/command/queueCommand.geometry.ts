import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/command/queueCommand.geometry.ts
// queueCommand.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 佇列命令視窗，座標系是那扇視窗。
 *
 * 它長得像命令視窗，做的事卻是篩佇列：輸入行是佇列的搜尋框，`@` 收窄範圍，
 * `--` 對篩出來的那些整批下手。三件事各佔一塊，所以分開量。
 */
export const QUEUE_COMMAND_GEOMETRY = {
    input: { left: 0.04, right: 0.04, top: 0.04, height: 0.13 },
    chips: { left: 0.04, right: 0.04, top: 0.21, height: 0.09 },
    suggestions: { left: 0.04, right: 0.04, top: 0.21, height: 0.32 },
    rows: { left: 0.04, right: 0.04, top: 0.34, bottom: 0.05 },
    /** 收窄之後行變少，底下騰出來給批次預覽。 */
    narrowedRows: { left: 0.04, right: 0.04, top: 0.34, bottom: 0.24 },
    preview: { left: 0.04, right: 0.04, bottom: 0.05, height: 0.16 },
} satisfies Record<string, PonderRelativeRect>;
