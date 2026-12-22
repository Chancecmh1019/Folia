import React from 'react';
import '../../src/i18n/config';
import Home from '../../src/components/app/Home';
import AccountTab from '../../src/components/panelTab/AccountTab';
import LoginHost from '../../src/components/login/LoginHost';
import { useOnlineProviderAccountStore } from '../../src/stores/useOnlineProviderAccountStore';
import type { ProbeDefinition } from './definition';
import type { LibraryAccountController } from '../../src/library/core/account/account.contract';
import { useAccountProbeEnvironment, useAccountProbeModel } from './accountBehavior/useAccountProbeHarness';
import { ACCOUNT_NETEASE } from './accountBehavior/accountFixtureRules';
// dev/probes/accountBehavior.probe.tsx

/**
 * 線上賬戶（掃碼登入、選平臺、切換、登出）的行為迴歸探針：掛真實的 `Home`（registry 解析出的首頁 surface，
 * 網格 suite 下就是 Grid3D，右下角的切換器與未登入時的「登入」按鈕都在裡面），和 App 一樣在旁邊掛一個共用的
 * 登入視窗（LoginHost：選平臺、登入、切換、退出登入都在那個窗口裡）。賬戶狀態來自真實的賬戶 controller
 * （useLibraryAccountController），登出表與 App 同形，讀賬號走預設裝配（omni.readAccount → 假 provider），
 * 切換清理是應用的埠外包一層記賬（accountBehavior/probeSwitchCleanup.ts）。賬戶面板（AccountTab）按
 * UnifiedPanel 的方式可選掛上。
 *
 * 選中 TUI 時首頁是 TUI 首頁（線上頁籤的平臺列表）：選已登入的平臺直接切，選未登入的平臺開啟同一個登入視窗。
 *
 * 它是 Library v2 賬戶重構（A0 起）的迴歸閘門：test/component/accountBehavior.spec.ts 通過 window.__accountProbe
 * 編排假 auth provider、網易本地後端與賬戶種子，讀呼叫賬（要碼 / 輪詢 / 取消 / 讀賬號 / 登出 / 切換清理）。
 * 讀到的賬號會照應用的做法存一份快照（IndexedDB），每條用例是新的瀏覽器上下文，互不影響。
 *
 * 宿主區域套了一層 transform：首頁裡的 fixed 層（確認框、彈窗）以這塊區域為包含塊。
 */
const AccountTabPanel: React.FC<{ account: LibraryAccountController }> = ({ account }) => {
    return (
        <div data-probe-account-tab className="absolute left-4 top-4 z-[150] w-80 rounded-2xl bg-zinc-900/95 p-4 text-white shadow-2xl">
            <AccountTab
                accountController={account}
                audioQuality="high"
                onAudioQualityChange={() => {}}
                onSyncData={() => {}}
                isSyncing={false}
                onNavigateHome={() => {}}
            />
        </div>
    );
};

const AccountProbeStage: React.FC = () => {
    const { model, account, accountTabVisible } = useAccountProbeModel();
    return (
        <>
            <Home model={model} />
            {/* 和 App.tsx 一樣：登入視窗掛一個，接同一個賬戶 controller。 */}
            <LoginHost account={account} />
            {accountTabVisible && <AccountTabPanel account={account} />}
        </>
    );
};

const AccountBehaviorProbe: React.FC = () => {
    const ready = useAccountProbeEnvironment();
    return (
        <div
            data-probe-host
            className="fixed inset-0 overflow-hidden"
            style={{ transform: 'translateZ(0)', backgroundColor: 'var(--bg-color)', color: 'var(--text-primary)' }}
        >
            {ready && <AccountProbeStage />}
        </div>
    );
};

export default {
    id: 'accountBehavior',
    title: '線上賬戶行為迴歸（真實 Home / 共用登入視窗 / 切換器）',
    description: '假掃碼 provider（可編排狀態、TTL、多登入方式、重新整理失敗）+ 網易後端故障 + 真實的賬戶 controller 與宿主；Library v2 賬戶重構的迴歸閘門。',
    Component: AccountBehaviorProbe,
} satisfies ProbeDefinition;
