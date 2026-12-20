import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/settings/commandSettings.geometry.ts
// commandSettings.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 設定 · 快捷操作 · 命令窗口裡「自定義快捷鍵」那一行，座標系是那塊面板。
 *
 * 真實那一組是一行兩半：左邊一對鍵帽（Alt 已經按下、旁邊是待錄的那一顆），右邊一個
 * 命令下拉。Alt 畫成常按下的樣子而不是可編輯的一段，因為它在介面上就是不可改的 ——
 * 畫成可錄的話，這一章講的那件事（錄不出組合鍵）在圖上就不成立。
 */
export const CUSTOM_SHORTCUT_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.34, height: 0.08 },
    card: { left: 0.03, right: 0.03, top: 0.14, bottom: 0.02 },
    copy: { left: 0.06, right: 0.06, top: 0.19, height: 0.18 },
    /** 左半邊那對鍵帽，以及錄到之後才出現的那顆清除叉。 */
    capAlt: { left: 0.07, top: 0.46, width: 0.10, height: 0.18 },
    capKey: { left: 0.205, top: 0.46, width: 0.10, height: 0.18 },
    clear: { left: 0.335, top: 0.505, width: 0.05, square: true },
    /** 右半邊那個命令下拉，和展開之後壓在它下面的那張列表。 */
    command: { right: 0.07, top: 0.46, width: 0.40, height: 0.18 },
    commandList: { right: 0.07, top: 0.66, width: 0.40, height: 0.30 },
    /** 按到一顆已經被佔掉的字母時，紅字長在鍵帽下面。 */
    rejection: { left: 0.07, top: 0.68, width: 0.42, height: 0.07 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 設定 · 通用裡「固定命令」那一組，座標系是那塊面板。
 *
 * 三個槽位並排，各是一個下拉。結果層畫的是命令視窗本身 —— 這一組配的東西不長在
 * 設定裡，而是長在視窗下面那一排，不畫出來就只是三個不知道通向哪兒的下拉框。
 */
export const PINNED_COMMANDS_GEOMETRY = {
    heading: { left: 0.04, top: 0.02, width: 0.32, height: 0.08 },
    card: { left: 0.03, right: 0.03, top: 0.14, bottom: 0.02 },
    copy: { left: 0.06, right: 0.06, top: 0.19, height: 0.18 },
    slotFirst: { left: 0.06, top: 0.46, width: 0.28, height: 0.22 },
    slotSecond: { left: 0.36, top: 0.46, width: 0.28, height: 0.22 },
    slotThird: { right: 0.06, top: 0.46, width: 0.28, height: 0.22 },
    /** 以下屬於結果層：命令視窗，以及貼在它下面那一排三顆。 */
    palette: { left: 0.08, right: 0.08, top: 0.05, height: 0.60 },
    /** 相對 palette：會隨使用次序自己重排的那份列表。 */
    paletteList: { left: 0.05, right: 0.05, top: 0.28, bottom: 0.06 },
    pinnedRow: { left: 0.08, right: 0.08, top: 0.70, height: 0.11 },
} satisfies Record<string, PonderRelativeRect>;
