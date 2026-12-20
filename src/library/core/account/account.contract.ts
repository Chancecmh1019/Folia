import type { Theme } from '../../../types';
import type { LoginFailure } from '../../../types/loginFailure';
import type {
    LoginDiagnosticLine,
    LoginLocalService,
    LoginMethod,
    LoginSelfCheckResult,
    LoginState,
    LoginTexts,
    OnlineProviderId,
    ProviderAccountSummary,
    ProviderCapabilities,
    ProviderSetupView,
} from '../../../types/onlineMusic';

// src/library/core/account/account.contract.ts
// 線上賬戶的契約（Library v2 · A1）：登入會話（掃碼或在瀏覽器裡確認）、賬戶選擇、切換確認與登出由 core 的賬戶
// controller 持有。登入視窗（src/components/login，宿主掛一個，所有 suite 共用）畫登入會話；suite 畫自己的平臺列表
// 與切換確認，經同一個 controller 驅動流程。這裡只有型別：快照、各動作的判別式結果、controller 介面、controller
// 依賴的埠，以及 account surface 的 props 與動作 id。
// 賬戶真源仍是 useOnlineProviderAccountStore，controller 只經埠讀寫它，不建第二份賬戶狀態。
// 純規則在 core/account/accountRules（選平臺、可登出、可重來、等待再試到什麼時刻等派生）。

// ─── 快照 ───────────────────────────────────────────────────────────────

/**
 * 登入會話的階段：
 * - resolving-methods：正在等 provider 說它有哪幾種登入方式（`resolveLoginMethods`）；
 * - choosing-method：provider 聲明瞭多種方式、還沒選，不向平臺要碼（QQ 兩步式的第一步）；
 * - ready：在瀏覽器裡確認的登入，等用的人按「開啟瀏覽器」（沿著平臺那一列走不會開出瀏覽器）；
 * - form：選中的那一種方式自帶表單（`LoginMethod.form`），視窗給表單，什麼都沒開始；
 * - loading：正在要二維碼或開始瀏覽器登入；waiting / scanned / confirmed / expired / error：平臺報的狀態（`LoginState`）；
 * - checking：賬號讀到了，正在做平臺宣告的登入後檢查（`checkAfterLogin`），之後要麼完成，要麼停在配置清單上。
 */
export type LibraryLoginPhase =
    | 'resolving-methods'
    | 'choosing-method'
    | 'ready'
    | 'form'
    | 'loading'
    | LoginState['state']
    | 'checking';

/**
 * 登入要靠的本地服務（桌面端內嵌的後端，provider 經 `auth.localService` 宣告）此刻的樣子。
 * 沒有這樣的服務時 available 為 false，其餘都是空值。
 */
export type LibraryLoginLocalServiceState = {
    available: boolean;
    /** 服務沒能起來。 */
    failed: boolean;
    /** 服務自己的錯誤原話（可能為空）。 */
    error: string | null;
    restarting: boolean;
};

// ─── 登入失敗後的自檢（規則在 core/account/loginSelfCheckRules） ─────────

export type LoginSelfCheckVerdictKind =
    /** 桌面版：內嵌後端沒在執行或沒有回應。 */
    | 'backend-down'
    /** 網頁版：配置的遠端 API 連不上。 */
    | 'remote-unreachable'
    /** QQ：系統鑰匙串不可用，登入態無法加密儲存，掃碼確認後必然失敗。 */
    | 'credential-store'
    | 'dns-failed'
    /** TLS 握手階段被重置：常見於代理、加速器、防火牆或運營商的干擾。 */
    | 'tls-reset'
    /** 某個域名所有地址都連不上（超時、拒絕、路由不可達等）。 */
    | 'upstream-unreachable'
    /** IPv4 能連上，IPv6 不行：系統可能優先走了壞掉的 IPv6（含 Teredo）。 */
    | 'ipv6-failed'
    /** 連線能建立，但 HTTPS 請求本身失敗。 */
    | 'https-failed'
    | 'clock-skew'
    | 'network-ok';

export type LoginSelfCheckProxyKind = 'fake-ip' | 'system' | 'env';

