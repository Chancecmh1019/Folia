import type { TFunction } from 'i18next';
import type { OmniProviderCapabilities, ProviderAccountSummary } from '../../../types/onlineMusic';
import type {
    LibraryHomeActionsSnapshot,
    LibraryHomeGroupKey,
    LibraryHomeGroupView,
    LibraryHomeLocalAvailability,
    LibraryHomeMessage,
    LibraryHomeOnlineSource,
    LibraryHomeOnlineTab,
    LibraryHomeScanProgress,
    LibraryHomeTab,
    LibraryHomeTabKey,
    LibraryHomeTabView,
} from './homeModel.contract';
import type { LibraryHiddenScope } from '../directory/directory.contract';
import { resolveOnlineProviderAccountView } from '../account/onlineProviderAccountView';
import { directoryKey } from '../directory/directorySession';
import { onlineHiddenScope } from '../directory/directoryVisibility';

// src/library/core/home/homeSources.ts
// 首頁的來源與頁籤（純規則，原樣搬自 Grid3D）：當前線上 provider 的賬戶、歌單與能力；一級頁籤的列表、順序與
// 不可用原因（原先直接寫在 Grid3D 的 JSX 裡）；線上列表的載入態；本地匯入的「忙」與掃描百分比。
// 文案只給 i18n key（LibraryHomeMessage），由繫結翻譯。
// 首頁是兩級頁籤：一級是組（Folia、當前線上音源、本地、Navidrome），二級是組裡的頁。存下來的是「頁」，組由頁推出
// （homeGroupOfTab）；resolveHomeTabs 給全部的頁，resolveHomeGroups 把它們分進組、定每個組點了去哪一頁。

const ONLINE_TABS: readonly LibraryHomeOnlineTab[] = ['playlist', 'radio', 'albums', 'explore'];

export const isOnlineHomeTab = (tab: LibraryHomeTabKey): tab is LibraryHomeOnlineTab => (
    (ONLINE_TABS as readonly string[]).includes(tab)
);

/** 這一頁在哪個一級組裡。 */
export const homeGroupOfTab = (tab: LibraryHomeTabKey): LibraryHomeGroupKey => (
    tab === 'folia' ? 'folia' : tab === 'local' ? 'local' : tab === 'navidrome' ? 'navidrome' : 'online'
);

/** 翻譯一條首頁文案；翻譯為空時用 fallback。 */
export const translateHomeMessage = (t: TFunction, message: LibraryHomeMessage): string => (
    (message.values ? t(message.key, message.values) : t(message.key)) || message.fallback || ''
);

/**
 * 當前線上來源。賬戶與歌單隻取 provider 的賬戶摘要（賬號層），沒有摘要（平臺不在、零音源）時就是沒有賬戶；原來
 * 只給網易雲的「應用傳入的舊賬戶與歌單」那條退路已刪（Folium 2.0 方案 §7）。能力缺失按「全不支援」處理（provider
 * 可能剛被 mod 移除）。
 */
export const resolveHomeOnlineSource = ({
    providerId,
    provider,
    capabilities,
    fallbackLabel,
    platformAvailable,
}: {
    providerId: string;
    provider?: ProviderAccountSummary;
    capabilities: OmniProviderCapabilities;
    /** provider 摘要裡沒有名字時的標籤（omni.getProviderLabel）。 */
    fallbackLabel: string;
    platformAvailable: boolean;
}): LibraryHomeOnlineSource => {
    const user = provider?.user || null;
    return {
        providerId,
        providerLabel: provider?.shortName || provider?.displayName || fallbackLabel,
        provider,
        user,
        accountView: resolveOnlineProviderAccountView({ provider, hasUser: Boolean(user), platformAvailable }),
        needsRelogin: provider?.error === 'auth-required',
        collections: provider?.collections || [],
        canUsePlaylists: capabilities.userLibrary && capabilities.playlists,
        canUseAlbums: capabilities.userLibrary && Boolean(capabilities.userAlbums),
        canUseRadio: capabilities.recommendations,
        canUseExplore: Boolean(capabilities.explore),
        hasPersonalFmModes: Boolean(capabilities.personalFmModes),
    };
};

