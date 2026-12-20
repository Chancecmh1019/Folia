import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Loader2, Settings, Cable, X, Menu } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { resolveHomeOnlineSearchSource, resolveSearchSource, useSearchNavigationStore } from '../../../../stores/useSearchNavigationStore';
import { useShallow } from 'zustand/react/shallow';
import { SongResult, LocalSong, LocalLibraryGroup, Theme, type StatusMessage } from '../../../../types';
import type { FoliaPlaylistSummary } from '../../../../types/foliaPlaylist';
import LocalGrid3DView from './LocalGrid3DView';
import NavidromeGrid3DView from './NavidromeGrid3DView';
import { useGrid3DTabKeys } from './useGrid3DTabKeys';
import DesktopGrid3DSurface from './DesktopGrid3DSurface';
import OnlineProviderAccountlessPanel from '../account/OnlineProviderAccountlessPanel';
import HomeLoginPanel from '../../../../components/login/HomeLoginPanel';
import SwitcherPill from '../../../../components/login/SwitcherPill';
import ExploreSurface from '../../../../components/app/home/explore/ExploreSurface';
import { createOnlineGridViewCollection } from '../../../../components/app/home/gridViewCollectionAdapters';
import { hasExploreWallEntries } from '../../../../components/app/lattice/exploreWall';
import type { ProviderCollection, ProviderUser } from '../../../../types/onlineMusic';
import { useThemeSettingsStore } from '../../../../stores/useThemeSettingsStore';
import type { LatticeSource } from '../../../../stores/useAppViewStore';
import { useExploreFeedStore } from '../../../../stores/useExploreFeedStore';
import { countRender } from '../../../../dev/renderCount';
import type { LibraryAccountController } from '../../../core/account/account.contract';
import type { LibraryDirectoryBatchController } from '../../../core/directory/directory.contract';
import type { LibraryLocalCatalogSnapshot } from '../../../core/home/home.contract';
import type { LibraryHomeResources } from '../../../core/home/homeModel.contract';
import type { LibraryHomeExtraTab, LibraryDeclaredActions } from '../../../core/suite/suite.contract';
import type { LibraryHomeCard, LibraryHomeGroupView, LibraryHomeListState, LibraryHomeTabKey } from '../../../core/home/homeModel.contract';
import { useLibraryHomeSources } from '../../../core/home/useLibraryHomeSources';
import { useLibraryHomeOnline } from '../../../core/home/online/useLibraryHomeOnline';
import { useLibraryHomeActions } from '../../../core/home/useLibraryHomeActions';
import { useLibraryHomeDirectory } from '../../../core/home/useLibraryHomeDirectory';
import { useLibraryHomeListRegistration, useLibraryHomeTabsRegistration } from '../../../core/home/useLibraryHomeSurfaceRegistration';
import { cycleIndex } from '../../../core/home/homeSources';
import HomeSearchHistory from './HomeSearchHistory';
import Grid3DHomeTabs from './Grid3DHomeTabs';
import HomeNoticePanel from './HomeNoticePanel';
import FoliaGrid3DView from './FoliaGrid3DView';
import { buildOnlineGridTabs, OnlineGridTabsRow } from './OnlineGridTabs';
import { openSettings } from '../../../../stores/useSettingsModalStore';
import { useUpdateIndicator } from '../../../../hooks/useUpdateIndicator';
import { useIsBottomLayoutCompact } from '../../../../stores/useBottomDockStore';

// src/library/suites/grid/home/Grid3D.tsx
// Glassmorphic interactive desktop home view replacing the legacy 3D carousel.
// Supports cover sliding with auto-fading header controls and delegates GridView opening upward.

interface Grid3DProps {
    /** 線上賬戶 controller（宿主建立，見 LibraryHomeSurfaceProps）：登入按鈕與右下角的切換器讀它，換平臺、登入、退出都在登入窗口裡。 */
    account: LibraryAccountController;
    onPlaySong: (song: SongResult, playlistCtx?: SongResult[], isFmCall?: boolean) => void;
    onBackToPlayer: () => void;
    onRefreshUser: () => void;
    user: ProviderUser | null;
    playlists: ProviderCollection[];
    cloudPlaylist?: ProviderCollection | null;
    currentTrack?: SongResult | null;
    localSongs: LocalSong[];
    localLibraryCatalog: LibraryLocalCatalogSnapshot;
    localPlaylists: FoliaPlaylistSummary[];
    onRefreshLocalSongs: () => Promise<void> | void;
    localMusicState: {
        activeRow: 0 | 1 | 2;
        selectedGroup: LocalLibraryGroup | null;
        detailStack: LocalLibraryGroup[];
        detailOriginView: 'home' | 'player' | null;
        focusedFolderIndex: number;
        focusedAlbumIndex: number;
        focusedArtistIndex: number;
        focusedPlaylistIndex: number;
    };
    setLocalMusicState: React.Dispatch<React.SetStateAction<{
        activeRow: 0 | 1 | 2;
        selectedGroup: LocalLibraryGroup | null;
        detailStack: LocalLibraryGroup[];
        detailOriginView: 'home' | 'player' | null;
        focusedFolderIndex: number;
        focusedAlbumIndex: number;
        focusedArtistIndex: number;
        focusedPlaylistIndex: number;
    }>>;
    navidromeFocusedAlbumIndex?: number;
    setNavidromeFocusedAlbumIndex?: (index: number) => void;
    onSearchCommitted: (query: string, sourceTab: any, replace?: boolean) => void;
    theme: Theme;
    onOpenSettings?: (initialTab?: 'help' | 'options') => void;
    /** `source`: what the wall shows; the play queue when left out. */
    onOpenLattice?: (source?: LatticeSource) => void;
    navidromeEnabled?: boolean;
    onPlayAll?: (songs: SongResult[]) => void;
    onAddAllToQueue?: (songs: SongResult[]) => void;
    onStatusMessage?: (message: StatusMessage) => void;
    onOpenGridView?: (collection: any) => void;
    stageEnabled?: boolean;
    stageIsActive?: boolean;
    onOpenStagePlayer?: () => void;
    isInteractive?: boolean;
    /** 本地目錄的批次動作控制器（宿主建立，見 LibraryHomeSurfaceProps）。 */
    directoryActions?: LibraryDirectoryBatchController;
    /** 首頁資源（線上收藏專輯、電臺 feed；宿主建立，見 library/app/useLibraryHomeResources）。 */
    homeResources: LibraryHomeResources;
    extraTabs?: readonly LibraryHomeExtraTab[];
    onNativeTabSelected?: () => void;
    /** 網格 suite 在 entry 裡宣告的首頁動作（宿主經 registry 傳入）：GridMap 的目錄 surface 只發布宣告 ∩ core 判定。 */
    declaredActions?: LibraryDeclaredActions;
}

