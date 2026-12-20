import { useCallback, useMemo } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { ProviderAccountSummary } from '../../../types/onlineMusic';
import type { LibraryAccountController } from '../../core/account/account.contract';
import type { LibraryHomeOnlineSource } from '../../core/home/homeModel.contract';
import { useLibraryAccountProviders } from '../../core/account/useLibraryAccount';
import { openLoginWindow } from '../../../components/login/loginWindowStore';
import type { BravaisHomeAccount } from './bravaisHomeModels';

// src/library/suites/bravais/useBravaisHomeAccount.ts
// 首頁線上頁籤窄縫裡賬戶入口的投影：訂閱賬戶 controller 的 provider 列表與當前平臺，投影成 BravaisHomeAccount 交給首頁層的縫。
// 入口開啟共用的登入視窗（和 grid 的切換器一樣）：已登入時開在正在用的平臺上，沒有人登入時不替用的人選平臺。
// 換平臺、登入、退出都在窗口裡，規則在賬戶 controller。層描述只在顯示的東西變了時換身份。

/** 入口的讀屏名與 title 裡的賬戶狀態：未配置、無需登入、暱稱或未登入。 */
const describeProviderStatus = (provider: ProviderAccountSummary, t: TFunction): string => {
    if (!provider.availability.configured) return t('libraryBravaisAccount.notConfigured');
    if (provider.requiresAccount === false) return t('home.providerNoAccount');
    if (provider.status === 'unknown' || provider.hydration === 'loading') return t('login.rowChecking');
    return provider.user?.nickname || t('libraryBravaisAccount.notSignedIn');
};

export const useBravaisHomeAccount = (account: LibraryAccountController, online: LibraryHomeOnlineSource): BravaisHomeAccount => {
    const { t } = useTranslation();
    const { providers, activeProviderId } = useLibraryAccountProviders(account);
    const current = providers.find(provider => provider.providerId === activeProviderId);
    const detail = current ? describeProviderStatus(current, t) : '';
    const nickname = current?.availability.configured && current.requiresAccount !== false ? current.user?.nickname || null : null;
    const avatarUrl = nickname ? current?.user?.avatarUrl || null : null;
    const guest = online.accountView === 'guest';
    const opensOn = guest ? null : activeProviderId;
    const onOpen = useCallback((pressed: Element | null) => openLoginWindow(opensOn, pressed), [opensOn]);
    return useMemo<BravaisHomeAccount>(() => ({
        checking: online.accountView === 'resolving',
        providerId: online.providerId,
        providerLabel: online.providerLabel,
        detail,
        nickname,
        avatarUrl,
        guest,
        connectLabel: t('libraryBravaisHome.connect'),
        toggleLabel: t('home.switchOnlineProvider'),
        onOpen,
    }), [avatarUrl, detail, guest, nickname, onOpen, online.providerId, online.providerLabel, online.accountView, t]);
};