/** 某個線上頁簽為什麼不可用（可用時為 undefined）。 */
export const resolveOnlineTabUnavailableReason = (
    source: Pick<LibraryHomeOnlineSource, 'providerLabel' | 'canUsePlaylists' | 'canUseAlbums' | 'canUseRadio' | 'canUseExplore'>,
    tab: LibraryHomeOnlineTab,
): LibraryHomeMessage | undefined => {
    const values = { provider: source.providerLabel };
    if (tab === 'playlist') return source.canUsePlaylists ? undefined : { key: 'status.providerLibraryUnavailable', values };
    if (tab === 'albums') return source.canUseAlbums ? undefined : { key: 'status.providerUserAlbumsUnavailable', values };
    if (tab === 'explore') return source.canUseExplore ? undefined : { key: 'status.providerRecommendationsUnavailable', values };
    return source.canUseRadio ? undefined : { key: 'status.providerRecommendationsUnavailable', values };
};

/** 本地曲庫為什麼不可用（可用時為 undefined）。 */
export const resolveLocalUnavailableReason = (availability: LibraryHomeLocalAvailability): LibraryHomeMessage | undefined => {
    if (availability.supported) return undefined;
    return { key: availability.reason === 'insecure-http' ? 'localMusic.insecureHttpDisabled' : 'localMusic.importNotSupported' };
};

/** 首頁設定裡各頁籤的顯示開關（Navidrome 由是否啟用決定）。 */
export type LibraryHomeTabVisibility = {
    /** Folia 組（聚合歌單）。 */
    folia: boolean;
    playlist: boolean;
    radio: boolean;
    explore: boolean;
    albums: boolean;
    local: boolean;
};

/**
 * 全部的頁：順序是 Folia、歌單、電臺、探索、專輯、本地、Navidrome（組的順序是 Folia、線上、本地、Navidrome，
 * 線上組裡四頁的順序照舊）；隱藏的頁不出現，不可用的帶原因。
 * 探索只在平臺有推薦頁時出現（沒有時不是「不可用」，是沒有這一頁）。
 */
export const resolveHomeTabs = ({
    visibility,
    navidromeEnabled,
    online,
    localAvailability,
}: {
    visibility: LibraryHomeTabVisibility;
    navidromeEnabled: boolean;
    online: Pick<LibraryHomeOnlineSource, 'providerLabel' | 'canUsePlaylists' | 'canUseAlbums' | 'canUseRadio' | 'canUseExplore'>;
    localAvailability: LibraryHomeLocalAvailability;
}): LibraryHomeTab[] => [
    ...(visibility.folia ? [{ key: 'folia' as const, label: { key: 'home.foliaTab', fallback: 'Folia' } }] : []),
    ...(visibility.playlist ? [{ key: 'playlist' as const, label: { key: 'home.playlists' }, disabledReason: resolveOnlineTabUnavailableReason(online, 'playlist') }] : []),
    ...(visibility.radio ? [{ key: 'radio' as const, label: { key: 'home.radioTab' }, disabledReason: resolveOnlineTabUnavailableReason(online, 'radio') }] : []),
    ...(visibility.explore && online.canUseExplore ? [{ key: 'explore' as const, label: { key: 'home.explore' } }] : []),
    ...(visibility.albums ? [{ key: 'albums' as const, label: { key: 'home.albums' }, disabledReason: resolveOnlineTabUnavailableReason(online, 'albums') }] : []),
    ...(visibility.local ? [{ key: 'local' as const, label: { key: 'localMusic.folder' }, disabledReason: resolveLocalUnavailableReason(localAvailability) }] : []),
    ...(navidromeEnabled ? [{ key: 'navidrome' as const, label: { key: 'navidrome.title', fallback: 'Navidrome' } }] : []),
];

/**
 * 在列表裡按 delta 找下一個可用項（繞回）；全都不可用時返回 -1。兩套首頁的 Tab / F6 迴圈共用。
 * current 不在列表裡（-1）時，往後從第一個找起，往前從最後一個找起。
 */
