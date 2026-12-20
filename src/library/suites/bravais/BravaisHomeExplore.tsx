import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import type { SongResult } from '../../../types';
import type { OmniExploreSection, OnlineProviderId } from '../../../types/onlineMusic';
import type { LibraryCollectionDescriptor } from '../../core/collection/collection.contract';
import type { LibraryHomeOnlineSource } from '../../core/home/homeModel.contract';
import type { LibraryAccountController } from '../../core/account/account.contract';
import type { LibraryDeclaredActions } from '../../core/suite/suite.contract';
import type { LibraryPlaybackPort } from '../../core/shared/ports.contract';
import { explorePageKey, useExploreFeedStore } from '../../../stores/useExploreFeedStore';
import { useExploreWall } from '../../../components/app/lattice/useExploreWall';
import { listenedSongsOf, readOwnExploreSections } from '../../../components/app/home/explore/ownSections';
import { recordSetRightTimes, watchRecentPlays } from '../../../components/app/home/explore/recentPlays';
import { createOnlineGridViewCollection } from '../../../components/app/home/gridViewCollectionAdapters';
import { isSongUnavailable } from '../../../services/onlineMusic/songAvailability';
import type { BravaisLayer, BravaisSeamModel } from './bravaisLayer';
import type { BravaisHomeEntry, BravaisHomeTool } from './bravaisHomeModels';
import { openRecommendationPreferences, useRecommendationPreferencesEntry } from '../../../components/recommendationPreferences/recommendationPreferencesEntry';
import { projectExploreHeadings, projectExploreItems } from './bravaisExploreProjection';
import type { BravaisHomeChrome } from './useBravaisHomeChrome';
import { useBravaisHomeAccount } from './useBravaisHomeAccount';
import { useBravaisLayerRegistration } from './useBravaisLayerRegistration';
import { availableLocalTabLabel, onlineWallHint } from './bravaisEmptyWallHint';

// src/library/suites/bravais/BravaisHomeExplore.tsx
// 探索頁籤（設計稿 §10.5 之外的第六個頁籤）：牆本身就是拼貼，所以不另畫一面拼貼——探索頁的條目直接鋪在 bravais 的牆上，
// 排法與網格的探索拼貼（「探索牆」）完全相同：同一份資料（useExploreFeedStore，經 lattice 的 useExploreWall：去重、順序、
// 讀後續 section 的規則都是它的），同一個版面（層帶上 sections，牆按探索形狀鋪，見 bravaisWallShape）。
// - 開啟：集合（歌單 / 專輯 / 歌手 / 混音）與網格的探索頁一樣交給宿主（onOpenGridView），bravais 照常從被點的那張推一層
//   集合牆；歌曲點了展開聚焦卡，播放時與網格一樣連同它所在 section 的歌曲一起放。
// - 歌曲磁貼與聚焦卡右上角懸浮的「加入速記簿」「收藏到歌單」（explore-collect / explore-save-to-playlist，走首頁的
//   播放埠）：速記簿裡的出處是「探索 · section 標題」。
// - 本機的兩組（最近播放、再聽一次，ownSections）排在平臺的 section 前面，和網格的探索頁一樣；網格的探索牆不放它們。
//   這兩組是快照：進頁籤時（換平臺、賬戶、語言就是另一頁，也算進頁籤）與「換一批」時各讀一次，之後放歌不跟著變，牆不在聽歌時重排；
//   只有播放記錄被糾正（舊的 MV 記錄換成正式版）時再讀一次。
// - 縫：標題與麵包屑是「探索」，後設資料行是平臺；讀取中 / 讀不到 / 空頁的說明進狀態行（牆上有本機的兩組時照樣說）；
//   「⋯」裡有「換一批」。平臺聲明瞭探索頁的偏好入口時，縫中段（直達入口那一列，線上頁籤原本是空的）多一個「偏好設定」。
// - 賬戶：與另外幾個線上頁籤同一套（未登入、解析中時牆空著，縫裡說原因；未登入時牆面上有背景說明，bravaisEmptyWallHint）。
// - 設定「首頁只用有限牆」不管探索頁：探索頁按 section 鋪的版面本身就是按塊重複的（bravaisWallShape 的探索形狀），
//   沒有按 rank 排的有限版面，層照舊是無限拼貼。
// 這個元件只渲染 null。

const NO_KEYS: ReadonlySet<string> = new Set();
const NO_SECTIONS: OmniExploreSection[] = [];
// 牆上一塊地放一組的至多 13 張（exploreLayout），最近播放七天能有幾百首，會把平臺的推薦擠到很遠：本機每組只上前 30 首
// （再聽一次本來就最多 30 首）。
const OWN_SONGS_ON_WALL = 30;

type OwnSnapshot = { key: string | null; sections: OmniExploreSection[] };

