import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryAccountController, LibraryAccountSnapshot, LibraryLoginSessionSnapshot } from '../../library/core/account/account.contract';
import {
    selectAccountSyncProviderId,
    useLibraryAccountLogin,
    useLibraryAccountProviders,
    useLibraryAccountSelector,
} from '../../library/core/account/useLibraryAccount';
import { omni } from '../../services/onlineMusic/omni';
import { openModsWindowOn, SOURCE_MODS_QUERY } from '../external-sources/externalSourceInstall';
import { useKitReducedMotion } from '../modal/settings/kit/motion';
import { loginDoneLanding, loginDonePlays } from './done/loginDoneFrame';
import { createLoginHostState } from './loginHostState';
import { closeLoginWindow, loginHostMounted, setLoginLanding, useLoginWindowStore } from './loginWindowStore';
import { orderRows } from './platformRows';
import { syncAccountData } from './syncAccountData';
import LoginScreen from './window/LoginScreen';

// src/components/login/LoginHost.tsx
// 登入視窗：App 最外層掛一個（換 suite、離開首頁都不解除安裝），由 loginWindowStore 的 openLoginWindow 開啟。它把三樣東西接在一起：
// 賬戶 controller（平臺那一列、登入會話、切換、退出、本地服務重啟都經它），視窗背後的決定（loginHostState.ts：
// 選中哪一行、它通向什麼、晚到的回答作不作數），和視窗的開關。畫什麼由 window/LoginScreen 決定。
// 這裡不讀賬戶 store：資料和動作都來自 controller。只向 omni 問兩件選中一行時就要知道、controller 不管的事：
// 這個平臺是不是表單登入（getLoginForm），有沒有配置清單（hasSetup）。

type LoginHostProps = {
    account: LibraryAccountController;
};

const selectCompletion = (snapshot: LibraryAccountSnapshot) => snapshot.lastLoginCompletion;
const selectSetup = (snapshot: LibraryAccountSnapshot) => snapshot.setup;