export const cycleIndex = <T,>(items: readonly T[], current: number, delta: 1 | -1, enabled: (item: T) => boolean): number => {
    const start = current >= 0 ? current : delta === 1 ? -1 : items.length;
    for (let step = 1; step <= items.length; step += 1) {
        const index = (((start + delta * step) % items.length) + items.length) % items.length;
        if (enabled(items[index])) return index;
    }
    return -1;
};

/** 翻譯頁籤（label 與不可用原因）。 */
export const translateHomeTabs = (tabs: readonly LibraryHomeTab[], t: TFunction): LibraryHomeTabView[] => tabs.map(tab => ({
    key: tab.key,
    label: translateHomeMessage(t, tab.label),
    ...(tab.disabledReason ? { disabledReason: translateHomeMessage(t, tab.disabledReason) } : {}),
}));

/** 線上頁籤的標題文案 key。 */
export const onlineHomeTitleKey = (tab: LibraryHomeOnlineTab): string => (
    tab === 'playlist' ? 'home.playlists' : tab === 'albums' ? 'home.albums' : tab === 'explore' ? 'home.explore' : 'home.radioTab'
);

/**
 * 線上列表是否在載入：歌單頁簽在賬戶已登入、歌單還沒到時；專輯 / 電臺頁簽在對應資源讀取中時。
 * 頁籤不可用時不算載入（顯示不可用原因）。
 */
export const resolveOnlineHomeLoading = ({
    tab,
    source,
    favoriteAlbumsLoading,
    radioFeedLoading,
}: {
    tab: LibraryHomeTabKey;
    source: Pick<LibraryHomeOnlineSource, 'canUsePlaylists' | 'canUseAlbums' | 'canUseRadio' | 'collections' | 'user'>;
    favoriteAlbumsLoading: boolean;
    radioFeedLoading: boolean;
}): boolean => (
    (tab === 'playlist' && source.canUsePlaylists && source.collections.length === 0 && source.user !== null)
    || (tab === 'albums' && source.canUseAlbums && favoriteAlbumsLoading)
    || (tab === 'radio' && source.canUseRadio && radioFeedLoading)
);

/** 三個本地匯入動作（匯入資料夾、重新整理、匯入歌單檔案）此刻是否都該停用：任何一個在進行，或掃描在進行。 */
export const isHomeImportBusy = (snapshot: LibraryHomeActionsSnapshot): boolean => (
    snapshot.importingFolder
    || snapshot.importingPlaylist
    || snapshot.refreshingFolders
    || Boolean(snapshot.scan?.active)
);

/** 掃描進度的百分比（0–100，取整）。 */
export const homeScanPercent = (scan: LibraryHomeScanProgress | null): number => (
    scan?.totalSongs
        ? Math.min(100, Math.round((scan.completedSongs / scan.totalSongs) * 100))
        : 0
);

/**
 * 首頁當前列表的目錄會話 key（GridMap / TUI 目錄的篩選與批選按它分開）。原先三個首頁檢視各自在 JSX 裡算，
 * 現在只在這裡：線上按 provider 與頁籤（歌單頁籤記作 playlists），本地與 Navidrome 按 section。
 */
export const resolveHomeDirectoryKey = ({
    tab,
    providerId,
    localSection,
    navidromeSection,
}: {
    tab: LibraryHomeTabKey;
    providerId: string;
    localSection: string;
    navidromeSection: string;
}): string => {
    // Folia 組只有聚合歌單這一個列表：自己的 key，不和別的列表共用篩選與批選。
    if (tab === 'folia') return 'home:folia';
    if (tab === 'local') return directoryKey({ source: 'local', section: localSection });
    if (tab === 'navidrome') return directoryKey({ source: 'navidrome', section: navidromeSection });
    return directoryKey({ source: 'online', providerId, section: tab === 'playlist' ? 'playlists' : tab });
};

