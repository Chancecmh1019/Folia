import i18n from '../../../src/i18n/config';
import { useAppViewStore } from '../../../src/stores/useAppViewStore';
import { useCollectionNavigationStore } from '../../../src/stores/useCollectionNavigationStore';
import { useSearchNavigationStore } from '../../../src/stores/useSearchNavigationStore';
import type { HomeViewTab, SongResult } from '../../../src/types';
import { setCurrentSong, setPlayerState, setPlayQueue } from '../../../src/stores/usePlaybackStore';
import { usePlaybackEntryViewStore } from '../../../src/stores/usePlaybackEntryViewStore';
import { useAudioSettingsStore } from '../../../src/stores/useAudioSettingsStore';
import { setProbeWallToolsHost } from './probeWallToolsHost';
import { PlayerState } from '../../../src/types';
import DesktopGrid3DSurface from '../../../src/library/suites/grid/home/DesktopGrid3DSurface';
import { Grid3DSlider, type Grid3DSliderItem } from '../../../src/library/suites/grid/home/Grid3DSlider';
import { GridViewTabs } from '../../../src/library/suites/grid/home/GridViewTabs';
import GridMap, { type GridMapBatchConfig, type GridMapItem } from '../../../src/library/suites/grid/directory/GridMap';
import GridMapBatchPanel from '../../../src/library/suites/grid/directory/GridMapBatchPanel';
import type {
    LibraryDirectoryBatchConfig,
    LibraryDirectoryItem,
    LibraryDirectoryNode,
    LibraryHiddenScope,
} from '../../../src/library/core/directory/directory.contract';
import type { LibraryHomeCard } from '../../../src/library/core/home/homeModel.contract';
import { resolveDirectoryBatchActions, resolveDirectoryBatchScope, runDirectoryBatchAction } from '../../../src/library/core/directory/directoryBatch';
import { homeCardToDirectoryItem } from '../../../src/library/core/directory/directoryItems';
import { DEFAULT_DIRECTORY_SESSION_ID } from '../../../src/library/core/directory/directorySession';
import { useLibrarySuiteStore } from '../../../src/library/core/suite/useLibrarySuiteStore';
import { switchLibrarySuite } from '../../../src/library/app/switchLibrarySuite';
import { getLibrarySuite, listLibrarySuites, resolveLibrarySurface } from '../../../src/library/registry';
import { useLibrarySuiteChromeStore } from '../../../src/library/core/suite/useLibrarySuiteChromeStore';
import LibraryTuiDirectory from '../../../src/library/suites/tui/LibraryTuiDirectory';
import { getLibraryDirectorySession, useLibraryDirectorySessionStore } from '../../../src/library/core/directory/useLibraryDirectorySessionStore';
import { useLibraryDirectorySurfaceStore } from '../../../src/library/core/directory/useLibraryDirectorySurfaceStore';
import { COMMAND_PALETTE_COMMANDS, isCommandPaletteCommandEnabled } from '../../../src/components/command-palette/commandRegistry';
import type { CommandPaletteContext } from '../../../src/components/command-palette/types';
import { useGridSurfaceStore } from '../../../src/stores/useGridSurfaceStore';
import { filterDirectoryByVisibility, hiddenIdsOf, isDirectoryItemHidden, isHideableDirectoryItem } from '../../../src/library/core/directory/directoryVisibility';
import { useHiddenCollectionsStore } from '../../../src/library/core/collection/useHiddenCollectionsStore';
import { useLibraryHomeSurfaceStore } from '../../../src/library/core/home/useLibraryHomeSurfaceStore';
import { useNavidromeHomeSectionStore } from '../../../src/library/core/home/navidrome/useNavidromeHomeSectionStore';
import { SidePanelList } from '../../../src/components/shared/SidePanelList';
import { addProbeFault, setProbeLatency } from '../libraryBehavior/fakeProviders';
import { probeRefreshGate } from '../libraryBehavior/probeGates';
import { clearProbeCalls, clearProbeRequests, getProbeLog } from '../libraryBehavior/probeLog';
import type {
    HomeBatchScope,
    HomeHiddenView,
    HomeProbeApi,
    HomeProbeDescriptor,
    HomeProbeTab,
    HomeTabKey,
} from './probeApi';
import {
    findPresentComponent,
    firstHostElement,
    propsOf,
} from './reactFiberProbe';
import {
    bravaisDirectoryProps,
    closeBravaisDirectoryPanel,
    isBravaisPanelOpen,
    openBravaisDirectoryPanel,
} from './bravaisHomeProbe';

