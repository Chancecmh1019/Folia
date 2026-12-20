import type { LoginMethod, LoginTexts, OnlineProviderId, ProviderAccountSummary, ProviderSetupView } from '../../../types/onlineMusic';
import type {
    LibraryAccountController,
    LibraryAccountControllerDeps,
    LibraryAccountLogger,
    LibraryAccountLogoutState,
    LibraryAccountSnapshot,
    LibraryAccountSyncResult,
    LibraryAccountSyncState,
    LibraryLocalServiceRestartResult,
    LibraryLoginCloseResult,
    LibraryLoginCompletion,
    LibraryLoginDiagnosticResult,
    LibraryLoginOutcome,
    LibraryLoginPageResult,
    LibraryLoginPhase,
    LibraryLoginRequestResult,
    LibraryLoginSessionSnapshot,
    LibraryLogoutResult,
    LibraryProviderSetupSnapshot,
    LibraryProviderSwitchReason,
    LibrarySelectProviderResult,
    LibrarySetupActionResult,
    LibrarySetupOpenResult,
    LibraryStartLoginResult,
    LibrarySwitchCancelResult,
    LibrarySwitchConfirmResult,
    LibrarySwitchResult,
} from './account.contract';
import {
    canRestartLocalService,
    canRetryLogin,
    describeLoginError,
    isAwaitingLoginMethod,
    isLoginUnderWay,
    resolveAccountSyncEligibility,
    resolveActiveProviderId,
    resolveLocalServiceState,
    resolveLogoutEligibility,
    resolveProviderSelection,
    retryOpensAt,
} from './accountRules';
import {
    createProviderLoginSession,
    type ProviderLoginConfirmedEvent,
    type ProviderLoginSessionSnapshot,
} from './providerLoginSession.service';

// src/library/core/account/providerAccountController.service.ts
// 線上賬戶 controller（Library v2 · A3）：組合登入會話，持有切換、單一在途登入與登出，實現 contracts/account 的
// LibraryAccountController。無 React、不直接碰 omni / store：全部經注入的埠（預設裝配在 providerAccountDeps，
// 宿主傳入退出、退出前的那一問與播放器埠）。
// - 切換：不問用的人（佇列可以混著幾個平臺的歌，切換不拿走它們），依次 離開舊平臺（退出私人 FM）→ 作廢在途請求 →
//   寫當前平臺 → 讀新賬戶；快照裡的待確認切換恆為 null，確認 / 取消一律返回 stale；
// - 登入：同一時間一個，只由登入視窗開始；startLogin 先停舊會話，登入方式的解析帶代次（晚到的結果作廢）；
//   確認後的回撥只讀賬號，回撥結束後由 controller 決定收起、顯示沒讀到賬號或切到登入的平臺；
// - 登出：先經宿主問用的人，答應後把這個平臺的歌移出播放器，再退出；
// - 同步資料：只對有賬號的平臺，同一時間一個；重新讀賬號，沒讀成時按賬戶 store 說的分出登入失效；
// - 登入之後的檢查與配置清單：平臺聲明瞭 checkAfterLogin 時，讀到賬號之後多查一步（checking），平臺回了清單就
//   停在清單上，用的人做完（finishSetup）才報這一次登入的完成；清單也能從賬號那一幅開啟（openSetup）。清單開著時
//   每隔一會兒重新問一次平臺（狀態可能在應用之外變了，例如本機程式配對好了）；
// - 當前平臺：存的平臺不在列表裡時回落預設平臺並寫回（不經確認、不清空、不動賬戶快取）；
// - 快照在沒有變化時保持物件身份（useSyncExternalStore 友好）。

const IDLE_LOGOUT: LibraryAccountLogoutState = Object.freeze({ providerId: null, status: 'idle' });
const IDLE_SYNC: LibraryAccountSyncState = Object.freeze({ providerId: null, status: 'idle' });
/** 登入之後的檢查最多等這麼久：超時當作沒有要做的，登入照常完成。 */
export const LOGIN_CHECK_LIMIT_MS = 20_000;
/** 配置清單開著時多久重新問一次平臺。 */
export const SETUP_POLL_MS = 2_000;

/** 控制器自己的日誌出口（未注入時打到 console，字首與會話的 [ProviderLogin] 區分）。 */
const consoleAccountLogger: LibraryAccountLogger = (level, event, detail) => {
    console[level](`[LibraryAccount] ${event}`, detail);
};

/**
 * controller 內部的登入狀態（快照裡的 login 由它和會話快照派生）。
 * - resolving-methods / choosing-method / ready / form：還沒開始，sessionId 為 null；
 * - session：已經 start 過登入會話，sessionId 是會話回執裡的 id（用來認領會話快照與確認事件）。
 */
type LoginState = {
    /** 快照裡的會話代次：startLogin 與每次開始（選方式、重來、重啟後續上）都換新。 */
    id: number;
    providerId: OnlineProviderId;
    methods: readonly LoginMethod[];
    selectedMethodId: string | null;
    inBrowser: boolean;
    texts: LoginTexts | null;
    checksAfterLogin: boolean;
    /** checking：確認了、賬號讀到了，正在做登入之後的檢查（會話已經走完，sessionId 留著）。 */
    stage: 'resolving-methods' | 'choosing-method' | 'ready' | 'form' | 'session' | 'checking';
    sessionId: number | null;
};