export type LoginSelfCheckVerdict = {
    kind: LoginSelfCheckVerdictKind;
    /** 補充說明：出問題的域名與錯誤碼、後端的錯誤原文、時鐘偏差分鐘數等；沒有時為 null。 */
    detail: string | null;
    /** 有代理參與時附加提示；沒有為 null。 */
    proxy: LoginSelfCheckProxyKind | null;
};

export type LoginSelfCheckItemId = 'backend' | 'credential-store' | 'dns' | 'ipv4' | 'ipv6' | 'https' | 'proxy' | 'clock';

export type LoginSelfCheckItem = {
    id: LoginSelfCheckItemId;
    state: 'ok' | 'fail' | 'warn' | 'skip';
    /** 失敗或提示時的簡短說明（錯誤碼、域名）；正常時為 null。 */
    detail: string | null;
};

/**
 * 登入失敗後的主動自檢（provider 有自檢能力時由會話自動跑一次）：
 * running 時介面顯示「正在檢查」；done 帶結構化結果與結論；failed 是自檢本身出錯（原文進報告）。
 */
export type LibraryLoginSelfCheck =
    | { status: 'running' }
    | { status: 'done'; result: LoginSelfCheckResult; verdict: LoginSelfCheckVerdict }
    | { status: 'failed'; message: string };

/** 同一時間最多一個登入會話；換 suite 不中斷（宿主持有 controller）。 */
export type LibraryLoginSessionSnapshot = {
    /** 會話代次：每次開始（含重來、換登入方式）都會換新，晚到的結果按它作廢。 */
    id: number;
    providerId: OnlineProviderId;
    phase: LibraryLoginPhase;
    /** provider 宣告的登入方式；空陣列 = 單步流程。 */
    methods: readonly LoginMethod[];
    /** 多方式時已選的那個；重來保留它（否則使用者會被踢回第一步）。 */
    selectedMethodId: string | null;
    /** 在瀏覽器裡確認的登入（沒有二維碼，provider 在系統瀏覽器裡開啟登入的頁面）。 */
    inBrowser: boolean;
    /** 二維碼圖片地址；還沒拿到、或者是在瀏覽器裡確認的登入時為空串。 */
    codeImage: string;
    /** 這一次登入的頁面能不能由視窗再開啟一次（provider 自己開啟、關掉即結束的不能）。 */
    canReopenLoginPage: boolean;
    /**
     * 這一次為什麼沒有成功：是哪一種情況、它的事實、發生的時刻（services/onlineMusic/login/loginFailureCase）。
     * 沒有出事、重新開始之後、確認之後是 null。「瀏覽器沒有開啟」時登入還在等（phase 仍是 waiting），只有它有值。
     */
    failure: LoginFailure | null;
    /** 失敗後的自檢；沒有失敗、沒掃碼就過期或 provider 沒有自檢能力時為 null。 */
    selfCheck: LibraryLoginSelfCheck | null;
    localService: LibraryLoginLocalServiceState;
    /** 這個平臺自己的登入標題和說明（i18n key）；沒有宣告時為 null。 */
    texts: LoginTexts | null;
    /** 讀到賬號之後平臺還要多查一步（步驟標記多一格）。 */
    checksAfterLogin: boolean;
};

/**
 * 開著的配置清單（同一時間最多一份）。sign-in：登入之後的檢查給的，做完（finishSetup）才報這一次登入的完成；
 * account：從賬號那一幅開啟的，做完就收起，回到賬號那一幅。
 */
export type LibraryProviderSetupSnapshot = {
    providerId: OnlineProviderId;
    view: ProviderSetupView;
    /** 正在做一個操作：清單上的按鈕都不可按。 */
    busy: boolean;
    origin: 'sign-in' | 'account';
};

/**
 * 待使用者確認的平臺切換。切換不再拿走播放器裡的東西（佇列與正在放的歌留著），所以眼下 controller 不再生成它，
 * 快照裡恆為 null；型別與 account surface 留給以後需要先問一句的切換。
 * - switch：使用者選了一個能直接切過去的平臺；
 * - activate-after-login：在非當前平臺登入成功後，切過去之前問一句（拒絕時登入本身仍是成功的）。
 */
export type LibraryProviderSwitchReason = 'switch' | 'activate-after-login';

