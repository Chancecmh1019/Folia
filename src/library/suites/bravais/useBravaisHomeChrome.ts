import { useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryHomeSurfaceProps } from '../../core/suite/suite.contract';
import type {
    LibraryHomeGroupView,
    LibraryHomeTabKey,
    LibraryHomeTabView,
} from '../../core/home/homeModel.contract';
import { isOnlineHomeTab } from '../../core/home/homeSources';
import type { BravaisSeamTab } from './bravaisLayer';
import type { BravaisHomeSearch, BravaisHomeSection, BravaisHomeTool } from './bravaisHomeModels';
import { cycleHomeSeamTab, projectHomeSeamGroups } from './bravaisHomeProjection';
import { setBravaisSearchOpen, useBravaisHomeUiStore } from './bravaisHomeUiStore';
import { openSettings } from '../../../stores/useSettingsModalStore';
import { useBravaisSeamStore } from './bravaisSeamLevel';
import { selectBravaisHasCurrentSong } from './bravaisBack';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { useUpdateIndicator } from '../../../hooks/useUpdateIndicator';
import { resolveHomeOnlineSearchSource, resolveSearchSource, useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';

// src/library/suites/bravais/useBravaisHomeChrome.ts
// 首頁縫裡與來源無關的那一部分（設計稿 §10.5）：一級頁籤（首頁兩級頁籤的組：Folia、當前線上音源、本地、Navidrome，後面接
// 模組的首頁頁面；線上組的頁籤只是頁籤，換音源在賬戶 / 登入窗口裡做）、線上組的二級切換（歌單 / 推薦 / 探索 / 專輯，縫裡與本地四行同一個位置）、F6 的迴圈
// （仍按頁一個個輪，不按組）、全域性搜尋框（提交走 onSearchCommitted
// 去 SearchWorkspace，過渡期唯一的離牆路徑）、app 級入口（開啟佇列 = 整牆切到 Lattice、回到播放頁、舞臺播放器、
// 設定）與掃描進度。設定格在發現新版本（且還沒在設定裡看過）時帶提示點，與 grid 首頁設定按鈕旁的「發現新版本」同源。各來源的牆（BravaisHomeSources）在它之上補自己的二級切換、「⋯」與重新整理。
// 回撥身份穩定（latest-ref），層描述不因它們換身份。

export type BravaisHomeChrome = {
    title: string;
    tabs: readonly BravaisSeamTab[];
    onSelectTab: (key: string) => void;
    cycleTab: (delta: 1 | -1) => boolean;
    /** 線上組的二級切換（不到兩頁時為空：只有一頁就不畫）；各線上頁的牆與探索頁都把它放進縫裡。 */
    onlineSections: readonly BravaisHomeSection[] | undefined;
    onSelectOnlineSection: (key: string) => void;
    /** 一個音源都沒啟用：線上組的牆說這件事，並給去「設定 → 音源」的入口（只桌面版有這一頁，沒有時為 undefined）。 */
    noSources: boolean;
    openSourceSettings: (() => void) | undefined;
    /** 搜尋放最前，app 級入口放最後；來源自己的按鈕插在中間。 */
    searchTool: BravaisHomeTool;
    appTools: readonly BravaisHomeTool[];
    search: BravaisHomeSearch;
    /** 本地匯入 / 重掃時的掃描進度（沒有在掃描時為 null）。 */
    scan: string | null;
};

type ChromeProps = Pick<
    LibraryHomeSurfaceProps,
    | 'onSearchCommitted' | 'onOpenLattice' | 'onBackToPlayer' | 'onOpenStagePlayer' | 'stageEnabled' | 'stageIsActive' | 'onOpenSettings'
    | 'localSongs' | 'localLibraryCatalog'
    | 'extraTabs'
>;

export const useBravaisHomeChrome = ({
    tab,
    tabs,
    groups,
    noOnlineSources,
    providerId,
    selectTab,
    scanPercent,
    scanning,
    props,
}: {
    tab: LibraryHomeTabKey;
    tabs: readonly LibraryHomeTabView[];
    groups: readonly LibraryHomeGroupView[];
    /** 一個音源都沒啟用（useLibraryHomeSources 的 noOnlineSources）。 */
    noOnlineSources: boolean;
    /** 線上頁籤搜尋的來源：當前線上 provider。 */
    providerId: string;
    selectTab: (key: LibraryHomeTabKey) => boolean;
    scanPercent: number;
    scanning: boolean;
    props: ChromeProps;
}): BravaisHomeChrome => {
    const { t } = useTranslation();
    const searchOpen = useBravaisHomeUiStore(state => state.searchOpen);
    const latest = useRef({ tab, tabs, groups, providerId, selectTab, props });
    latest.current = { tab, tabs, groups, providerId, selectTab, props };

    // 擴充套件頁籤（模組的首頁頁面）交給宿主開啟；原生的頁走 selectTab（收起搜尋框、通知宿主關掉開著的頁面）。
    const selectSeamTab = useCallback((key: string): boolean => {
        const extra = latest.current.props.extraTabs?.find(tab => tab.id === key);
        if (!extra) return latest.current.selectTab(key as LibraryHomeTabKey);
        extra.select();
        return true;
    }, []);
    // 一級那一排點的是組（或擴充套件頁籤）：去這一組記住的那一頁。
    const onSelectTab = useCallback((key: string) => {
        const group = latest.current.groups.find(candidate => candidate.key === key);
        if (!group) {
            selectSeamTab(key);
            return;
        }
        if (group.target) selectSeamTab(group.target);
    }, [selectSeamTab]);
    const onSelectOnlineSection = useCallback((key: string) => {
        selectSeamTab(key);
    }, [selectSeamTab]);
    // F6 與網格首頁的 Tab 迴圈一樣把擴充套件頁籤也排進來（在原生頁籤後面）。
    const cycleTab = useCallback((delta: 1 | -1) => {
        const { tab: current, tabs: all, props: host } = latest.current;
        const next = cycleHomeSeamTab(all, current, host.extraTabs ?? [], delta);
        return next ? selectSeamTab(next) : false;
    }, [selectSeamTab]);

    const seamTabs = useMemo<BravaisSeamTab[]>(
        () => projectHomeSeamGroups(groups, props.extraTabs),
        [groups, props.extraTabs],
    );
    const onlineGroup = groups.find(group => group.key === 'online');
    const extraOpen = props.extraTabs?.some(extra => extra.active) ?? false;
    const onlineSections = useMemo<BravaisHomeSection[] | undefined>(() => {
        // 一個音源都沒啟用時沒有二級頁籤可言（頁都是空的）；只有一頁時也不畫。
        if (!onlineGroup || noOnlineSources || onlineGroup.tabs.length < 2) return undefined;
        return onlineGroup.tabs.map(page => ({
            key: page.key,
            label: page.label,
            active: !extraOpen && page.key === tab,
            disabled: Boolean(page.disabledReason),
            title: page.disabledReason || undefined,
        }));
    }, [extraOpen, noOnlineSources, onlineGroup, tab]);

    // 「設定 → 音源」只在桌面版有。
    const openSourceSettings = useMemo(
        () => (typeof window !== 'undefined' && window.electron ? () => openSettings('options', 'sources', null, 'sourceList') : undefined),
        [],
    );
    // 與網格首頁同一條路：先 submitSearch 發請求（搜尋頁隨它開啟並顯示載入中），完成後再 onSearchCommitted 壓歷史。
    // 只壓歷史時，歷史恢復按「來源 + 詞」查快取，查不到就是空結果，要在搜尋頁再回車一次才真正搜尋。
    // 兩步必須用同一個來源：線上頁籤是當前 provider（resolveSearchSource 對線上頁籤只會回落到網易）。
    const submitSearch = useCallback(async (query: string) => {
        const { tab: current, providerId: activeProviderId, props: host } = latest.current;
        const sourceTab = isOnlineHomeTab(current) ? resolveHomeOnlineSearchSource(activeProviderId) : resolveSearchSource(current);
        const didSearch = await useSearchNavigationStore.getState().submitSearch({
            query,
            sourceTab,
            deps: {
                localSongs: host.localSongs,
                localLibraryCatalog: host.localLibraryCatalog,
                t: (key, fallback) => t(key, fallback ?? ''),
            },
        });
        if (didSearch) host.onSearchCommitted(query, sourceTab);
    }, [t]);

    const search = useMemo<BravaisHomeSearch>(() => ({
        title: t('libraryBravaisHome.search'),
        placeholder: t('libraryBravaisHome.searchPlaceholder'),
        hint: t('libraryBravaisHome.searchHint'),
        submitLabel: t('libraryBravaisHome.searchSubmit'),
        closeLabel: t('libraryBravaisHome.searchClose'),
        onSubmit: query => { void submitSearch(query); },
    }), [submitSearch, t]);

    const searchTool = useMemo<BravaisHomeTool>(() => ({
        id: 'search',
        // 與「過濾當前頁」區分：工具格里的這一格是去線上平臺搜尋（切到搜尋頁），不是收窄這面牆。
        label: t('libraryBravaisHome.searchOnline'),
        pressed: searchOpen,
        run: () => {
            const seam = useBravaisSeamStore.getState();
            if (seam.level === 'hidden') seam.restore();
            setBravaisSearchOpen(!useBravaisHomeUiStore.getState().searchOpen);
        },
    }), [searchOpen, t]);

    const { onOpenLattice, onBackToPlayer, onOpenStagePlayer, stageEnabled, stageIsActive, onOpenSettings } = props;
    const stageActive = Boolean(stageIsActive);
    const hasLattice = Boolean(onOpenLattice);
    const hasStage = Boolean(onOpenStagePlayer && stageEnabled);
    const hasSettings = Boolean(onOpenSettings);
    // 「回到播放頁」與左上角返回同一個判斷：有當前歌曲才顯示（沒有歌時去的是空的播放頁）。
    const hasCurrentSong = usePlaybackStore(selectBravaisHasCurrentSong);
    const hasPlayer = Boolean(onBackToPlayer) && hasCurrentSong;
    const updateAvailable = useUpdateIndicator();
    const appTools = useMemo<BravaisHomeTool[]>(() => {
        const tools: BravaisHomeTool[] = [];
        if (hasLattice) tools.push({ id: 'queue', label: t('home.lattice'), run: () => latest.current.props.onOpenLattice?.() });
        if (hasPlayer) tools.push({ id: 'player', label: t('libraryBravaisHome.backToPlayer'), run: () => latest.current.props.onBackToPlayer() });
        // fb11：舞臺開著時它單獨佔工具格最上面一行（圖示 + 短名「舞臺」），active 與 grid 的 data-stage-active 同義。
        if (hasStage) tools.push({ id: 'stage', label: t('libraryBravaisHome.stagePlayer'), shortLabel: t('libraryBravaisHome.stageShort'), active: stageActive, run: () => latest.current.props.onOpenStagePlayer?.() });
        // 新版本說明在設定的「幫助」頁（預設頁）頂部，開啟設定即視為看過，提示點隨之消失。
        if (hasSettings) tools.push({
            id: 'settings',
            label: t('libraryBravaisHome.settings'),
            badge: updateAvailable ? t('options.updateAvailable') : undefined,
            run: () => latest.current.props.onOpenSettings?.('help'),
        });
        return tools;
    }, [hasLattice, hasPlayer, hasSettings, hasStage, stageActive, t, updateAvailable]);

    const scan = scanning ? t('libraryBravaisHome.scanProgress', { percent: scanPercent }) : null;

    return useMemo(() => ({
        title: t('libraryBravais.homeTitle'),
        tabs: seamTabs,
        onSelectTab,
        cycleTab,
        onlineSections,
        onSelectOnlineSection,
        noSources: noOnlineSources,
        openSourceSettings,
        searchTool,
        appTools,
        search,
        scan,
    }), [
        appTools, cycleTab, noOnlineSources, onSelectOnlineSection, onSelectTab, onlineSections, openSourceSettings,
        scan, search, searchTool, seamTabs, t,
    ]);
};