/** 開著的配置清單。sign-in 的那一份帶著這一次登入還沒報的完成（切沒切到這個平臺還在路上時是一個 promise）。 */
type SetupState = LibraryProviderSetupSnapshot & {
    pending: { sessionId: number; outcome: Promise<LibraryLoginOutcome> } | null;
};

const NO_METHODS: readonly LoginMethod[] = Object.freeze([]);

/** 這一種方式自帶表單（LoginMethod.form）：選中它只給表單，不開始會話。 */
const signsInWithForm = (methods: readonly LoginMethod[], methodId: string | null): boolean => (
    methodId !== null && methods.some(method => method.id === methodId && method.form !== undefined)
);

// provider 不在了（例如 mod 源剛被關掉）時問它的同步問題會拋錯：當它沒有那一樣。
const askSafely = <T,>(ask: () => T, fallback: T): T => {
    try {
        return ask();
    } catch {
        return fallback;
    }
};

// provider 摘要逐欄位比較：omni 每次都新建摘要物件（availability 也是新的），內容沒變時沿用舊物件。
const sameSummary = (a: ProviderAccountSummary, b: ProviderAccountSummary): boolean => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)] as Array<keyof ProviderAccountSummary>);
    for (const key of keys) {
        if (key === 'availability') {
            if (JSON.stringify(a.availability) !== JSON.stringify(b.availability)) return false;
        } else if (!Object.is(a[key], b[key])) {
            return false;
        }
    }
    return true;
};

/** 把新讀到的 provider 列表與上一份對齊：未變的摘要沿用舊物件，整份都沒變時沿用舊陣列。 */
const reconcileProviders = (
    previous: ProviderAccountSummary[],
    incoming: ProviderAccountSummary[],
): ProviderAccountSummary[] => {
    const previousById = new Map(previous.map(summary => [summary.providerId, summary]));
    const reconciled = incoming.map(summary => {
        const existing = previousById.get(summary.providerId);
        return existing && sameSummary(existing, summary) ? existing : summary;
    });
    return reconciled.length === previous.length && reconciled.every((summary, index) => summary === previous[index])
        ? previous
        : reconciled;
};

const sameLoginSnapshot = (a: LibraryLoginSessionSnapshot, b: LibraryLoginSessionSnapshot): boolean => (
    a.id === b.id
    && a.providerId === b.providerId
    && a.phase === b.phase
    && a.methods === b.methods
    && a.selectedMethodId === b.selectedMethodId
    && a.inBrowser === b.inBrowser
    && a.codeImage === b.codeImage
    && a.canReopenLoginPage === b.canReopenLoginPage
    && a.failure === b.failure
    && a.selfCheck === b.selfCheck
    && a.texts === b.texts
    && a.checksAfterLogin === b.checksAfterLogin
    && a.localService.available === b.localService.available
    && a.localService.failed === b.localService.failed
    && a.localService.error === b.localService.error
    && a.localService.restarting === b.localService.restarting
);

