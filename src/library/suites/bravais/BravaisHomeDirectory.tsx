import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryDirectoryBatchConfig, LibraryHiddenScope } from '../../core/directory/directory.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import type { LibraryDeclaredActions } from '../../core/suite/suite.contract';
import type { LibraryHomeCardSource } from '../../core/home/homeSpecialCards';
import { isHideableDirectoryItem } from '../../core/directory/directoryVisibility';
import { useLibraryDirectorySessionStore } from '../../core/directory/useLibraryDirectorySessionStore';
import { useLibraryDirectoryQuery } from '../../core/directory/useLibraryDirectoryQuery';
import { useLibraryDirectorySelection } from '../../core/directory/useLibraryDirectorySelection';
import { useLibraryDirectoryVisibility } from '../../core/directory/useLibraryDirectoryVisibility';
import { useLibraryDirectoryScope } from '../../core/directory/useLibraryDirectoryScope';
import { useLibraryDirectoryActions } from '../../core/directory/useLibraryDirectoryActions';
import { useHiddenCollections } from '../../core/collection/useHiddenCollections';
import type { BravaisItemKind, BravaisLayer, BravaisSeamModel } from './bravaisLayer';
import type { BravaisHomeAccount, BravaisHomeSection, BravaisHomeShortcut, BravaisHomeTool } from './bravaisHomeModels';
import type { BravaisLayerEntries, BravaisSeamFilter, BravaisSeamMenuItem, BravaisWallHint } from './bravaisSeamModels';
import { createHomeItemCache, projectHomeShortcuts, projectHomeWallItems, resolveHomeWallMode, toHomeEntry } from './bravaisHomeProjection';
import type { BravaisHomeChrome } from './useBravaisHomeChrome';
import { useBravaisDirectoryPanel } from './useBravaisDirectoryPanel';
import { useBravaisHomeDirectorySurface } from './useBravaisHomeDirectorySurface';
import { useBravaisLayerRegistration } from './useBravaisLayerRegistration';
import { useBravaisUiStore } from './bravaisUiStore';
import { openBravaisFilter, useBravaisSeamFilter } from './useBravaisSeamFilter';
import { closeBravaisPanel, openBravaisPanel } from './bravaisPanelHistory';
import { useBravaisSeamStore } from './bravaisSeamLevel';
import { useLibraryWallLookStore } from '../../../stores/useLibraryWallLookStore';

// src/library/suites/bravais/BravaisHomeDirectory.tsx
// 首頁一個來源的牆（設計稿 §10.5）：當前頁籤 / section 的卡片就是一個目錄（與 GridMap、TUI 讀寫同一份目錄會話：
// 隱藏檢視、批選、目錄過濾，換 suite 不丟），投影成首頁層推進 stage。牆一直是這個目錄（顯示它就 openDirectory 它）。
// - 設定「首頁只用有限牆」（useLibraryWallLookStore 的 homeFinite）開著、來源有卡片時，下面各處的無限拼貼都換成以縫為中心的
//   有限拼貼（探索頁籤不是這個元件，版面照舊，見 BravaisHomeExplore）。
// - 瀏覽：去掉隱藏的，無限拼貼；歌單類磁貼懸停右上角有眼睛按鈕（隱藏後那一格翻成牆面、後面的 rank 前移）。
// - 管理隱藏（檢視模式，不是導航）：整面翻牌，已隱藏的也翻上來、灰度 + 半透明，眼睛按鈕常駐、原地變色不重排；
//   「只看隱藏」退化為有限拼貼；退出整面翻回瀏覽。
// - 目錄樹面板（本地有批次的幾行，窄縫的 ▤）= 批次模式：面板一開啟牆就退化為以縫為中心的有限拼貼，沒選中的灰度 +
//   半透明，點卡片只切換選中；面板裡的輸入位就是這一頁的過濾（同一個目錄 query）。關面板 = 退出批次模式：丟掉選擇
//   （過濾詞留著，牆仍按它收窄），翻回無限拼貼（有過濾詞時是有限拼貼）。
// - 當前頁過濾（設計稿 §7.6）：過濾詞是目錄會話的 query（與 GridMap、TUI 讀寫同一份；換頁籤 / section 換目錄、離開首頁時
//   由 core 的目錄開關規則丟掉）。牆上打字進縫裡的輸入位（useBravaisSeamFilter），過濾時牆退化為以縫為中心的有限拼貼。
//   非批次模式下 `/` 留給全域性搜尋（「搜尋線上平臺」），不是過濾字元。
// - 特殊集合（我喜歡的音樂、私人 FM、全部歌曲…）：磁貼的型別標籤換樣式；縫裡二級切換下面是它們的直達入口，資料來自
//   shortcutCards（這個來源裡不限當前 section 的卡片），只列此刻真有、沒被隱藏的（projectHomeShortcuts）。
// 這個元件只渲染 null；被探針讀 props（directoryKey、items、hiddenScope、batchConfig、layerKey、onOpen）。

