import type { ProbeFault } from '../libraryBehavior/fakeProviders';
import type { ProbeRefreshKind } from '../libraryBehavior/probeGates';
import type { ProbeCall, ProbeRequest } from '../libraryBehavior/probeLog';
import type { LibraryDirectoryBatchActionId, LibraryDirectorySurfaceState, LibraryDirectoryVisibilityMode } from '../../../src/library/core/directory/directory.contract';

// dev/probes/homeBehavior/probeApi.ts
// 首頁行為探針掛在 window 上的驅動介面。只有型別：component 用例 import 它不會把探針執行時帶進 Node。
//
// 介面按語義命名（條目、開啟、篩選、批選、隱藏、provider），與渲染形態無關；P3.4 起網格與 TUI 首頁實現同一套
// 簽名（homeProbeApi.ts，網格專屬概念在 TUI 上的對應寫在那裡的檔案頭），用例對兩套 suite 引數化。

/** 首頁的「頁」。folia（聚合歌單）只在兩級頁籤的首頁（網格、Bravais）裡有，TUI 沒有這一頁。 */
export type HomeTabKey = 'folia' | 'playlist' | 'radio' | 'albums' | 'local' | 'navidrome';

export type HomeProbeTab = {
    key: HomeTabKey;
    label: string;
    disabled: boolean;
    /** 不可用時的原因文案（按鈕的 aria-label）。 */
    reason?: string;
};

/** 當前頁籤 / section 的一個條目（來源列表裡的全部條目，隱藏的也在，標 hidden）。 */
export type HomeProbeItem = {
    id: string;
    name: string;
    type?: string;
    trackCount?: number;
    trackIds?: string[];
    description?: string;
    /** 虛擬條目（本地「全部歌曲」「我喜歡」、未知專輯 / 歌手）；不是虛擬條目時不出現。 */
    isVirtual?: true;
    /** 這類條目能不能隱藏（歌單類）。 */
    hideable: boolean;
    /** 隱藏了：可隱藏，且在當前作用域的隱藏表裡（core 的隱藏 store）。滑條上是否真的不見了看 visibleItems。 */
    hidden: boolean;
};

/** GridMap 當前顯示的一張卡（已應用隱藏檢視與篩選）。 */
export type HomeProbeMapItem = {
    id: string;
    name: string;
    type?: string;
    path?: string;
    description?: string;
    trackIds?: string[];
    isVirtual?: true;
    hidden: boolean;
};

/** 宿主收到的集合描述摘要（onOpenCollection）。 */
export type HomeProbeDescriptor = {
    key: string;
    source: string;
    providerId?: string;
    type: string;
    id: string;
    name: string;
    songIds?: string[];
    isVirtual?: boolean;
    editable?: boolean;
    entityId?: string;
};

export type HomeBatchSelectionType = 'folders' | 'albums' | 'artists';

/** 當前批次範圍：選中的條目（按卡片順序）與去重保序後的歌曲 id。 */
export type HomeBatchScope = {
    selectionType: HomeBatchSelectionType;
    itemIds: string[];
    trackIds: string[];
    /** 批次面板此刻可選的條目數（= GridMap 顯示的卡片數）。 */
    totalItemCount: number;
    /** 這個 section 提供的批次動作。 */
    actions: HomeBatchAction[];
};

/** 批次動作 id，與 core 的契約同一套（play、enqueue、create-playlist、remove、rescan-root、remove-root、clear-ignore）。 */
export type HomeBatchAction = LibraryDirectoryBatchActionId;

/** 目錄樹（本地資料夾的批次面板）裡的一個節點。 */
export type HomeDirectoryNode = {
    path: string;
    rootPath: string;
    depth: number;
    ignored: boolean;
    directTrackCount: number;
    totalTrackCount: number;
};

/** 「管理隱藏」檢視：browse 只看未隱藏的；manage 顯示全部並標出隱藏的；manage-hidden-only 只看隱藏的。與 core 的契約同一套。 */
export type HomeHiddenView = LibraryDirectoryVisibilityMode;