export const Grid3D: React.FC<Grid3DProps> = (props) => {
    countRender('Grid3D');
    const {
        onPlaySong,
        onBackToPlayer,
        user,
        playlists,
        cloudPlaylist = null,
        currentTrack,
        localSongs,
        localLibraryCatalog,
        localPlaylists,
        localMusicState,
        setLocalMusicState,
        navidromeFocusedAlbumIndex = 0,
        setNavidromeFocusedAlbumIndex,
        onSearchCommitted,
        theme,
        onOpenSettings,
        onOpenLattice,
        navidromeEnabled = false,
        onOpenGridView,
        stageEnabled = false,
        stageIsActive = false,
        onOpenStagePlayer,
        account,
        isInteractive = true,
        directoryActions,
        homeResources,
        declaredActions,
    } = props;

    const { t, i18n } = useTranslation();
    const {
        isDaylight,
    } = useThemeSettingsStore(useShallow(state => ({
        isDaylight: state.isDaylight,
    })));
    const {
        searchQuery,
        setSearchQuery,
        isSearching,
        submitSearch,
        searchHistory,
        forgetSearchHistoryQuery,
        clearSearchHistory,
    } = useSearchNavigationStore(useShallow(state => ({
        searchQuery: state.searchQuery,
        setSearchQuery: state.setSearchQuery,
        isSearching: state.isSearching,
        submitSearch: state.submitSearch,
        searchHistory: state.searchHistory,
        forgetSearchHistoryQuery: state.forgetSearchHistoryQuery,
        clearSearchHistory: state.clearSearchHistory,
    })));

    // 來源、頁籤與線上列表都來自 Library Core 的首頁模型（core/home/homeSources、homeCards 與首頁資源）；
    // 這裡只剩展示：佈局、登入入口、更新徽標、掃描進度膠囊。
    const homeSources = useLibraryHomeSources({
        account,
        user,
        playlists,
        cloudPlaylist,
        navidromeEnabled,
        folia: true,
    });
    const { tab: homeViewTab, setTab: setHomeViewTab, isOnlineTab, online, tabs: homeTabs, groups: homeGroups, noOnlineSources } = homeSources;
    const onlineGroup = homeGroups.find(group => group.key === 'online');
    const activeProviderId = online.providerId;
    const activeProviderLabel = online.providerLabel;
    const activeUser = online.user;
    const activeAccountView = online.accountView;
    const activeProviderNeedsRelogin = online.needsRelogin;
    const onlineList = useLibraryHomeOnline(homeResources, homeSources);
    const homeActions = homeResources.actions;
    const { snapshot: homeActionState, scanPercent: scanProgressPercent } = useLibraryHomeActions(homeActions);
    const scanProgress = homeActionState.scan;
    // 當前列表的目錄會話 key 與隱藏作用域只在首頁模型裡算一次（core/home/homeSources），交給三個列表檢視。
    const { directoryKey, hiddenScope } = useLibraryHomeDirectory({
        tab: homeViewTab,
        providerId: activeProviderId,
        localRow: localMusicState.activeRow,
    });
    // 線上列表只在賬戶已就緒時顯示（無賬戶 / 解析中 / 未登入各有面板）。探索頁籤沒有卡片列表：它是平臺自己的推薦頁。
    const showOnlineList = isOnlineTab
        && !noOnlineSources
        && homeViewTab !== 'explore'
        && activeAccountView !== 'accountless'
        && activeAccountView !== 'resolving'
        && activeAccountView !== 'guest';
    // On the explore tab the wall (佇列拼貼) shows the page's entries, not the play queue: it is
    // offered there once the page has an entry to show, with or without a song on the player.
    const opensExploreWall = homeViewTab === 'explore' && online.canUseExplore;
    const hasExploreWall = useExploreFeedStore(state => opensExploreWall && hasExploreWallEntries(state.feed));

    const [focusedIndex, setFocusedIndex] = useState(0);
    const gridRootRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    /** 緊湊檔頁籤選單的按鈕：Esc 收起選單後把焦點交回它，跟專案裡其它下拉選單一致。 */
    const compactTabsButtonRef = useRef<HTMLButtonElement>(null);
    const [scanDetailsExpanded, setScanDetailsExpanded] = useState(false);
    // 點開搜尋框時貼在它下面的歷史：資料是 useSearchNavigationStore 的 searchHistory，由 submitSearch 記。
    const [isSearchHistoryOpen, setIsSearchHistoryOpen] = useState(false);

    const showUpdateIndicator = useUpdateIndicator();
    // 緊湊檔（視窗窄於 960，progress-bar v3，見 useBottomLayoutTracking）：頁頭一行放不下標題加五顆
    // 頁籤膠囊，Folia 標題讓位給當前頁籤的名字；搜尋也收成一顆按鈕——點開之後整排按鈕向左滑出、搜尋框從右邊滑進來
    // 佔滿整條頁頭。沒掛檔位追蹤的頁面（OBS 之類）一直是桌面檔，標題與搜尋框照舊。
    const isCompact = useIsBottomLayoutCompact();
    /** 緊湊檔的搜尋是不是已經滑進來；桌面檔的搜尋框一直襬著，不看這個。 */
    const [isCompactSearchOpen, setIsCompactSearchOpen] = useState(false);
    /** 緊湊檔把頁簽收成了一顆選單按鈕：點開展開頁籤列表，再點（或選一個頁籤、點外面）收起。 */
    const [isCompactTabsOpen, setIsCompactTabsOpen] = useState(false);
    /** 緊湊檔頁頭正中的標題：當前一級頁籤（組）的名字，二級頁簽在下面的小膠囊裡看得到；萬一對不上任何組，退回 Folia。 */
    const compactTabTitle = homeGroups.find(group => group.active)?.label ?? 'Folia';

    // Reset focused index when switching tabs.
    useEffect(() => {
        setFocusedIndex(0);
    }, [homeViewTab]);

    // 回到桌面檔就把緊湊檔的搜尋層和頁籤選單都收回去：下次再進緊湊檔從收起的狀態開始，
    // 不會留著一個已經滑出去的輸入框或還張著的選單。
    useEffect(() => {
        if (!isCompact) {
            setIsCompactSearchOpen(false);
            setIsCompactTabsOpen(false);
        }
    }, [isCompact]);

    // 搜尋層滑進來之後把焦點直接交給輸入框：點那一下就是來打字的，不用再點一次。
    // 等一幀再聚焦：那一幀起搜尋層才開始從右邊滑進來。preventScroll 是必須的——此刻它還在
    // 頁頭右側之外（translateX(100%)），瀏覽器預設會為了露出它把整個頁面橫向滾一段。
    useEffect(() => {
        if (!isCompact || !isCompactSearchOpen) return undefined;
        const frame = requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
        return () => cancelAnimationFrame(frame);
    }, [isCompact, isCompactSearchOpen]);

    // 點搜尋框與歷史面板以外的地方就把搜尋層收回去（和點那顆 × 一樣）。用 pointerdown 而不是 click：
    // 指標落在別處（例如海報、頁籤）時先收起，那一下不會同時被當成「先點搜尋框、再點別處」。
    // 歷史面板掛在表單裡，所以按「在不在表單內」判斷；搜尋鈕自己不算外面，否則點它等於先收再開。
    useEffect(() => {
        if (!isCompact || !isCompactSearchOpen) return undefined;
        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (target instanceof Element && target.closest('[data-home-search-layer]')) return;
            setIsCompactSearchOpen(false);
            setIsSearchHistoryOpen(false);
        };
        document.addEventListener('pointerdown', handlePointerDown, true);
        return () => document.removeEventListener('pointerdown', handlePointerDown, true);
    }, [isCompact, isCompactSearchOpen]);

    // 點頁籤選單與它的按鈕以外的地方就把選單收回去。用 pointerdown 與上面搜尋層一致：
    // 落在別處時先收起，那一下不會同時被當成「點按鈕」。Esc 同樣收起，並把焦點交回選單按鈕。
    useEffect(() => {
        if (!isCompact || !isCompactTabsOpen) return undefined;
        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (target instanceof Element && target.closest('[data-home-tabs-menu]')) return;
            setIsCompactTabsOpen(false);
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            setIsCompactTabsOpen(false);
            compactTabsButtonRef.current?.focus();
        };
        document.addEventListener('pointerdown', handlePointerDown, true);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown, true);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isCompact, isCompactTabsOpen]);

    useEffect(() => {
        setFocusedIndex(0);
    }, [activeProviderId, activeUser?.id]);

    // Delegate GridView opening to the app-level host so Grid3D remains only the home surface.
    // If Personal FM is clicked, it plays Personal FM directly instead of opening GridView.
    const handleSelectCollectionCard = (card: LibraryHomeCard) => {
        void homeActions.openOnlineCard(card, activeProviderId, collection => onOpenGridView?.(collection));
    };

    // 首頁模型交給 core 的首頁 surface 控制程式碼：頁籤條，以及線上頁籤的列表（本地與 Navidrome 由各自的檢視註冊）。
    useLibraryHomeTabsRegistration({
        getState: () => ({ active: homeViewTab, tabs: homeTabs, groups: homeGroups }),
        setTab: tab => {
            const target = homeTabs.find(candidate => candidate.key === tab);
            // 不可用的頁不讓選，除非它是某個組的落點（線上組一頁都不可用時仍要進得去，見 resolveHomeGroups）。
            if (!target || (target.disabledReason && !homeGroups.some(group => group.target === tab))) return false;
            props.onNativeTabSelected?.();
            setHomeViewTab(tab);
            return true;
        },
    });
    useLibraryHomeListRegistration({
        enabled: showOnlineList,
        getState: (): LibraryHomeListState => ({
            tab: homeViewTab,
            directoryKey,
            hiddenScope,
            sections: [],
            items: onlineList.items,
            isLoading: onlineList.isLoading,
            actions: [],
            batchSelectionType: null,
        }),
        setSection: () => false,
        runAction: () => false,
    });

    // Search committed callback
    // 提交一個詞：搜尋（submitSearch 順帶記進歷史）、把首頁讓給結果頁。
    // 從歷史標籤點進來時直接帶著那一條走，不必等 setSearchQuery 落進 state。
    const runSearch = async (rawQuery: string) => {
        const query = rawQuery.trim();
        setIsSearchHistoryOpen(false);
        if (!query) return;

        const searchSource = isOnlineTab ? resolveHomeOnlineSearchSource(activeProviderId) : resolveSearchSource(homeViewTab);
        const didSearch = await submitSearch({
            query,
            sourceTab: searchSource,
            deps: {
                localSongs,
                localLibraryCatalog,
                t: (key, fallback) => t(key, fallback ?? ''),
            },
        });

        if (didSearch) {
            onSearchCommitted(query, searchSource);
        }
    };

    const handleSearch = (e?: React.FormEvent) => {
        e?.preventDefault();
        void runSearch(searchQuery);
    };

    const isSearchingActive = isSearching;

    // Background style mappings
    const mainBg = isDaylight ? 'bg-white/40' : 'bg-black/20';
    const inputBg = isDaylight ? 'bg-black/5 focus:bg-black/10' : 'bg-white/5 focus:bg-white/10';
    /** 緊湊檔頁籤選單裡未選中的項（桌面檔的膠囊在 Grid3DHomeTabs 裡自帶同樣的配色）。 */
    const navPillInactiveText = isDaylight ? 'text-black/60 hover:text-black' : 'text-white/60 hover:text-white';

    const bottomPadding = currentTrack ? 'pb-28 md:pb-32' : '';

    const focusActiveSlider = () => {
        requestAnimationFrame(() => {
            gridRootRef.current
                ?.querySelector<HTMLElement>('[data-grid3d-slider]')
                ?.focus({ preventScroll: true });
        });
    };

    // Tab / Shift+Tab 在可用頁籤之間迴圈，切完把焦點交回海報軌道，和點膠囊一樣。
    // Tab / Shift+Tab includes contributed pages; opening one hands keyboard focus to its own navigation.
    // Its host disables this native surface while the page is open, so subsequent Tab stays inside the page.
    const navigationTabs = [
        ...homeTabs.map(tab => ({ id: tab.key, enabled: !tab.disabledReason, select: () => {
            setHomeViewTab(tab.key);
            focusActiveSlider();
        } })),
        ...(props.extraTabs ?? []).map(tab => ({ ...tab, enabled: true })),
    ];
    // 一級那一排：點一個組去它記住的那一頁（線上組是上次停的那一頁）。
    const selectHomeTab = (tab: LibraryHomeTabKey) => {
        setHomeViewTab(tab);
        focusActiveSlider();
    };
    const selectHomeGroup = (group: LibraryHomeGroupView) => {
        if (group.target) selectHomeTab(group.target);
    };
    // 「設定 → 音源」只在桌面版有。
    const openSourceSettings = window.electron ? () => openSettings('options', 'sources', null, 'sourceList') : undefined;
    // 一個音源都沒啟用時沒有二級頁籤可言（頁都是空的），只留「去啟用音源」那塊提示。
    const onlineTabs = noOnlineSources ? [] : buildOnlineGridTabs(onlineGroup, homeViewTab, selectHomeTab);
    const onlineTabsLabel = t('home.onlineTabsLabel', { source: onlineGroup?.label ?? '' });

    useGrid3DTabKeys({
        isActive: isInteractive,
        onCycleTab: delta => {
            const next = cycleIndex(navigationTabs, navigationTabs.findIndex(tab => tab.id === homeViewTab), delta, tab => tab.enabled);
            if (next < 0 || navigationTabs[next].id === homeViewTab) return;
            // 鍵盤迴圈換頁籤時把緊湊檔選單也收起：不然它會浮在已經換過的頁面上。
            setIsCompactTabsOpen(false);
            navigationTabs[next].select();
        },
    });

    return (
        <div
            ref={gridRootRef}
            data-ponder-page-scope="grid-page"
            className={`relative w-full h-full flex flex-col font-sans overflow-hidden ${mainBg} pointer-events-auto backdrop-blur-sm ${bottomPadding}`}
        >

            {/* Main Header Container (Fades out when sliding/interacting) */}
            <div className="transition-opacity duration-300 ease-in-out z-20 opacity-100 select-none">
                {/* 頁頭是道推拉門：緊湊檔點開搜尋時，整排按鈕向左滑出，搜尋框從右邊滑進來佔滿整條頁頭；
                    收起時兩邊各自滑回。進出都只做 transform——不給祖先加 opacity 或 filter，那會把
                    backdrop-filter 的取樣根截斷在容器裡。這一層橫著裁切：滑出去的兩層由它收掉，
                    縱向不裁：掃庫進度氣泡是往下彈的，要留它出去。 */}
                <div className="relative overflow-x-clip">
                {/* 縱向留白兩檔一致，按桌面檔：上內邊距一直是 32px（p-8 的縱向那半）。
                    兩檔都用三等分：兩側各佔一份剩餘寬度，中間那一塊恰好落在頁面正中。
                    桌面檔中間是頁籤膠囊；緊湊檔頁簽收進了左側選單，中間放當前頁籤的名字，
                    換頁籤、加頁籤都不會讓它偏。
                    中間這一塊是 auto 寬、不參與伸縮：視窗再窄也不壓它，先讓兩邊讓出位置。
                    橫向在窄視窗收窄到 16px；視窗很窄時只收每個頁籤的左右內邊距。 */}
                <div
                    className="items-center w-full max-w-7xl mx-auto px-4 md:px-8 py-8 transition-transform duration-300 ease-out grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
                    style={{ transform: isCompact && isCompactSearchOpen ? 'translateX(-100%)' : 'translateX(0)' }}
                >
                    {/* Left title and settings */}
                    <div className="flex min-w-0 items-center justify-start">
                        {/* 緊湊檔（視窗窄於 960）頁頭一行放不下五顆膠囊，Folia 標題讓位給它們，頁籤也收成
                            最左側的一顆選單按鈕：這裡留下選單、設定與佇列拼貼。桌面檔照舊。 */}
                        {!isCompact && (
                            <h1 className="text-2xl font-bold tracking-tight opacity-90 flex items-center gap-3">
                                Folia
                            </h1>
                        )}
                        {isCompact && (
                            <div className="relative mr-1" data-home-tabs-menu>
                                <button
                                    ref={compactTabsButtonRef}
                                    type="button"
                                    onClick={() => setIsCompactTabsOpen(open => !open)}
                                    title={t('home.navMenu')}
                                    aria-label={t('home.navMenu')}
                                    aria-expanded={isCompactTabsOpen}
                                    aria-haspopup="true"
                                    data-testid="home-tabs-menu-toggle"
                                    className={`relative flex shrink-0 items-center justify-center rounded-full p-2 transition-all ${isCompactTabsOpen ? 'bg-white/10 opacity-100' : 'opacity-40 hover:bg-white/10 hover:opacity-100'}`}
                                >
                                    <Menu size={20} style={{ color: 'var(--text-primary)' }} />
                                </button>
                                <AnimatePresence>
                                    {isCompactTabsOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -6 }}
                                            transition={{ duration: 0.16 }}
                                            data-testid="home-tabs-menu"
                                            className="absolute left-0 top-full z-40 mt-2 max-h-[calc(100vh-6rem)] w-56 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border p-1.5 shadow-xl backdrop-blur-2xl theme-glass-panel"
                                        >
                                            {/* 選單裡是一級頁籤（組），和桌面檔的膠囊一致；點一個組去它記住的那一頁。 */}
                                            {homeGroups.map(group => (
                                                <button
                                                    key={group.key}
                                                    type="button"
                                                    disabled={group.target === null}
                                                    title={group.disabledReason || group.label}
                                                    aria-label={group.disabledReason || group.label}
                                                    aria-current={group.active ? 'page' : undefined}
                                                    onClick={() => {
                                                        selectHomeGroup(group);
                                                        setIsCompactTabsOpen(false);
                                                    }}
                                                    className={`flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${group.active
                                                        ? (isDaylight ? 'bg-black/10 text-black' : 'bg-white/15 text-white')
                                                        : navPillInactiveText}`}
                                                >
                                                    <span className="min-w-0 flex-1 truncate">{group.label}</span>
                                                    {group.active && (
                                                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${isDaylight ? 'bg-black/70' : 'bg-white/80'}`} />
                                                    )}
                                                </button>
                                            ))}
                                            {props.extraTabs?.map(tab => (
                                                <button
                                                    key={tab.id}
                                                    type="button"
                                                    onClick={() => {
                                                        tab.select();
                                                        setIsCompactTabsOpen(false);
                                                    }}
                                                    className={`flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${navPillInactiveText}`}
                                                >
                                                    <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                                                </button>
                                            ))}
                                            {stageEnabled && (
                                                <button
                                                    type="button"
                                                    data-stage-active={stageIsActive ? 'true' : 'false'}
                                                    onClick={() => {
                                                        onOpenStagePlayer?.();
                                                        setIsCompactTabsOpen(false);
                                                    }}
                                                    className={`flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${navPillInactiveText}`}
                                                >
                                                    <span className="min-w-0 flex-1 truncate">{t('home.stage')}</span>
                                                </button>
                                            )}
                                            {/* 佇列拼貼（探索頁上是探索拼貼）在緊湊檔從頁頭那格圖示收進這裡，
                                                條件與那顆圖示一致：只看有沒有東西可鋪。 */}
                                            {onOpenLattice && (opensExploreWall ? hasExploreWall : currentTrack) && (
                                                <button
                                                    type="button"
                                                    data-testid="home-lattice-pill"
                                                    onClick={() => {
                                                        onOpenLattice(opensExploreWall ? 'explore' : 'queue');
                                                        setIsCompactTabsOpen(false);
                                                    }}
                                                    className={`flex w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${navPillInactiveText}`}
                                                >
                                                    <span className="min-w-0 flex-1 truncate">{t(opensExploreWall ? 'home.latticeExplore' : 'home.lattice')}</span>
                                                </button>
                                            )}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        )}
                        <button
                            onClick={() => onOpenSettings?.('help')}
                            className={`relative flex items-center gap-1.5 p-2 rounded-full hover:bg-white/10 transition-all ${isCompact ? '' : 'ml-4'} ${showUpdateIndicator
                                    ? 'opacity-90 hover:opacity-100'
                                    : 'opacity-40 hover:opacity-100'
                                }`}
                            title={t('ui.options')}
                        >
                            <Settings size={20} style={{ color: 'var(--text-primary)' }} />
                            {showUpdateIndicator && (
                                <span className="text-[10px] font-medium text-zinc-800 dark:text-zinc-200 opacity-80 whitespace-nowrap bg-zinc-200/50 dark:bg-white/10 px-2 py-0.5 rounded-md">
                                    {t('options.updateAvailable')}
                                </span>
                            )}
                        </button>
                        {scanProgress?.active && (
                            <div
                                className="relative ml-3"
                                onMouseEnter={() => setScanDetailsExpanded(true)}
                                onMouseLeave={() => setScanDetailsExpanded(false)}
                            >
                                <button
                                    onClick={() => setScanDetailsExpanded(prev => !prev)}
                                    className="relative rounded-full p-px transition-all"
                                    style={{
                                        background: `conic-gradient(from -90deg, ${isDaylight ? (theme?.accentColor || 'rgba(17,24,39,0.92)') : 'rgba(255,255,255,0.98)'} 0deg ${scanProgressPercent * 3.6}deg, ${isDaylight ? 'rgba(24,24,27,0.16)' : 'rgba(255,255,255,0.14)'} ${scanProgressPercent * 3.6}deg 360deg)`,
                                        borderRadius: '999px'
                                    }}
                                    title={t('options.scanProgress')}
                                >
                                    <div
                                        className={`relative flex items-center justify-center min-w-[56px] h-7 px-2.5 rounded-full backdrop-blur-md ${isDaylight ? 'bg-white/95 text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]' : 'bg-zinc-950/92 text-zinc-100'
                                            }`}
                                    >
                                        <span className="relative z-10 text-[10px] font-semibold tabular-nums leading-none">
                                            {scanProgressPercent}%
                                        </span>
                                    </div>
                                </button>
                                <AnimatePresence>
                                    {scanDetailsExpanded && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -6 }}
                                            className={`absolute left-0 top-full mt-2 w-72 p-4 rounded-2xl border backdrop-blur-xl shadow-xl ${isDaylight ? 'bg-white/85 border-black/10 text-zinc-800' : 'bg-black/60 border-white/10 text-zinc-100'
                                                }`}
                                        >
                                            <div className="text-sm font-semibold truncate">
                                                {t('options.scanningFolder', { folderName: scanProgress.folderName })}
                                            </div>
                                            <div className={`text-xs mt-1 ${isDaylight ? 'text-zinc-600' : 'text-zinc-300/70'}`}>
                                                {t('options.scanProgressDesc')}
                                            </div>
                                            <div className="mt-3 flex items-center justify-between text-xs font-mono">
                                                <span>{t('ui.progress')}</span>
                                                <span>{Math.min(scanProgress.completedSongs, scanProgress.totalSongs)} / {scanProgress.totalSongs}</span>
                                            </div>
                                            <div className={`mt-2 w-full h-2 rounded-full overflow-hidden ${isDaylight ? 'bg-black/10' : 'bg-white/10'}`}>
                                                <div
                                                    className="h-full rounded-full transition-[width] duration-300 ease-out"
                                                    style={{
                                                        width: `${scanProgress.totalSongs > 0 ? (scanProgress.completedSongs / scanProgress.totalSongs) * 100 : 0}%`,
                                                        backgroundColor: theme?.accentColor || 'var(--text-primary)'
                                                    }}
                                                />
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        )}
                    </div>

                    {/* Center Tab Switcher：桌面檔是首頁兩級頁籤的一級那一排（Grid3DHomeTabs）；緊湊檔頁簽收進左側的選單按鈕，
                        這裡改放當前一級頁籤（組）的名字，照樣落在頁面正中——收起選單也看得出自己在哪一組；二級頁籤仍在下面的小膠囊裡。
                        膠囊的寬度永遠是它自身的內容寬度（shrink-0）：視窗再窄也不壓它，先讓兩側讓位。頁簽名太長（譯文）時截斷，不把兩側擠沒。 */}
                    <div className="flex shrink-0 justify-center">
                        {isCompact ? (
                            <h1
                                data-testid="home-compact-tab-title"
                                className="relative max-w-[min(50vw,20rem)] text-2xl font-bold tracking-tight opacity-90"
                            >
                                {/* 換頁籤時舊名字往上淡出、新名字從下面淡入；mode="wait" 讓兩者不疊在一起。
                                    initial={false}：首次掛載和進緊湊檔那一下直接顯示，不播入場。 */}
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span
                                        key={compactTabTitle}
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        transition={{ duration: 0.16, ease: 'easeOut' }}
                                        className="block truncate"
                                    >
                                        {compactTabTitle}
                                    </motion.span>
                                </AnimatePresence>
                            </h1>
                        ) : (
                            <Grid3DHomeTabs
                                groups={homeGroups}
                                onSelectGroup={selectHomeGroup}
                                extraTabs={props.extraTabs}
                                isDaylight={isDaylight}
                                stage={{ enabled: stageEnabled, active: stageIsActive, open: onOpenStagePlayer }}
                                lattice={onOpenLattice && (opensExploreWall ? hasExploreWall : currentTrack)
                                    ? { explore: opensExploreWall, open: () => onOpenLattice(opensExploreWall ? 'explore' : 'queue') }
                                    : null}
                            />
                        )}
                    </div>

                    {/* Right Search Bar */}
                    <div className="flex min-w-0 items-center justify-end">
                        {isCompact ? (
                            // 緊湊檔收著的時候這裡只有一顆圓鈕：點開之後整條頁頭交給搜尋層（見下面），
                            // 這一排按鈕一起向左滑出去。
                            <button
                                type="button"
                                onClick={() => {
                                    setIsCompactTabsOpen(false);
                                    setIsCompactSearchOpen(open => !open);
                                }}
                                data-home-search-layer
                                title={t('home.searchButton')}
                                aria-label={t('home.searchButton')}
                                aria-expanded={isCompactSearchOpen}
                                data-testid="home-search-toggle"
                                className={`relative flex shrink-0 items-center justify-center p-2 rounded-full hover:bg-white/10 transition-all ${isSearchingActive ? 'opacity-90' : 'opacity-40 hover:opacity-100'}`}
                            >
                                {isSearchingActive
                                    ? <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-primary)' }} />
                                    : <Search size={20} style={{ color: 'var(--text-primary)' }} />}
                            </button>
                        ) : (
                        <form
                            onSubmit={handleSearch}
                            data-home-search-layer
                            className="relative w-full transition-all md:w-56 focus-within:md:w-72"
                            onBlur={event => {
                                // 焦點離開整塊（連面板一起）才收起，點到面板裡的標籤不算離開。
                                if (!event.currentTarget.contains(event.relatedTarget)) {
                                    setIsSearchHistoryOpen(false);
                                }
                            }}
                        >
                            {isSearchingActive ? (
                                <Loader2 className="absolute left-3 top-1/2 w-4 h-4 animate-spin opacity-40 -mt-2" />
                            ) : (
                                <Search
                                    className="absolute left-3 top-1/2 -translate-y-1/2 opacity-40 w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity"
                                    onClick={() => handleSearch()}
                                />
                            )}
                            <input
                                ref={searchInputRef}
                                type="text"
                                placeholder={homeViewTab === 'local' ? t('home.searchLocal') : homeViewTab === 'navidrome' ? t('home.searchNavidrome') : t('home.searchDatabase')}
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                onFocus={() => setIsSearchHistoryOpen(true)}
                                onKeyDown={event => {
                                    if (event.key === 'Escape' && isSearchHistoryOpen) {
                                        event.stopPropagation();
                                        setIsSearchHistoryOpen(false);
                                    }
                                }}
                                aria-expanded={isSearchHistoryOpen && searchHistory.length > 0}
                                aria-controls="home-search-history"
                                className={`w-full ${inputBg} border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-white/20 transition-all placeholder:text-current placeholder:opacity-40 select-text`}
                                style={{ color: 'var(--text-primary)' }}
                            />
                            <AnimatePresence>
                                {isSearchHistoryOpen && searchHistory.length > 0 && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -6 }}
                                        transition={{ duration: 0.16 }}
                                        className="absolute right-0 top-full z-40 mt-2"
                                    >
                                        <HomeSearchHistory
                                            items={searchHistory}
                                            onPick={item => {
                                                setSearchQuery(item);
                                                void runSearch(item);
                                            }}
                                            onRemove={forgetSearchHistoryQuery}
                                            onClear={clearSearchHistory}
                                            isDaylight={isDaylight}
                                        />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </form>
                        )}
                    </div>
                </div>

                {/* 緊湊檔展開的搜尋：從右邊滑進來佔滿整條頁頭（左右 padding 與頁頭一致，所以貼齊兩側；
                    頁頭是 px-4 md:px-8，這裡跟著走同一條斷點，768–959 之間才不會被拉回 px-4）。
                    收起時滑回右邊，同時斷掉指標與焦點；輸入框裡的字留著，下次展開接著改。 */}
                {isCompact && (
                    <div
                        className="absolute inset-0 flex items-center px-4 md:px-8 transition-transform duration-300 ease-out"
                        style={{
                            transform: isCompactSearchOpen ? 'translateX(0)' : 'translateX(100%)',
                            pointerEvents: isCompactSearchOpen ? 'auto' : 'none',
                        }}
                        aria-hidden={!isCompactSearchOpen}
                        inert={!isCompactSearchOpen}
                    >
                        <form
                            onSubmit={handleSearch}
                            data-home-search-layer
                            className={`relative h-10 w-full rounded-full ${inputBg} border border-white/10`}
                        >
                            {isSearchingActive ? (
                                <Loader2 className="absolute left-3 top-1/2 w-4 h-4 animate-spin opacity-40 -mt-2" />
                            ) : (
                                <Search
                                    className="absolute left-3 top-1/2 -translate-y-1/2 opacity-40 w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity"
                                    onClick={() => handleSearch()}
                                />
                            )}
                            <input
                                ref={searchInputRef}
                                type="text"
                                placeholder={homeViewTab === 'local' ? t('home.searchLocal') : homeViewTab === 'navidrome' ? t('home.searchNavidrome') : t('home.searchDatabase')}
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                onFocus={() => setIsSearchHistoryOpen(true)}
                                onKeyDown={event => {
                                    // Esc 先收搜尋歷史（沒有歷史可收就不用先按一下）；歷史收著時才收起整條
                                    // 搜尋層。輸入框裡的字留著，下次展開接著改。
                                    if (event.key !== 'Escape') return;
                                    event.stopPropagation();
                                    if (isSearchHistoryOpen && searchHistory.length > 0) {
                                        setIsSearchHistoryOpen(false);
                                        return;
                                    }
                                    setIsCompactSearchOpen(false);
                                    searchInputRef.current?.blur();
                                }}
                                aria-expanded={isSearchHistoryOpen && searchHistory.length > 0}
                                aria-controls="home-search-history"
                                className="h-10 w-full rounded-full py-2 pl-10 pr-10 text-sm focus:outline-none transition-all placeholder:text-current placeholder:opacity-40 select-text"
                                style={{ color: 'var(--text-primary)' }}
                            />
                            {/* 收起：打完字（或改到一半）不想搜了就按這個，輸入框跟著滑回右邊。 */}
                            <button
                                type="button"
                                onClick={() => {
                                    setIsCompactSearchOpen(false);
                                    setIsSearchHistoryOpen(false);
                                    searchInputRef.current?.blur();
                                }}
                                title={t('home.searchClose')}
                                aria-label={t('home.searchClose')}
                                className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full transition-colors hover:bg-white/15"
                            >
                                <X size={14} style={{ color: 'var(--text-primary)' }} />
                            </button>
                            <AnimatePresence>
                                {isSearchHistoryOpen && searchHistory.length > 0 && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -6 }}
                                        transition={{ duration: 0.16 }}
                                        className="absolute inset-x-0 top-full z-40 mt-2"
                                    >
                                        <HomeSearchHistory
                                            items={searchHistory}
                                            onPick={item => {
                                                setSearchQuery(item);
                                                void runSearch(item);
                                            }}
                                            onRemove={forgetSearchHistoryQuery}
                                            onClear={clearSearchHistory}
                                            isDaylight={isDaylight}
                                            stretch
                                        />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </form>
                    </div>
                )}
                </div>
            </div>

            {/* Desktop Canvas Surface */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center relative">
                {/* 沒有卡片列表的線上頁（探索、未登入、無賬戶、沒有音源）：二級頁簽單獨畫在同一個位置。 */}
                {isOnlineTab && !showOnlineList && (
                    <OnlineGridTabsRow tabs={onlineTabs} isDaylight={isDaylight} label={onlineTabsLabel} />
                )}
                {homeViewTab === 'folia' ? (
                    // Folia 組：聚合歌單的卡片（不設二級頁籤）；新建、排序、匯入、開啟速記簿在右上角。
                    <div className="w-full h-full flex-1" data-testid="home-folia">
                        <FoliaGrid3DView
                            playlists={localPlaylists}
                            localSongs={localSongs}
                            focusedIndex={localMusicState.focusedPlaylistIndex}
                            setFocusedIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedPlaylistIndex: index }))}
                            homeActions={homeActions}
                            directoryKey={directoryKey}
                            theme={theme}
                            isDaylight={isDaylight}
                            isInteractive={isInteractive}
                            hasFloatingPlayer={Boolean(currentTrack)}
                            onOpenGridView={onOpenGridView}
                            declaredHomeActions={declaredActions}
                        />
                    </div>
                ) : isOnlineTab && noOnlineSources ? (
                    <HomeNoticePanel
                        testId="home-no-sources"
                        icon={Cable}
                        title={t('home.noSourcesTitle')}
                        body={t('home.noSourcesBody')}
                        isDaylight={isDaylight}
                        action={openSourceSettings ? { label: t('home.noSourcesAction'), icon: Cable, run: openSourceSettings } : undefined}
                    />
                ) : isOnlineTab && activeAccountView === 'accountless' ? (
                    <OnlineProviderAccountlessPanel
                        providerLabel={activeProviderLabel}
                        isDaylight={isDaylight}
                        onSearch={() => {
                            // 緊湊檔的搜尋層收起時是 inert 的，直接 focus() 不生效（點了像沒反應）：
                            // 先把它展開，展開後的 effect 會在下一幀把焦點交給輸入框。
                            if (isCompact) {
                                setIsCompactSearchOpen(true);
                                return;
                            }
                            searchInputRef.current?.focus();
                        }}
                    />
                ) : isOnlineTab && activeAccountView === 'resolving' ? (
                    <div className="flex flex-1 w-full items-center justify-center" aria-busy="true">
                        <Loader2 className="animate-spin opacity-30" size={28} />
                    </div>
                ) : isOnlineTab && activeAccountView === 'guest' ? (
                    // One button: it opens the sign-in window, where the platform is chosen.
                    <HomeLoginPanel account={account} />
                ) : homeViewTab === 'explore' ? (
                    online.canUseExplore && (
                        <ExploreSurface
                            // Another platform or account starts from its own: how far a section was opened is not carried over.
                            key={`${activeProviderId}:${activeUser?.id ?? ''}`}
                            providerId={activeProviderId}
                            accountId={String(activeUser?.id ?? '')}
                            scope={`${activeUser?.id ?? ''}:${i18n.language}`}
                            onPlaySong={(song, queue) => onPlaySong(song, queue, false)}
                            onOpenCollection={collection => onOpenGridView?.(createOnlineGridViewCollection(collection, activeProviderId))}
                        />
                    )
                ) : showOnlineList ? (
                    <DesktopGrid3DSurface
                        focusMemoryScope={JSON.stringify(['online', activeProviderId, activeUser?.id ?? null, homeViewTab])}
                        title={onlineList.title}
                        mapButtonLabel={t('home.allAlbums')}
                        items={onlineList.items}
                        focusedIndex={focusedIndex}
                        onFocusedIndexChange={setFocusedIndex}
                        onSelect={item => handleSelectCollectionCard(item as LibraryHomeCard)}
                        isLoading={onlineList.isLoading}
                        emptyMessage={onlineList.emptyMessage}
                        theme={theme}
                        isDaylight={isDaylight}
                        isInteractive={isInteractive}
                        hasFloatingPlayer={Boolean(currentTrack)}
                        playlistVisibilityScope={hiddenScope}
                        directoryKey={directoryKey}
                        declaredHomeActions={declaredActions}
                        tabs={onlineTabs}
                        tabsLabel={onlineTabsLabel}
                    />
                ) : homeViewTab === 'local' ? (
                    <div className="w-full h-full flex-1">
                        <LocalGrid3DView
                            localSongs={localSongs}
                            localLibraryCatalog={localLibraryCatalog}
                            activeRow={localMusicState.activeRow}
                            setActiveRow={(row) => setLocalMusicState(prev => ({ ...prev, activeRow: row }))}
                            focusedFolderIndex={localMusicState.focusedFolderIndex}
                            setFocusedFolderIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedFolderIndex: index }))}
                            focusedAlbumIndex={localMusicState.focusedAlbumIndex}
                            setFocusedAlbumIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedAlbumIndex: index }))}
                            focusedArtistIndex={localMusicState.focusedArtistIndex}
                            setFocusedArtistIndex={(index) => setLocalMusicState(prev => ({ ...prev, focusedArtistIndex: index }))}
                            homeActions={homeActions}
                            directoryTreesResource={homeResources.localDirectoryTrees}
                            directoryKey={directoryKey}
                            theme={theme}
                            isDaylight={isDaylight}
                            isInteractive={isInteractive}
                            hasFloatingPlayer={Boolean(currentTrack)}
                            onOpenGridView={onOpenGridView}
                            directoryActions={directoryActions}
                            declaredHomeActions={declaredActions}
                        />
                    </div>
                ) : (
                    <div className="w-full h-full flex-1">
                        <NavidromeGrid3DView
                            theme={theme}
                            isDaylight={isDaylight}
                            isInteractive={isInteractive}
                            focusedAlbumIndex={navidromeFocusedAlbumIndex}
                            setFocusedAlbumIndex={setNavidromeFocusedAlbumIndex ?? (() => { })}
                            hasFloatingPlayer={Boolean(currentTrack)}
                            homeActions={homeActions}
                            overview={homeResources.navidromeOverview}
                            directoryKey={directoryKey}
                            declaredHomeActions={declaredActions}
                            onOpenSettings={() => onOpenSettings?.('help')}
                            onOpenGridView={onOpenGridView}
                        />
                    </div>
                )}
            </div>

            {/* The active account and the way back to the player; the sign-in window opens from it. */}
            <SwitcherPill account={account} onBackToPlayer={onBackToPlayer} />

        </div>
    );
};

export default Grid3D;