// 本機兩組的快照：`key` 是這一頁的頁鍵，頁籤沒開（未登入等）時為 null，什麼也不讀。
const snapshotOwnSections = (key: string | null, providerId: OnlineProviderId, accountId: string, t: (key: string) => string): OwnSnapshot => ({
    key,
    sections: key === null ? NO_SECTIONS : readOwnExploreSections(providerId, accountId, t).map(section => (
        section.items.length > OWN_SONGS_ON_WALL ? { ...section, items: section.items.slice(0, OWN_SONGS_ON_WALL) } : section
    )),
});

const BravaisHomeExplore: React.FC<{
    chrome: BravaisHomeChrome;
    online: LibraryHomeOnlineSource;
    account: LibraryAccountController;
    isInteractive: boolean;
    declaredActions: LibraryDeclaredActions;
    playback: LibraryPlaybackPort;
    onPlaySong: (song: SongResult, queue: SongResult[], isFmCall?: boolean) => void;
    onOpenGridView: (collection: LibraryCollectionDescriptor) => void;
}> = ({ chrome, online, account: accountController, isInteractive, declaredActions, playback, onPlaySong, onOpenGridView }) => {
    const { t, i18n } = useTranslation();
    const isOn = online.accountView === 'authenticated' && online.canUseExplore;
    const providerId = online.providerId as OnlineProviderId;
    const accountId = String(online.user?.id ?? '');
    // 與網格的探索頁（ExploreSurface）同一個頁鍵：換平臺、賬戶或語言就是另一頁。
    const key = explorePageKey(providerId, accountId, i18n.language);
    const keptKey = useExploreFeedStore(state => state.key);
    useEffect(() => {
        if (isOn) useExploreFeedStore.getState().show(key, listenedSongsOf(providerId, accountId));
    }, [accountId, isOn, keptKey, key, providerId]);
    const feed = useExploreFeedStore(state => (isOn && state.key === key ? state.feed : null));
    // 換了一頁（或頁籤剛開）就重讀快照；在渲染裡換，不讓牆先按上一頁的快照鋪一次。播放記錄被糾正（舊的 MV 記錄換成正式版，
    // 見 ownSections 的 setRightOnce）也重讀：糾正要問平臺，在頁籤開啟之後才到。
    const setRightTimes = useSyncExternalStore(watchRecentPlays, recordSetRightTimes);
    const ownKey = isOn ? `${key}#${setRightTimes}` : null;
    const [own, setOwn] = useState(() => snapshotOwnSections(ownKey, providerId, accountId, t));
    if (own.key !== ownKey) setOwn(snapshotOwnSections(ownKey, providerId, accountId, t));
    const wall = useExploreWall({
        isOn,
        currentSong: null,
        providerId: isOn ? providerId : undefined,
        accountId,
        pageKey: key,
        ownSections: own.sections,
    });
    const { refresh: refreshPage } = wall;
    // 「換一批」：快照一起重讀。牆在換一批的回答到之前留著現在的條目（handedEntriesOf），新快照和新一批一起上牆。
    const refresh = useCallback(() => {
        setOwn(snapshotOwnSections(ownKey, providerId, accountId, t));
        refreshPage();
    }, [accountId, ownKey, providerId, refreshPage, t]);

    const items = useMemo(() => projectExploreItems(wall.tiles), [wall.tiles]);
    const headings = useMemo(() => projectExploreHeadings(wall.sections, t), [t, wall.sections]);
    const shape = useMemo(() => (wall.sections.length > 0 ? { kind: 'explore' as const, sections: wall.sections, headings } : undefined), [headings, wall.sections]);

    const latest = useRef({ tiles: wall.tiles, onPlaySong, onOpenGridView, providerId, declaredActions, playback, t });
    latest.current = { tiles: wall.tiles, onPlaySong, onOpenGridView, providerId, declaredActions, playback, t };
    const onOpenItem = useCallback((itemKey: string) => {
        const { tiles, onOpenGridView: open, providerId: provider } = latest.current;
        const tile = tiles.find(candidate => candidate.id === itemKey);
        if (tile?.kind === 'collection') open(createOnlineGridViewCollection(tile.collection, provider));
    }, []);
    const onPlayItem = useCallback((itemKey: string) => {
        const { tiles, onPlaySong: play } = latest.current;
        const tile = tiles.find(candidate => candidate.id === itemKey);
        if (tile?.kind === 'song') play(tile.song, tile.queue ?? [tile.song], false);
    }, []);
    // 懸浮的兩顆：回撥身份穩定，執行時讀最新的條目、宣告與埠（層描述不因它們換身份）。
    const quickActions = useMemo(() => {
        // 下架的歌（磁貼不帶 unavailable，在這裡擋）不給：與搜尋頁、集合頁一致。
        const songTileOf = (itemKey: string) => {
            const tile = latest.current.tiles.find(candidate => candidate.id === itemKey);
            return tile?.kind === 'song' && !isSongUnavailable(tile.song) ? tile : undefined;
        };
        const declared = (action: 'explore-collect' | 'explore-save-to-playlist') => latest.current.declaredActions.actions.includes(action);
        return {
            canCollectItem: (itemKey: string) => Boolean(songTileOf(itemKey) && declared('explore-collect') && latest.current.playback.collectTracks),
            onCollectItem: (itemKey: string) => {
                const tile = songTileOf(itemKey);
                if (!tile || !declared('explore-collect')) return;
                const { t: translate } = latest.current;
                const label = tile.heading
                    ? translate('scratchpad.originExploreSection', { section: tile.heading })
                    : translate('home.explore');
                latest.current.playback.collectTracks?.([tile.song], { label });
            },
            canSaveItemToPlaylist: (itemKey: string) => {
                const tile = songTileOf(itemKey);
                const { playback: port } = latest.current;
                return Boolean(tile && declared('explore-save-to-playlist') && port.pickPlaylistFor && port.canPickPlaylistFor?.(tile.song));
            },
            onSaveItemToPlaylist: (itemKey: string) => {
                const tile = songTileOf(itemKey);
                const { playback: port } = latest.current;
                if (tile && declared('explore-save-to-playlist') && port.canPickPlaylistFor?.(tile.song)) port.pickPlaylistFor?.([tile.song]);
            },
        };
    }, []);

    const accountSeam = useBravaisHomeAccount(accountController, online);
    const status = online.accountView === 'guest'
        ? (online.needsRelogin ? t('status.loginExpired') : undefined)
        : online.accountView === 'resolving'
            ? t('home.loadingLibrary')
            // 無賬戶的平臺：與網格對同一狀態的說法相同（OnlineProviderAccountlessPanel 的標題）。
            : online.accountView === 'accountless'
                ? t('home.accountlessTitle', { provider: online.providerLabel })
                // 平臺這一頁的狀態：牆上只有本機的兩組時也要說（和網格探索頁在兩組下面說一樣），空頁只在牆上什麼也沒有時說。
                : !feed || feed.status === 'loading'
                    ? t('playlist.loading')
                    : feed.status === 'error'
                        ? t('home.exploreFailed')
                        : items.length > 0 ? undefined : t('home.exploreEmpty');
    const refreshTool = useMemo<BravaisHomeTool | null>(() => (isOn ? {
        id: 'refresh-explore',
        label: t('home.exploreRefresh'),
        disabled: !wall.canRefresh,
        busy: wall.isRefreshing,
        run: refresh,
    } : null), [isOn, refresh, t, wall.canRefresh, wall.isRefreshing]);
    const tools = useMemo<BravaisHomeTool[]>(() => [
        chrome.searchTool,
        ...(refreshTool ? [refreshTool] : []),
        ...chrome.appTools,
    ], [chrome.appTools, chrome.searchTool, refreshTool]);
    const offersPreferences = useRecommendationPreferencesEntry('explore');
    const entries = useMemo<BravaisHomeEntry[] | undefined>(() => (offersPreferences ? [{
        id: 'recommendation-preferences',
        label: t('recommendationPreferences.open'),
        icon: SlidersHorizontal,
        run: openRecommendationPreferences,
    }] : undefined), [offersPreferences, t]);
    const seam = useMemo<BravaisSeamModel>(() => ({
        title: chrome.title,
        crumb: chrome.title,
        meta: online.providerLabel,
        status,
        tabs: chrome.tabs,
        onSelectTab: chrome.onSelectTab,
        home: {
            sections: chrome.onlineSections,
            onSelectSection: chrome.onSelectOnlineSection,
            entries,
            tools,
            menuLabel: t('libraryBravaisHome.more'),
            pageToolsLabel: t('libraryBravaisHome.pageTools'),
            scan: chrome.scan,
            search: chrome.search,
            account: accountSeam,
        },
    }), [accountSeam, chrome.onSelectOnlineSection, chrome.onSelectTab, chrome.onlineSections, chrome.scan, chrome.search, chrome.tabs, chrome.title, entries, online.providerLabel, status, t, tools]);
    const localTab = availableLocalTabLabel(chrome.tabs);
    const { accountView, needsRelogin, providerLabel } = online;
    const wallHint = useMemo(
        () => onlineWallHint({ accountView, needsRelogin, providerLabel }, localTab, t),
        [accountView, localTab, needsRelogin, providerLabel, t],
    );
    const wallRules = useMemo(() => ({
        filterKey: 'explore',
        loading: isOn && items.length === 0 && (!feed || feed.status === 'loading'),
        hint: wallHint,
    }), [feed, isOn, items.length, wallHint]);
    const home = useMemo(() => ({ cycleTab: chrome.cycleTab }), [chrome.cycleTab]);

    const layer = useMemo<BravaisLayer>(() => ({
        key: 'home:explore',
        sessionKey: 'home',
        surface: 'home',
        mode: 'infinite',
        items: isOn ? items : [],
        seam,
        isInteractive,
        focusedEntryKey: null,
        nowPlayingKey: null,
        queuedKeys: NO_KEYS,
        onOpenItem,
        onPlayItem,
        ...quickActions,
        wall: wallRules,
        home,
        shape: isOn ? shape : undefined,
    }), [home, isInteractive, isOn, items, onOpenItem, onPlayItem, quickActions, seam, shape, wallRules]);
    useBravaisLayerRegistration('home', layer);
    return null;
};

export default BravaisHomeExplore;
