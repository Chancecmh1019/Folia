import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import type { HomeViewTab } from '../../../types';
import type { ProviderCollection, ProviderUser } from '../../../types/onlineMusic';
import type {
    LibraryHomeGroupKey,
    LibraryHomeGroupView,
    LibraryHomeOnlineSource,
    LibraryHomeTabView,
} from './homeModel.contract';
import type { LibraryAccountController } from '../account/account.contract';
import { homeGroupOfTab, isOnlineHomeTab, resolveHomeGroups, resolveHomeOnlineSource, resolveHomeTabs, translateHomeTabs } from './homeSources';
import { resolveActiveProviderSummary } from '../account/accountRules';
import { readOnlineProviderCapabilities, readOnlineProviderLabel } from './online/onlineHomeProvider.service';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import { useHomeLayoutSettingsStore } from '../../../stores/useHomeLayoutSettingsStore';
import { usePersonalFmCatalog } from '../../../hooks/usePersonalFmCatalog';
import { selectProviderPersonalFm, usePersonalFmModeStore } from '../../../stores/usePersonalFmModeStore';
import { getLocalLibraryAvailability } from '../../../services/localLibraryAvailability';
import { getPersonalFmSelectionLabel } from '../../../services/onlineMusic/fmModes';
import { builtinSourcesSettled } from '../../../services/onlineMusic/sourceReadiness';
import { useLibraryAccountProviders } from '../account/useLibraryAccount';

// src/library/core/home/useLibraryHomeSources.ts
// 首頁的來源與頁籤：當前頁（搜尋導航 store 持有）、當前線上來源（provider、賬戶、能力）、
// 頁籤列表與不可用原因（規則在 core/home/homeSources，這裡翻譯）、私人 FM 卡上顯示的當前模式。
// 只訂閱這幾樣（頁籤、頁籤顯示開關、FM 模式），別的 store 寫入不會讓首頁重渲染。
// 兩級頁籤：tabs 是全部的頁，groups 把它們分進一級組（Folia、當前線上音源、本地、Navidrome），線上組的名字是當前
// 音源的名字（換音源在賬戶 / 登入窗口裡做，頁簽上不帶切換器）；一個音源都沒啟用時組名是通用的詞（noOnlineSources）。

export type LibraryHomeSources = {
    tab: HomeViewTab;
    setTab: (tab: HomeViewTab) => void;
    isOnlineTab: boolean;
    online: LibraryHomeOnlineSource;
    /** 全部的頁，按頁籤條的順序（各組的頁挨著）。 */
    tabs: LibraryHomeTabView[];
    /** 一級組（Folia 組只在 suite 要了它時有，見 folia 引數）。 */
    groups: LibraryHomeGroupView[];
    /** 當前頁所在的組。 */
    group: LibraryHomeGroupKey;
    /** 一個音源都沒啟用：線上組的名字是通用的詞，介面引到「設定 → 音源」。 */
    noOnlineSources: boolean;
    /** FM 卡上的當前模式（provider 不支援模式時為空）。 */
    personalFmModeLabel: string;
};