// dev/probes/homeBehavior/homeProbeApi.ts
// `window.__homeProbe` 的實現。頁籤、當前列表的條目 / section / 動作 / 載入態 / 隱藏作用域 / 批次型別 / 目錄樹
// 讀的是 Library Core 的首頁模型：首頁註冊在 core/home/useLibraryHomeSurfaceStore 裡的控制程式碼（任何 suite 的首頁
// 都註冊它），切頁籤、切 section、點動作、匯入歌單檔案也經這些控制程式碼——與介面上的按鈕同一個函式。
// 仍讀網格元件樹的（見 reactFiberProbe.ts 的說明）只剩網格專屬的部分：滑條上實際顯示 / 能開啟的卡、地圖按鈕、
// GridMap 的條目與目錄會話 key、批次面板是否在場。只有兩處沒有 props 可調、只能點 DOM：GridMap 標題上
// 開啟側面板的按鈕，和隱藏管理面板裡的兩個開關（都在本檔案裡註明）。隱藏狀態讀的是 core 的隱藏 store
// （按當前列表的作用域），不從元件 props 推斷。
// 目錄的篩選詞、批選、隱藏檢視讀寫 core 的目錄會話（GridMap 的 directoryKey 指向哪一個），批次範圍用 core 的
// resolveDirectoryBatchScope 現算，批次動作經 runDirectoryBatchAction 交給控制器——與面板按鈕同一個入口。
//
// P3.4 起首頁也可以是 TUI（setSuite('tui')）：仍讀元件樹的那幾個介面按「當前首頁由哪套 suite 渲染」分兩種實現。
// TUI 讀的是 LibraryTuiDirectory 的 props（directoryKey、items、hiddenScope、batchConfig、onOpen），網格專屬概念的對應：
// - open：在可見（去隱藏）的條目裡找，調 onOpen——與 Enter / 雙擊同一個回撥。
// - visibleItems：TUI 列表在瀏覽檢視、沒有篩選時顯示的條目（去掉隱藏的），對應網格滑條上的卡。
// - openMap / isMapOpen：TUI 的目錄檢視一直開著（目錄會話的 openDirectoryKey 就是它）：openMap 什麼都不做、返回 true，
//   isMapOpen 在 TUI 列表在場時為 true。closeMap = 關閉目錄：與 TUI 裡 Esc 的最後一步同一個 store 動作
//   （closeDirectory 丟掉會話，再 openDirectory 重新開啟一個空會話），所以之後 getQuery 是 ''（網格關掉地圖後是 null）。
// - mapItems：TUI 此刻按隱藏檢視與篩選詞顯示的條目（與 GridMap 同一個條目對映 core/directory/directoryItems）。
// - 批次：TUI 沒有「批次面板」，有批次的目錄（本地 folders / albums / artists）一直可選；openPanel / closePanel 什麼都不做，
//   isBatchOpen 就是「這個目錄有批次」。
// - 隱藏：toggleHidden 與行尾按鈕、命令面板同一個 store 動作；setHiddenView 直接寫目錄會話的隱藏檢視（TUI 的
//   [全部] / [只看隱藏的] / [完成] 寫的就是它）。
//
// B9 起首頁也可以是 bravais（setSuite('bravais')）：讀 BravaisHomeDirectory 的 props，對應關係見 bravaisHomeProbe.ts 的
// 檔案頭（牆就是目錄；篩選與批次 = 本地的目錄樹面板；線上頁籤沒有目錄過濾）。

