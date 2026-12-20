import type { ProviderAccountSummary } from '../../../types/onlineMusic';

// src/library/core/account/onlineProviderAccountView.ts
// 線上 provider 的賬戶檢視（純規則）：首頁與賬戶切換器共用。P3.3 從 components/app/home 挪進 core，
// 任何 suite 的首頁都按它決定顯示列表、登入入口還是「無賬戶」面板。

/** `accountless`: a provider with no account at all (a Folium mod source), so no library to show either. */
export type OnlineProviderAccountView = 'resolving' | 'guest' | 'authenticated' | 'accountless';

const isAccountless = (provider: ProviderAccountSummary | undefined) => provider?.requiresAccount === false;

// Keeps an unresolved account distinct from a confirmed anonymous session during startup hydration.
// An accountless provider never gets an account entry, so its status stays 'unknown' for good; it is
// settled first, before that would read as an account still resolving.
export const resolveOnlineProviderAccountView = ({
    provider,
    hasUser,
    platformAvailable,
}: {
    provider?: ProviderAccountSummary;
    hasUser: boolean;
    platformAvailable: boolean;
}): OnlineProviderAccountView => {
    if (isAccountless(provider)) return 'accountless';
    if (hasUser) return 'authenticated';
    if (platformAvailable && (provider?.hydration === 'loading' || provider?.status === 'unknown')) return 'resolving';
    return 'guest';
};

/** Whether picking the provider switches to it now (signed in, or nothing to sign in to) rather than signing in first. */
export const canSwitchToProviderDirectly = (provider: ProviderAccountSummary): boolean => (
    provider.status === 'authenticated' || isAccountless(provider)
);