export const useLibraryHomeSources = ({
    account,
    navidromeEnabled = false,
    folia = false,
}: {
    /** 線上賬戶 controller：當前平臺與它的賬戶摘要來自快照（未變時身份穩定）。 */
    account: LibraryAccountController;
    /**
     * 不再讀：賬戶與歌單隻取平臺的賬戶摘要（Folium 2.0 方案 §7）。各 suite 仍把首頁的賬戶交進來，留著這幾個欄位
     * 免得改動凍結的 TUI。
     */
    user?: ProviderUser | null;
    playlists?: ProviderCollection[];
    cloudPlaylist?: ProviderCollection | null;
    navidromeEnabled?: boolean;
    /**
     * 這套首頁有 Folia 組（網格與 Bravais 給 true）。沒給的（凍結的 TUI）看到的是沒有 Folia 的首頁：頁裡沒有它，
     * 存下的當前頁是 Folia 時按線上組上次停的那一頁顯示（不改存下的值，換回有 Folia 的 suite 仍在 Folia）。
     */
    folia?: boolean;
}): LibraryHomeSources => {
    const { t } = useTranslation();
    const { storedTab, rememberedOnlineTab, setTab } = useSearchNavigationStore(useShallow(state => ({
        storedTab: state.homeViewTab,
        rememberedOnlineTab: state.homeOnlineTab,
        setTab: state.setHomeViewTab,
    })));
    const tab = storedTab === 'folia' && !folia ? rememberedOnlineTab : storedTab;
    const visibility = useHomeLayoutSettingsStore(useShallow(state => ({
        folia: folia && state.showHomeTabFolia,
        playlist: state.showHomeTabPlaylist,
        radio: state.showHomeTabRadio,
        explore: state.showHomeTabExplore,
        albums: state.showHomeTabAlbums,
        local: state.showHomeTabLocal,
    })));
    // The FM card doubles as the mode readout: the card is the only place the current mode shows
    // up outside the player, and the picker can change it while this grid stays mounted.
    const { providers, activeProviderId: providerId } = useLibraryAccountProviders(account);
    const catalog = usePersonalFmCatalog(providerId);
    const personalFmSelection = usePersonalFmModeStore(state => selectProviderPersonalFm(state, providerId));
    const provider = useMemo(() => resolveActiveProviderSummary(providers, providerId), [providerId, providers]);
    const capabilities = readOnlineProviderCapabilities(providerId);
    const { userLibrary, playlists: canListPlaylists, userAlbums, recommendations, personalFmModes, explore } = capabilities;
    const online = useMemo(() => resolveHomeOnlineSource({
        providerId,
        provider,
        capabilities: { ...capabilities, userLibrary, playlists: canListPlaylists, userAlbums, recommendations, personalFmModes, explore },
        fallbackLabel: readOnlineProviderLabel(providerId),
        platformAvailable: true,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- capabilities 每次讀都是新物件，有意按下面用到的幾個開關比較
    }), [
        // capabilities 每次讀都是新物件：按用到的幾個開關比較。
        canListPlaylists, explore, personalFmModes, provider, providerId, recommendations, userAlbums, userLibrary,
    ]);

    // The explore tab is gone after a switch to a provider without one, and a stored choice of it
    // may be older than the switch.
    useEffect(() => {
        // 只改存著的就是 explore 的情形：存的是 Folia、這裡只是按線上組記住的頁顯示時不寫（見 folia 引數）。
        if (storedTab === 'explore' && !online.canUseExplore) setTab('playlist');
    }, [online.canUseExplore, setTab, storedTab]);

    const localAvailability = getLocalLibraryAvailability();
    const tabs = useMemo(() => translateHomeTabs(resolveHomeTabs({
        visibility,
        navidromeEnabled,
        online,
        localAvailability: { supported: localAvailability.supported, reason: localAvailability.reason },
    }), t), [localAvailability.reason, localAvailability.supported, navidromeEnabled, online, t, visibility]);

    // 一個音源都沒啟用：線上組的名字是通用的詞。啟動時音源模組還在註冊的那一會兒列表也是空的，等它們都有過機會
    // 註冊（builtinSourcesSettled）再下這個結論，免得「沒有啟用音源」閃一下。
    const [sourcesSettled, setSourcesSettled] = useState(false);
    useEffect(() => {
        let live = true;
        void builtinSourcesSettled().then(() => {
            if (live) setSourcesSettled(true);
        });
        return () => { live = false; };
    }, []);
    const noSources = sourcesSettled && providers.length === 0;
    const onlineLabel = noSources || typeof window !== 'undefined' && !window.electron
        ? t('home.onlineGroup') : online.providerLabel;
    const groups = useMemo(
        () => resolveHomeGroups({ tabs, active: tab, onlineLabel, rememberedOnlineTab }),
        [onlineLabel, rememberedOnlineTab, tab, tabs],
    );

    const personalFmModeLabel = online.hasPersonalFmModes
        ? getPersonalFmSelectionLabel(personalFmSelection, (key, fallback) => t(key, fallback ?? ''), catalog)
        : '';

    return {
        tab,
        setTab,
        isOnlineTab: isOnlineHomeTab(tab),
        online,
        tabs,
        groups,
        group: homeGroupOfTab(tab),
        noOnlineSources: noSources,
        personalFmModeLabel,
    };
};
