import { useMediaQuery } from './useMediaQuery';

// src/hooks/useSupportsFinePointer.ts
// 「主指標是滑鼠/觸控板」這一條判斷的唯一齣處。思索的懸停提示、Ctrl+G 說明和觸屏燈泡
// 都按它分流，保證同一臺機器上不會一邊出懸停膠囊、一邊又當成觸屏。
//
// 用主指標（pointer / hover），不用 any-pointer：any-pointer 只要系統裡掛著任何一個粗指標
// 裝置就成立，帶觸屏的筆記本、被報成粗指標的數位板都會把桌面誤判成觸屏；反過來
// 瀏覽器沒識別出觸屏時，觸屏裝置又會被當成桌面。

export const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

/** 主指標能懸停且精確時為 true，此時鍵盤入口（懸停提示、Ctrl+G）才講得通。 */
export const useSupportsFinePointer = (): boolean => useMediaQuery(FINE_POINTER_QUERY);
