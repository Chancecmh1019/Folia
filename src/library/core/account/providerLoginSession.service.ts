import type { LoginFailureKind, LoginState, LoginStep, OnlineProviderId } from '../../../types/onlineMusic';
import type { LoginFailure } from '../../../types/loginFailure';
import type {
    LibraryAccountAuthPort,
    LibraryAccountClock,
    LibraryAccountLogger,
    LibraryLoginDiagnosticsEnvironment,
    LibraryLoginSelfCheck,
    LibraryTimerHandle,
} from './account.contract';
import { describeLoginError } from './accountRules';
import { resolveLoginSelfCheckVerdict } from './loginSelfCheckRules';
import { loginCaseOf, loginFailureFacts } from '../../../services/onlineMusic/login/loginFailureCase';
import {
    formatLoginDiagnosticReport,
    LOGIN_TIMELINE_LIMIT,
    type LoginTimelineEvent,
} from '../../../services/onlineMusic/login/loginDiagnosticReport';

// src/library/core/account/providerLoginSession.service.ts
// 一次登入（掃碼，或者在瀏覽器裡確認）從開始到結束，按固定的幾步走，每一步都進時間線（同一條記錄經日誌埠打出）：
//   1. 能力判定：provider 沒有 auth 能力就直接失敗；
//   2. 開始：等上一輪的開始請求結算後才發（後端同一時間只允許一個碼在建會話，併發的會被拒 409），等待期間又被
//      取代就不發；拿到 key 時已被取代，就把這把 key keyed 歸還；
//   3. 就緒：顯示二維碼；在瀏覽器裡確認的當場開啟登入的頁面（provider 自己開啟的除外，打不開說是一種情況，登入接著等）；
//      聲明瞭有效期的 provider 由前端計時（到期先停輪詢並 keyed 取消，再報「已過期」）；
//   4. 輪詢：上一次結算後 2 秒才發下一次，不會重疊。網路層的瞬時失敗（transient，碼在平臺那邊仍有效）連續
//      PROVIDER_LOGIN_TRANSIENT_POLL_LIMIT 次以內照常接著輪詢，超過才算失敗。掃過碼、停在已掃碼一分鐘還沒確認，
//      就當這一次沒有確認、到期結束（平臺不一定會自己報過期）；回到等待掃碼就重新算；
//   5. 確認：會話已換成登入憑據，不再取消（後端要讓在途輪詢繼續讀到確認）；確認回撥（讀賬號）返回 false
//      記為 account-refresh-failed；
//   6. 失敗：停掉計時器，按事實分出是哪一種情況（services/onlineMusic/login/loginFailureCase），然後自動跑一次
//      主動自檢（沒掃碼就過期的除外），結論放進快照，介面據此說明卡在哪一層。
// 代次：每次 start / stop / 到期都前進，每個 await 之後先驗代次，晚到的結果作廢。
// 時間線與日誌裡記平臺的原話和丟擲的錯的那句話（原文）：報告會被原樣貼進公開的 issue，介面已告知使用者其中有哪些資料。
// 無 React、無 window、不直接碰 omni：auth 埠、時鐘、診斷環境與日誌出口都由呼叫方注入。

/** 兩次輪詢之間的間隔（上一個請求結算之後才開始計）。 */
export const PROVIDER_LOGIN_POLL_INTERVAL_MS = 2000;

/** 輪詢連續遇到網路層瞬時失敗時容忍的次數；超過才算登入失敗。 */
export const PROVIDER_LOGIN_TRANSIENT_POLL_LIMIT = 2;

/**
 * 掃過碼、停在已掃碼這麼久還沒有確認，就當這一次沒有確認、到期結束。平臺不一定會自己報過期：2026-10-16
 * 的日誌裡，掃碼之後平臺一直回「已掃碼」，3 分 46 秒裡沒有一次過期；確認只用了 2 秒。
 */
export const PROVIDER_LOGIN_SCANNED_LIMIT_MS = 60_000;

/** 生成診斷報告時最多等還在跑的自檢多久（自檢的每一項都有自己的超時，正常十秒內結束）。 */
const SELF_CHECK_REPORT_WAIT_MS = 15_000;

/** idle：還沒開始過；loading：正在開始；其餘是平臺報的狀態。 */
export type ProviderLoginSessionPhase = 'idle' | 'loading' | LoginState['state'];

