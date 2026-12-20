// dev/probes/accountBehavior/probeApi.ts
// 賬戶行為探針掛在 window 上的驅動介面。只有型別：component 用例 import 它不會把探針執行時帶進 Node。
//
// 這裡只放「環境」：假 auth provider 的編排、賬戶與當前平臺的種子、網易本地後端、呼叫賬。登入視窗、切換器、
// TUI 的平臺列表這些介面由用例按 suite 的 DOM 去點，探針不替介面做動作，否則釘不住真實互動。
// 用例按 suite 引數化的是「從哪裡進」：grid 驅動點右下角的切換器開啟登入視窗，tui 驅動按 TUI 平臺列表的鍵；
// 登入視窗本身兩個 suite 共用（見 test/component/accountBehavior.spec.ts）。

/** 失敗後自檢的劇本：返回的結果推出哪種結論（tls-reset / network-ok），或自檢本身出錯（error）。 */
export type AccountSelfCheckScript = 'tls-reset' | 'network-ok' | 'error';

/** 二維碼輪詢時 checkQr 依次返回的狀態；佇列空了一律返回 waiting。 */
/** canceled：使用者在手機上取消，平臺報錯並要求等 ACCOUNT_CANCEL_COOLDOWN_MS 之後才能再要碼（failure.retryAfterMs）。 */
export type AccountQrState = 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'error' | 'canceled';

export type AccountCallOp =
    /** provider 的 resolveQrLoginMethods（只有聲明瞭多種登入方式的 provider 會被問到）。 */
    | 'resolve-methods'
    /** omni.createQrLogin → provider.getQrKey：要了一個新二維碼會話。 */
    | 'create'
    | 'check'
    /** keyed 取消：provider.cancelQr(key)。 */
    | 'cancel'
    /** provider.auth.logout（omni.logout 落到這裡）。 */
    | 'auth-logout'
    /** 宿主注入給平臺的 per-provider 登出（App 的 onlineProviderLogouts）。 */
    | 'host-logout'
    /** 讀賬號時問平臺誰登入著（omni.readAccount → provider.auth.getLoginStatus）：登入確認之後、切到這個平臺之後各一次。 */
    | 'refresh'
    /** 切換時離開舊平臺（賬戶 controller 的平臺埠 leaveProvider，即應用的 createLibraryAccountSwitchCleanupPort）。 */
    | 'switch-cleanup'
    /** 退出登入時移出那個平臺的歌（同一個埠的 dropSongsOf）。 */
    | 'drop-songs'
    /** 網易本地後端的重啟動作（登入視窗經 auth.localService.restart，假的在 fakeAuthProviders.ts）。 */
    | 'backend-restart'
    /** 登入失敗後的主動自檢（provider.runQrLoginSelfCheck）。 */
    | 'self-check';

export type AccountCall = {
    seq: number;
    op: AccountCallOp;
    providerId: string;
    key?: string;
    methodId?: string | null;
    /** refresh 的結果（false 表示沒問到，賬號沒讀到）。 */
    ok?: boolean;
};

export type AccountProbeApi = {
    ready: () => boolean;

    // ---- 讀 ----
    providers: () => string[];
    activeProvider: () => string;
    /** 賬戶 store 裡的狀態（沒有條目時 unknown）。 */
    accountStatus: (providerId: string) => string;
    /** 賬戶 controller 快照裡待確認切換（pendingSwitch）的目標；沒有時為 null。 */
    pendingSwitch: () => string | null;
    /** omni 的活躍請求代次：切換事務提交前會作廢一次。 */
    requestGeneration: () => number;
    calls: () => AccountCall[];
    clearLog: () => void;

    // ---- 編排假 provider ----
    /** 追加這個 provider 後續輪詢要返回的狀態。 */
    scriptQr: (providerId: string, states: AccountQrState[]) => void;
    /** 二維碼壽命（毫秒）；null 表示不宣告，只認後端報的過期。在要碼之前設定。 */
    setQrTtl: (providerId: string, ttlMs: number | null) => void;
    /** 接下來 times 次讀賬號時問不到平臺（掃碼確認了卻沒讀到賬號）。 */
    failRefresh: (providerId: string, times: number) => void;
    /** 接下來 times 次要碼拋錯。 */
    failCreate: (providerId: string, times: number) => void;
    /** 讓這個 provider 有自檢能力並按劇本返回；null 撤掉自檢能力（預設沒有）。 */
    setSelfCheck: (providerId: string, script: AccountSelfCheckScript | null) => void;

    // ---- 種子（不經確認，等同啟動恢復） ----
    setAccount: (providerId: string, status: 'authenticated' | 'anonymous') => void;
    setActive: (providerId: string) => void;

    // ---- 網易本地後端 ----
    /** supported=false 等同 Web 版（沒有後端可看）。status 為 error 時假網易的要碼會拋錯，和真實一致。 */
    setNeteaseBackend: (backend: { supported: boolean; status: 'starting' | 'running' | 'error'; error?: string | null }) => void;
    /** 下一次重啟的結果與耗時。 */
    setBackendRestart: (outcome: 'running' | 'error', delayMs?: number) => void;

    // ---- suite 與 controller 直驅（A5） ----
    /** 當前選中的 suite（useLibrarySuiteStore）。 */
    suite: () => string;
    /** 換 suite（與 DEV 浮層同一個 store；首頁上沒有開啟的集合，不需要轉場重置）。 */
    setSuite: (suiteId: string) => void;
    /**
     * 直接調賬戶 controller 的 startLogin，返回結果的 status。登入視窗不會因此開啟（視窗只由 openLoginWindow 開啟，
     * 選中一行時自己調 startLogin）；現在的用例都從介面進，不再用它，留給手動排查。
     */
    startLogin: (providerId: string) => Promise<string>;
    /** 直接調 controller 的 requestSwitch；不等使用者答覆，結局經 switchResult 讀。 */
    requestSwitch: (providerId: string) => void;
    /** 最近一次 requestSwitch 的結局（status，declined 時帶 reason，例如 `declined:cancelled`）；還沒答覆為 null。 */
    switchResult: () => string | null;

    // ---- 賬戶面板 ----
    /** 按 UnifiedPanel 的方式掛上 / 撤下 AccountTab（交給它同一個賬戶 controller，和 App 一樣）。 */
    showAccountTab: (visible: boolean) => void;
};

declare global {
    interface Window {
        __accountProbe?: AccountProbeApi;
    }
}
