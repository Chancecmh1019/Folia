import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/basics/onboarding.geometry.ts
// onboarding.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 入門教程用的示意圖，座標系是 page。
 *
 * 這一張不對應任何一個真實頁面 —— 它畫的是「思索是怎麼用的」這件事本身：
 * 一頁介面、指標停在其中一個元件上、旁邊浮出提示膠囊。
 * 原本這裡用的是通用的頁面輪廓（標題條加兩張卡加三行佔位），讀者從那張圖上
 * 學不到任何東西，字幕只能對著一塊空白講。
 */
export const PONDER_ONBOARDING_GEOMETRY = {
    topBar: { left: 0.05, right: 0.05, top: 0.05, height: 0.09 },
    cardA: { left: 0.06, top: 0.22, width: 0.26, height: 0.34 },
    cardB: { left: 0.37, top: 0.22, width: 0.26, height: 0.34 },
    /** 被指著的那個元件。提示膠囊浮在它下面。 */
    cardC: { right: 0.06, top: 0.22, width: 0.26, height: 0.34 },
    capsule: { right: 0.05, top: 0.61, width: 0.36, height: 0.11 },
    bottomBar: { left: 0.26, right: 0.26, bottom: 0.07, height: 0.11 },
} satisfies Record<string, PonderRelativeRect>;
