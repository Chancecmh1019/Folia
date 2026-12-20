import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/basics/desktopFeatures.geometry.ts
// desktopFeatures.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 桌面端那三樣東西的示意圖，座標系是 page。
 *
 * 畫的是一整塊桌面：主視窗擺在中間，工作列貼底、托盤圖示在它右端，遙控視窗是一張
 * 浮在上面的小卡。三樣東西的關係（桌布沉到最底、托盤在系統那一側、遙控是另一個視窗）
 * 只有擺在同一張桌面上才看得出來。
 */
export const DESKTOP_FEATURES_GEOMETRY = {
    /** 桌面本身要一直鋪到工作列底下：只鋪到視窗下沿的話，工作列會飄在桌面外面。 */
    desktop: { left: 0.03, right: 0.03, top: 0.04, bottom: 0.03 },
    /** 相對 page：主視窗。桌布模式下它沉到桌面最底層。 */
    mainWindow: { left: 0.12, top: 0.12, width: 0.5, height: 0.56 },
    /** 相對 page：遙控視窗，浮在主視窗之上的一張小卡。 */
    remoteWindow: { right: 0.08, top: 0.22, width: 0.22, height: 0.26 },
    /** 相對 page：系統工作列，貼底。 */
    taskbar: { left: 0.03, right: 0.03, bottom: 0.05, height: 0.09 },
    /** 相對 page：托盤圖示，在工作列右端。 */
    trayIcon: { right: 0.06, bottom: 0.062, width: 0.032, square: true },
    /** 相對 page：托盤選單，從托盤圖示上方彈出。 */
    trayMenu: { right: 0.04, bottom: 0.16, width: 0.26, height: 0.42 },
} satisfies Record<string, PonderRelativeRect>;