export type LibraryProviderSwitchRequest = {
    /** 請求 id：確認 / 取消按它結算，過期的 id 返回 stale。 */
    id: number;
    from: OnlineProviderId;
    to: OnlineProviderId;
    reason: LibraryProviderSwitchReason;
};

/** 登出進度：同一時間最多一個登出在途（含問用的人的那一會兒）。idle 時 providerId 為 null。 */
export type LibraryAccountLogoutState = {
    providerId: OnlineProviderId | null;
    status: 'idle' | 'pending';
};

/** 同步賬戶資料（重新讀賬號、歌單與紅心）的進度：同一時間最多一個平臺在同步。idle 時 providerId 為 null。 */
export type LibraryAccountSyncState = {
    providerId: OnlineProviderId | null;
    status: 'idle' | 'pending';
};

/** 登入確認之後的結局。 */
export type LibraryLoginOutcome = 'completed' | 'refresh-failed' | 'activation-declined';

/**
 * 最近一次登入確認的結局。確認後登入會話就關閉了（refresh-failed 除外：會話回到 error 讓使用者看到失敗），
 * 登入視窗據它放登入成功的動畫（sessionId 是那一次會話的代次）。
 */
export type LibraryLoginCompletion = {
    sessionId: number;
    providerId: OnlineProviderId;
    outcome: LibraryLoginOutcome;
};

export type LibraryAccountSnapshot = {
    /** provider 登入檔 × 賬戶 store（omni.getProviderSummaries），mod 源增刪時會變。 */
    providers: ProviderAccountSummary[];
    /** 已回落過的當前平臺：存的平臺不在列表裡時是預設平臺（core/account/accountRules 的 resolveActiveProviderId）。 */
    activeProviderId: OnlineProviderId;
    login: LibraryLoginSessionSnapshot | null;
    pendingSwitch: LibraryProviderSwitchRequest | null;
    logout: LibraryAccountLogoutState;
    sync: LibraryAccountSyncState;
    lastLoginCompletion: LibraryLoginCompletion | null;
    setup: LibraryProviderSetupSnapshot | null;
};

// ─── 動作結果（判別式，文案由 UI 自己翻譯） ─────────────────────────────

/**
 * 某個平臺此刻不能選的原因：
 * - not-configured：provider 宣告未配置（`availability.configured === false`），介面上那一項本就是停用的；
 * - unknown-provider：不在當前 provider 列表裡（例如 mod 源剛被關掉）。
 */
export type LibraryProviderUnavailableReason = 'not-configured' | 'unknown-provider';

/** requestSwitch 的結局。切換不再問用的人，declined 只剩 controller 已銷燬（disposed）。 */
export type LibrarySwitchResult =
    /** changed=false：本來就是當前平臺，什麼都沒做。 */
    | { status: 'switched'; providerId: OnlineProviderId; changed: boolean }
    | { status: 'declined'; providerId: OnlineProviderId; reason: 'cancelled' | 'superseded' | 'disposed' }
    | { status: 'unavailable'; providerId: OnlineProviderId; reason: LibraryProviderUnavailableReason };

export type LibrarySwitchConfirmResult =
    | { status: 'confirmed'; requestId: number; providerId: OnlineProviderId }
    | { status: 'stale'; requestId: number };

export type LibrarySwitchCancelResult =
    | { status: 'cancelled'; requestId: number }
    | { status: 'stale'; requestId: number };

/**
 * startLogin 的結局。started 只表示會話已經建立：step=choosing-method 停在選方式，step=ready 等用的人開啟瀏覽器，
 * step=form 先選上的方式自帶表單、等用的人填，step=started 已開始要碼或開始瀏覽器登入；之後的進度（含開始失敗）都在快照裡。superseded：登入方式還沒解析完
 * 就有更新的 startLogin（或關掉了）。
 */
export type LibraryStartLoginResult =
    | { status: 'started'; providerId: OnlineProviderId; sessionId: number; step: 'choosing-method' | 'ready' | 'form' | 'started' }
    | { status: 'superseded'; providerId: OnlineProviderId }
    | { status: 'unavailable'; providerId: OnlineProviderId; reason: LibraryProviderUnavailableReason };

