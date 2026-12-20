// src/library/core/shared/capability.contract.ts
// 能力查詢的契約：某個動作此刻支不支援、能不能點、是否進行中、為什麼不行。按鈕與命令面板共用同一份結果。

/**
 * pending：同類動作正在進行（共用的來源動作、序列的刪除）；limit-reached：上游說沒有更多了
 * （每日推薦的不喜歡次數用完）。
 */
export type LibraryCapabilityReason = 'empty' | 'loading' | 'unsupported' | 'pending' | 'limit-reached';

/** 同一個能力查詢同時服務按鈕與命令面板。 */
export type LibraryCapability = {
    supported: boolean;
    enabled: boolean;
    pending: boolean;
    reason?: LibraryCapabilityReason;
};