const HIDDEN_STORAGE_KEY = 'hidden_grid_playlists';

type HarnessBindings = Pick<HomeProbeApi, 'sandbox' | 'ready' | 'remount' | 'localSongIds' | 'localPlaylists' | 'providers' | 'activeProvider' | 'switchProvider' | 'signOut' | 'setStage' | 'setLattice'>;

type SliderProps = { items: Grid3DSliderItem[]; onSelect: (item: Grid3DSliderItem, index: number) => void };
type GridMapProps = {
    directoryKey?: string;
    items: GridMapItem[];
    onBack: () => void;
    onTogglePlaylistHidden?: (item: GridMapItem) => void;
    batchConfig?: GridMapBatchConfig;
};
type BatchPanelProps = {
    config: GridMapBatchConfig;
};

const surfaceFiber = () => findPresentComponent(DesktopGrid3DSurface);
/** 首頁模型：頁籤條與當前列表的控制程式碼（沒有顯示列表時為 null）。 */
const homeTabs = () => useLibraryHomeSurfaceStore.getState().tabs;
const homeList = () => useLibraryHomeSurfaceStore.getState().list;
const listState = () => homeList()?.getState() ?? null;
const sliderProps = () => propsOf<SliderProps>(findPresentComponent(Grid3DSlider, surfaceFiber()));
const gridMapFiber = () => findPresentComponent(GridMap, surfaceFiber());
const gridMapProps = () => propsOf<GridMapProps>(gridMapFiber());
const batchPanelProps = () => propsOf<BatchPanelProps>(findPresentComponent(GridMapBatchPanel, gridMapFiber()));
// GridMap 把篩選後的 displayItems 原樣交給側欄列表（側欄收起時也在渲染），它就是「GridMap 此刻顯示的卡」。
const mapDisplayItems = (): GridMapItem[] | null => {
    const map = gridMapFiber();
    if (!map) return null;
    return propsOf<{ items: GridMapItem[] }>(findPresentComponent(SidePanelList, map))?.items ?? null;
};

type TuiDirectoryProps = {
    directoryKey: string;
    hiddenScope: LibraryHiddenScope;
    items: LibraryHomeCard[];
    batchConfig?: LibraryDirectoryBatchConfig;
    onOpen: (card: LibraryHomeCard) => void;
};

/** 此刻渲染首頁的 suite（選中的 suite 沒實現首頁時回退網格）。 */
const homeSuite = () => resolveLibrarySurface('home', useLibrarySuiteStore.getState().suite).suiteId;

/** 一首只有身份的線上歌（playback key `online:<provider>:<id>`），給播放佇列與正在播放的那首用。 */
const probeOnlineSong = (key: string): SongResult => {
    const [, providerId, mediaId] = key.split(':');
    return {
        id: mediaId, name: mediaId, artists: [], album: { id: 0, name: '' }, durationMs: 0,
        sourceRef: { kind: 'online', providerId, mediaId },
    } as SongResult;
};
const isTuiHome = () => homeSuite() === 'tui';
const tuiDirectoryProps = () => (isTuiHome() ? propsOf<TuiDirectoryProps>(findPresentComponent(LibraryTuiDirectory)) : null);
const isBravaisHome = () => homeSuite() === 'bravais';
const bravaisProps = () => (isBravaisHome() ? bravaisDirectoryProps() : null);