/**
 * selectProvider 走了哪一支（core/account/accountRules 的 resolveProviderSelection）。login 不開始登入：
 * 登入只由登入視窗開始，呼叫的人開啟它（loginWindowStore 的 openLoginWindow）。
 */
export type LibrarySelectProviderResult =
    | { action: 'unavailable'; providerId: OnlineProviderId; reason: LibraryProviderUnavailableReason }
    | { action: 'switch'; result: LibrarySwitchResult }
    | { action: 'login'; providerId: OnlineProviderId };

/**
 * 在當前登入裡開始或重來（選登入方式、重來、開啟瀏覽器、本地服務重啟後續上）被拒的原因：
 * - unknown-method：方式 id 不在會話的 methods 裡；
 * - method-required：多方式但還沒選；
 * - cooling-down：平臺要求等一會兒再來（失敗的 retryAfterMs），還沒到那個時刻；
 * - not-retryable：此刻不能重來（還在解析方式、正在登入途中）。
 */
export type LibraryLoginRejectReason = 'unknown-method' | 'method-required' | 'cooling-down' | 'not-retryable';

export type LibraryLoginRequestResult =
    | { status: 'requested'; sessionId: number }
    | { status: 'no-session' }
    | { status: 'rejected'; reason: LibraryLoginRejectReason };

export type LibraryLoginCloseResult =
    | { status: 'closed'; sessionId: number }
    | { status: 'no-session' };

/** 再開啟一次登入的頁面（在瀏覽器裡確認的登入）。 */
export type LibraryLoginPageResult =
    | { status: 'opened' }
    | { status: 'failed' }
    | { status: 'no-session' }
    | { status: 'rejected'; reason: 'not-reopenable' };

/**
 * 重啟登入要靠的本地服務：起來了就把登入重新開始（resumed 帶會話代次；這會兒登入自己走下去了就不再開始一次，
 * 代次不變）；沒起來是 still-down。
 */
export type LibraryLocalServiceRestartResult =
    | { status: 'resumed'; sessionId: number }
    | { status: 'still-down' }
    | { status: 'no-session' }
    | { status: 'rejected'; reason: 'not-restartable' };

/** 開啟配置清單：平臺此刻沒有要配置的是 none；平臺不在列表裡、或者沒有清單是 unavailable。 */
export type LibrarySetupOpenResult =
    | { status: 'opened'; providerId: OnlineProviderId }
    | { status: 'none'; providerId: OnlineProviderId }
    | { status: 'unavailable'; providerId: OnlineProviderId };

/** 做清單上的一個操作：沒有開著的清單是 no-setup；另一個操作還沒做完是 busy；平臺拋了錯是 failed（清單不變）。 */
export type LibrarySetupActionResult =
    | { status: 'done' }
    | { status: 'no-setup' }
    | { status: 'busy' }
    | { status: 'failed' };

/** 診斷報告（services/onlineMusic/login/loginDiagnosticReport 的格式）；從沒開始過登入時 no-session。 */
export type LibraryLoginDiagnosticResult =
    | { status: 'ok'; report: string }
    | { status: 'no-session' };

/** 登出被拒的原因（core/account/accountRules 的 resolveLogoutEligibility）：只有已登入的平臺可以登出。 */
export type LibraryLogoutRejectReason = 'unknown-provider' | 'not-authenticated';

export type LibraryLogoutResult =
    | { status: 'logged-out'; providerId: OnlineProviderId }
    /** 用的人在確認框裡取消了。 */
    | { status: 'cancelled'; providerId: OnlineProviderId }
    | { status: 'rejected'; providerId: OnlineProviderId; reason: LibraryLogoutRejectReason }
    | { status: 'busy'; providerId: OnlineProviderId }
    | { status: 'failed'; providerId: OnlineProviderId; message: string };

/** 同步被拒的原因（core/account/accountRules 的 resolveAccountSyncEligibility）：只有有賬號的平臺可以同步。 */
export type LibraryAccountSyncRejectReason = 'unknown-provider' | 'not-signed-in';

/**
 * 同步賬戶資料的結局：讀到了是 synced；平臺說登入已經失效（賬號離開了）是 ran-out；其餘沒讀成的是 failed。
 * 沒有賬號的平臺被拒（同步途中這個平臺被退出了也是）；已經有一個在同步時是 busy。
 */
