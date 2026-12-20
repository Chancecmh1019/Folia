import type { PonderHintVisibility, PonderTargetId } from '../../types/ponder';

// src/utils/ponder/ponderHintGate.ts
// 三檔可見性設定、「已看過」記錄和執行時環境在這裡匯合，決定要不要彈「按 G 思索」。
//
// 單獨成檔案是因為這是整套 UX 裡唯一一處策略判斷，其餘都是機械動作；純函式也讓三檔
// 設定的行為矩陣可以被完整單測，不必去驅動真實指標。

type PonderHintGateInput = {
    visibility: PonderHintVisibility;
    targetId: PonderTargetId;
    seenIds: ReadonlySet<string>;
    hasBlockingWindow: boolean;
    /** 該 target 是否就在那個 blocking window 內部；是的話模態不構成阻斷。 */
    isInsideBlockingWindow?: boolean;
    /** 粗指標（觸屏）下跟隨游標的膠囊沒有意義。 */
    supportsFinePointer: boolean;
};

/**
 * 此刻該不該給這個 target 提示。
 *
 * 模態那條例外很窄：只有當被懸停的 target 本身就在接管鍵盤的那個視窗內部時才放行 ——
 * 首批裡唯一落進這種情況的是命令面板那個問號按鈕。
 */
export const shouldOfferPonderHint = ({
    visibility,
    targetId,
    seenIds,
    hasBlockingWindow,
    isInsideBlockingWindow = false,
    supportsFinePointer,
}: PonderHintGateInput): boolean => {
    if (visibility === 'off' || !supportsFinePointer) {
        return false;
    }
    if (hasBlockingWindow && !isInsideBlockingWindow) {
        return false;
    }
    if (visibility === 'unseen' && seenIds.has(targetId)) {
        return false;
    }
    return true;
};