/** 會話的原始狀態。沒有變化時保持物件身份（useSyncExternalStore 友好）。 */
export type ProviderLoginSessionSnapshot = Readonly<{
    /** 最近一次 start 領到的會話 id（每次開始都換新）；從沒 start 過為 0。 */
    sessionId: number;
    /** 最近一次 start 的 provider；從沒 start 過為 null。 */
    providerId: OnlineProviderId | null;
    methodId: string | null;
    phase: ProviderLoginSessionPhase;
    /** 在瀏覽器裡確認的登入。 */
    inBrowser: boolean;
    /** 二維碼圖片地址；還沒拿到、或者在瀏覽器裡確認時為空串。 */
    codeImage: string;
    /** 這一次登入的頁面能不能再開啟一次（provider 自己開啟的不能）。 */
    canReopenLoginPage: boolean;
    /** 診斷報告 `failure:` 那一行的形態；沒掃就過期、auth 能力缺失都不算，為 null。 */
    failureKind: LoginFailureKind | null;
    /** 這一次為什麼沒有成功（見 contracts/account 的 LibraryLoginSessionSnapshot.failure）。 */
    failure: LoginFailure | null;
    /** 失敗後的主動自檢；沒有失敗或不需要自檢時為 null。 */
    selfCheck: LibraryLoginSelfCheck | null;
}>;

/** 登入確認時交給確認回撥的事件。 */
export type ProviderLoginConfirmedEvent = {
    sessionId: number;
    providerId: OnlineProviderId;
    methodId: string | null;
};

/**
 * 確認回撥：確認後呼叫，用來讀賬號。resolve `false` 表示確認了卻沒拿到登入態，會話回到 error +
 * account-refresh-failed（沒讀到賬號）；其餘返回值都算完成。回撥結算時會話代次已經變了（再次 start / stop），
 * 結果被丟棄。回撥拋錯也是沒讀到賬號（報告裡記為 check-error）。
 */
export type ProviderLoginConfirmedHandler = (
    event: ProviderLoginConfirmedEvent,
) => Promise<boolean | void> | boolean | void;

export type ProviderLoginSessionDeps = {
    auth: LibraryAccountAuthPort;
    clock: LibraryAccountClock;
    diagnostics: LibraryLoginDiagnosticsEnvironment;
    /** 省略時打到 console（字首 [ProviderLogin]）。 */
    log?: LibraryAccountLogger;
    /** 省略時確認即完成（phase 停在 confirmed）。 */
    onConfirmed?: ProviderLoginConfirmedHandler;
};

/**
 * start 的回執：sessionId 同步可得（會話已經進入 loading）；settled 在開始請求結算後 resolve
 * （拿到二維碼或開始了瀏覽器登入、失敗或被取代），之後的進度只在快照裡。
 */
export type ProviderLoginStartTicket = {
    sessionId: number;
    settled: Promise<void>;
};

export interface ProviderLoginSession {
    getSnapshot(): ProviderLoginSessionSnapshot;
    subscribe(listener: () => void): () => void;
    /**
     * 停掉上一輪（keyed 取消它的會話），換新的會話 id 並開始。methodId 是 provider 宣告的登入方式；
     * 不傳由 provider 取預設值。
     */
    start(providerId: OnlineProviderId, methodId?: string): ProviderLoginStartTicket;
    /**
     * 停輪詢、清計時器、不再給還在計時的登入請求計時、keyed 取消當前會話（確認後的會話不取消）。
     * 不改階段；只在等的時候才成立的那一種情況（瀏覽器沒有開啟）隨之清掉。
     */
    stop(): void;
    /** 在瀏覽器裡確認的登入：再開啟一次登入的頁面。回 false 表示沒開啟（或者此刻不能開啟）。 */
    openLoginPage(): Promise<boolean>;
    /** 本輪時間線 + 自檢 + provider 診斷；從沒 start 過時為 null。自檢還在跑時先等它（有上限）。 */
    buildDiagnosticReport(): Promise<string | null>;
    /** stop 並放掉全部訂閱；之後的 start 不再生效。 */
    dispose(): void;
}

/** 預設日誌出口。 */
export const consoleProviderLoginLogger: LibraryAccountLogger = (level, event, detail) => {
    console[level](`[ProviderLogin] ${event}`, detail);
};

