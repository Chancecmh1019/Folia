import { useMemo, useSyncExternalStore } from 'react';
import type { OnlineProviderId, ProviderAccountSummary } from '../../../types/onlineMusic';
import type { SearchSource } from '../../../stores/useSearchNavigationStore';
import { resolveParticipants } from '../../../services/onlineMusic/crossSource';
import { resolveActiveProviderId } from '../../../library/core/account/accountRules';
import { omni } from '../../../services/onlineMusic/omni';
import { getNavidromeConfig } from '../../../services/navidromeService';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { useLibraryStore } from '../../../stores/useLibraryStore';
import { isModsBridgeAvailable } from '../../../mods/ipc';
import { getSourceDeclaration } from '../../../services/onlineMusic/sourceDeclarations';

// src/components/app/search/searchSources.ts
// 搜尋頁列出哪些來源：當前線上平臺，加上已經登入的、不需要登入的線上平臺；本地曲庫裡有歌才列本地，Navidrome
// 開著並且填好了伺服器才列它。沒登入的線上平臺不列（搜到了也放不了它的歌）。別的線上平臺列不列，按跨音源功能的
// 同一條規則（services/onlineMusic/crossSource.ts）：沒註冊的不在摘要裡，沒配好的、要賬號而沒登入的跳過，跳過的不畫。
// 要不要賬號：Folium 2 的音源按它 search@1 的 access（sourceDeclarations.ts）；內建平臺照舊按有沒有賬號。
// 只用於匹配的音源（Folium 2.0 方案 §5.3）不在 omni.getProviderSummaries 裡（只列啟用的），所以不進聯邦搜尋。
// 搜不了的平臺（Folium 2 的音源沒有 search@1）一個都不列，當前平臺也不列：點開它只會是空結果（S4 桌面實測發現，S5 修）。

type SearchSourceAvailability = {
    providers: readonly ProviderAccountSummary[];
    activeProviderId: OnlineProviderId;
    hasLocalSongs: boolean;
    navidromeReady: boolean;
    qqGuestCatalogOnly?: boolean;
    /** Whether the platform has a search at all (omni.getProviderSearchKinds); every one has when left out. */
    canSearch?: (providerId: OnlineProviderId) => boolean;
};

/** 按上面的規則排出來源：當前平臺在最前，其餘線上平臺按註冊順序，然後本地、Navidrome。 */
export const resolveSearchSources = ({
    providers,
    activeProviderId,
    hasLocalSongs,
    navidromeReady,
    qqGuestCatalogOnly = false,
    canSearch = () => true,
}: SearchSourceAvailability): SearchSource[] => {
    const byId = new Map(providers.filter(provider => canSearch(provider.providerId)).map(provider => [provider.providerId, provider]));
    const { ready: others } = resolveParticipants(
        [...byId.values()]
            .filter(provider => provider.providerId !== activeProviderId)
            .map(provider => ({
                sourceId: provider.providerId,
                access: provider.providerId === 'qq' && qqGuestCatalogOnly ? 'anonymous' as const
                    : getSourceDeclaration(provider.providerId)?.search?.access
                        ?? (provider.requiresAccount === false ? 'anonymous' as const : 'account' as const),
                checksAvailability: true,
            })),
        ({ sourceId }) => {
            const provider = byId.get(sourceId);
            return {
                enabled: Boolean(provider),
                availability: provider?.availability ?? { configured: false },
                signedIn: provider?.status === 'authenticated',
            };
        },
        'search',
    );
    return [
        // Not with no platform at all (the active id then names none), nor where the active one has no search.
        ...(byId.has(activeProviderId) ? [activeProviderId] : []),
        ...others,
        ...(hasLocalSongs ? ['local' as const] : []),
        ...(navidromeReady ? ['navidrome' as const] : []),
    ];
};

export type SearchSourceNotice = 'backend-missing' | 'runtime-unavailable' | 'sign-in-required' | 'playback-sign-in-required' | 'playback-backend-missing';