const NO_KEYS: ReadonlySet<string> = new Set();

const KIND_LABEL_KEYS: Record<BravaisItemKind, string> = {
    track: 'libraryBravais.kind.track',
    playlist: 'libraryBravais.kind.playlist',
    album: 'libraryBravais.kind.album',
    artist: 'libraryBravais.kind.artist',
    folder: 'libraryBravais.kind.folder',
    feed: 'libraryBravais.kind.feed',
    tag: 'libraryBravais.kind.tag',
};

export type BravaisHomeDirectoryProps = {
    chrome: BravaisHomeChrome;
    /** 首頁層的身份：`home:<頁籤>`（本地四行、Navidrome 的 section 不換層，只整面翻牌）。 */
    layerKey: string;
    /** 卡片來源（特殊集合按來源判定）。 */
    source: LibraryHomeCardSource;
    /** 二級切換的 section（線上頁籤給頁籤自己）：進了牆的過濾身份。 */
    section: string;
    directoryKey: string;
    hiddenScope: LibraryHiddenScope;
    /** 當前頁籤 / section 的全部卡片（隱藏的也在）。 */
    items: LibraryHomeCard[];
    isLoading: boolean;
    /** 沒有卡片時縫裡的說明（登入過期、未配置、空曲庫、空列表）；fb3：未登入時不給（縫裡只有「連線線上平臺」入口）。 */
    emptyMessage?: string;
    /** 沒有卡片、又是因為還沒連線上平臺 / 還沒匯入本地資料夾時，牆面上的背景說明（bravaisEmptyWallHint）。 */
    wallHint?: BravaisWallHint;
    /** 縫的後設資料行（來源）。 */
    meta: string;
    sections?: readonly BravaisHomeSection[];
    onSelectSection?: (key: string) => void;
    menu?: readonly BravaisSeamMenuItem[];
    /** 來源自己的按鈕（Navidrome 的重新整理），插在搜尋之後、app 入口之前。 */
    sourceTools?: readonly BravaisHomeTool[];
    account?: BravaisHomeAccount | null;
    /** 只在首頁寬資訊條裡畫的賬戶入口（Folia 頁籤，見 BravaisHomeSeam.wideAccount）。 */
    wideAccount?: BravaisHomeAccount | null;
    /** 本地 folders / albums / artists 的批次配置（有它才有目錄樹面板）。 */
    batchConfig?: LibraryDirectoryBatchConfig;
    /** 面板標題（section 名）。 */
    panelTitle: string;
    declaredActions: LibraryDeclaredActions;
    isInteractive: boolean;
    onOpen: (card: LibraryHomeCard) => void;
    /** 點了直接播放、不進新層的卡（私人 FM）。 */
    isDirect?: (card: LibraryHomeCard) => boolean;
    /** 直達入口從這些卡片裡挑（不給就用 items：只看當前頁籤）。 */
    shortcutCards?: readonly LibraryHomeCard[];
    /** 不經牆開啟直達入口的那張卡（不給就是 onOpen；Navidrome 要按卡片自己的 section 定集合型別）。 */
    openShortcut?: (card: LibraryHomeCard) => void;
    /** 一直是有限牆（不迴圈重複，拖到盡頭停住）：首頁 Folia 的標籤頁籤（使用者定，和歌單牆區分開）。 */
    bounded?: boolean;
};

const never = () => false;