// 記住活躍會話歸誰：keyed 取消必須向開始會話的 provider 發，只存 key 就不知道該向誰取消。
type ActiveLoginSession = { providerId: OnlineProviderId; key: string };
type ScheduledTimer = { handle: LibraryTimerHandle };
/**
 * 一輪登入自己的進度（不進快照）：掃過沒有、輪詢了幾次、連續瞬時失敗幾次、還在不在等結果
 * （會話建好之後是 true，讀到確認、過期、出錯，或者被停下之後是 false：瀏覽器打不開只在這段時間裡算一種情況）。
 */
type RoundState = {
    sessionId: number;
    providerId: OnlineProviderId;
    methodId: string | undefined;
    inBrowser: boolean;
    scanned: boolean;
    polls: number;
    transientFailures: number;
    awaiting: boolean;
};

const INITIAL_SNAPSHOT: ProviderLoginSessionSnapshot = Object.freeze({
    sessionId: 0,
    providerId: null,
    methodId: null,
    phase: 'idle',
    inBrowser: false,
    codeImage: '',
    canReopenLoginPage: true,
    failureKind: null,
    failure: null,
    selfCheck: null,
});

const sameSnapshot = (a: ProviderLoginSessionSnapshot, b: ProviderLoginSessionSnapshot): boolean => (
    a.sessionId === b.sessionId
    && a.providerId === b.providerId
    && a.methodId === b.methodId
    && a.phase === b.phase
    && a.inBrowser === b.inBrowser
    && a.codeImage === b.codeImage
    && a.canReopenLoginPage === b.canReopenLoginPage
    && a.failureKind === b.failureKind
    && a.failure === b.failure
    && a.selfCheck === b.selfCheck
);

// 輪詢報 error 時進時間線的欄位：平臺的原話、是否瞬時、平臺說的碼與 HTTP 狀態和要求的等待。
const describeErrorState = (result: Extract<LoginState, { state: 'error' }>): Record<string, unknown> => ({
    message: result.message,
    transient: result.transient,
    httpStatus: result.failure?.httpStatus,
    retryAfterMs: result.failure?.retryAfterMs,
});

// provider 不在了（例如 mod 源剛被關掉）時問它的同步問題會拋錯：當它說「不」。
const askSafely = (ask: () => boolean): boolean => {
    try {
        return ask();
    } catch {
        return false;
    }
};