/** 當前的目錄（網格：開啟著的 GridMap；TUI：列表），以及它的會話 key、條目與批次配置。 */
type ProbeDirectory = {
    sessionId: string;
    items: LibraryDirectoryItem[];
    batchConfig?: LibraryDirectoryBatchConfig;
    /** 批次此刻能用（網格：批次面板開著；TUI：目錄有批次）。 */
    batchOpen: boolean;
};
const currentDirectory = (): ProbeDirectory | null => {
    if (isBravaisHome()) {
        const props = bravaisProps();
        if (!props) return null;
        return {
            sessionId: props.directoryKey,
            items: props.items.map(homeCardToDirectoryItem),
            batchConfig: props.batchConfig,
            batchOpen: isBravaisPanelOpen(props),
        };
    }
    if (isTuiHome()) {
        const props = tuiDirectoryProps();
        if (!props) return null;
        return {
            sessionId: props.directoryKey,
            items: props.items.map(homeCardToDirectoryItem),
            batchConfig: props.batchConfig,
            batchOpen: Boolean(props.batchConfig),
        };
    }
    const props = gridMapProps();
    if (!props) return null;
    const panel = batchPanelProps();
    return {
        sessionId: props.directoryKey ?? DEFAULT_DIRECTORY_SESSION_ID,
        items: props.items,
        batchConfig: panel?.config,
        batchOpen: Boolean(panel),
    };
};

/** 當前目錄讀寫的會話 key（網格的地圖沒開時為 null）。 */
const mapSessionId = (): string | null => currentDirectory()?.sessionId ?? null;

/** 當前列表作用域的隱藏 id（core 的隱藏 store；作用域取首頁模型的當前列表，沒有列表時落在 default）。 */
const currentHiddenIds = () => hiddenIdsOf(
    useHiddenCollectionsStore.getState().hiddenByScope,
    listState()?.hiddenScope ?? 'default',
);

const asId = (id: string | number) => String(id);
const nameOf = (name: unknown) => (typeof name === 'string' || typeof name === 'number' ? String(name) : '');

// 首頁一級頁籤來自首頁模型（core/home/homeSources 的 resolveHomeTabs，已翻譯）。
const readTabs = (): HomeProbeTab[] => (homeTabs()?.getState().tabs ?? []).map(tab => ({
    key: tab.key as HomeTabKey,
    label: tab.label,
    disabled: Boolean(tab.disabledReason),
    ...(tab.disabledReason ? { reason: tab.disabledReason } : {}),
}));

const summarizeDescriptor = (detail: unknown): HomeProbeDescriptor => detail as HomeProbeDescriptor;

const flattenDirectory = (nodes: LibraryDirectoryNode[] = []): LibraryDirectoryNode[] => (
    nodes.flatMap(node => [node, ...flattenDirectory(node.children)])
);

// ---- 隱藏管理面板（沒有批次配置時 GridMap 側面板裡的兩個開關）：只能點 DOM ----
const panelButton = (labelKey: string): HTMLButtonElement | null => {
    const root = firstHostElement(gridMapFiber());
    if (!root) return null;
    const label = i18n.t(labelKey);
    return [...root.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === label) ?? null;
};
// 隱藏檢視就是目錄會話裡的 visibilityMode（GridMap 的隱藏編輯模式讀寫它）。
const readHiddenView = (): HomeHiddenView => {
    const sessionId = mapSessionId();
    return sessionId ? getLibraryDirectorySession(sessionId).visibilityMode : 'browse';
};