export type LibraryAccountSyncResult =
    | { status: 'synced'; providerId: OnlineProviderId }
    | { status: 'ran-out'; providerId: OnlineProviderId }
    | { status: 'failed'; providerId: OnlineProviderId }
    | { status: 'rejected'; providerId: OnlineProviderId; reason: LibraryAccountSyncRejectReason }
    | { status: 'busy'; providerId: OnlineProviderId };

// ─── controller ─────────────────────────────────────────────────────────

/**
 * 線上賬戶的 controller：App 建立（換 suite 不重建），suite、登入視窗與 AccountTab 經 props 拿到它。
 * 快照物件在沒有變化時保持身份（useSyncExternalStore 友好）；所有動作返回判別式結果，UI 自己翻譯。
 */
export interface LibraryAccountController {
    getSnapshot(): LibraryAccountSnapshot;
    subscribe(listener: () => void): () => void;
    /** 選平臺：未配置 → unavailable；能直接切（已登入 / 無賬戶）→ requestSwitch；否則 login（呼叫的人開啟登入視窗）。 */
    selectProvider(providerId: OnlineProviderId): Promise<LibrarySelectProviderResult>;
    /** 同平臺直接 switched；否則直接切：離開舊平臺（退出私人 FM，佇列留著）→ 作廢在途請求 → 寫當前平臺 → 讀新賬戶。 */
    requestSwitch(providerId: OnlineProviderId): Promise<LibrarySwitchResult>;
    /** 待確認切換的確認與取消：眼下沒有待確認的切換，一律返回 stale。 */
    confirmSwitch(requestId: number): Promise<LibrarySwitchConfirmResult>;
    cancelSwitch(requestId: number): LibrarySwitchCancelResult;
    /**
     * 只由登入視窗呼叫。先停舊會話；解析登入方式（帶競態代次）：多方式停在 choosing-method，在瀏覽器裡確認的停在
     * ready，其餘直接要碼。
     */
    startLogin(providerId: OnlineProviderId): Promise<LibraryStartLoginResult>;
    /** 用這種方式（重新）開始；任何階段都可以換。 */
    selectLoginMethod(methodId: string): Promise<LibraryLoginRequestResult>;
    /** 保留已選的登入方式開始或重來：ready（開啟瀏覽器）、expired、error 時可用，等待再試的時刻之前被拒。 */
    retryLogin(): Promise<LibraryLoginRequestResult>;
    /** 在瀏覽器裡確認的登入：讓 provider 在系統瀏覽器裡把登入的頁面再開啟一次。 */
    openLoginPage(): Promise<LibraryLoginPageResult>;
    /** 停輪詢、keyed 取消會話、清快照。 */
    closeLogin(): LibraryLoginCloseResult;
    /** 重啟登入要靠的本地服務；起來了接著登入。 */
    restartLocalService(): Promise<LibraryLocalServiceRestartResult>;
    buildLoginDiagnosticReport(): Promise<LibraryLoginDiagnosticResult>;
    /**
     * 表單式登入完成（FormLogin 提交成功後由登入視窗呼叫）：讀賬號，走和掃碼確認一樣的收尾鏈路——
     * 讀到了收起登入，不是當前平臺時先問（activate-after-login），再報完成（登入視窗據它放動畫/關窗）。
     * 表單登入沒有會話，sessionId 為 0。
     */
    completeFormLogin(providerId: OnlineProviderId): Promise<LibraryLoginCompletion>;
    /**
     * 表單式登入完整鏈路（FormLogin 提交時呼叫）：先提交表單（provider 的 submitLoginForm，失敗拋錯由表單顯示），
     * 成功後讀賬號、走和掃碼確認一樣的收尾鏈路，返回完成結局。讀賬號失敗（refresh-failed）：token 已存，
     * 登入視窗據結局顯示提示而不是靜默。`methodId`：提交的是這一種登入方式自帶的表單（submitLoginMethodForm）。
     */
    submitFormLogin(providerId: OnlineProviderId, values: Record<string, string>, methodId?: string): Promise<LibraryLoginCompletion>;
    /** 只對已登入的平臺；先經宿主問用的人，答應後把這個平臺的歌移出播放器，再走宿主注入的登出。 */
    logout(providerId: OnlineProviderId): Promise<LibraryLogoutResult>;
    /** 只對有賬號的平臺：重新讀它的賬號、歌單與紅心（面板賬戶頁與登入視窗賬號那一幅的「同步資料」）。 */
    syncAccount(providerId: OnlineProviderId): Promise<LibraryAccountSyncResult>;
    /** 從賬號那一幅開啟這個平臺的配置清單（先停下正在進行的登入）。 */
    openSetup(providerId: OnlineProviderId): Promise<LibrarySetupOpenResult>;
    /** 做開著的清單上的一個操作；value 是密碼框交出的內容。 */
    runSetupAction(stepId: string, actionId: string, value?: string): Promise<LibrarySetupActionResult>;
    /** 收起清單。登入之後的那一份：再報這一次登入的完成（登入視窗據它放動畫、關窗）。 */
    finishSetup(): Promise<void>;
    /** 宿主解除安裝：關閉登入會話（keyed 取消），待確認切換按 declined / disposed 結算。 */
    dispose(): void;
}