export function getSearchSourceNotice(
    provider: ProviderAccountSummary | undefined,
    runtime: 'web' | 'desktop',
    access?: 'account' | 'anonymous',
    qqGuestCatalogOnly = false,
    qqPlaybackLoginConfigured?: boolean,
): SearchSourceNotice | null {
    if (!provider) return null;
    if (!provider.availability.configured) {
        return provider.availability.reason === 'runtime-unavailable' ? 'runtime-unavailable' : 'backend-missing';
    }
    if (runtime === 'web' && provider.providerId === 'qq' && qqGuestCatalogOnly) {
        if (qqPlaybackLoginConfigured === false) return 'playback-backend-missing';
        return provider.status === 'anonymous' && provider.hydration !== 'loading' ? 'playback-sign-in-required' : null;
    }
    if ((access ?? (provider.requiresAccount === false ? 'anonymous' : 'account')) === 'account'
        && provider.status === 'anonymous' && provider.hydration !== 'loading') return 'sign-in-required';
    return null;
}

/** Missing infrastructure is not evidence that the catalog contains no matches. */
export function shouldShowSearchNoResults(notice: SearchSourceNotice | undefined): boolean {
    return notice === undefined || notice === 'playback-sign-in-required' || notice === 'playback-backend-missing';
}

/** Navidrome 開著，並且存著伺服器地址與使用者名稱。 */
const isNavidromeReady = (enabled: boolean): boolean => {
    if (!enabled) return false;
    const config = getNavidromeConfig();
    return Boolean(config?.serverUrl && config.username);
};

// 平臺增減和音源狀態切換（啟用 / 只用於匹配 / 停用）都經這一對通知。
const subscribeProviders = (listener: () => void) => omni.subscribeProviders(listener);
const getProviderRegistryVersion = () => omni.getProviderRegistryVersion();

/**
 * 搜尋頁此刻的來源與當前平臺（存的平臺不在了時是回落後的那個）：賬戶 store 與 provider 登入檔（mod 源增刪）變了就重排。
 */
export const useSearchSources = (hasLocalSongs: boolean): {
    sources: SearchSource[];
    activeProviderId: OnlineProviderId;
    runtime: 'web' | 'desktop';
    sourceNotices: ReadonlyMap<SearchSource, SearchSourceNotice>;
} => {
    const storedProviderId = useOnlineProviderAccountStore(state => state.activeProviderId);
    // 這裡只看各平臺登沒登入：點紅心、讀喜歡列表不改這串字，搜尋頁不跟著重渲染。
    const signIns = useOnlineProviderAccountStore(state => Object.entries(state.accounts)
        .map(([providerId, account]) => `${providerId}:${account.status}:${account.hydration}`)
        .join('|'));
    const navidromeEnabled = useLibraryStore(state => state.navidromeEnabled);
    const registryVersion = useSyncExternalStore(subscribeProviders, getProviderRegistryVersion);
    // Read on every render: saving or clearing the server settings writes no store, so nothing would tell a memo.
    const navidromeReady = isNavidromeReady(navidromeEnabled);

    return useMemo(() => {
        const providers = omni.getProviderSummaries();
        const activeProviderId = resolveActiveProviderId(providers, storedProviderId);
        const runtime = typeof window !== 'undefined' && isModsBridgeAvailable() ? 'desktop' : 'web';
        const qqGuestCatalogOnly = runtime === 'web' && typeof window !== 'undefined' && window.__FOLIA_RUNTIME_CONFIG__?.qqGuestCatalogOnly === true;
        const qqPlaybackLoginConfigured = qqGuestCatalogOnly ? window.__FOLIA_RUNTIME_CONFIG__?.qqPlaybackLoginConfigured : undefined;
        const sourceNotices = new Map<SearchSource, SearchSourceNotice>();
        for (const provider of providers) {
            const notice = getSearchSourceNotice(provider, runtime, getSourceDeclaration(provider.providerId)?.search?.access, qqGuestCatalogOnly, qqPlaybackLoginConfigured);
            if (notice) sourceNotices.set(provider.providerId, notice);
        }
        return {
            activeProviderId,
            runtime,
            sourceNotices,
            sources: resolveSearchSources({
                providers,
                activeProviderId,
                hasLocalSongs,
                navidromeReady,
                qqGuestCatalogOnly,
                canSearch: providerId => omni.getProviderSearchKinds(providerId).length > 0,
            }),
        };
    // Sign-in status, account hydration, and the registry version invalidate the provider summaries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [signIns, hasLocalSongs, navidromeReady, registryVersion, storedProviderId]);
};