/** 地圖此刻的批次範圍：可見 → 篩選 → 選中，全部從目錄會話與 core 的純規則現算。 */
const currentBatchScope = () => {
    const directory = currentDirectory();
    if (!directory) return null;
    const session = getLibraryDirectorySession(directory.sessionId);
    return resolveDirectoryBatchScope({
        items: directory.items,
        hiddenIds: currentHiddenIds(),
        visibilityMode: session.visibilityMode,
        query: session.query,
        selectedIds: new Set(session.selectedIds),
    });
};
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const waitFor = async (check: () => boolean, frames = 60): Promise<boolean> => {
    for (let frame = 0; frame < frames; frame += 1) {
        if (check()) return true;
        await nextFrame();
    }
    return check();
};
// GridMap 標題按鈕：開啟 / 關閉側面板（批次面板或隱藏管理面板）。
const titleButton = (): HTMLButtonElement | null => (
    firstHostElement(gridMapFiber())?.querySelector<HTMLButtonElement>('button[class*="group/grid-title"]') ?? null
);
const isPanelOpen = () => Boolean(batchPanelProps()) || Boolean(panelButton('home.hidePlaylists') || panelButton('home.finishHidingPlaylists'));
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// ---- 目錄命令：真實的命令定義，配一個只有 scope 與 t 的 context（目錄命令只用到這兩樣） ----
const DIRECTORY_COMMANDS = COMMAND_PALETTE_COMMANDS.filter(command => command.scope === 'directory-surface');
const directoryCommandContext = (): CommandPaletteContext => ({
    scope: {
        view: useAppViewStore.getState().view,
        filter: useAppViewStore.getState().commandFilter,
        grid: useGridSurfaceStore.getState().gridSurface,
        directory: useLibraryDirectorySurfaceStore.getState().directorySurface,
    },
    shared: { t: (key: string, fallback?: string) => i18n.t(key, { defaultValue: fallback }) },
}) as unknown as CommandPaletteContext;