// ─── 埠（預設裝配見 core/account/providerAccountDeps.service） ──────────────

/**
 * 登入的 auth 埠：除 dropRequestLimits 外簽名與 omni 的同名方法一致（預設裝配轉給 omni）。
 * getProviderCapabilities 只用到 auth，omni 返回的完整能力可以直接傳。
 */
export type LibraryAccountAuthPort = {
    /** 沒有 auth 的 provider 回空陣列。 */
    resolveLoginMethods(providerId: OnlineProviderId): Promise<LoginMethod[]>;
    /** 掃碼的回二維碼圖片；在瀏覽器裡確認的回空串。 */
    startLogin(providerId: OnlineProviderId, methodId?: string): Promise<{ key: string; imageUrl: string }>;
    checkLogin(providerId: OnlineProviderId, key: string): Promise<LoginState>;
    /** 只釋放這一把 key，冪等；呼叫方 fire-and-forget。 */
    cancelLogin(providerId: OnlineProviderId, key: string): Promise<void>;
    confirmsLoginInBrowser(providerId: OnlineProviderId): boolean;
    opensLoginPageItself(providerId: OnlineProviderId, key: string): boolean;
    openLoginPage(providerId: OnlineProviderId, key: string): Promise<void>;
    /** 聲明瞭這一次登入的有效期才由前端計時；null 表示只認平臺報的過期。 */
    getLoginTtlMs(providerId: OnlineProviderId): number | null;
    getLoginTexts(providerId: OnlineProviderId): LoginTexts | null;
    getLoginLocalService(providerId: OnlineProviderId): LoginLocalService | null;
    /** 自己不會失敗（omni 把 provider 的錯誤寫成一行）。 */
    getLoginDiagnostics(providerId: OnlineProviderId): Promise<LoginDiagnosticLine[]>;
    /** 此刻能不能主動自檢（同步回答，介面據此決定要不要顯示「正在檢查」）。 */
    canRunLoginSelfCheck(providerId: OnlineProviderId): boolean;
    /** 主動自檢；沒有可檢查的物件時 resolve null，自檢本身出錯時 reject。 */
    runLoginSelfCheck(providerId: OnlineProviderId): Promise<LoginSelfCheckResult | null>;
    getProviderCapabilities(providerId: OnlineProviderId): Pick<ProviderCapabilities, 'auth'>;
    /** 讀到賬號之後還要不要多查一步（同步回答，步驟標記據此多一格）。 */
    checksAfterLogin(providerId: OnlineProviderId): boolean;
    /** 登入之後的檢查：回配置清單或 null；可能 reject。 */
    checkAfterLogin(providerId: OnlineProviderId, methodId: string | null): Promise<ProviderSetupView | null>;
    hasSetup(providerId: OnlineProviderId): boolean;
    getSetup(providerId: OnlineProviderId): Promise<ProviderSetupView | null>;
    runSetupAction(providerId: OnlineProviderId, stepId: string, actionId: string, value?: string): Promise<ProviderSetupView>;
    /** 此刻還在計時的登入請求不再計時（packages/folium-source-kit 的 loginRequestLimit）；停下一次登入時調。 */
    dropRequestLimits(): void;
};