/**
 * 首頁當前列表的隱藏作用域：線上按 provider，本地與 Navidrome 各一個。Folia 的歌單沿用本地那一個
 * （它們是從本地歌單遷來的，卡片 id 沒變，以前隱藏過的仍然隱藏）。
 */
export const resolveHomeHiddenScope = (tab: LibraryHomeTabKey, providerId: string): LibraryHiddenScope => (
    tab === 'local' || tab === 'folia' ? 'local' : tab === 'navidrome' ? 'navidrome' : onlineHiddenScope(providerId)
);

const GROUP_ORDER: readonly LibraryHomeGroupKey[] = ['folia', 'online', 'local', 'navidrome'];

/**
 * 把全部的頁分進一級組（兩級頁籤的首頁——網格與 Bravais——按它畫一級那一排）。一頁都沒有的組不出現。
 * - 線上組的名字是 onlineLabel（當前線上音源的列表名；一個音源都沒啟用時呼叫方給通用的詞），其餘組用自己那一頁的名字。
 * - target：組裡記住的那一頁可用就是它（線上組是 rememberedOnlineTab，當前頁在這個組裡時就是當前頁），否則第一個可用的。
 *   線上組一頁都不可用時仍給第一頁、不帶 disabledReason：那一頁自己說明為什麼不可用（沒登入、沒啟用音源）。
 */
export const resolveHomeGroups = ({
    tabs,
    active,
    onlineLabel,
    rememberedOnlineTab,
}: {
    tabs: readonly LibraryHomeTabView[];
    active: LibraryHomeTabKey;
    onlineLabel: string;
    rememberedOnlineTab: LibraryHomeOnlineTab;
}): LibraryHomeGroupView[] => {
    const activeGroup = homeGroupOfTab(active);
    return GROUP_ORDER.flatMap((key): LibraryHomeGroupView[] => {
        const members = tabs.filter(tab => homeGroupOfTab(tab.key) === key);
        if (members.length === 0) return [];
        const usable = (candidate: LibraryHomeTabKey) => members.find(tab => tab.key === candidate && !tab.disabledReason);
        const remembered = key === 'online' ? rememberedOnlineTab : members[0].key;
        const enabled = (activeGroup === key ? usable(active) : undefined) ?? usable(remembered) ?? members.find(tab => !tab.disabledReason);
        const target = enabled?.key ?? (key === 'online' ? members[0].key : null);
        return [{
            key,
            label: key === 'online' ? onlineLabel : members[0].label,
            active: activeGroup === key,
            tabs: [...members],
            target,
            ...(target === null ? { disabledReason: members[0].disabledReason } : {}),
        }];
    });
};
/** 首頁的一個來源：線上（歌單 / 電臺 / 探索 / 專輯）、本地、Navidrome。 */
export type LibraryHomeSourceGroup = {
    source: 'online' | 'local' | 'navidrome';
    /** 這個來源下的頁籤（線上最多四個，本地與 Navidrome 各一個），順序同一級頁籤。 */
    tabs: LibraryHomeTabView[];
    /** 全部頁籤都不可用時為第一個頁籤的原因（來源整個不可用）。 */
    disabledReason?: string;
};

/**
 * 把一級頁籤按來源分組（列表形態的首頁——TUI——用兩級：來源、來源下的分割槽）。隱藏了的頁籤不在 tabs 裡，
 * 一個頁籤都沒有的來源不出現。
 */
export const resolveHomeSourceGroups = (tabs: readonly LibraryHomeTabView[]): LibraryHomeSourceGroup[] => {
    const groups: LibraryHomeSourceGroup[] = [];
    const push = (source: LibraryHomeSourceGroup['source'], members: LibraryHomeTabView[]) => {
        if (members.length === 0) return;
        const enabled = members.some(tab => !tab.disabledReason);
        groups.push({ source, tabs: members, ...(enabled ? {} : { disabledReason: members[0].disabledReason }) });
    };
    push('online', tabs.filter(tab => isOnlineHomeTab(tab.key)));
    push('local', tabs.filter(tab => tab.key === 'local'));
    push('navidrome', tabs.filter(tab => tab.key === 'navidrome'));
    return groups;
};
