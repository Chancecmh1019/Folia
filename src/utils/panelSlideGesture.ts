// src/utils/panelSlideGesture.ts
// 側邊面板切換按鈕那個「向左滑開啟命令面板」手勢的幾何常量。
//
// 抽出來只有一個理由：思索教程的場景指令碼要照著這幾個數演示這條手勢，而指令碼和實現分居兩地。
// 數字留在 UnifiedPanel 裡的話，改了手勢而教程還在演舊的，不會有任何測試失敗 —— 教程會
// 無聲地教錯。讓兩邊 import 同一份常量，改一處兩處一起動。

/** 按住往左拖的夾緊上限，px。超過這個距離按鈕不再跟手。 */
export const PANEL_SLIDE_CLAMP_PX = 44;

/** 觸發閾值，px。拖夠這麼遠鬆手（或拖到就直接觸發）即開啟命令面板。 */
export const PANEL_SLIDE_TRIGGER_PX = 36;

/** 滑軌常態寬度，px。等於按鈕自身寬度，看起來就是「按鈕本身」。 */
export const PANEL_SLIDE_TRACK_BASE_PX = 48;

/** 滑軌完全展開後的寬度，px。 */
export const PANEL_SLIDE_TRACK_FULL_PX = 96;