/**
 * 賬戶讀寫埠：provider 列表與當前平臺。預設裝配讀 omni.getProviderSummaries 與 useOnlineProviderAccountStore，
 * subscribe 同時聽賬戶 store 與 omni.subscribeProviders（mod 源增刪）。
 */
export type LibraryAccountStorePort = {
    listProviders(): ProviderAccountSummary[];
    /** 平台名（omni.getProviderLabel：shortName → displayName → id）。 */
    getProviderLabel(providerId: OnlineProviderId): string;
    /** store 裡存的當前平臺（未經回落）。 */
    getStoredActiveProviderId(): OnlineProviderId;
    /**
     * 用的人自己選的平臺（儲存裡的那個，'' 表示還沒選過）。它不在時生效的是回落的平臺；沒有這一項的埠按
     * getStoredActiveProviderId 處理。
     */
    getChosenProviderId?(): OnlineProviderId;
    setActiveProviderId(providerId: OnlineProviderId): void;
    /** 寫新的當前平臺之前作廢上一個平臺的在途請求（omni.invalidateActiveRequests）。 */
    invalidateActiveRequests(): void;
    subscribe(listener: () => void): () => void;
};

/** 讀賬號的時機：登入確認之後、切到這個平臺之後、用的人按了「同步資料」。 */
export type LibraryAccountRefreshReason = 'sign-in' | 'switch' | 'sync';

/**
 * 賬戶的讀、退出與退出前的那一問。預設裝配：讀賬號走 omni.readAccount（services/onlineMusic/account/accountRead），
 * 退出與那一問由宿主給（App 的 useProviderSignOut：確認框、退出之後的提示）。
 * 函式形狀而不是記錄：宿主可以用 ref 指向每次渲染的最新實現，controller 不必重建。
 */
export type LibraryProviderAccountPort = {
    /** 讀這個平臺的賬號；sign-in 時回 false 表示確認了卻沒有人登入著（失敗），sync 時回 false 表示沒讀全。從不 reject。 */
    refresh(providerId: OnlineProviderId, reason: LibraryAccountRefreshReason): Promise<boolean>;
    /**
     * 提交表單式登入（FormLogin 渲染的欄位，走 provider 的 submitLoginForm；給了 `methodId` 時是那一種登入方式
     * 自帶的表單，走 submitLoginMethodForm）。失敗拋錯，由表單顯示。
     */
    submitLoginForm(providerId: OnlineProviderId, values: Record<string, string>, methodId?: string): Promise<void>;
    /** 退出這個平臺的登入：賬號離開、平臺被告知、存著的賬號去掉。 */
    logout(providerId: OnlineProviderId): Promise<void>;
    /** 退出之前問用的人；removesSongs：播放器裡有這個平臺的歌（退出時會被移出）。回 false 就不退。 */
    confirmLogout(request: { providerId: OnlineProviderId; removesSongs: boolean }): Promise<boolean>;
};

/**
 * 平臺換了時的播放器埠（app/createLibraryAccountPort）。播放、歌詞、紅心都按歌曲自己的平臺走，所以一個佇列裡
 * 可以有幾個平臺的歌：切到別的平臺不動佇列，退出一個平臺只拿走它自己的歌。
 */
export type LibraryProviderSwitchCleanupPort = {
    /** 切到別的平臺之前：放下只跟著當前平臺走的東西（私人 FM 模式、集合導航）；佇列與正在放的歌留著。 */
    leaveProvider(previousProviderId: OnlineProviderId, nextProviderId: OnlineProviderId): void | Promise<void>;
    /** 播放器裡有沒有這個平臺的歌（正在放的或佇列裡的）：有才在退出前的那一問裡提一句。 */
    holdsSongsOf(providerId: OnlineProviderId): boolean;
    /** 退出這個平臺：把它的歌移出佇列，正在放的是它的就停下；別的歌留著。 */
    dropSongsOf(providerId: OnlineProviderId): void | Promise<void>;
};

