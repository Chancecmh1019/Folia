import React from 'react';
import { Plug } from 'lucide-react';
import type { BravaisHomeAccount } from './bravaisHomeModels';
import BravaisProviderAvatar from './BravaisProviderAvatar';
import './bravaisAccount.css';

// src/library/suites/bravais/BravaisSeamAccountSwitcher.tsx
// 首頁線上頁籤窄縫裡的賬戶入口，和 grid 主頁右下角的切換器（SwitcherPill）一樣：一個按鈕，點了開啟共用的登入視窗。
// 已登入時按鈕是頭像 + 暱稱，視窗開在正在用的平臺上；無需登入的平臺是記號 + 平臺名；沒有人登入時是連線圖示 +
// 「連線線上平臺」，視窗不替用的人選平臺。換平臺、登入、退出登入都在那個窗口裡（平臺再多也只是視窗左邊那一列長一些）。
// 平臺名與賬戶狀態進 aria-label / title。書脊上只留一個圖示按鈕，點它也直接開啟視窗。
// data-bravais-account：已登入 signed-in，未登入 guest，正在確認 checking。

const BravaisSeamAccountSwitcher: React.FC<{
    account: BravaisHomeAccount;
    compact: boolean;
    /** 橫的首頁窄縫的測量副本：同樣的尺寸，不帶按鈕、data 屬性與可訪問名（BravaisSeamHomeRow 量寬度用）。 */
    measure?: boolean;
}> = ({ account, compact, measure = false }) => {
    const status = [account.providerLabel, account.detail].filter(Boolean).join(' · ');
    const label = `${account.guest ? account.connectLabel : account.toggleLabel} · ${status}`;
    const picture = account.guest
        ? <span className="bravais-account-avatar is-connect" aria-hidden data-bravais-account-avatar="connect"><Plug /></span>
        : <BravaisProviderAvatar providerId={account.providerId} name={account.providerLabel} avatarUrl={account.avatarUrl} />;
    const open = (event: React.MouseEvent<HTMLButtonElement>) => account.onOpen(event.currentTarget);

    if (measure) {
        // 頭像 / 徽章 / 連線圖示都是同一個尺寸的圓，佔位 span 就夠量寬度。
        return compact ? (
            <span className="bravais-account-switcher is-compact">
                <span className="bravais-seam-icon bravais-account-spine"><span className="bravais-account-avatar" /></span>
            </span>
        ) : (
            <span className="bravais-account-switcher">
                <span className={`bravais-account-entry ${account.guest ? 'bravais-account-connect' : 'bravais-account-toggle'}`}>
                    <span className="bravais-account-avatar" />
                    <span className="is-name">{account.checking ? account.detail : account.guest ? account.connectLabel : account.nickname ?? account.providerLabel}</span>
                </span>
            </span>
        );
    }

    if (compact) {
        return (
            <div className="bravais-account-switcher is-compact">
                <button type="button" className="bravais-seam-icon bravais-account-spine" data-bravais-account-toggle="compact"
                    aria-haspopup="dialog" aria-label={label} title={label} onClick={open}>
                    {picture}
                </button>
            </div>
        );
    }

    return (
        <div className={`bravais-account-switcher${account.guest ? ' is-guest' : ''}`} data-bravais-account={account.checking ? 'checking' : account.guest ? 'guest' : 'signed-in'}>
            <button type="button" className={`bravais-account-entry ${account.guest ? 'bravais-account-connect' : 'bravais-account-toggle'}`}
                data-bravais-account-toggle={account.guest ? 'connect' : 'strip'} aria-haspopup="dialog" aria-label={label} title={label} onClick={open}>
                {picture}
                <span className="is-name">{account.checking ? account.detail : account.guest ? account.connectLabel : account.nickname ?? account.providerLabel}</span>
            </button>
        </div>
    );
};

export default BravaisSeamAccountSwitcher;