/** 建線上賬戶 controller；壽命由宿主決定（App），dispose 之後的呼叫安全無效。 */
export const createProviderAccountController = (deps: LibraryAccountControllerDeps): LibraryAccountController => {
    const { auth, accounts, providerAccounts, switchCleanup, clock } = deps;
    const log = deps.log ?? consoleAccountLogger;
    const listeners = new Set<() => void>();

    let disposed = false;
    let providers = reconcileProviders([], accounts.listProviders());
    let login: LoginState | null = null;
    // 登入代次：startLogin / closeLogin / 每次開始 / dispose 都前進；方式解析與本地服務重啟 await 之後按它作廢。
    let loginSeq = 0;
    let logout: LibraryAccountLogoutState = IDLE_LOGOUT;
    let sync: LibraryAccountSyncState = IDLE_SYNC;
    let lastLoginCompletion: LibraryLoginCompletion | null = null;
    let setup: SetupState | null = null;
    // 清單的代次：開、關、換一份都前進，晚到的清單按它作廢。
    let setupSeq = 0;
    // 每次向平臺要清單（重新問、做操作）編一個號，只認比已顯示的那一份更晚問的回答：先問的晚到不能蓋住後問的。
    let setupAsk = 0;
    let setupShown = 0;
    let setupPoll: unknown = null;
    let snapshotSetup: LibraryProviderSetupSnapshot | null = null;
    let snapshot: LibraryAccountSnapshot;
    // 內部一次改多處時只在最外層結束後重建一次快照，避免中間態（例如會話 start 同步發出的通知）漏到介面。
    let batchDepth = 0;
    // 正在登入的平臺的本地服務：它的狀態變了快照跟著變。
    let watchedService: { providerId: OnlineProviderId; unsubscribe: () => void } | null = null;

    const session = createProviderLoginSession({
        auth,
        clock,
        diagnostics: deps.diagnostics,
        log: deps.log,
        onConfirmed: event => handleConfirmed(event),
    });

    const activeProviderId = (): OnlineProviderId => resolveActiveProviderId(providers, accounts.getStoredActiveProviderId());
    const findProvider = (providerId: OnlineProviderId) => providers.find(provider => provider.providerId === providerId);
    const localServiceOf = (providerId: OnlineProviderId) => askSafely(() => auth.getLoginLocalService(providerId), null);

    // 會話屬於當前登入時取它的原始狀態；還沒開始（或會話快照還沒換到這一輪）時視為 loading。
    const deriveLogin = (previous: LibraryLoginSessionSnapshot | null): LibraryLoginSessionSnapshot | null => {
        if (!login) return null;
        let phase: LibraryLoginPhase = login.stage === 'session' ? 'loading' : login.stage;
        // 檢查的時候會話已經走完（停在 confirmed），階段是 controller 自己的。
        let codeImage = '';
        let canReopenLoginPage = true;
        let failure: LibraryLoginSessionSnapshot['failure'] = null;
        let selfCheck: LibraryLoginSessionSnapshot['selfCheck'] = null;
        if (login.stage === 'session') {
            const raw: ProviderLoginSessionSnapshot = session.getSnapshot();
            if (raw.sessionId === login.sessionId) {
                phase = raw.phase === 'idle' ? 'loading' : raw.phase;
                codeImage = raw.codeImage;
                canReopenLoginPage = raw.canReopenLoginPage;
                failure = raw.failure;
                selfCheck = raw.selfCheck;
            }
        }
        const service = localServiceOf(login.providerId);
        const next: LibraryLoginSessionSnapshot = {
            id: login.id,
            providerId: login.providerId,
            phase,
            methods: login.methods,
            selectedMethodId: login.selectedMethodId,
            inBrowser: login.inBrowser,
            codeImage,
            canReopenLoginPage,
            failure,
            selfCheck,
            localService: resolveLocalServiceState(service ? askSafely(() => service.getStatus(), null) : null),
            texts: login.texts,
            checksAfterLogin: login.checksAfterLogin,
        };
        return previous && sameLoginSnapshot(previous, next) ? previous : next;
    };

    // 清單的快照：內容沒變時沿用舊物件（每次重新問平臺都會拿到新物件）。
    const deriveSetup = (): LibraryProviderSetupSnapshot | null => {
        if (!setup) return (snapshotSetup = null);
        const previous = snapshotSetup;
        if (
            previous
            && previous.providerId === setup.providerId
            && previous.busy === setup.busy
            && previous.origin === setup.origin
            && (previous.view === setup.view || JSON.stringify(previous.view) === JSON.stringify(setup.view))
        ) {
            return previous;
        }
        snapshotSetup = { providerId: setup.providerId, view: setup.view, busy: setup.busy, origin: setup.origin };
        return snapshotSetup;
    };

    const buildSnapshot = (previous: LibraryAccountSnapshot | null): LibraryAccountSnapshot => {
        const next: LibraryAccountSnapshot = {
            providers,
            activeProviderId: activeProviderId(),
            login: deriveLogin(previous?.login ?? null),
            pendingSwitch: null,
            logout,
            sync,
            lastLoginCompletion,
            setup: deriveSetup(),
        };
        if (
            previous
            && previous.providers === next.providers
            && previous.activeProviderId === next.activeProviderId
            && previous.login === next.login
            && previous.pendingSwitch === next.pendingSwitch
            && previous.logout === next.logout
            && previous.sync === next.sync
            && previous.lastLoginCompletion === next.lastLoginCompletion
            && previous.setup === next.setup
        ) {
            return previous;
        }
        return next;
    };

    snapshot = buildSnapshot(null);

    const commit = (): void => {
        if (batchDepth > 0) return;
        const next = buildSnapshot(snapshot);
        if (next === snapshot) return;
        snapshot = next;
        if (disposed) return;
        for (const listener of [...listeners]) listener();
    };

    const batch = <T,>(run: () => T): T => {
        batchDepth += 1;
        try {
            return run();
        } finally {
            batchDepth -= 1;
            commit();
        }
    };

    /** 聽正在登入的平臺的本地服務；沒有登入（或換了平臺）時放掉上一個。 */
    const watchLocalService = (providerId: OnlineProviderId | null): void => {
        if (watchedService?.providerId === providerId) return;
        watchedService?.unsubscribe();
        watchedService = null;
        if (providerId === null) return;
        const service = localServiceOf(providerId);
        if (!service) return;
        watchedService = { providerId, unsubscribe: askSafely(() => service.subscribe(commit), () => { }) };
    };

    // 存的當前平臺不在列表裡（音源還沒註冊、被停用、mod 源被關掉）時，快照裡的當前平臺只在記憶體裡回落
    // （resolveActiveProviderId），存的值不寫回：那個平臺回來後自動又是當前平臺（Folium 2.0 方案 §7 第一行）。
    const handleAccountsChanged = (): void => {
        if (disposed) return;
        providers = reconcileProviders(providers, accounts.listProviders());
        commit();
    };

    const unsubscribes = [
        accounts.subscribe(handleAccountsChanged),
        session.subscribe(commit),
    ];

    // ─── 切換 ───────────────────────────────────────────────────────────

    /** 切過去：離開舊平臺 → 作廢上一個平臺的在途請求 → 寫當前平臺 → （switch 時）讀新賬戶。 */
    const commitSwitch = async (from: OnlineProviderId, to: OnlineProviderId, readAccount: boolean): Promise<void> => {
        try {
            await switchCleanup.leaveProvider(from, to);
        } catch (error) {
            // 離開舊平臺出錯也照樣切過去，只記日誌。
            log('warn', 'switch:cleanup-error', { from, to, ...describeLoginError(error) });
        }
        accounts.invalidateActiveRequests();
        accounts.setActiveProviderId(to);
        if (!readAccount) return;
        try {
            await providerAccounts.refresh(to, 'switch');
        } catch (error) {
            log('warn', 'switch:refresh-error', { providerId: to, ...describeLoginError(error) });
        }
    };

    // 切換不拿走播放器裡的歌（各首按自己的平臺播放），所以不問用的人，直接切。
    const openSwitchRequest = async (
        to: OnlineProviderId,
        reason: LibraryProviderSwitchReason,
    ): Promise<LibrarySwitchResult> => {
        if (disposed) return { status: 'declined', providerId: to, reason: 'disposed' };
        const from = activeProviderId();
        if (to === from) {
            // 存的平臺不在、此刻生效的是回落的那個時，明確選它要記下來：存的那個回來後不再自動切回去。
            const chosen = accounts.getChosenProviderId?.() ?? accounts.getStoredActiveProviderId();
            if (chosen !== to) accounts.setActiveProviderId(to);
            return { status: 'switched', providerId: to, changed: false };
        }
        const selection = resolveProviderSelection(findProvider(to));
        if (selection.kind === 'unavailable') return { status: 'unavailable', providerId: to, reason: selection.reason };
        log('info', 'switch', { from, to, reason });
        await commitSwitch(from, to, reason === 'switch');
        return { status: 'switched', providerId: to, changed: true };
    };

    // 沒有待確認的切換：任何 id 都已過期。
    const confirmSwitch = async (requestId: number): Promise<LibrarySwitchConfirmResult> => ({ status: 'stale', requestId });

    const cancelSwitch = (requestId: number): LibrarySwitchCancelResult => ({ status: 'stale', requestId });

    // ─── 登入 ───────────────────────────────────────────────────────────

    /** 在當前登入裡開始：會話 start 不 await（進度都在快照裡），settled 的意外拒絕只記日誌。 */
    const beginSession = (id: number, current: LoginState, methodId: string | null): number => {
        batch(() => {
            const ticket = session.start(current.providerId, methodId ?? undefined);
            ticket.settled.catch(error => {
                log('warn', 'login:start-rejected', { providerId: current.providerId, ...describeLoginError(error) });
            });
            login = { ...current, id, stage: 'session', selectedMethodId: methodId, sessionId: ticket.sessionId };
        });
        return id;
    };

    const startLogin = async (providerId: OnlineProviderId): Promise<LibraryStartLoginResult> => {
        if (disposed) return { status: 'superseded', providerId };
        const selection = resolveProviderSelection(findProvider(providerId));
        if (selection.kind === 'unavailable') return { status: 'unavailable', providerId, reason: selection.reason };
        const attempt = ++loginSeq;
        batch(() => {
            // 單一在途登入：先停舊會話（keyed 取消），舊會話不會再在後臺替舊平臺確認。
            session.stop();
            closeSetup();
            login = {
                id: attempt,
                providerId,
                methods: NO_METHODS,
                selectedMethodId: null,
                inBrowser: askSafely(() => auth.confirmsLoginInBrowser(providerId), false),
                texts: askSafely(() => auth.getLoginTexts(providerId), null),
                checksAfterLogin: askSafely(() => auth.checksAfterLogin(providerId), false),
                stage: 'resolving-methods',
                sessionId: null,
            };
            watchLocalService(providerId);
        });
        let methods: readonly LoginMethod[];
        try {
            methods = await auth.resolveLoginMethods(providerId);
        } catch (error) {
            // 方式發現失敗時按單步流程開始：開始失敗會落到快照裡，介面能看到失敗與診斷。
            log('warn', 'login:methods-error', { providerId, ...describeLoginError(error) });
            methods = NO_METHODS;
        }
        // 解析期間有更新的 startLogin、關窗或 dispose：這一輪作廢。
        if (attempt !== loginSeq || disposed || !login) return { status: 'superseded', providerId };
        const resolved: LoginState = { ...login, methods: methods.length > 0 ? methods : NO_METHODS };
        log('info', 'login:chosen', { providerId, methods: methods.length, inBrowser: resolved.inBrowser });
        if (methods.length > 0 && resolved.inBrowser) {
            // 在瀏覽器裡確認的幾種方式：先替用的人選上平臺標的那一種（沒標就是第一種），停在「開啟瀏覽器」；按下去之前還能換。
            const first = (methods.find(method => method.preferred) ?? methods[0]).id;
            const step = signsInWithForm(methods, first) ? 'form' : 'ready';
            batch(() => { login = { ...resolved, stage: step, selectedMethodId: first }; });
            return { status: 'started', providerId, sessionId: attempt, step };
        }
        const preferred = methods.find(method => method.preferred);
        if (preferred) {
            // 掃碼的幾種方式裡平臺標了先選哪一種：當場用它開始（自帶表單的就給表單），選擇器還在，隨時能換。
            if (preferred.form !== undefined) {
                batch(() => { login = { ...resolved, stage: 'form', selectedMethodId: preferred.id }; });
                return { status: 'started', providerId, sessionId: attempt, step: 'form' };
            }
            beginSession(attempt, resolved, preferred.id);
            return { status: 'started', providerId, sessionId: attempt, step: 'started' };
        }
        if (methods.length > 0) {
            // 多種方式、都沒標先選哪一種：停在第一步，選定之前不向平臺要碼。
            batch(() => { login = { ...resolved, stage: 'choosing-method' }; });
            return { status: 'started', providerId, sessionId: attempt, step: 'choosing-method' };
        }
        if (resolved.inBrowser) {
            // 在瀏覽器裡確認的：等用的人按「開啟瀏覽器」再開始。
            batch(() => { login = { ...resolved, stage: 'ready' }; });
            return { status: 'started', providerId, sessionId: attempt, step: 'ready' };
        }
        beginSession(attempt, resolved, null);
        return { status: 'started', providerId, sessionId: attempt, step: 'started' };
    };

    const selectLoginMethod = async (methodId: string): Promise<LibraryLoginRequestResult> => {
        if (disposed || !login) return { status: 'no-session' };
        if (!login.methods.some(method => method.id === methodId)) return { status: 'rejected', reason: 'unknown-method' };
        // 平臺已經確認（正在讀賬號）或賬號已經讀到、正在做登入之後的檢查：這一次登入已經成了，不再換。
        if (login.stage === 'checking' || deriveLogin(null)?.phase === 'confirmed') return { status: 'rejected', reason: 'not-retryable' };
        if (signsInWithForm(login.methods, methodId)) {
            // 自帶表單的方式：停下已經開始的那一次，視窗給表單，什麼都不開始；提交走 submitFormLogin。
            const current = login;
            if (methodId === current.selectedMethodId && current.stage === 'form') return { status: 'requested', sessionId: current.id };
            const id = ++loginSeq;
            batch(() => {
                if (current.stage === 'session') session.stop();
                login = { ...current, id, stage: 'form', selectedMethodId: methodId, sessionId: null };
            });
            return { status: 'requested', sessionId: id };
        }
        if (login.inBrowser) {
            // 瀏覽器登入的方式只在開始之前選：換了就停下已經開始的那一次，回到「開啟瀏覽器」，由用的人按下去再開始。
            if (methodId === login.selectedMethodId && login.stage === 'ready') return { status: 'requested', sessionId: login.id };
            const id = ++loginSeq;
            batch(() => {
                if (login!.stage === 'session') session.stop();
                login = { ...login!, id, stage: 'ready', selectedMethodId: methodId, sessionId: null };
            });
            return { status: 'requested', sessionId: id };
        }
        return { status: 'requested', sessionId: beginSession(++loginSeq, login, methodId) };
    };

    const retryLogin = async (): Promise<LibraryLoginRequestResult> => {
        if (disposed || !login) return { status: 'no-session' };
        const current = deriveLogin(null)!;
        if (isAwaitingLoginMethod(current)) return { status: 'rejected', reason: 'method-required' };
        if (current.failure && clock.now() < retryOpensAt(current.failure)) return { status: 'rejected', reason: 'cooling-down' };
        if (!canRetryLogin(current, clock.now())) return { status: 'rejected', reason: 'not-retryable' };
        // 保留已選的登入方式，否則使用者會被踢回第一步。
        return { status: 'requested', sessionId: beginSession(++loginSeq, login, login.selectedMethodId) };
    };

    const openLoginPage = async (): Promise<LibraryLoginPageResult> => {
        if (disposed || !login) return { status: 'no-session' };
        const current = deriveLogin(null)!;
        if (!current.inBrowser || !current.canReopenLoginPage || login.stage !== 'session') {
            return { status: 'rejected', reason: 'not-reopenable' };
        }
        return await session.openLoginPage() ? { status: 'opened' } : { status: 'failed' };
    };

    const closeLogin = (): LibraryLoginCloseResult => {
        if (disposed || (!login && !setup)) {
            // 從賬號那一幅開啟、還在等平臺回清單的那一次也作廢。
            setupSeq += 1;
            return { status: 'no-session' };
        }
        const sessionId = login?.id ?? 0;
        batch(() => {
            loginSeq += 1;
            session.stop();
            login = null;
            watchLocalService(null);
            closeSetup();
        });
        return { status: 'closed', sessionId };
    };

    const restartLocalService = async (): Promise<LibraryLocalServiceRestartResult> => {
        if (disposed || !login) return { status: 'no-session' };
        const service = localServiceOf(login.providerId);
        const state = resolveLocalServiceState(service ? askSafely(() => service.getStatus(), null) : null);
        if (!service || !canRestartLocalService(state)) return { status: 'rejected', reason: 'not-restartable' };
        const attempt = loginSeq;
        let running = false;
        try {
            running = await service.restart();
        } catch (error) {
            log('warn', 'login:local-service-restart-error', { providerId: login.providerId, ...describeLoginError(error) });
        }
        // 重啟期間關窗、換了登入或 dispose：不再替使用者開始。
        if (disposed || !login || attempt !== loginSeq) return { status: 'no-session' };
        if (!running) return { status: 'still-down' };
        const current = deriveLogin(null)!;
        // 這會兒登入自己走下去了（已經在要碼、等著掃，或者確認了正在讀賬號），或者還在等用的人選方式、開啟瀏覽器、
        // 填表單：不再開始一次。
        if (
            isLoginUnderWay(current.phase) || isAwaitingLoginMethod(current)
            || current.phase === 'ready' || current.phase === 'choosing-method' || current.phase === 'form'
        ) {
            return { status: 'resumed', sessionId: login.id };
        }
        // 起來了就把登入重新開始，沿用當前的登入方式，省掉一次手動重新整理。
        return { status: 'resumed', sessionId: beginSession(++loginSeq, login, login.selectedMethodId) };
    };

    const buildLoginDiagnosticReport = async (): Promise<LibraryLoginDiagnosticResult> => {
        if (disposed) return { status: 'no-session' };
        const report = await session.buildDiagnosticReport();
        return report === null ? { status: 'no-session' } : { status: 'ok', report };
    };

    const ownsSession = (sessionId: number): boolean => (
        !disposed && login !== null && login.stage === 'session' && login.sessionId === sessionId
    );

    /**
     * 確認後的鏈路。會話的確認回撥只讀賬號並返回（false → 會話回到 error + 沒讀到賬號）；回撥結束後在這裡收尾：
     * 沒讀到保留登入快照（介面顯示失敗）；讀到了收起登入，不是當前平臺時再切過去（切的時候不再讀賬號）。
     * 登入在讀賬號期間被關掉或換掉時不再收尾（使用者已經走開；賬號照樣讀到了）。
     */
    const handleConfirmed = (event: ProviderLoginConfirmedEvent): Promise<boolean> => {
        const refreshed = (async () => {
            try {
                return await providerAccounts.refresh(event.providerId, 'sign-in');
            } catch (error) {
                log('warn', 'login:refresh-error', { providerId: event.providerId, ...describeLoginError(error) });
                return false;
            }
        })();
        void refreshed.then(ok => finishConfirmedLogin(event, ok));
        return refreshed;
    };

    const finishConfirmedLogin = async (event: ProviderLoginConfirmedEvent, refreshed: boolean): Promise<void> => {
        if (!ownsSession(event.sessionId)) return;
        const loginId = login!.id;
        const complete = (outcome: LibraryLoginCompletion['outcome']) => {
            lastLoginCompletion = { sessionId: loginId, providerId: event.providerId, outcome };
        };
        if (!refreshed) {
            batch(() => complete('refresh-failed'));
            return;
        }
        let view: ProviderSetupView | null = null;
        if (login!.checksAfterLogin) {
            const methodId = login!.selectedMethodId;
            batch(() => { login = { ...login!, stage: 'checking' }; });
            view = await checkAfterLogin(event.providerId, methodId);
            // 檢查的時候關了窗、換了一行：不再收尾（賬號照樣讀到了，只是不切過去、不放動畫）。
            if (disposed || login?.id !== loginId || login.stage !== 'checking') return;
        }
        const needsActivation = event.providerId !== activeProviderId();
        batch(() => {
            login = null;
            watchLocalService(null);
            // 平臺回了清單：停在清單上，做完才報完成（finishSetup）。
            if (view) showSetup(event.providerId, view, 'sign-in', loginId);
            else if (!needsActivation) complete('completed');
        });
        if (!needsActivation) return;
        const outcome = openSwitchRequest(event.providerId, 'activate-after-login')
            .then((result): LibraryLoginOutcome => (result.status === 'switched' ? 'completed' : 'activation-declined'));
        if (view) {
            if (setup?.pending?.sessionId === loginId) setup.pending.outcome = outcome;
            return;
        }
        const settled = await outcome;
        if (disposed) return;
        batch(() => complete(settled));
    };

    /** 登入之後的檢查：有時限，超時、拋錯都當作沒有要做的（只記日誌），這一步擋不住登入。 */
    const checkAfterLogin = async (providerId: OnlineProviderId, methodId: string | null): Promise<ProviderSetupView | null> => {
        let timer: unknown = null;
        try {
            const view = await Promise.race([
                auth.checkAfterLogin(providerId, methodId),
                new Promise<'timeout'>(resolve => { timer = clock.setTimeout(() => resolve('timeout'), LOGIN_CHECK_LIMIT_MS); }),
            ]);
            if (view === 'timeout') {
                log('warn', 'login:check-timeout', { providerId, limitMs: LOGIN_CHECK_LIMIT_MS });
                return null;
            }
            log('info', 'login:checked', { providerId, methodId, setup: view !== null });
            return view;
        } catch (error) {
            log('warn', 'login:check-error', { providerId, ...describeLoginError(error) });
            return null;
        } finally {
            if (timer !== null) clock.clearTimeout(timer);
        }
    };

    // ─── 配置清單 ──────────────────────────────────────────────────────

    const stopSetupPoll = (): void => {
        if (setupPoll === null) return;
        clock.clearTimeout(setupPoll);
        setupPoll = null;
    };

    /** 收起清單（在 batch 裡調）。代次總會前進：還在等平臺回清單的那一次也作廢。 */
    function closeSetup(): void {
        setupSeq += 1;
        stopSetupPoll();
        setup = null;
    }

    /** 開一份清單（在 batch 裡調）。sessionId：登入之後的那一份是那一次登入的代次，從賬號那一幅開啟的是 null。 */
    const showSetup = (providerId: OnlineProviderId, view: ProviderSetupView, origin: 'sign-in' | 'account', sessionId: number | null): void => {
        closeSetup();
        // 在這之前問的清單都比它舊。
        setupShown = setupAsk;
        setup = {
            providerId,
            view,
            busy: false,
            origin,
            pending: sessionId === null ? null : { sessionId, outcome: Promise.resolve<LibraryLoginOutcome>('completed') },
        };
        scheduleSetupPoll();
    };

    const scheduleSetupPoll = (): void => {
        stopSetupPoll();
        const seq = setupSeq;
        setupPoll = clock.setTimeout(() => {
            setupPoll = null;
            void refreshSetup(seq);
        }, SETUP_POLL_MS);
    };

    /** 重新問一次平臺的清單；正在做操作時跳過這一次。平臺此刻回 null 時留著原來那一份。 */
    const refreshSetup = async (seq: number): Promise<void> => {
        if (disposed || !setup || seq !== setupSeq) return;
        if (setup.busy) {
            scheduleSetupPoll();
            return;
        }
        const { providerId } = setup;
        const ask = ++setupAsk;
        let view: ProviderSetupView | null = null;
        try {
            view = await auth.getSetup(providerId);
        } catch (error) {
            log('warn', 'setup:refresh-error', { providerId, ...describeLoginError(error) });
        }
        if (disposed || !setup || seq !== setupSeq) return;
        if (view && ask > setupShown) {
            setupShown = ask;
            const shown = view;
            batch(() => { setup = { ...setup!, view: shown }; });
        }
        scheduleSetupPoll();
    };

    const openSetup = async (providerId: OnlineProviderId): Promise<LibrarySetupOpenResult> => {
        if (disposed || !findProvider(providerId) || !askSafely(() => auth.hasSetup(providerId), false)) {
            return { status: 'unavailable', providerId };
        }
        batch(() => {
            loginSeq += 1;
            session.stop();
            login = null;
            watchLocalService(null);
            closeSetup();
        });
        const seq = setupSeq;
        let view: ProviderSetupView | null = null;
        try {
            view = await auth.getSetup(providerId);
        } catch (error) {
            log('warn', 'setup:open-error', { providerId, ...describeLoginError(error) });
        }
        // 等的時候關了窗、換了一行或者又開了一份：這一次作廢。
        if (disposed || seq !== setupSeq || !view) return { status: 'none', providerId };
        const shown = view;
        batch(() => showSetup(providerId, shown, 'account', null));
        log('info', 'setup:open', { providerId });
        return { status: 'opened', providerId };
    };

    const runSetupAction = async (stepId: string, actionId: string, value?: string): Promise<LibrarySetupActionResult> => {
        if (disposed || !setup) return { status: 'no-setup' };
        if (setup.busy) return { status: 'busy' };
        const seq = setupSeq;
        const { providerId } = setup;
        const ask = ++setupAsk;
        batch(() => { setup = { ...setup!, busy: true }; });
        try {
            const view = await auth.runSetupAction(providerId, stepId, actionId, value);
            if (disposed || !setup || seq !== setupSeq) return { status: 'no-setup' };
            // 交出的內容（金鑰）不進日誌。
            log('info', 'setup:action', { providerId, stepId, actionId });
            batch(() => {
                if (ask > setupShown) {
                    setupShown = ask;
                    setup = { ...setup!, view, busy: false };
                } else {
                    setup = { ...setup!, busy: false };
                }
            });
            return { status: 'done' };
        } catch (error) {
            log('warn', 'setup:action-error', { providerId, stepId, actionId, ...describeLoginError(error) });
            if (!disposed && setup && seq === setupSeq) batch(() => { setup = { ...setup!, busy: false }; });
            return { status: 'failed' };
        }
    };

    const finishSetup = async (): Promise<void> => {
        if (disposed || !setup) return;
        const { pending, providerId } = setup;
        if (!pending) {
            batch(closeSetup);
            return;
        }
        // 登入之後的那一份：等切沒切到這個平臺有了結果，再收起清單、報完成（同一次提交，視窗不會先閃回別的樣子）。
        batch(() => { setup = { ...setup!, busy: true }; });
        const outcome = await pending.outcome;
        if (disposed || setup?.pending !== pending) return;
        batch(() => {
            closeSetup();
            lastLoginCompletion = { sessionId: pending.sessionId, providerId, outcome };
        });
    };

    // ─── 表單式登入 ────────────────────────────────────────────────────

    /**
     * 表單式登入完成（FormLogin 提交成功後由登入視窗呼叫）：讀賬號，走和掃碼確認一樣的收尾鏈路——
     * 讀到了收起登入，不是當前平臺時先問（activate-after-login），再報完成（登入視窗據它放動畫/關窗）。
     * 表單登入沒有會話，sessionId 用 0。
     */
    const completeFormLogin = async (providerId: OnlineProviderId): Promise<LibraryLoginCompletion> => {
        const complete = (outcome: LibraryLoginOutcome): LibraryLoginCompletion => {
            const completion = { sessionId: 0, providerId, outcome };
            batch(() => { lastLoginCompletion = completion; });
            return completion;
        };
        if (disposed) return complete('activation-declined');
        let refreshed = false;
        try {
            refreshed = await providerAccounts.refresh(providerId, 'sign-in');
        } catch (error) {
            log('warn', 'login:refresh-error', { providerId, ...describeLoginError(error) });
        }
        if (!refreshed) return complete('refresh-failed');
        const needsActivation = providerId !== activeProviderId();
        batch(() => {
            login = null;
            watchLocalService(null);
        });
        if (!needsActivation) return complete('completed');
        const result = await openSwitchRequest(providerId, 'activate-after-login');
        if (disposed) return complete('activation-declined');
        return complete(result.status === 'switched' ? 'completed' : 'activation-declined');
    };

    /**
     * 表單式登入完整鏈路（FormLogin 提交時走這裡，不再繞過 controller 直調 omni）：
     * 先提交表單（provider 的 submitLoginForm，失敗拋錯由表單顯示），成功後讀賬號、走和掃碼確認一樣的收尾鏈路。
     * 讀賬號失敗返回 refresh-failed：token 已存，登入視窗據結局顯示提示（FormLogin 不靜默關窗）。
     * 給了 `methodId`：提交的是那一種登入方式自帶的表單。
     */
    const submitFormLogin = async (
        providerId: OnlineProviderId,
        values: Record<string, string>,
        methodId?: string,
    ): Promise<LibraryLoginCompletion> => {
        if (disposed) return { sessionId: 0, providerId, outcome: 'activation-declined' };
        if (methodId === undefined) await providerAccounts.submitLoginForm(providerId, values);
        else await providerAccounts.submitLoginForm(providerId, values, methodId);
        return completeFormLogin(providerId);
    };

    // ─── 選平臺與登出 ───────────────────────────────────────────────────

    const selectProvider = async (providerId: OnlineProviderId): Promise<LibrarySelectProviderResult> => {
        const selection = resolveProviderSelection(findProvider(providerId));
        if (selection.kind === 'unavailable') return { action: 'unavailable', providerId, reason: selection.reason };
        if (selection.kind === 'switch') return { action: 'switch', result: await openSwitchRequest(providerId, 'switch') };
        return { action: 'login', providerId };
    };

    const logoutProvider = async (providerId: OnlineProviderId): Promise<LibraryLogoutResult> => {
        if (disposed) return { status: 'failed', providerId, message: 'account controller disposed' };
        const eligibility = resolveLogoutEligibility(findProvider(providerId));
        if (!eligibility.allowed) return { status: 'rejected', providerId, reason: eligibility.reason };
        if (logout.status === 'pending') return { status: 'busy', providerId };
        batch(() => { logout = { providerId, status: 'pending' }; });
        try {
            // 退出只拿走這個平臺自己的歌：佇列裡別的平臺、本地與 Navidrome 的歌留著。
            const removesSongs = askSafely(() => switchCleanup.holdsSongsOf(providerId), false);
            const confirmed = await providerAccounts.confirmLogout({ providerId, removesSongs });
            log('info', 'logout', { providerId, confirmed });
            if (!confirmed) return { status: 'cancelled', providerId };
            // 在答應的那一刻移出，那時播放器裡還是問的那些歌：退出要等平臺的回答，這期間用的人可能放了別的。
            try {
                await switchCleanup.dropSongsOf(providerId);
            } catch (error) {
                log('warn', 'logout:cleanup-error', { providerId, ...describeLoginError(error) });
            }
            await providerAccounts.logout(providerId);
            return { status: 'logged-out', providerId };
        } catch (error) {
            log('warn', 'logout:error', { providerId, ...describeLoginError(error) });
            const described = describeLoginError(error);
            return { status: 'failed', providerId, message: String(described.message ?? described.name) };
        } finally {
            if (!disposed) batch(() => { logout = IDLE_LOGOUT; });
        }
    };

    const syncAccount = async (providerId: OnlineProviderId): Promise<LibraryAccountSyncResult> => {
        if (disposed) return { status: 'failed', providerId };
        const eligibility = resolveAccountSyncEligibility(findProvider(providerId));
        if (!eligibility.allowed) return { status: 'rejected', providerId, reason: eligibility.reason };
        if (sync.status === 'pending') return { status: 'busy', providerId };
        batch(() => { sync = { providerId, status: 'pending' }; });
        try {
            const synced = await providerAccounts.refresh(providerId, 'sync');
            // 沒讀成：賬戶 store 記下平臺拒了登入（賬號已經離開）就是登入失效；讀的途中用的人退出了這個平臺，
            // 讀作廢了，這一次同步不算失敗（退出自己會說）；其餘是這一次沒讀到。
            const after = synced ? undefined : askSafely(
                () => accounts.listProviders().find(provider => provider.providerId === providerId),
                undefined,
            );
            if (!synced && after?.error !== 'auth-required' && !resolveAccountSyncEligibility(after).allowed) {
                log('info', 'sync', { providerId, status: 'signed-out' });
                return { status: 'rejected', providerId, reason: 'not-signed-in' };
            }
            const status = synced ? 'synced' : after?.error === 'auth-required' ? 'ran-out' : 'failed';
            log(synced ? 'info' : 'warn', 'sync', { providerId, status });
            return { status, providerId };
        } catch (error) {
            log('warn', 'sync:error', { providerId, ...describeLoginError(error) });
            return { status: 'failed', providerId };
        } finally {
            if (!disposed) batch(() => { sync = IDLE_SYNC; });
        }
    };

    // ─── 壽命 ───────────────────────────────────────────────────────────

    const dispose = (): void => {
        if (disposed) return;
        loginSeq += 1;
        session.dispose();
        login = null;
        watchLocalService(null);
        stopSetupPoll();
        setup = null;
        logout = IDLE_LOGOUT;
        sync = IDLE_SYNC;
        for (const unsubscribe of unsubscribes) unsubscribe();
        disposed = true;
        snapshot = buildSnapshot(snapshot);
        listeners.clear();
    };

    return {
        getSnapshot: () => snapshot,
        subscribe: listener => {
            if (disposed) return () => { };
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        selectProvider,
        requestSwitch: providerId => openSwitchRequest(providerId, 'switch'),
        confirmSwitch,
        cancelSwitch,
        startLogin,
        selectLoginMethod,
        retryLogin,
        completeFormLogin,
        submitFormLogin,
        openLoginPage,
        closeLogin,
        restartLocalService,
        buildLoginDiagnosticReport,
        logout: logoutProvider,
        syncAccount,
        openSetup,
        runSetupAction,
        finishSetup,
        dispose,
    };
};