/** 安裝 `window.__homeProbe`，返回解除安裝函式。 */
export const installHomeProbeApi = (bindings: HarnessBindings): (() => void) => {
    const api: HomeProbeApi = {
        ...bindings,
        // 模擬重啟：隱藏 store 是模組級狀態，重掛載不會重讀儲存；先從 localStorage 重讀一遍，
        // 「重啟後仍隱藏」斷言的才是持久化的那份。
        remount: () => {
            useHiddenCollectionsStore.getState().hydrate();
            useNavidromeHomeSectionStore.getState().hydrate();
            bindings.remount();
        },
        suite: () => useLibrarySuiteStore.getState().suite,
        homeSuite,
        suites: () => listLibrarySuites().map(suite => suite.id),
        // 與 DEV 浮層在首頁上點到的同一條：switchLibrarySuite（首頁沒有集合會話要衝刷）。
        setSuite: suiteId => switchLibrarySuite('home', suiteId),
        chrome: () => {
            const handle = useLibrarySuiteChromeStore.getState().chrome;
            if (!handle) return null;
            const declared = getLibrarySuite(handle.suiteId)?.chromeActions ?? [];
            return { suiteId: handle.suiteId, available: declared.map(action => action.id).filter(id => handle.isAvailable(id)) };
        },
        runChrome: actionId => useLibrarySuiteChromeStore.getState().chrome?.run(actionId) ?? false,
        setPlayQueue: playbackKeys => setPlayQueue(playbackKeys.map(probeOnlineSong)),
        setNowPlaying: (playbackKey, playing = true) => {
            setCurrentSong(playbackKey ? probeOnlineSong(playbackKey) : null);
            setPlayerState(playbackKey ? (playing ? PlayerState.PLAYING : PlayerState.PAUSED) : PlayerState.IDLE);
        },
        setEntryView: view => usePlaybackEntryViewStore.getState().setPlaybackEntryView(view),
        setWallToolsHost: setProbeWallToolsHost,
        volume: () => {
            const { volume, isMuted } = useAudioSettingsStore.getState();
            return { volume, isMuted };
        },
        paletteRequest: () => {
            const { seq, kind } = useAppViewStore.getState().commandPaletteRequest;
            return { seq, kind };
        },

        tabs: readTabs,
        tab: () => useSearchNavigationStore.getState().homeViewTab as HomeTabKey,
        setTab: tab => useSearchNavigationStore.getState().setHomeViewTab(tab as HomeViewTab),
        sections: () => (listState()?.sections ?? []).map(section => ({ id: section.id, active: section.active })),
        setSection: id => homeList()?.setSection(id) ?? false,
        items: () => {
            const state = listState();
            if (!state) return [];
            const hiddenIds = currentHiddenIds();
            return state.items.map(item => ({
                id: asId(item.id),
                name: nameOf(item.name),
                type: item.type,
                trackCount: item.trackCount,
                trackIds: item.trackIds,
                description: item.description,
                ...(item.isVirtual ? { isVirtual: true } : {}),
                hideable: isHideableDirectoryItem(item),
                hidden: isDirectoryItemHidden(item, hiddenIds),
            }));
        },
        visibleItems: () => {
            const bravais = bravaisProps();
            if (bravais) return filterDirectoryByVisibility(bravais.items, currentHiddenIds(), 'browse').map(item => asId(item.id));
            const tui = tuiDirectoryProps();
            if (tui) return filterDirectoryByVisibility(tui.items, currentHiddenIds(), 'browse').map(item => asId(item.id));
            return (sliderProps()?.items ?? []).map(item => asId(item.id));
        },
        scope: () => listState()?.hiddenScope ?? null,
        isLoading: () => Boolean(listState()?.isLoading),
        actions: () => (listState()?.actions ?? []).map(action => ({ id: action.id, disabled: action.disabled })),
        runAction: id => {
            const action = listState()?.actions.find(candidate => candidate.id === id);
            if (!action || action.disabled) return false;
            return homeList()?.runAction(id) ?? false;
        },
        // 與在檔案選擇框裡選中這個檔案一樣：經本地列表的控制程式碼交給首頁動作控制器（結果不影響返回值，提示看回調賬）。
        importPlaylistFile: async (fileName, text) => {
            const importPlaylistFile = homeList()?.importPlaylistFile;
            if (!importPlaylistFile) return false;
            await importPlaylistFile(new File([text], fileName, { type: 'audio/x-mpegurl' }));
            return true;
        },

        open: id => {
            const tui = tuiDirectoryProps() ?? bravaisProps();
            if (tui) {
                const card = filterDirectoryByVisibility(tui.items, currentHiddenIds(), 'browse').find(item => asId(item.id) === id);
                if (!card) return false;
                tui.onOpen(card);
                return true;
            }
            const props = sliderProps();
            const index = props?.items.findIndex(item => asId(item.id) === id) ?? -1;
            if (!props || index < 0) return false;
            props.onSelect(props.items[index], index);
            return true;
        },
        opened: () => getProbeLog().calls.filter(call => call.kind === 'openCollection').map(call => summarizeDescriptor(call.detail)),
        stack: () => useCollectionNavigationStore.getState().snapshot?.stack.map(collection => collection.name) ?? [],
        closeCollection: () => useCollectionNavigationStore.getState().clear(),

        openMap: () => {
            if (isBravaisHome()) {
                const props = bravaisProps();
                if (!props) return false;
                openBravaisDirectoryPanel(props);
                return true;
            }
            if (isTuiHome()) return Boolean(tuiDirectoryProps());
            const onOpenMap = propsOf<{ onOpenMap?: () => void }>(findPresentComponent(GridViewTabs, surfaceFiber()))?.onOpenMap;
            if (!onOpenMap) return false;
            onOpenMap();
            return true;
        },
        closeMap: () => {
            const bravais = bravaisProps();
            if (bravais) closeBravaisDirectoryPanel(bravais);
            const tui = tuiDirectoryProps() ?? bravais;
            if (tui) {
                const store = useLibraryDirectorySessionStore.getState();
                store.closeDirectory(tui.directoryKey);
                store.openDirectory(tui.directoryKey);
                return true;
            }
            const props = gridMapProps();
            if (!props) return false;
            props.onBack();
            return true;
        },
        isMapOpen: () => (isBravaisHome() ? Boolean(bravaisProps()) : isTuiHome() ? Boolean(tuiDirectoryProps()) : Boolean(gridMapFiber())),
        mapItems: () => {
            if (isTuiHome() || isBravaisHome()) {
                const scope = currentBatchScope();
                if (!scope) return [];
                const hiddenIds = currentHiddenIds();
                return scope.displayItems.map(item => ({
                    id: asId(item.id),
                    name: item.name,
                    type: item.type,
                    path: item.path,
                    description: item.description,
                    trackIds: item.trackIds,
                    ...(item.isVirtual ? { isVirtual: true as const } : {}),
                    hidden: isDirectoryItemHidden(item, hiddenIds),
                }));
            }
            const items = mapDisplayItems();
            if (!gridMapFiber() || !items) return [];
            const hiddenIds = currentHiddenIds();
            return items.map(item => ({
                id: asId(item.id),
                name: item.name,
                type: item.type,
                path: item.path,
                description: item.description,
                trackIds: item.trackIds,
                ...(item.isVirtual ? { isVirtual: true } : {}),
                hidden: isDirectoryItemHidden(item, hiddenIds),
            }));
        },
        setQuery: query => {
            const filter = useAppViewStore.getState().commandFilter;
            if (!filter) return false;
            filter.setQuery(query);
            return true;
        },
        // 地圖開著（TUI：列表在場）時讀它的目錄會話；網格的地圖關掉（會話已清）時為 null。
        getQuery: () => {
            const sessionId = mapSessionId();
            return sessionId ? getLibraryDirectorySession(sessionId).query : null;
        },

        batchAvailable: () => Boolean(listState()?.batchSelectionType),
        openPanel: () => {
            if (isBravaisHome()) {
                const props = bravaisProps();
                if (props) openBravaisDirectoryPanel(props);
                return Boolean(props);
            }
            if (isTuiHome()) return Boolean(tuiDirectoryProps());
            if (isPanelOpen()) return true;
            const button = titleButton();
            if (!button || button.disabled) return false;
            button.click();
            return true;
        },
        closePanel: () => {
            if (isBravaisHome()) {
                const props = bravaisProps();
                if (props) closeBravaisDirectoryPanel(props);
                return Boolean(props);
            }
            if (isTuiHome()) return Boolean(tuiDirectoryProps());
            if (!isPanelOpen()) return true;
            const button = titleButton();
            if (!button) return false;
            button.click();
            return true;
        },
        isBatchOpen: () => Boolean(currentDirectory()?.batchOpen),
        // 批次面板開著（TUI：目錄有批次）才有範圍（面板是否在場仍看元件樹；範圍本身從會話現算）。
        batchScope: (): HomeBatchScope | null => {
            const directory = currentDirectory();
            const scope = currentBatchScope();
            if (!directory?.batchOpen || !directory.batchConfig || !scope) return null;
            return {
                selectionType: directory.batchConfig.selectionType,
                itemIds: scope.context.items.map(item => asId(item.id)),
                trackIds: [...scope.context.trackIds],
                totalItemCount: scope.displayItems.length,
                actions: resolveDirectoryBatchActions(directory.batchConfig),
            };
        },
        batchSelect: (ids, selected = true) => {
            const directory = currentDirectory();
            if (!directory?.batchOpen) return false;
            useLibraryDirectorySessionStore.getState().setSelected(directory.sessionId, ids, selected);
            return true;
        },
        // 與面板的「全選」（TUI 的 Ctrl+A）一樣：選中的是當前篩選出的卡片。
        batchSelectAll: (selected = true) => {
            const directory = currentDirectory();
            const scope = currentBatchScope();
            if (!directory?.batchOpen || !scope) return false;
            useLibraryDirectorySessionStore.getState().replaceSelection(
                directory.sessionId,
                selected ? scope.displayItems.map(item => asId(item.id)) : [],
            );
            return true;
        },
        runBatch: async (action, arg) => {
            const directory = currentDirectory();
            const scope = currentBatchScope();
            if (!directory?.batchOpen || !directory.batchConfig || !scope) return false;
            const result = await runDirectoryBatchAction(
                directory.batchConfig,
                action,
                scope.context,
                action === 'create-playlist' ? (arg ?? 'Probe Playlist') : arg,
            );
            return result.ok;
        },
        directorySurface: () => useLibraryDirectorySurfaceStore.getState().directorySurface?.getState() ?? null,
        directoryCommands: () => {
            const context = directoryCommandContext();
            return DIRECTORY_COMMANDS.filter(command => isCommandPaletteCommandEnabled(command, context)).map(command => command.id);
        },
        runDirectoryCommand: async (id, input = '') => {
            const context = directoryCommandContext();
            const command = DIRECTORY_COMMANDS.find(candidate => candidate.id === id);
            if (!command || !isCommandPaletteCommandEnabled(command, context)) return false;
            return Boolean(await command.execute(input, context));
        },
        directoryNodes: () => flattenDirectory(listState()?.directoryTrees).map(node => ({
            path: node.path,
            rootPath: node.rootPath,
            depth: node.depth,
            ignored: Boolean(node.ignored),
            directTrackCount: node.directTrackCount,
            totalTrackCount: node.totalTrackCount,
        })),

        toggleHidden: id => {
            const tui = tuiDirectoryProps() ?? bravaisProps();
            if (tui) {
                const card = tui.items.find(candidate => asId(candidate.id) === id);
                if (!card || !isHideableDirectoryItem(card)) return false;
                useHiddenCollectionsStore.getState().toggleHidden(tui.hiddenScope, asId(card.id));
                return true;
            }
            const props = gridMapProps();
            const item = props?.items.find(candidate => asId(candidate.id) === id);
            if (!props?.onTogglePlaylistHidden || !item || !isHideableDirectoryItem(item)) return false;
            props.onTogglePlaylistHidden(item);
            return true;
        },
        hiddenView: readHiddenView,
        setHiddenView: async view => {
            const tui = tuiDirectoryProps() ?? bravaisProps();
            if (tui) {
                if (tui.batchConfig) return false;
                useLibraryDirectorySessionStore.getState().setVisibilityMode(tui.directoryKey, view);
                await wait(0);
                return readHiddenView() === view;
            }
            if (!gridMapFiber() || batchPanelProps()) return false;
            if (!isPanelOpen()) {
                titleButton()?.click();
                if (!await waitFor(isPanelOpen)) return false;
            }
            const wantsManage = view !== 'browse';
            if ((readHiddenView() !== 'browse') !== wantsManage) {
                (panelButton('home.hidePlaylists') ?? panelButton('home.finishHidingPlaylists'))?.click();
                if (!await waitFor(() => (readHiddenView() !== 'browse') === wantsManage)) return false;
            }
            if (wantsManage && (readHiddenView() === 'manage-hidden-only') !== (view === 'manage-hidden-only')) {
                (panelButton('home.showHiddenPlaylistsOnly') ?? panelButton('home.showAllPlaylists'))?.click();
                if (!await waitFor(() => readHiddenView() === view)) return false;
            }
            return readHiddenView() === view;
        },
        storedHidden: () => {
            try {
                return JSON.parse(localStorage.getItem(HIDDEN_STORAGE_KEY) ?? '{}') as Record<string, string[]>;
            } catch {
                return {};
            }
        },

        setLatency: (target, latency) => setProbeLatency(target, latency),
        addFault: addProbeFault,
        holdRefresh: kind => probeRefreshGate(kind).hold(),
        releaseRefresh: kind => probeRefreshGate(kind).release(),
        calls: () => getProbeLog().calls,
        requests: () => getProbeLog().requests,
        clearLog: () => {
            clearProbeCalls();
            clearProbeRequests();
        },
    };
    window.__homeProbe = api;
    return () => {
        if (window.__homeProbe === api) delete window.__homeProbe;
    };
};