/** 建一個登入會話；同一時間只有一輪在跑，再次 start 會先停掉上一輪。 */
export const createProviderLoginSession = (deps: ProviderLoginSessionDeps): ProviderLoginSession => {
    const { auth, clock, diagnostics, onConfirmed } = deps;
    const log = deps.log ?? consoleProviderLoginLogger;
    const listeners = new Set<() => void>();
    let snapshot = INITIAL_SNAPSHOT;
    // 代次：start / stop / 到期都前進；每個 await 之後先驗代次。
    let generation = 0;
    // 最近一輪的時間線：失敗時連同自檢與 provider 的診斷一起生成報告。只保留一輪，重新開始即清空。
    let timeline: LoginTimelineEvent[] = [];
    let meta: { providerId: OnlineProviderId | null; methodId: string | null; startedAt: number } = {
        providerId: null,
        methodId: null,
        startedAt: 0,
    };
    let checkTimer: ScheduledTimer | null = null;
    let ttlTimer: ScheduledTimer | null = null;
    let scannedTimer: ScheduledTimer | null = null;
    let activeSession: ActiveLoginSession | null = null;
    let currentRound: RoundState | null = null;
    // 還在路上的開始請求（不論結果都會結算）。新一輪開始前先等它，同一時間只讓一個開始請求到後端。
    let pendingCreate: Promise<void> | null = null;
    // 這一輪還在跑的自檢：生成報告時先等它。
    let pendingSelfCheck: { sessionId: number; done: Promise<void> } | null = null;
    let lastLoggedPhase: ProviderLoginSessionPhase = 'idle';
    let disposed = false;

    const update = (patch: Partial<ProviderLoginSessionSnapshot>): void => {
        const next = { ...snapshot, ...patch };
        if (sameSnapshot(snapshot, next)) return;
        snapshot = next;
        for (const listener of [...listeners]) listener();
    };

    const schedule = (callback: () => void, ms: number): ScheduledTimer => ({ handle: clock.setTimeout(callback, ms) });

    const clearTimer = (timer: ScheduledTimer | null): null => {
        if (timer) clock.clearTimeout(timer.handle);
        return null;
    };

    const clearRoundTimers = (): void => {
        checkTimer = clearTimer(checkTimer);
        ttlTimer = clearTimer(ttlTimer);
        scannedTimer = clearTimer(scannedTimer);
    };

    const isCurrent = (round: RoundState): boolean => round.sessionId === generation;

    // 同一條記錄既進時間線，也經日誌埠打出（打包版可在開發者設定的日誌面板裡看到）。
    const note = (event: string, detail: Record<string, unknown> = {}, level: 'info' | 'warn' = 'info'): void => {
        const at = clock.now();
        const entry = { at, event, detail: { ...detail, elapsedMs: at - meta.startedAt } };
        timeline = [...timeline, entry].slice(-LOGIN_TIMELINE_LIMIT);
        log(level, event, { providerId: meta.providerId, ...entry.detail });
    };

    // 一次沒有成功的登入：事實、按事實分出的情況、發生的時刻。
    const failureAt = (
        round: RoundState,
        step: LoginStep,
        source?: Parameters<typeof loginFailureFacts>[1],
    ): LoginFailure => {
        const facts = loginFailureFacts({ step, inBrowser: round.inBrowser, scanned: round.scanned }, source);
        return { case: loginCaseOf(facts), facts, at: clock.now() };
    };

    // 取消是 keyed 的，只放掉自己這一把 key；全域性清空會在多客戶端場景下殺掉別人正在手機上確認的會話。
    // Fire-and-forget：關窗時不該等後端回話，取消失敗最多留下一個會自己過期的會話。
    const releaseSession = (session: ActiveLoginSession | null): void => {
        if (!session) return;
        const logCancelError = (error: unknown) => {
            log('warn', 'cancel:error', { providerId: session.providerId, ...describeLoginError(error) });
        };
        try {
            void Promise.resolve(auth.cancelLogin(session.providerId, session.key)).catch(logCancelError);
        } catch (error) {
            logCancelError(error);
        }
    };

    const stop = (): void => {
        generation += 1;
        clearRoundTimers();
        // 此刻還在計時的登入請求不再計時：沒有人等它們的結果了。
        auth.dropRequestLimits();
        releaseSession(activeSession);
        activeSession = null;
        if (currentRound) currentRound.awaiting = false;
        // 只在等的時候才成立的那一種情況（瀏覽器沒有開啟）隨停下清掉；結束了的登入的失敗留著。
        if (snapshot.failure?.facts.step === 'open') update({ failure: null });
    };

    // ─── 第 6 步：失敗後的主動自檢 ─────────────────────────────────────

    // 結果按會話 id 認領（而不是代次）：失敗後關窗、到期都會推進代次，但這一輪的結論仍屬於這一輪；
    // 只有新的 start 換了會話 id 才作廢。
    const runSelfCheck = (sessionId: number, providerId: OnlineProviderId): void => {
        if (!askSafely(() => auth.canRunLoginSelfCheck(providerId))) return;
        update({ selfCheck: { status: 'running' } });
        note('self-check:start');
        const done = (async () => {
            let selfCheck: LibraryLoginSelfCheck | null;
            try {
                const result = await auth.runLoginSelfCheck(providerId);
                if (snapshot.sessionId !== sessionId) return;
                if (!result) {
                    selfCheck = null;
                    note('self-check', { result: 'nothing to check' });
                } else {
                    const verdict = resolveLoginSelfCheckVerdict(result);
                    selfCheck = { status: 'done', result, verdict };
                    note('self-check', {
                        verdict: verdict.kind,
                        detail: verdict.detail ?? undefined,
                        proxy: verdict.proxy ?? undefined,
                        durationMs: result.durationMs,
                    }, verdict.kind === 'network-ok' ? 'info' : 'warn');
                }
            } catch (error) {
                if (snapshot.sessionId !== sessionId) return;
                const described = describeLoginError(error);
                selfCheck = { status: 'failed', message: String(described.message ?? described.name) };
                note('self-check:error', described, 'warn');
            }
            update({ selfCheck });
        })();
        pendingSelfCheck = { sessionId, done };
    };

    /** 進入失敗：停計時器，記下形態與情況；有失敗形態的（沒掃碼就過期不算），自動跑一次自檢。 */
    const fail = (
        round: RoundState,
        phase: 'error' | 'expired',
        failureKind: LoginFailureKind | null,
        failure: LoginFailure,
    ): void => {
        // 先把計時器收掉，再說是哪一種情況：不會留下一個到點把狀態改成過期的計時器。
        clearRoundTimers();
        round.awaiting = false;
        update({ phase, failureKind, failure });
        if (failureKind !== null) runSelfCheck(round.sessionId, round.providerId);
    };

    // 前端計時到點：有效期到了（'ttl'），或者停在已掃碼太久（'scanned'）。先停輪詢並取消會話，再報「已過期」。
    const expire = (round: RoundState, source: 'ttl' | 'scanned'): void => {
        note('state', { state: 'expired', source, scanned: round.scanned, polls: round.polls });
        stop();
        fail(round, 'expired', round.scanned ? 'expired-after-scan' : null, failureAt(round, 'wait'));
    };

    // ─── 第 5 步：確認 ─────────────────────────────────────────────────

    const confirm = async (round: RoundState): Promise<void> => {
        clearRoundTimers();
        round.awaiting = false;
        // 會話已經換成登入憑據，不該再取消：後端要讓在途的輪詢繼續讀到確認。
        activeSession = null;
        // 確認了：之前「瀏覽器沒有開啟」的那種情況不再成立。
        update({ phase: 'confirmed', failure: null, failureKind: null });
        let completed: boolean | void;
        try {
            completed = onConfirmed
                ? await onConfirmed({ sessionId: round.sessionId, providerId: round.providerId, methodId: round.methodId ?? null })
                : undefined;
        } catch (error) {
            if (!isCurrent(round)) return;
            // 讀賬號這一步拋了錯：報告裡照舊記為 check-error，視窗說的是沒讀到賬號（停在 account 這一步）。
            note('check:error', { polls: round.polls, scanned: round.scanned, ...describeLoginError(error) }, 'warn');
            fail(round, 'error', 'check-error', failureAt(round, 'account', { error }));
            return;
        }
        if (!isCurrent(round)) return;
        note('complete', { completed: completed !== false }, completed === false ? 'warn' : 'info');
        if (completed === false) fail(round, 'error', 'account-refresh-failed', failureAt(round, 'account'));
    };

    // ─── 第 4 步：輪詢 ─────────────────────────────────────────────────

    const scheduleNextPoll = (round: RoundState, key: string): void => {
        checkTimer = schedule(() => { void poll(round, key); }, PROVIDER_LOGIN_POLL_INTERVAL_MS);
    };

    const handlePollResult = async (round: RoundState, key: string, result: LoginState): Promise<void> => {
        if (result.state === 'error' && result.transient && round.transientFailures < PROVIDER_LOGIN_TRANSIENT_POLL_LIMIT) {
            // 沒拿到平臺的回答，碼在平臺那邊仍然有效：介面保持原樣，接著輪詢。
            round.transientFailures += 1;
            note('poll:retry', { polls: round.polls, attempt: round.transientFailures, ...describeErrorState(result) }, 'warn');
            scheduleNextPoll(round, key);
            return;
        }
        round.transientFailures = 0;
        if (result.state === 'scanned') round.scanned = true;
        if (lastLoggedPhase !== result.state) {
            lastLoggedPhase = result.state;
            note('state', {
                state: result.state,
                polls: round.polls,
                ...(result.state === 'error' ? describeErrorState(result) : {}),
            }, result.state === 'error' ? 'warn' : 'info');
        }

        switch (result.state) {
            case 'waiting':
            case 'scanned':
                update({ phase: result.state });
                // 停在已掃碼的計時從第一次讀到已掃碼算起；回到等待掃碼（可以再掃一次）就作廢，再掃碼時重新算。
                if (result.state === 'scanned' && scannedTimer === null) {
                    scannedTimer = schedule(() => {
                        scannedTimer = null;
                        if (isCurrent(round)) expire(round, 'scanned');
                    }, PROVIDER_LOGIN_SCANNED_LIMIT_MS);
                } else if (result.state === 'waiting') {
                    scannedTimer = clearTimer(scannedTimer);
                }
                scheduleNextPoll(round, key);
                return;
            case 'confirmed':
                await confirm(round);
                return;
            case 'expired':
                // 掃過碼之後才過期，多半是手機端的確認被拒了，要當失敗處理。
                fail(round, 'expired', round.scanned ? 'expired-after-scan' : null, failureAt(round, 'wait', { detail: result.failure }));
                return;
            case 'error':
                fail(round, 'error', 'check-error', failureAt(round, 'check', { detail: result.failure }));
                return;
        }
    };

    // 序列輪詢：上一個 check 結算之後才排下一次，不會重疊。
    const poll = async (round: RoundState, key: string): Promise<void> => {
        if (!isCurrent(round)) return;
        let result: LoginState;
        try {
            round.polls += 1;
            result = await auth.checkLogin(round.providerId, key);
        } catch (error) {
            if (!isCurrent(round)) return;
            note('check:error', { polls: round.polls, scanned: round.scanned, ...describeLoginError(error) }, 'warn');
            fail(round, 'error', 'check-error', failureAt(round, 'check', { error }));
            return;
        }
        if (!isCurrent(round)) return;
        await handlePollResult(round, key, result);
    };

    // ─── 第 3 步：就緒 ─────────────────────────────────────────────────

    // 只有聲明瞭這一次登入有效期的 provider 才由前端計時；其餘仍舊等平臺把過期報上來。
    const armTtl = (round: RoundState): void => {
        const ttlMs = auth.getLoginTtlMs(round.providerId);
        if (ttlMs === null) return;
        ttlTimer = schedule(() => {
            ttlTimer = null;
            if (isCurrent(round)) expire(round, 'ttl');
        }, ttlMs);
    };

    // 瀏覽器打不開：登入還在等，階段不變，只把「瀏覽器沒有開啟」交出去；已經有別的失敗時不蓋掉它。
    // 這一輪已經確認、結束或被停下了，這一種情況就不成立，什麼都不設。
    const noteOpenPageFailure = (round: RoundState, error: unknown): void => {
        if (!isCurrent(round)) {
            // 這時已經換了一次登入：這個錯不是現在這一次的，不進它的時間線，只留一行日誌。
            log('warn', 'open-page:error (an earlier sign-in)', { providerId: round.providerId, ...describeLoginError(error) });
            return;
        }
        note('open-page:error', describeLoginError(error), 'warn');
        if (round.awaiting && !snapshot.failure) update({ failure: failureAt(round, 'open', { error }) });
    };

    // ─── 第 2 步：開始 ─────────────────────────────────────────────────

    /** 發出開始請求並登記為在途；同步拋錯由呼叫方按 start-error 處理，此時沒有在途請求，不必登記。 */
    const requestStart = (round: RoundState): Promise<{ key: string; imageUrl: string }> => {
        const request = Promise.resolve(auth.startLogin(round.providerId, round.methodId));
        const settledRequest = request.then(() => undefined, () => undefined);
        pendingCreate = settledRequest;
        void settledRequest.then(() => {
            if (pendingCreate === settledRequest) pendingCreate = null;
        });
        return request;
    };

    // ─── 一輪登入 ─────────────────────────────────────────────────────

    const run = async (round: RoundState): Promise<void> => {
        note('start', { methodId: round.methodId });
        // 第 1 步：能力判定。
        if (!askSafely(() => Boolean(auth.getProviderCapabilities(round.providerId).auth))) {
            update({ phase: 'error', failure: failureAt(round, 'start') });
            return;
        }

        let started: { key: string; imageUrl: string };
        try {
            if (pendingCreate) {
                await pendingCreate;
                // 等的時候又被更新的 start（或 stop）取代：這一輪不再開始，交給更新的那一輪。
                if (!isCurrent(round)) return;
            }
            started = await requestStart(round);
        } catch (error) {
            if (!isCurrent(round)) return;
            note('start:error', describeLoginError(error), 'warn');
            fail(round, 'error', 'start-error', failureAt(round, 'start', { error }));
            return;
        }
        if (!isCurrent(round)) {
            // 這一輪已被更新的 start（或 stop）取代（例如連點重新整理）：把剛拿到的會話還回去，
            // 否則它會一直佔著後端直到過期。
            releaseSession({ providerId: round.providerId, key: started.key });
            return;
        }

        activeSession = { providerId: round.providerId, key: started.key };
        round.awaiting = true;
        const opensItself = askSafely(() => auth.opensLoginPageItself(round.providerId, started.key));
        update({ codeImage: started.imageUrl, phase: 'waiting', canReopenLoginPage: !opensItself });
        lastLoggedPhase = 'waiting';
        note('ready');
        // 沒有東西要先看：登入一開始就把瀏覽器開啟（provider 自己已經開啟的除外）。
        if (round.inBrowser && !opensItself) {
            void Promise.resolve()
                .then(() => auth.openLoginPage(round.providerId, started.key))
                .catch(error => noteOpenPageFailure(round, error));
        }
        armTtl(round);
        scheduleNextPoll(round, started.key);
    };

    const start = (providerId: OnlineProviderId, methodId?: string): ProviderLoginStartTicket => {
        if (disposed) return { sessionId: snapshot.sessionId, settled: Promise.resolve() };
        stop();
        const sessionId = generation;
        const inBrowser = askSafely(() => auth.confirmsLoginInBrowser(providerId));
        timeline = [];
        meta = { providerId, methodId: methodId ?? null, startedAt: clock.now() };
        lastLoggedPhase = 'loading';
        pendingSelfCheck = null;
        update({
            sessionId,
            providerId,
            methodId: methodId ?? null,
            phase: 'loading',
            inBrowser,
            codeImage: '',
            canReopenLoginPage: true,
            failureKind: null,
            failure: null,
            selfCheck: null,
        });
        const round: RoundState = {
            sessionId,
            providerId,
            methodId,
            inBrowser,
            scanned: false,
            polls: 0,
            transientFailures: 0,
            awaiting: false,
        };
        currentRound = round;
        return { sessionId, settled: run(round) };
    };

    // 在瀏覽器裡確認的登入：讓 provider 在系統瀏覽器裡把登入的頁面再開啟一次。
    const openLoginPage = async (): Promise<boolean> => {
        const session = activeSession;
        const round = currentRound;
        if (!session || !round || !round.inBrowser || !isCurrent(round)) return false;
        try {
            await auth.openLoginPage(session.providerId, session.key);
        } catch (error) {
            noteOpenPageFailure(round, error);
            return false;
        }
        // 這一次打開了：在「開啟」這一步記下的那一條不再成立（不管 provider 給它點了什麼名），別的失敗不動。
        if (isCurrent(round) && snapshot.failure?.facts.step === 'open') update({ failure: null });
        return true;
    };

    // 等還在跑的自檢（屬於當前會話的那個），最多等 SELF_CHECK_REPORT_WAIT_MS。
    const waitForSelfCheck = async (): Promise<void> => {
        const pending = pendingSelfCheck;
        if (!pending || pending.sessionId !== snapshot.sessionId) return;
        let timer: ScheduledTimer | null = null;
        await Promise.race([
            pending.done,
            new Promise<void>(resolve => { timer = schedule(resolve, SELF_CHECK_REPORT_WAIT_MS); }),
        ]);
        clearTimer(timer);
    };

    // 生成可以直接貼進 issue 的診斷報告：本輪時間線 + 視窗顯示的情況 + 自檢 + provider 自己的診斷。
    const buildDiagnosticReport = async (): Promise<string | null> => {
        const { providerId, methodId } = meta;
        if (providerId === null) return null;
        await waitForSelfCheck();
        return formatLoginDiagnosticReport({
            generatedAt: clock.now(),
            appVersion: diagnostics.appVersion,
            userAgent: diagnostics.userAgent,
            build: diagnostics.build ?? null,
            origin: diagnostics.origin ?? null,
            providerId,
            methodId,
            failure: snapshot.failureKind,
            loginFailure: snapshot.failure,
            timeline,
            selfCheck: snapshot.selfCheck,
            providerLines: await auth.getLoginDiagnostics(providerId),
        });
    };

    return {
        getSnapshot: () => snapshot,
        subscribe: listener => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        start,
        stop,
        openLoginPage,
        buildDiagnosticReport,
        dispose: () => {
            stop();
            disposed = true;
            listeners.clear();
        },
    };
};