const LoginHost: React.FC<LoginHostProps> = ({ account }) => {
    const { t } = useTranslation();
    const requestId = useLoginWindowStore(state => state.requestId);
    const isOpen = useLoginWindowStore(state => state.isOpen);
    const origin = useLoginWindowStore(state => state.origin);
    const { providers, activeProviderId } = useLibraryAccountProviders(account);
    const rows = useMemo(() => orderRows(providers, activeProviderId), [providers, activeProviderId]);
    const login = useLibraryAccountLogin(account);
    const completion = useLibraryAccountSelector(account, selectCompletion);
    const syncingProviderId = useLibraryAccountSelector(account, selectAccountSyncProviderId);
    const setup = useLibraryAccountSelector(account, selectSetup);
    const reducedMotion = useKitReducedMotion();

    // host 每次去問都拿到這一次渲染的東西。
    const live = useRef({ account, providers, reducedMotion });
    live.current = { account, providers, reducedMotion };
    const host = useMemo(() => createLoginHostState({
        rows: () => live.current.providers,
        login: () => live.current.account.getSnapshot().login,
        startLogin: providerId => { void live.current.account.startLogin(providerId); },
        closeLogin: () => { live.current.account.closeLogin(); },
        hasLoginForm: providerId => omni.getLoginForm(providerId) !== null,
        submitForm: (providerId, values, methodId) => live.current.account.submitFormLogin(providerId, values, methodId),
        closeWindow: closeLoginWindow,
        playsDone: () => loginDonePlays(live.current.reducedMotion),
        switchTo: providerId => live.current.account.requestSwitch(providerId).then(result => result.status === 'switched'),
        // 在確認框裡點了取消、或者沒退成，視窗留著。
        signOut: providerId => live.current.account.logout(providerId).then(result => result.status === 'logged-out'),
        openSetup: providerId => { void live.current.account.openSetup(providerId); },
    }), []);
    const { chosen, done } = useSyncExternalStore(host.subscribe, host.getState);
    const providerId = chosen?.providerId ?? null;

    // 跟著視窗的開關走：每開啟一次從頭來；關了（不管是誰關的）就停下正在進行的登入。
    useEffect(() => {
        if (isOpen) {
            const opening = useLoginWindowStore.getState();
            host.opened(opening.providerId, opening.intent);
        }
        else host.closed();
    }, [requestId, isOpen, host]);

    // host 卸下時這一輪結束，視窗的開關也關（什麼時候算真的卸下見 loginHostMounted）。
    useEffect(() => {
        const unmounted = loginHostMounted();
        return () => {
            host.closed();
            unmounted();
        };
    }, [host]);

    useEffect(() => host.loginChanged(), [login, host]);
    useEffect(() => host.rowsChanged(), [providers, host]);
    // 只認掛上之後才報的結局：掛上之前的那一聲是別的視窗的。
    const seenCompletion = useRef(completion);
    useEffect(() => {
        if (completion === seenCompletion.current) return;
        seenCompletion.current = completion;
        if (completion) host.completed(completion);
    }, [completion, host]);

    // 動畫放著的時候動效被關掉：由 host 結束它（live 裡已經是這一次渲染的開關）。
    useEffect(() => host.motionChanged(), [reducedMotion, host]);

    // 畫的是選中的這一行的登入。登入確認、賬號讀到之後 controller 收起了登入，視窗淡出和放動畫的時候還畫最後那一幅；
    // 換了一行就不再畫它。
    const held = useRef<LibraryLoginSessionSnapshot | null>(null);
    if (login && login.providerId === providerId) held.current = login;
    else if (held.current && held.current.providerId !== providerId) held.current = null;
    const shownLogin = chosen?.lead === 'sign-in' ? held.current : null;

    // 頭像要從視窗飛向切換器：告訴切換器是哪個平臺的（規則在 loginDoneLanding）。切換器畫的是這個平臺時
    // 先不畫自己的那一個，名字也等頭像落下再展開；畫的是別的平臺就什麼都不變。
    // 停在配置清單上時還不算登入完成：切換器照常畫它自己的頭像，清單做完放動畫時才交給飛過去的那一個。
    const onSetup = setup !== null && setup.providerId === providerId;
    const confirmed = (shownLogin?.phase === 'confirmed' || shownLogin?.phase === 'checking') && !onSetup;
    const landing = loginDoneLanding({ open: isOpen, still: reducedMotion, confirmed, done, providerId });
    useEffect(() => {
        setLoginLanding(landing);
        return () => setLoginLanding(null);
    }, [landing]);

    return (
        <LoginScreen
            isOpen={isOpen}
            // 讀到賬號之後關窗是跳過動畫：直接到結束，已經登入了。
            onClose={() => {
                host.doneEnded();
                closeLoginWindow();
            }}
            origin={origin}
            done={done}
            onDoneLeave={closeLoginWindow}
            onDoneEnd={host.doneEnded}
            rows={rows}
            activeProviderId={activeProviderId}
            chosen={chosen}
            login={shownLogin}
            onChoose={host.choose}
            onStart={() => void account.retryLogin()}
            // 表單式登入提交：經 host 走賬戶 controller 的完整鏈路（provider 提交 → 讀賬號 → activate-after-login → 報完成），
            // 完成的一聲由 host.completed 接到，和掃碼確認一樣放動畫/關窗；讀賬號失敗（refresh-failed）由
            // FormLogin 顯示提示（token 已存，不靜默關窗）。
            onSubmitForm={host.submitForm}
            onSelectMethod={methodId => void account.selectLoginMethod(methodId)}
            onReopenBrowser={() => void account.openLoginPage()}
            onRestartService={() => void account.restartLocalService()}
            // Only desktop can browse the market here. Filter to source mods without installing anything.
            onInstallSourceMod={window.electron?.mods ? () => {
                host.doneEnded();
                closeLoginWindow();
                openModsWindowOn(SOURCE_MODS_QUERY);
            } : undefined}
            onSwitch={host.switchToChosen}
            onSignOut={host.signOutChosen}
            // 同步選中的這個平臺（不一定是正在用的那個），結果用一句提示說。
            onSync={() => { if (providerId) void syncAccountData(account, providerId, t); }}
            syncingProviderId={syncingProviderId}
            setup={setup}
            // 有配置清單的平臺（omni.hasSetup）：賬號那一幅多一個開啟它的按鈕。
            canOpenSetup={providerId !== null && omni.hasSetup(providerId)}
            onOpenSetup={host.openSetupChosen}
            onSetupAction={(stepId, actionId, value) => account.runSetupAction(stepId, actionId, value).then(result => result.status === 'done')}
            onFinishSetup={() => void account.finishSetup()}
            buildReport={async () => {
                const result = await account.buildLoginDiagnosticReport();
                return result.status === 'ok' ? result.report : '';
            }}
        />
    );
};

export default LoginHost;
