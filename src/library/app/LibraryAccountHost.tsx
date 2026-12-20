import React, { useEffect } from 'react';
import type { Theme } from '../../types';
import type { LibraryAccountController } from '../core/account/account.contract';
import { useLibrarySuiteStore } from '../core/suite/useLibrarySuiteStore';
import { resolveLibrarySurface } from '../registry';
import { useThemeSettingsStore } from '../../stores/useThemeSettingsStore';

// src/library/app/LibraryAccountHost.tsx
// 線上賬戶的介面宿主（Library v2 · A4，A5 起按 suite 解析）：掛在首頁外殼裡（壽命與首頁相同，換 suite 不解除安裝），
// 經 registry 按當前選中的 suite 解析 account surface 並渲染——選中的 suite 沒有它就整體回退網格的
// GridAccountSurface（切換確認框）。宿主只交出 controller、主題、可互動標記與宣告的動作，
// portal 位置由 suite 決定；宿主不 import 任何 suite 的元件，也不 import 元件：
// 登入視窗（src/components/login 的 LoginHost）掛在 App 最外層，換 suite、離開首頁都不解除安裝。
// 宿主解除安裝（首頁整個藏起）時關閉登入、取消待確認切換。換 suite 只換 surface 元件，controller 裡的登入會話與
// 待確認切換不受影響，新 suite 接著顯示。

type LibraryAccountHostProps = {
    account: LibraryAccountController;
    theme: Theme;
    /** 首頁外殼的可互動標記（account surface 的鍵盤只在它為真時生效）。 */
    isInteractive: boolean;
};

const LibraryAccountHost: React.FC<LibraryAccountHostProps> = ({ account, theme, isInteractive }) => {
    // 只在切換 suite 時變；同一個回退結果是同一個元件，在兩個都回退到網格的 suite 之間切換不會讓彈窗重新掛載。
    const suiteId = useLibrarySuiteStore(state => state.suite);
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);

    // 宿主解除安裝：停掉登入會話（keyed 取消）、待確認切換按取消結算。controller 本身屬於 App，不在這裡 dispose。
    useEffect(() => () => {
        account.closeLogin();
        const pending = account.getSnapshot().pendingSwitch;
        if (pending) account.cancelSwitch(pending.id);
    }, [account]);

    const accountSurface = resolveLibrarySurface('account', suiteId);
    const AccountSurface = accountSurface.component;

    return (
        <React.Suspense fallback={null}>
            <AccountSurface
                account={account}
                theme={theme}
                isDaylight={isDaylight}
                isInteractive={isInteractive}
                declaredActions={accountSurface.declaredActions}
            />
        </React.Suspense>
    );
};

export default LibraryAccountHost;