/** 計時器控制程式碼：由時鐘埠自己解釋（瀏覽器是數字，測試裡可以是任何東西）。 */
export type LibraryTimerHandle = unknown;

/** 時鐘埠：輪詢間隔、有效期、已掃碼的時限與診斷時間線都經它，測試注入假時鐘。 */
export type LibraryAccountClock = {
    now(): number;
    setTimeout(callback: () => void, ms: number): LibraryTimerHandle;
    clearTimeout(handle: LibraryTimerHandle): void;
};

/** 診斷報告的環境資訊（__APP_VERSION__、navigator.userAgent、建置來源、網頁版的站點）。 */
export type LibraryLoginDiagnosticsEnvironment = {
    appVersion: string | null;
    userAgent: string;
    /** 報告裡的 build 行（官方 / 非官方建置與來源儲存庫）；不傳時報告不帶這一行。 */
    build?: string | null;
    /** 網頁版所在站點的 origin（區分是誰部署的）；桌面版為 null。 */
    origin?: string | null;
};

/** 會話事件的日誌出口（預設打到 console，字首 [ProviderLogin]，同時進診斷時間線）。 */
export type LibraryAccountLogger = (
    level: 'info' | 'warn',
    event: string,
    detail: Record<string, unknown>,
) => void;

/** 賬戶 controller 的全部依賴。 */
export type LibraryAccountControllerDeps = {
    auth: LibraryAccountAuthPort;
    accounts: LibraryAccountStorePort;
    providerAccounts: LibraryProviderAccountPort;
    switchCleanup: LibraryProviderSwitchCleanupPort;
    clock: LibraryAccountClock;
    diagnostics: LibraryLoginDiagnosticsEnvironment;
    log?: LibraryAccountLogger;
};

// ─── account surface ────────────────────────────────────────────────────

/**
 * account surface 的語義動作（suite 在 entry 的 `surfaces.account` 裡宣告，LibrarySurfaceId 含 'account'）。
 * 登入本身畫在登入窗口裡（src/components/login，首頁外殼掛一個，所有 suite 共用）：suite 只從自己的介面開啟它
 * （loginWindowStore 的 openLoginWindow），account surface 畫的是待確認切換。確認會阻塞流程，account surface
 * 整體回退：當前 suite 沒有它就用 grid 的；基礎動作缺一個就是清單錯誤：建 suite 索引時拋錯（core/suite/librarySuites
 * 的 LIBRARY_ACCOUNT_REQUIRED_ACTION_IDS），不會悄悄回退。
 *
 * | LibraryAccountActionId | 分級 | 說明 |
 * | --- | --- | --- |
 * | account-login | 基礎 | 開啟登入視窗（二維碼或瀏覽器、狀態、重來、關閉都在窗口裡） |
 * | account-login-method | 基礎（有多方式的 provider 才用到） | QQ 兩步式，在窗口裡選 |
 * | account-switch-confirm | 基礎 | 確認 / 取消待確認切換 |
 * | account-select / account-logout | 推薦 | 首頁上的賬戶列表（選平臺、登出入口） |
 * | account-login-diagnostics | 可選 | 失敗後的詳情與診斷報告（窗口裡） |
 * | account-backend-restart | 可選 | 本地服務沒起來時重啟（窗口裡） |
 */
export type LibraryAccountActionId =
    | 'account-login'
    | 'account-login-method'
    | 'account-switch-confirm'
    | 'account-select'
    | 'account-logout'
    | 'account-login-diagnostics'
    | 'account-backend-restart';

/** 渲染 account surface 的那套 suite 宣告的動作（與 suite.contract.ts 的 LibraryDeclaredActions 同形，動作是賬戶的）。 */
export type LibraryAccountDeclaredActions = {
    readonly actions: readonly LibraryAccountActionId[];
    readonly extraActions: readonly string[];
};

/** account surface 的輸入：只在 pendingSwitch 非空時渲染內容（眼下切換不再確認，它總是空的）。 */
export type LibraryAccountSurfaceProps = {
    account: LibraryAccountController;
    theme: Theme;
    isDaylight: boolean;
    /** 只有使用者正看著的那一層可互動（鍵盤）。 */
    isInteractive: boolean;
    declaredActions: LibraryAccountDeclaredActions;
};