export type HomeProbeApi = {
    /** 種子、賬戶、Navidrome 墊片都就緒。 */
    ready: () => boolean;
    sandbox: boolean;

    // ---- 頁籤與條目 ----
    tabs: () => HomeProbeTab[];
    tab: () => HomeTabKey;
    setTab: (tab: HomeTabKey) => void;
    /** 本地 / Navidrome 頁簽下的二級 section（線上頁簽為空）。 */
    sections: () => { id: string; active: boolean }[];
    setSection: (id: string) => boolean;
    items: () => HomeProbeItem[];
    /** 滑條上實際顯示的條目 id（隱藏的不在）。 */
    visibleItems: () => string[];
    /** 當前列表的隱藏作用域（`online:${providerId}` / local / navidrome）。 */
    scope: () => string | null;
    isLoading: () => boolean;
    /** 當前列表右上角的動作按鈕（本地：匯入資料夾、重新整理、匯入歌單檔案；Navidrome：重新整理）。 */
    actions: () => { id: string; disabled: boolean }[];
    runAction: (id: string) => boolean;
    /** 等價於在檔案選擇器裡選了這個 m3u 檔案。 */
    importPlaylistFile: (fileName: string, text: string) => Promise<boolean>;

    // ---- 開啟 ----
    /** 等價於點開滑條上的這張卡（隱藏的卡不在滑條上，返回 false）。 */
    open: (id: string) => boolean;
    /** 宿主收到的集合描述（按時間順序）。 */
    opened: () => HomeProbeDescriptor[];
    /** 導航棧裡每一層的名字，自底向上。 */
    stack: () => string[];
    /** 關掉開啟的集合，回到首頁。 */
    closeCollection: () => void;

    // ---- GridMap 與篩選 ----
    openMap: () => boolean;
    closeMap: () => boolean;
    isMapOpen: () => boolean;
    mapItems: () => HomeProbeMapItem[];
    /** 經由當前註冊的命令篩選寫 query；沒有註冊者時返回 false。 */
    setQuery: (query: string) => boolean;
    getQuery: () => string | null;

    // ---- 批量 ----
    /** 當前列表有沒有批次動作（只有本地 folders / albums / artists 有）。 */
    batchAvailable: () => boolean;
    /** 開啟 / 關閉 GridMap 的側面板（有批次配置時是批次面板，否則是隱藏管理面板）。 */
    openPanel: () => boolean;
    closePanel: () => boolean;
    isBatchOpen: () => boolean;
    batchScope: () => HomeBatchScope | null;
    batchSelect: (ids: string[], selected?: boolean) => boolean;
    batchSelectAll: (selected?: boolean) => boolean;
    /** 執行批次動作；create-playlist 的引數是歌單名，三個根目錄動作的引數是路徑。 */
    runBatch: (action: HomeBatchAction, arg?: string) => Promise<boolean>;
    directoryNodes: () => HomeDirectoryNode[];

    // ---- 命令面板的目錄 surface ----
    /** 當前註冊的目錄 surface 的狀態（沒有正在互動的目錄時為 null）。 */
    directorySurface: () => LibraryDirectorySurfaceState | null;
    /** 此刻可用的目錄命令 id（用真實的命令定義與門控判斷）。 */
    directoryCommands: () => string[];
    /** 像在命令面板裡選中這條命令並回車一樣執行它（input 是面板裡輸入的文字）。 */
    runDirectoryCommand: (id: string, input?: string) => Promise<boolean>;

    // ---- 隱藏 ----
    /** 切換一張卡的隱藏（需要 GridMap 開啟，與卡片上的眼睛按鈕同一個回撥）。 */
    toggleHidden: (id: string) => boolean;
    hiddenView: () => HomeHiddenView;
    setHiddenView: (view: HomeHiddenView) => Promise<boolean>;
    /** localStorage 裡存的隱藏表。 */
    storedHidden: () => Record<string, string[]>;

    // ---- 線上 provider ----
    providers: () => string[];
    activeProvider: () => string;
    switchProvider: (providerId: string) => Promise<boolean>;
    /** 讓這個 provider 回到未登入（賬戶 store 的 clearAccount）：首頁線上頁籤變成 guest。 */
    signOut: (providerId: string) => void;
    /** fb11：宿主的舞臺模式（stageEnabled + onOpenStagePlayer，active 是 stageIsActive）；點舞臺入口記一筆 openStagePlayer。 */
    setStage: (stage: { enabled: boolean; active?: boolean }) => void;
    /** 宿主給不給「前往 Lattice」（onOpenLattice，預設不給）；給了之後點它記一筆 openLattice。 */
    setLattice: (enabled: boolean) => void;

    // ---- suite ----
    /** 選中的 suite（core/suite/useLibrarySuiteStore）。 */
    suite: () => string;
    /** 此刻渲染首頁的 suite（選中的 suite 沒實現首頁時是網格）。 */
    homeSuite: () => string;
    suites: () => string[];
    /** 與首頁上 DEV 浮層的按鈕同一條路徑（switchLibrarySuite）。 */
    setSuite: (suiteId: string) => void;

    // ---- suite 外觀動作（suite-chrome，B6 起 bravais 有） ----
    /** 此刻註冊著外觀動作的 suite，與它宣告的動作裡此刻可用的那些（命令面板列命令時問的是同一個控制程式碼）。 */
    chrome: () => { suiteId: string; available: string[] } | null;
    /** 像在命令面板裡執行這條外觀命令一樣執行它；沒有註冊者或此刻不可用時返回 false。 */
    runChrome: (actionId: string) => boolean;
    /** 命令面板最近一次被請求開啟（useAppViewStore.commandPaletteRequest；探針裡沒掛命令面板，用例讀它判斷滑動打開了面板）。 */
    paletteRequest: () => { seq: number; kind: string };
    /**
     * 把播放佇列換成這些線上歌（playback key `online:<provider>:<id>`）。探針的入隊回撥只記賬、不進播放 store，
     * 用例要「已在佇列」的狀態（bravais 聚焦卡的佇列按鈕）時用它。
     */
    setPlayQueue: (playbackKeys: string[]) => void;
    /**
     * fb3：把正在播放的那首換成這首線上歌（playback key；null 清空），並擺好播放 / 暫停狀態。探針的播放回調只記賬，
     * 用例要「正在播放」的卡片（暫停 / 繼續、進入按鈕、回來時展開）時用它模擬應用的播放器。
     */
    setNowPlaying: (playbackKey: string | null, playing?: boolean) => void;
    /** fb3：「播放後進入的檢視」（與設定頁、命令面板同一個 setter）。 */
    setEntryView: (view: 'player' | 'lattice' | 'stay') => void;
    /**
     * 牆面工具面板的假宿主（probeWallToolsHost）：擺可用性（合併；null 復位成「沒有歌」）。生成主題、洗牌、音量預覽、
     * 前往播放頁與佇列編輯只記賬（generateTheme / shuffleQueue / previewVolume / openPlayer / playQueueSong …）。
     */
    setWallToolsHost: (snapshot: { themeGeneration?: 'ready' | 'busy' | 'unavailable'; canShuffleQueue?: boolean } | null) => void;
    /** 應用的音量 store（useAudioSettingsStore：播放條、播放頁面板、工具面板讀寫的同一份）。 */
    volume: () => { volume: number; isMuted: boolean };

    // ---- 環境 ----
    /** 重新掛載整個首頁（宿主 + Grid3D），模擬重啟後回到首頁（隱藏 store 先從儲存重讀）。 */
    remount: () => void;
    localSongIds: () => string[];
    localPlaylists: () => { id: string; name: string; songIds: string[] }[];
    setLatency: (target: string, latency: { first?: number; rest?: number }) => void;
    addFault: (fault: ProbeFault) => void;
    holdRefresh: (kind: ProbeRefreshKind) => void;
    releaseRefresh: (kind: ProbeRefreshKind) => void;
    calls: () => ProbeCall[];
    requests: () => ProbeRequest[];
    clearLog: () => void;
};

declare global {
    interface Window {
        __homeProbe?: HomeProbeApi;
    }
}
