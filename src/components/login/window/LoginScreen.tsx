import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryLoginCompletion, LibraryLoginSessionSnapshot, LibraryProviderSetupSnapshot } from '../../../library/core/account/account.contract';
import { resolveLoginSessionReportRoute, translateLoginSelfCheck } from '../../../library/core/account/useLibraryAccount';
import { LOGIN_REPORT_ELSEWHERE_COPY, retryOpensAt } from '../../../library/core/account/accountRules';
import { providerDisplayName } from '../../../i18n/providerName';
import type { LoginFailure } from '../../../types/loginFailure';
import type { OnlineProviderId, ProviderAccountSummary } from '../../../types/onlineMusic';
import { useKitReducedMotion } from '../../modal/settings/kit/motion';
import { Unfold } from '../../modal/settings/kit/Reveal';
import { LoginDoneFlight, LoginDoneFlood, LoginDoneTile, loginDoneColours, useLoginDone } from '../done/LoginDone';
import { loginDonePlaying } from '../done/loginDoneFrame';
import { loginMethodIcon } from '../loginMethodIcons';
import type { LoginOrigin } from '../loginWindowStore';
import { rowStatus } from '../platformRows';
import { LOGIN_CASE_TEXTS } from './loginCaseTexts';
import LoginMessage, { LoginDetails, type MessageAction } from './LoginMessage';
import LoginTile from './LoginTile';
import { shortAccountId } from '../../../utils/accountIdDisplay';
import { accountView, failureNoteKey, failureQuote, loginScene, sceneHeadline, stepMarks, type RowLead } from './loginView';
import FormLogin from './FormLogin';
import LoginWindow from './LoginWindow';
import PlatformColumn from './PlatformColumn';
import SetupChecklist from './SetupChecklist';

// src/components/login/window/LoginScreen.tsx
// 登入視窗此刻畫什麼：從「選中了哪一行、登入走到哪一步、失敗是哪一種情況」定出那一塊畫、標題、
// 那一行話、平臺的原話和操作，交給各個部件去畫。它不發請求，也不拿狀態：狀態是賬戶 controller 的登入會話，
// 和處理一起由 LoginHost 給；哪一句、引誰的話這些規則在 loginView.ts。

export type LoginScreenProps = {
    isOpen: boolean;
    onClose: () => void;
    /** 排好順序的平臺。 */
    rows: ProviderAccountSummary[];
    /** 正在用的平臺：選中的不是它，賬號那一幅才有「切換至」。 */
    activeProviderId: OnlineProviderId | null;
    /** 選中的那一行，和它通向什麼。 */
    chosen: { providerId: OnlineProviderId; lead: RowLead } | null;
    /** 選中的這一行的登入（賬戶 controller 快照裡的登入會話）；不在登入、或者還沒開始時為 null。 */
    login: LibraryLoginSessionSnapshot | null;
    onChoose: (providerId: OnlineProviderId) => void;
    /** 「安裝音源模組」：跳到「設定 → 音源」的安裝那一組（Folium 2.0 方案 §5.1）。沒有就不畫（網頁版不能裝）。 */
    onInstallSourceMod?: () => void;
    /** 開始（瀏覽器登入的那一下），或者重來，保留選過的登入方式。 */
    onStart: () => void;
    /**
     * 表單式登入提交（走賬戶 controller 的完整鏈路：提交 → 讀賬號 → 報完成）；返回登入完成結局。`methodId`：提交的是
     * 這一種登入方式自帶的表單。
     */
    onSubmitForm: (providerId: OnlineProviderId, values: Record<string, string>, methodId?: string) => Promise<LibraryLoginCompletion>;
    /** 用這種登入方式開始（任何時候都可以換）。 */
    onSelectMethod: (methodId: string) => void;
    onReopenBrowser: () => void;
    /** 重啟登入要靠的本地服務，起來之後把登入重新開始。 */
    onRestartService: () => void;
    onSwitch: () => void;
    onSignOut: () => void;
    /** 賬號那一幅的「同步資料」：重新讀選中的這個平臺的賬號、歌單與紅心。 */
    onSync: () => void;
    /** 正在同步資料的平臺（同一時間一個）：是選中的這個就轉圈，是別的就只是不可按。 */
    syncingProviderId?: OnlineProviderId | null;
    /** 這一次登入的診斷報告（生成不了是空串）。 */
    buildReport: () => Promise<string>;
    /** 按下去開啟視窗的那個東西在哪：視窗從那一邊出來。 */
    origin?: LoginOrigin | null;
    /** 賬號讀到了，登入成功的動畫正在放。動效關著的時候它不會是 true。 */
    done?: boolean;
    /** 動畫說視窗該走了。 */
    onDoneLeave?: () => void;
    /** 動畫放完了。 */
    onDoneEnd?: () => void;
    /** 開著的配置清單（賬戶 controller 快照裡的那一份）；不是選中的這個平臺的不畫。 */
    setup?: LibraryProviderSetupSnapshot | null;
    /** 選中的這個平臺有配置清單：賬號那一幅多一個開啟它的按鈕。 */
    canOpenSetup?: boolean;
    onOpenSetup?: () => void;
    /** 做清單上的一個操作；回 true 是平臺做完了。 */
    onSetupAction?: (stepId: string, actionId: string, value?: string) => Promise<boolean>;
    /** 收起清單（登入之後的那一份：報這一次登入的完成）。 */
    onFinishSetup?: () => void;
};