const BravaisHomeDirectory: React.FC<BravaisHomeDirectoryProps> = ({
    chrome,
    layerKey,
    source,
    section,
    directoryKey,
    hiddenScope,
    items,
    isLoading,
    emptyMessage,
    wallHint,
    meta,
    sections,
    onSelectSection,
    menu,
    sourceTools,
    account,
    wideAccount,
    batchConfig,
    panelTitle,
    declaredActions,
    isInteractive,
    onOpen,
    isDirect = never,
    shortcutCards,
    openShortcut,
    bounded = false,
}) => {
    const { t } = useTranslation();

    // 牆顯示的就是開啟著的目錄（與 TUI 一樣；已經開啟著——例如剛從網格的 GridMap 切過來——就接著用它的會話）。
    useEffect(() => {
        useLibraryDirectorySessionStore.getState().openDirectory(directoryKey);
    }, [directoryKey]);

    const panelFor = useBravaisUiStore(state => state.panelFor);
    const panelOpen = Boolean(batchConfig) && panelFor === layerKey;
    const openPanel = useCallback(() => {
        if (!batchConfig) return;
        if (useBravaisSeamStore.getState().level !== 'full') useBravaisSeamStore.getState().setLevel('full');
        openBravaisPanel(layerKey);
    }, [batchConfig, layerKey]);
    // 面板開在這一層、但這一行沒有批次（切到了本地歌單）：收起它。
    useEffect(() => {
        if (!batchConfig && useBravaisUiStore.getState().panelFor === layerKey) closeBravaisPanel();
    }, [batchConfig, layerKey]);

    const declaresFilter = declaredActions.actions.includes('directory-filter');
    const { query, setQuery, port } = useLibraryDirectoryQuery(directoryKey);
    const effectiveQuery = useBravaisSeamFilter({
        port,
        query,
        isActive: isInteractive && declaresFilter,
        // 非批次模式下 `/` 是全域性搜尋；面板開著時它是過濾字元（與面板之前的目錄過濾一致）。
        reserved: () => (useBravaisUiStore.getState().panelFor === layerKey ? [] : ['/']),
    });
    const { selectedIds, setSelected, toggleSelected, replaceSelection } = useLibraryDirectorySelection(directoryKey);
    const { visibilityMode, setVisibilityMode, toggleManageHidden, toggleHiddenOnly } = useLibraryDirectoryVisibility(directoryKey);
    const { hiddenIds, toggleHidden } = useHiddenCollections(hiddenScope);

    // 關面板 = 退出批次模式：丟掉選擇（過濾詞是這一頁的，留著），牆翻回無限拼貼（還有過濾詞、或開著「首頁只用有限牆」時是有限拼貼）。
    const panelOpenRef = useRef(panelOpen);
    useEffect(() => {
        const wasOpen = panelOpenRef.current;
        panelOpenRef.current = panelOpen;
        if (wasOpen && !panelOpen) useLibraryDirectorySessionStore.getState().resetSelection(directoryKey);
    }, [directoryKey, panelOpen]);

    const entries = useMemo(() => items.map(toHomeEntry), [items]);
    const hasHideableItems = useMemo(() => entries.some(isHideableDirectoryItem), [entries]);
    const { visibleItems, displayItems, context } = useLibraryDirectoryScope({
        items: entries,
        hiddenIds,
        visibilityMode,
        query: effectiveQuery,
        selectedIds,
    });
    const { capabilities, run } = useLibraryDirectoryActions(batchConfig, context);

    // 縫裡的過濾輸入位（首頁窄縫、目錄面板裡同一個）：讀寫目錄會話的 query。
    const filter = useMemo<BravaisSeamFilter | undefined>(() => (declaresFilter ? {
        query,
        placeholder: t('libraryBravais.filterPlaceholder'),
        matchLabel: t('libraryBravaisCollection.matchCount', { matches: displayItems.length, total: visibleItems.length }),
        clearLabel: t('libraryBravaisCollection.clearFilter'),
        setQuery,
    } : undefined), [declaresFilter, displayItems.length, query, setQuery, t, visibleItems.length]);

    const directoryPanel = useBravaisDirectoryPanel({
        directoryKey,
        batchConfig,
        panelOpen,
        title: panelTitle,
        displayItems,
        query: effectiveQuery,
        selectedIds,
        context,
        capabilities,
        run,
        setSelected,
        toggleSelected,
        replaceSelection,
        openPanel,
    });

    // 牆上鍵盤焦點的那一張（命令面板「隱藏焦點歌單」用）。
    const [focusedKey, setFocusedKey] = useState<string | null>(null);
    const focusedEntry = useMemo(() => (focusedKey ? displayItems.find(entry => entry.itemKey === focusedKey) ?? null : null), [displayItems, focusedKey]);
    useBravaisHomeDirectorySurface({
        isInteractive,
        directoryKey,
        declaredActions,
        capabilities,
        context,
        displayItems,
        selectedIds,
        visibilityMode,
        hasHideableItems,
        focusedEntry,
        openPanel,
        replaceSelection,
        toggleManageHidden,
        toggleHidden,
        requestRemove: directoryPanel.requestRemove,
        runAction: directoryPanel.runAction,
    });

    // ---- 牆 ----
    const labels = useMemo(() => ({
        kindLabel: (kind: BravaisItemKind) => t(KIND_LABEL_KEYS[kind]),
        trackCount: (count: number) => t('libraryBravais.trackCount', { count }),
    }), [t]);
    const cacheRef = useRef(createHomeItemCache());
    const isDirectRef = useRef(isDirect);
    isDirectRef.current = isDirect;
    const wallItems = useMemo(() => projectHomeWallItems(displayItems, {
        hiddenIds,
        visibilityMode,
        selectedIds: panelOpen ? selectedIds : null,
        isDirect: card => isDirectRef.current(card),
        source,
    }, labels, cacheRef.current), [displayItems, hiddenIds, labels, panelOpen, selectedIds, source, visibilityMode]);
    // 「首頁只用有限牆」只在來源有卡片時生效：載入中、沒登入、沒匯入時仍是無限牆，空 slot 畫成空畫框（有限牆的空 slot 在
    // 透明檔是窗，見 bravaisLook 的 resolveEmptySlotKind，載入期間整面牆會透成一片、也沒有載入的呼吸）。卡片到了再翻成有限牆。
    // 一直是有限牆的頁（bounded，首頁 Folia 的標籤頁籤）同一條規則，只是不看開關。
    const homeFinite = useLibraryWallLookStore(state => state.homeFinite);
    const finiteOnly = (homeFinite || bounded) && items.length > 0;
    const { mode, filterKey } = resolveHomeWallMode({ section, visibilityMode, batch: panelOpen, query: effectiveQuery, finiteOnly });
    const planCount = mode === 'finite' ? visibleItems.length : undefined;
    const wall = useMemo(() => ({
        filterKey,
        planCount,
        loading: isLoading && items.length === 0,
        hint: items.length === 0 ? wallHint : undefined,
    }), [filterKey, isLoading, items.length, planCount, wallHint]);

    // 回撥執行時讀最新的對映（身份穩定，層描述不因它們換身份）。
    const latest = useRef({ displayItems, onOpen, toggleHidden, openShortcut });
    latest.current = { displayItems, onOpen, toggleHidden, openShortcut };
    const onOpenItem = useCallback((key: string) => {
        const entry = latest.current.displayItems.find(candidate => candidate.itemKey === key);
        if (entry) latest.current.onOpen(entry.card);
    }, []);
    const onToggleHidden = useCallback((key: string) => {
        const entry = latest.current.displayItems.find(candidate => candidate.itemKey === key);
        if (entry) latest.current.toggleHidden(entry);
    }, []);

    // ---- 縫 ----
    // 直達入口：只隨「有哪幾張、叫什麼、在牆上是哪個 key」變（卡片資料就地更新不換身份）。
    const shortcutSpecs = useMemo(
        () => projectHomeShortcuts(shortcutCards ?? items, { source, hiddenIds, isDirect: card => isDirectRef.current(card) }),
        [hiddenIds, items, shortcutCards, source],
    );
    const shortcutSpecsRef = useRef(shortcutSpecs);
    shortcutSpecsRef.current = shortcutSpecs;
    const shortcutsKey = shortcutSpecs.map(spec => `${spec.special}\u0000${spec.label}\u0000${spec.itemKey}\u0000${spec.direct}`).join('\u0001');
    const shortcuts = useMemo<BravaisHomeShortcut[]>(() => shortcutSpecsRef.current.map(spec => ({
        special: spec.special,
        label: spec.label,
        itemKey: spec.itemKey,
        direct: spec.direct,
        open: () => {
            const card = shortcutSpecsRef.current.find(candidate => candidate.special === spec.special)?.card ?? spec.card;
            const { openShortcut: openCard, onOpen: open } = latest.current;
            (openCard ?? open)(card);
        },
    // 按內容比較（specs 每次是新陣列）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    })), [shortcutsKey]);
    const tools = useMemo<BravaisHomeTool[]>(() => [
        chrome.searchTool,
        // 「⋯」裡的「過濾當前頁」：打字之外，用滑鼠也能把首頁窄縫裡的過濾輸入位叫出來。
        ...(declaresFilter ? [{ id: 'filter' as const, label: t('libraryBravais.filterPlaceholder'), run: openBravaisFilter }] : []),
        // 「有限牆模式」：切換設定「首頁只用有限牆」（全域性，不分頁籤）。標籤頁本來就是有限牆，不給。
        ...(bounded ? [] : [{
            id: 'finite-wall' as const,
            label: t('libraryBravaisHome.finiteWall'),
            pressed: homeFinite,
            run: () => useLibraryWallLookStore.getState().setHomeFinite(!useLibraryWallLookStore.getState().homeFinite),
        }]),
        ...(batchConfig ? [{
            id: 'directory' as const,
            label: t('libraryBravaisHome.directory'),
            pressed: panelOpen,
            run: () => (useBravaisUiStore.getState().panelFor === layerKey ? closeBravaisPanel() : openPanel()),
        }] : []),
        ...(hasHideableItems ? [{
            id: 'manage-hidden' as const,
            label: t('libraryBravaisHome.manageHidden'),
            pressed: visibilityMode !== 'browse',
            run: toggleManageHidden,
        }] : []),
        ...(sourceTools ?? []),
        ...chrome.appTools,
    ], [batchConfig, bounded, chrome.appTools, chrome.searchTool, declaresFilter, hasHideableItems, homeFinite, layerKey, openPanel, panelOpen, sourceTools, t, toggleManageHidden, visibilityMode]);
    const manage = useMemo(() => (visibilityMode === 'browse' ? null : {
        mode: visibilityMode,
        title: t('libraryBravaisHome.manageHidden'),
        hiddenOnlyLabel: t('libraryBravaisHome.hiddenOnly'),
        doneLabel: t('libraryBravaisHome.manageDone'),
        onToggleHiddenOnly: toggleHiddenOnly,
        onDone: () => setVisibilityMode('browse'),
    }), [setVisibilityMode, t, toggleHiddenOnly, visibilityMode]);
    const status = displayItems.length > 0
        ? undefined
        : isLoading
            ? t('playlist.loading')
            : effectiveQuery ? t('libraryBravaisHome.noMatch') : emptyMessage;
    const seam = useMemo<BravaisSeamModel>(() => ({
        title: chrome.title,
        crumb: chrome.title,
        meta,
        status,
        filter,
        tabs: chrome.tabs,
        onSelectTab: chrome.onSelectTab,
        home: {
            sections,
            onSelectSection,
            shortcuts,
            shortcutsLabel: t('libraryBravaisHome.shortcuts'),
            tools,
            menu,
            menuLabel: t('libraryBravaisHome.more'),
            pageToolsLabel: t('libraryBravaisHome.pageTools'),
            manage,
            scan: chrome.scan,
            search: chrome.search,
            account,
            wideAccount,
        },
    }), [account, wideAccount, chrome.onSelectTab, chrome.scan, chrome.search, chrome.tabs, chrome.title, filter, manage, menu, meta, onSelectSection, sections, shortcuts, status, t, tools]);

    const entriesModel = useMemo<BravaisLayerEntries>(() => ({
        hasPanel: Boolean(batchConfig),
        panelTitle,
        listCrumb: t('libraryBravaisHome.directoryCrumb'),
        hasQuery: Boolean(query),
        clearQuery: () => setQuery(''),
        hasForm: directoryPanel.hasForm,
        cancelForm: directoryPanel.cancelForm,
        hasViewMode: visibilityMode !== 'browse',
        exitViewMode: () => setVisibilityMode('browse'),
    }), [batchConfig, directoryPanel.cancelForm, directoryPanel.hasForm, panelTitle, query, setQuery, setVisibilityMode, t, visibilityMode]);

    const home = useMemo(() => ({
        panel: directoryPanel.panel,
        batch: directoryPanel.batch,
        onToggleHidden: hasHideableItems ? onToggleHidden : undefined,
        cycleTab: chrome.cycleTab,
    }), [chrome.cycleTab, directoryPanel.batch, directoryPanel.panel, hasHideableItems, onToggleHidden]);

    const layer = useMemo<BravaisLayer>(() => ({
        key: layerKey,
        sessionKey: 'home',
        surface: 'home',
        mode,
        items: wallItems,
        seam,
        isInteractive,
        focusedEntryKey: null,
        nowPlayingKey: null,
        queuedKeys: NO_KEYS,
        onOpenItem,
        onFocusEntry: setFocusedKey,
        wall,
        entries: entriesModel,
        home,
    }), [entriesModel, home, isInteractive, layerKey, mode, onOpenItem, seam, wall, wallItems]);
    useBravaisLayerRegistration('home', layer);
    return null;
};

export default BravaisHomeDirectory;
