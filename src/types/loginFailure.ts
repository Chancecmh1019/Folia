import type { LoginCaseId, LoginFailureDetail, LoginStep, ProviderErrorCode } from './onlineMusic';

// src/types/loginFailure.ts
// 一次登入沒有成功時交給登入視窗的東西：是哪一種情況、它的事實、發生的時刻。只有型別：
// 怎麼從事實分出情況在 services/onlineMusic/login/loginFailureCase.ts，賬戶 controller 的快照
// （library/core/account/account.contract.ts）帶著它，登入視窗按它畫。

// 類別：A 沒有完成，B 連不上，C 平臺拒絕，D 本地服務，E 瀏覽器，F 沒讀到賬號，G 原因不明。
export type LoginCaseKind = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export type LoginCaseAction = 'refresh-code' | 'sign-in-again' | 'restart-service' | 'reopen-browser' | 'wait-then-retry';

export interface LoginCase {
    id: LoginCaseId;
    kind: LoginCaseKind;
    action: LoginCaseAction;
    // 有沒有可以展開的詳情（平臺、環節、原始資訊）。
    details: boolean;
}

// 一次登入失敗的全部事實：provider 交出來的，加上是哪一步、是不是瀏覽器登入、掃沒掃過碼，
// 和丟擲的錯的共用程式碼。丟擲的錯自己的那句話不在裡面：它進登入時間線（describeLoginError）和日誌。
export interface LoginFailureFacts extends LoginFailureDetail {
    step: LoginStep;
    inBrowser: boolean;
    scanned: boolean;
    // 丟擲的是 OnlineProviderError 時它的 code。
    errorCode?: ProviderErrorCode;
}

// 登入交給登入視窗的：是哪一種情況、它的事實、發生的時刻（毫秒時間戳，等待再試從它起算）。
export interface LoginFailure {
    case: LoginCase;
    facts: LoginFailureFacts;
    at: number;
}