const nothing = () => { };
const nothingDone = async () => false;

/** 到了 `at` 這個時刻沒有（毫秒時間戳）；沒到就在那一刻再畫一次。 */
const useReached = (at: number): boolean => {
    const [tick, setTick] = useState(0);
    const reached = Date.now() >= at;
    useEffect(() => {
        if (reached) return undefined;
        // 計時器早到了一點也不要緊：tick 變了，再等剩下的那一點。
        const timer = window.setTimeout(() => setTick(count => count + 1), at - Date.now());
        return () => window.clearTimeout(timer);
    }, [at, reached, tick]);
    return reached;
};

export const LoginScreen: React.FC<LoginScreenProps> = ({
    isOpen, onClose, rows, activeProviderId, chosen, login, onChoose, onInstallSourceMod, onStart, onSubmitForm, onSelectMethod, onReopenBrowser, onRestartService, onSwitch, onSignOut,
    onSync, syncingProviderId = null, buildReport, origin, done = false, onDoneLeave = nothing, onDoneEnd = nothing,
    setup = null, canOpenSetup = false, onOpenSetup = nothing, onSetupAction = nothingDone, onFinishSetup = nothing,
}) => {
    const { t } = useTranslation();
    const still = useKitReducedMotion();
    const providerId = chosen?.providerId ?? null;
    const summary = rows.find(row => row.providerId === providerId) ?? null;
    const label = summary ? providerDisplayName(t, summary, providerId ?? '') : providerId ?? '';
    const inBrowser = login?.inBrowser ?? false;
    const service = login?.localService ?? null;
    const failure: LoginFailure | null = providerId ? login?.failure ?? null : null;
    const shownSetup = setup && setup.providerId === providerId ? setup : null;
    const scene = loginScene({ lead: chosen?.lead ?? null, phase: login?.phase ?? null, inBrowser, failed: Boolean(failure), providerId, setup: shownSetup !== null });
    const selectedMethod = login?.methods.find(method => method.id === login.selectedMethodId);
    // 選中的登入方式自己的說明（瀏覽器登入的幾種方式靠它說清楚差在哪）。
    const methodNote = selectedMethod?.noteKey;
    // 選中的那一種方式自帶的表單（只在表單那一幅用；平臺自己的表單由 FormLogin 去問）。
    const methodForm = login?.phase === 'form' ? selectedMethod?.form : undefined;
    const texts = login?.texts ?? null;
    const retry = onStart;
    const retryLabel = t(inBrowser ? 'home.loginBrowserRetry' : 'home.retryQr');
    const switchAction: MessageAction[] = providerId && providerId !== activeProviderId
        ? [{ label: t('home.switchToProvider', { provider: label }), primary: true, onClick: onSwitch }]
        : [];

    let headline: string;
    let note: string | undefined;
    let quote: { who: string; text: string; code?: string } | undefined;
    let actions: MessageAction[] = [];
    let details: React.ReactNode;
    let checklist: React.ReactNode;
    let waitFor: LoginFailure | null = null;
    if (scene === 'setup' && shownSetup) {
        const { view, busy, origin: from } = shownSetup;
        headline = t(view.titleKey, view.params);
        note = view.noteKey ? t(view.noteKey, view.params) : undefined;
        // 登入之後的那一份：做完是「完成」，沒做完也能先走（「稍後再說」）；從賬號那一幅開啟的是「返回」。
        const finishLabel = view.complete ? 'login.setupDone' : from === 'sign-in' ? 'login.setupLater' : 'login.setupBack';
        actions = [{ label: t(finishLabel), primary: view.complete, busy: busy && from === 'sign-in' && view.complete, disabled: busy, onClick: onFinishSetup }];
        checklist = <SetupChecklist view={view} busy={busy} onAction={onSetupAction} />;
    } else if (scene === 'failed' && failure && providerId) {
        const noteKey = failureNoteKey(failure, texts?.caseNotes);
        headline = t(LOGIN_CASE_TEXTS[failure.case.id].title, { provider: label });
        note = noteKey ? t(noteKey) : undefined;
        const said = failureQuote(failure, service?.error ?? null);
        if (said) quote = { who: label, ...said };
        if (failure.case.action === 'reopen-browser') {
            actions = [{ label: t('home.loginBrowserOpen'), primary: true, onClick: onReopenBrowser }];
        } else if (failure.case.action === 'restart-service' && service?.available) {
            actions = [{
                label: t(service.restarting ? 'home.restartingBackend' : 'home.restartBackend'),
                primary: true,
                busy: service.restarting,
                onClick: onRestartService,
            }];
        } else {
            actions = [{ label: retryLabel, primary: true, onClick: retry }];
            if (failure.case.action === 'wait-then-retry') waitFor = failure;
        }
        if (failure.case.details && login) {
            const route = resolveLoginSessionReportRoute(login);
            details = (
                <LoginDetails
                    providerId={providerId}
                    providerLabel={label}
                    failure={failure}
                    selfCheck={translateLoginSelfCheck(t, login.selfCheck, label)}
                    reportElsewhere={route === 'github' ? null : t(LOGIN_REPORT_ELSEWHERE_COPY[route].key)}
                    buildReport={buildReport}
                />
            );
        }
    } else if (scene === 'account' && providerId) {
        const view = accountView(summary ? rowStatus(summary) : null, Boolean(summary?.user));
        headline = summary?.user?.nickname ?? label;
        if (view === 'gone') {
            // 這一幅開著的時候登入沒有了：說一句，留一個重新登入（再選一次這一行）。
            if (summary && rowStatus(summary) === 'ran-out') note = t('status.loginExpired');
            if (summary) actions = [{ label: t('home.loginBrowserRetry'), primary: true, onClick: () => onChoose(providerId) }];
        } else {
            if (summary?.user) note = `${label} · ID: ${shortAccountId(String(summary.user.id))}`;
            const syncing = syncingProviderId === providerId;
            const syncAction: MessageAction = {
                label: t(syncing ? 'account.syncing' : 'account.syncData'),
                onClick: onSync,
                busy: syncing,
                disabled: syncingProviderId !== null,
            };
            const setupAction: MessageAction[] = canOpenSetup ? [{ label: t('login.setupOpen'), onClick: onOpenSetup }] : [];
            actions = [...switchAction, syncAction, ...setupAction, { label: t('account.logout'), onClick: onSignOut }];
        }
    } else if (scene === 'accountless') {
        headline = label;
        note = t('home.providerNoAccount');
        actions = switchAction;
    } else {
        const key = sceneHeadline(scene, inBrowser);
        // 'title'：平臺自己的登入標題；沒有宣告的平臺是「登入到 平臺名」。
        headline = key.includes('.') ? t(key) : texts ? t(texts.title) : t('home.loginToProvider', { provider: label });
        if (texts && scene !== 'none' && scene !== 'scanned' && scene !== 'reading' && scene !== 'checking') note = t(texts.note);
        if (methodNote && (scene === 'browser-ready' || scene === 'preparing' || scene === 'browser')) note = t(methodNote);
        if (scene === 'form' && methodForm && selectedMethod) {
            // 某一種方式自帶的表單：平臺的登入標題說的是別的方式（掃碼），用這種方式的名字和說明。
            headline = t(selectedMethod.labelKey);
            note = methodNote ? t(methodNote) : undefined;
        } else if (scene === 'form' && texts) {
            // 表單式登入：視窗標題條已經說了「登入到 平臺名」，這裡用平臺的說明當標題，不再重複「登入…」。
            headline = t(texts.note);
            note = undefined;
        }
        if (scene === 'browser-ready') actions = [{ label: t('login.openBrowser'), primary: true, onClick: onStart }];
        if (scene === 'browser' && login?.canReopenLoginPage) actions = [{ label: t('home.loginBrowserOpen'), onClick: onReopenBrowser }];
    }

    // 表單那一幅：平臺自己的表單佔滿右邊；某一種方式自帶的表單放進 LoginMessage，留著方式的選擇器。
    const methodId = methodForm ? selectedMethod?.id : undefined;
    const formLogin = scene === 'form' && providerId
        ? (
            <FormLogin
                // 換一種方式就換一張表：上一張填了一半的值不帶過去。
                key={methodId ?? ''}
                providerId={providerId}
                form={methodForm}
                onSubmitForm={values => onSubmitForm(providerId, values, methodId)}
            />
        )
        : null;

    // 登入成功的動畫：掃碼之後那一塊畫由它畫，讀到賬號之後它鋪滿視窗，再讓視窗走（done/）。動效關著就沒有；
    // 視窗關了、或者被跳過了，它當場停（規則在 loginDonePlaying）。
    const playing = providerId !== null && loginDonePlaying({ open: isOpen, still, scene, done });
    const doneParts = useLoginDone({
        playing,
        providerId,
        scanned: login?.phase === 'scanned',
        confirmed: login?.phase === 'confirmed' || login?.phase === 'checking',
        read: done,
        onLeave: onDoneLeave,
        onEnd: onDoneEnd,
    });
    const colours = useMemo(() => (providerId ? loginDoneColours(providerId, label) : null), [providerId, label]);
    const shownDone = done && !still && providerId !== null;

    const expiredCode = failure && (failure.case.id === 'code-expired' || failure.case.id === 'expired-after-scan');
    // 二維碼那一塊上的重新整理，和訊息裡的按鈕一樣等到可以重來的時刻才給。
    const retryOpen = useReached(failure ? retryOpensAt(failure) : 0);
    // 換了樣子，詳情就合上。
    const sceneKey = `${providerId}:${scene}:${failure?.case.id ?? ''}:${failure?.at ?? ''}`;
    const [detailsOpen, setDetailsOpen] = useState(false);
    useEffect(() => setDetailsOpen(false), [sceneKey]);

    return (
        <>
        <LoginWindow
            isOpen={isOpen}
            onClose={onClose}
            title={providerId ? t('home.loginToProvider', { provider: label }) : t('login.title')}
            closeTip={t('home.closeLogin')}
            providerId={providerId}
            providerLabel={label}
            rings={scene === 'code' || scene === 'browser'}
            origin={origin}
            quiet={shownDone}
            leavesThrough={shownDone}
            // 那一面顏色的框一直在（動畫要量視窗有多大），讀到賬號才有內容。
            overlay={still || !providerId || !colours ? undefined : narrow => (
                <LoginDoneFlood
                    parts={doneParts}
                    providerId={providerId}
                    label={label}
                    user={summary?.user ?? null}
                    surface={colours.surface}
                    tickColour={colours.tick}
                    shown={shownDone}
                    title={t('home.loginSuccess')}
                    left={narrow ? 24 : 292}
                />
            )}
            column={lie => <PlatformColumn rows={rows} chosenId={providerId} onChoose={row => onChoose(row.providerId)} onInstallSourceMod={onInstallSourceMod} lie={lie} />}
            tile={(
                <LoginTile
                    tileRef={element => { doneParts.current.tile = element; }}
                    doneLayer={playing && colours ? (source, onPaper) => (
                        <LoginDoneTile parts={doneParts} surface={colours.surface} source={source} onPaper={onPaper} />
                    ) : undefined}
                    scene={scene}
                    providerId={providerId}
                    label={label}
                    inBrowser={inBrowser}
                    codeImage={login?.codeImage ?? ''}
                    user={summary?.user ?? null}
                    failedKind={failure?.case.kind ?? null}
                    onRefreshCode={expiredCode && retryOpen ? retry : undefined}
                    refreshLabel={retryLabel}
                    pendingText={t('home.loginMethodPending')}
                />
            )}
            message={formLogin && !methodForm
                ? formLogin
                : (
                    <LoginMessage
                        sceneKey={sceneKey}
                        headline={headline}
                        note={note}
                        quote={quote}
                        methods={login && login.methods.length > 0 && chosen?.lead === 'sign-in' && scene !== 'reading' && scene !== 'checking' && scene !== 'setup' ? {
                            options: login.methods.map(method => ({ value: method.id, label: t(method.labelKey), icon: loginMethodIcon(method.iconKey) })),
                            value: login.selectedMethodId,
                            onChange: onSelectMethod,
                        } : undefined}
                        actions={actions}
                        waitFor={waitFor}
                        details={details ? { open: detailsOpen, onToggle: () => setDetailsOpen(open => !open) } : undefined}
                        steps={stepMarks(scene, inBrowser, login?.checksAfterLogin ?? false)}
                        form={methodForm ? formLogin : undefined}
                    />
                )}
            below={details ? <Unfold open={detailsOpen}>{details}</Unfold> : checklist}
        />
        {shownDone && providerId && <LoginDoneFlight parts={doneParts} providerId={providerId} label={label} user={summary?.user ?? null} />}
        </>
    );
};

export default LoginScreen;
