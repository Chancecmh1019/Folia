import type { PersonalFmLaunch } from '../../../types/personalFm';
import type { HomeOnlineViewTab, HomeViewTab, LocalLibraryGroup, LocalSong, SongResult } from '../../../types';
import type { MediaId, ProviderAccountSummary, ProviderCollection, ProviderUser } from '../../../types/onlineMusic';
import type { NavidromeConfig, SubsonicAlbum, SubsonicArtist, SubsonicPlaylist, SubsonicSong } from '../../../types/navidrome';
import type { LibraryCollectionDescriptor, NavidromeGridViewCollectionType } from '../collection/collection.contract';
import type { LibraryDirectoryNode, LibraryDirectorySelectionType, LibraryHiddenScope } from '../directory/directory.contract';

// src/library/core/home/homeModel.contract.ts
// 首頁模型的契約（P3.3 從網格的 Grid3D 裡提出來）：來源與頁籤、線上首頁資料（收藏專輯、電臺 feed）的資源、
// 首頁卡片的檢視模型、首頁動作（匯入、私人 FM、開啟卡片）的控制器與埠。任何一套 suite 的首頁都按這些型別
// 拿資料，不依賴網格。只有型別。

/**
 * 首頁的一頁（與應用的 HomeViewTab 同一套）。首頁是兩級頁籤：一級是組（LibraryHomeGroupKey），二級是組裡的頁。
 * 線上組有四頁；Folia、本地、Navidrome 各只有一頁（本地與 Navidrome 的二級頁籤是各自的 section，由它們的首頁模型給）。
 * 存下來的、命令面板與頁籤控制程式碼用的都是「頁」的 key，組由頁推出（core/home/homeSources 的 homeGroupOfTab）。
 */
export type LibraryHomeTabKey = HomeViewTab;
/** 線上來源的頁籤。探索（explore）是平臺自己的推薦頁：沒有卡片列表，由 suite 自己畫（網格掛 ExploreSurface）。 */
export type LibraryHomeOnlineTab = HomeOnlineViewTab;
/** 首頁的一級組：Folia（聚合歌單）、當前線上音源、本地、Navidrome。模組的首頁頁面也在一級，由宿主另外交來（extraTabs）。 */
export type LibraryHomeGroupKey = 'folia' | 'online' | 'local' | 'navidrome';

/** 待翻譯的文案：core 只給 i18n key 與插值，翻譯在繫結 / 端口裡做（fallback 是翻譯為空時的兜底）。 */
export type LibraryHomeMessage = {
    key: string;
    values?: Record<string, string | number>;
    fallback?: string;
};

/** 一個一級頁籤：不可用時帶原因（按鈕停用，原因作提示）。 */
export type LibraryHomeTab = {
    key: LibraryHomeTabKey;
    label: LibraryHomeMessage;
    disabledReason?: LibraryHomeMessage;
};

/** 已翻譯的頁籤（繫結交給 renderer 的形狀）。 */
export type LibraryHomeTabView = {
    key: LibraryHomeTabKey;
    label: string;
    disabledReason?: string;
};

/**
 * 一個一級組（已翻譯）。`tabs` 是組裡的頁，順序同頁籤條；線上組的頁就是它的二級頁籤，其餘各組只有一頁。
 * 線上組的名字是當前線上音源的名字（清單裡的列表名），一個音源都沒啟用時是一個通用的詞。
 */
export type LibraryHomeGroupView = {
    key: LibraryHomeGroupKey;
    label: string;
    /** 當前頁在這個組裡。 */
    active: boolean;
    tabs: LibraryHomeTabView[];
    /**
     * 點這個組去哪一頁：組裡記住的那一頁（線上組是上次停的那一頁）可用就是它，否則第一個可用的頁。
     * 一頁都不可用時：線上組仍給第一頁（組不停用——那一頁自己說明為什麼不可用），其餘為 null。
     */
    target: LibraryHomeTabKey | null;
    /** 組整個不可用的原因（target 為 null 時）。 */
    disabledReason?: string;
};

/** 線上 provider 的賬戶檢視（規則見 core/account/onlineProviderAccountView）。 */
export type LibraryHomeAccountView = 'resolving' | 'guest' | 'authenticated' | 'accountless';

/** 當前線上來源：provider、賬戶、能用哪些頁籤。 */
export type LibraryHomeOnlineSource = {
    providerId: string;
    providerLabel: string;
    provider?: ProviderAccountSummary;
    user: ProviderUser | null;
    accountView: LibraryHomeAccountView;
    /** 賬戶登入過期（provider 報 auth-required）。 */
    needsRelogin: boolean;
    /** 賬戶歌單頁籤的條目（含雲盤）。 */
    collections: ProviderCollection[];
    canUsePlaylists: boolean;
    canUseAlbums: boolean;
    canUseRadio: boolean;
    /** provider 有自己的推薦頁（capabilities.explore）：沒有時探索頁籤不出現。 */
    canUseExplore: boolean;
    /** provider 支援私人 FM 模式（FM 卡的描述顯示當前模式）。 */
    hasPersonalFmModes: boolean;
};

/** 本地曲庫能不能用（瀏覽器要安全上下文與檔案系統 API）。 */
export type LibraryHomeLocalAvailability = {
    supported: boolean;
    reason: 'insecure-http' | 'file-system-api-unavailable' | null;
};

/** 線上首頁資料的歸屬：哪個 provider 的哪個賬戶。換了歸屬，舊資料與還在路上的應答都作廢。 */
export type LibraryHomeFeedOwner = {
    providerId: string;
    userId: MediaId;
};

export type LibraryHomeFeedStatus = 'idle' | 'loading' | 'ready' | 'error';

export type LibraryHomeFeedSnapshot<TData> = {
    owner: LibraryHomeFeedOwner | null;
    status: LibraryHomeFeedStatus;
    /** 這個歸屬下至少成功讀到過一次（ensure 據此決定要不要讀）。 */
    loaded: boolean;
    data: TData;
};

/**
 * 一份線上首頁資料（收藏專輯、電臺 feed）。實現在 core/home/online/onlineHomeFeeds.service：每次讀取領一個 generation，
 * 換歸屬或重新讀取都會讓舊的讀取作廢——晚到的應答直接丟掉，不會落進新 provider / 新賬戶的列表。
 */
export interface LibraryHomeFeedResource<TData> {
    getSnapshot(): LibraryHomeFeedSnapshot<TData>;
    subscribe(listener: () => void): () => void;
    /** 換歸屬（null：沒有賬戶或 provider 不支援）：清空資料、作廢進行中的讀取。同一歸屬重複設定不起作用。 */
    setOwner(owner: LibraryHomeFeedOwner | null): void;
    /** 這個歸屬下還沒讀到過就讀一次；正在讀或已讀到時什麼都不做。 */
    ensure(): Promise<void>;
    /** 不管讀沒讀過都重新讀（舊資料保留到新資料到達）；沒有歸屬時什麼都不做。 */
    reload(): Promise<void>;
}

/** 電臺頁籤的資料（omni.getHomeFeed 的結果；封面在讀取時就按 provider 解析好）。 */
export type LibraryHomeRadioFeed = {
    personalFmCoverUrl?: string;
    /** false：provider 這次沒給私人 FM 的歌（平臺沒有可拿來起電臺的歌時），FM 卡不出現。未宣告時照舊出現。 */
    hasPersonalFm?: boolean;
    dailyCoverUrl: string;
    dailyCount: number;
    /** 未宣告時沿用舊 feed 的支援語義；預設環境裝配會明確提供實際 provider 能力。 */
    supportsDailySongs?: boolean;
    recommended: ProviderCollection[];
    /** 有一塊沒讀到（按空顯示）：資源不記成讀過，下次進電臺頁再讀。 */
    partial?: true;
};

/**
 * 宿主（library/app）為首頁建立、交給任何 suite 的資源與控制器。一個首頁一份，切 suite 不重建。
 * 生命週期跟著「首頁真的離開」（首頁整個藏起或解除安裝），不跟某個 suite 的首頁元件：換 suite 時新 suite 的首頁
 * 讀到的是同一份資料、不重新請求；離開首頁時宿主放掉線上資料的歸屬、讓 Navidrome 概覽與資料夾樹作廢，
 * 回到首頁再讀（見 library/app/useLibraryHomeResources 與 core/home/libraryHomeLifetime.service）。
 */
export type LibraryHomeResources = {
    favoriteAlbums: LibraryHomeFeedResource<ProviderCollection[]>;
    radioFeed: LibraryHomeFeedResource<LibraryHomeRadioFeed | null>;
    actions: LibraryHomeActionsController;
    /** Navidrome 頁籤的概覽（進頁籤時 ensure；離開頁籤或首頁時作廢，下次進來重讀）。 */
    navidromeOverview: LibraryNavidromeHomeResource;
    /** 本地資料夾樹（本地頁籤 ensure；曲庫變了重讀；離開頁籤或首頁時作廢）。 */
    localDirectoryTrees: LibraryLocalDirectoryTreesResource;
};

/**
 * 首頁的一張卡（網格滑條與 GridMap、TUI 的一行共用的檢視模型）。目錄條目的業務欄位之外，
 * `raw` 是卡片背後的來源物件（開啟集合時用），Navidrome 專輯另帶幾項展示欄位。
 */
export type LibraryHomeCard = {
    id: string | number;
    name: string;
    type?: string;
    coverUrl?: string;
    description?: string;
    summary?: string;
    trackCount?: number;
    trackIds?: string[];
    isVirtual?: boolean;
    raw?: unknown;
    /** Navidrome 專輯卡的展示欄位（交給集合描述）。 */
    albumArtist?: string;
    albumYear?: number;
    albumGenre?: string;
    albumDuration?: number;
    /** Navidrome 自建歌單可編輯。 */
    editable?: boolean;
};

/** 本地掃描進度（匯入 / 重掃時曲庫服務廣播）。 */
export type LibraryHomeScanProgress = {
    active: boolean;
    folderName: string;
    totalSongs: number;
    completedSongs: number;
};

/** 首頁動作控制器的快照：哪個匯入在進行、掃描進度。 */
export type LibraryHomeActionsSnapshot = {
    importingFolder: boolean;
    refreshingFolders: boolean;
    importingPlaylist: boolean;
    scan: LibraryHomeScanProgress | null;
};

/** 首頁動作的結果（存判別式；要顯示的提示已經經埠發出）。 */
export type LibraryHomeActionResult =
    | { ok: true }
    | { ok: false; reason: 'busy' | 'unsupported' | 'failed' };

/** 歌單檔案匯入的結果（埠把曲庫服務的結果壓成這幾個數）。 */
export type LibraryHomePlaylistImportResult = {
    /** 建出來的歌單名；一首都沒匹配上時為 null（不建歌單）。 */
    playlistName: string | null;
    matchedCount: number;
    /** 沒匹配上或匹配到多首的路徑數。 */
    skippedCount: number;
    /** 宿主已經自己把結果告訴使用者了（它的匯入對話方塊裡有預覽和提示）：這邊不再發提示。playlistName 為 null 是取消或沒寫成。 */
    reported?: boolean;
};

/** 埠發出的提示：alert 是阻塞式提示框（原先的 window.alert），status 是應用內狀態訊息。 */
export type LibraryHomeNotice =
    | { kind: 'alert'; message: LibraryHomeMessage }
    | { kind: 'status'; type: 'error' | 'info' | 'success'; message: LibraryHomeMessage };

/** 開啟集合的入口（宿主的 openGridView）。 */
export type LibraryHomeOpenCollection = (collection: LibraryCollectionDescriptor) => void;

/**
 * 首頁動作的副作用埠（宿主裝配，見 library/app/createLibraryHomePort）：本地曲庫服務、私人 FM 與播放、
 * 集合描述工廠、提示的翻譯與顯示都在宿主一側；core 只決定調哪些、按什麼順序、什麼時候算忙。
 */
export interface LibraryHomePort {
    localAvailability(): LibraryHomeLocalAvailability;
    /** 選一個資料夾匯入；返回新匯入的歌曲數。 */
    importFolder(): Promise<number>;
    /** 重掃全部匯入根；返回新匯入的歌曲數。 */
    resyncAllFolders(): Promise<number>;
    /** 讀一個歌單檔案（Folia 的 JSON 或 M3U）並建歌單；本地歌用宿主此刻的曲庫去認。 */
    importPlaylistFile(file: File): Promise<LibraryHomePlaylistImportResult>;
    /** 重新讀取本地曲庫。 */
    refreshLocalSongs(): Promise<void> | void;
    /** 訂閱掃描進度；返回退訂函式。 */
    subscribeScanProgress(listener: (progress: LibraryHomeScanProgress | null) => void): () => void;
    getPersonalFm(selection?: PersonalFmLaunch, providerId?: string): Promise<SongResult[]>;
    playPersonalFm(song: SongResult, queue: SongResult[]): void;
    describeOnlineCollection(collection: Record<string, unknown>, providerId: string): LibraryCollectionDescriptor;
    describeLocalGroup(group: LocalLibraryGroup): LibraryCollectionDescriptor;
    describeNavidromeCard(card: LibraryHomeCard, type: NavidromeGridViewCollectionType): LibraryCollectionDescriptor;
    notify(notice: LibraryHomeNotice): void;
}

/**
 * 首頁動作控制器（實現在 core/home/libraryHomeActions.service，宿主建立，經 homeResources 交給 suite）。
 * 三個本地匯入動作共用一個「忙」：任何一個在進行或掃描進行中時再提交返回 busy（歌單檔案匯入只看自己）。
 */
export interface LibraryHomeActionsController {
    getSnapshot(): LibraryHomeActionsSnapshot;
    /** 第一個訂閱者到來時開始聽掃描進度，最後一個離開時停。 */
    subscribe(listener: () => void): () => void;
    importFolder(): Promise<LibraryHomeActionResult>;
    refreshFolders(): Promise<LibraryHomeActionResult>;
    importPlaylistFile(file: File): Promise<LibraryHomeActionResult>;
    /** 取私人 FM 並從第一首開始播放（取不到歌時什麼都不做）。 */
    playPersonalFm(): Promise<LibraryHomeActionResult>;
    /** 開啟線上卡片：私人 FM 直接播放，其餘交給宿主開啟集合。 */
    openOnlineCard(card: LibraryHomeCard, providerId: string, open: LibraryHomeOpenCollection): Promise<LibraryHomeActionResult>;
    openLocalGroup(group: LocalLibraryGroup, open: LibraryHomeOpenCollection): void;
    openNavidromeCard(card: LibraryHomeCard, type: NavidromeGridViewCollectionType, open: LibraryHomeOpenCollection): void;
}

/** 列表右上角的一個動作（本地：匯入資料夾、重新整理、匯入歌單檔案；Navidrome：重新整理）。 */
export type LibraryHomeListAction = {
    id: string;
    labelKey: string;
    /** labelKey 翻譯為空時的兜底文字。 */
    fallbackLabel?: string;
    /** 懸停提示的 key（不給時用 labelKey）。 */
    titleKey?: string;
    /** 這個動作正在進行（按鈕顯示轉圈）。 */
    pending: boolean;
    disabled: boolean;
};

/** Navidrome 首頁概覽的資料（一次讀完：全部專輯按字母序、最近新增 / 播放、歌單、歌手、隨機與收藏的歌）。 */
export type LibraryNavidromeHomeData = {
    albums: SubsonicAlbum[];
    recentlyAddedAlbums: SubsonicAlbum[];
    recentlyPlayedAlbums: SubsonicAlbum[];
    playlists: SubsonicPlaylist[];
    artists: SubsonicArtist[];
    randomSongs: SubsonicSong[];
    favoriteSongs: SubsonicSong[];
};

export type LibraryNavidromeHomeSnapshot = {
    /** 讀取時的伺服器配置；沒有配置時為 null（首頁顯示「去設定」）。 */
    config: NavidromeConfig | null;
    isLoading: boolean;
    data: LibraryNavidromeHomeData;
};

/** Navidrome 首頁概覽資源（實現在 core/home/navidrome/navidromeHomeLibrary.service）。每次 load 重新讀配置，晚到的舊讀取丟掉。 */
export interface LibraryNavidromeHomeResource {
    getSnapshot(): LibraryNavidromeHomeSnapshot;
    subscribe(listener: () => void): () => void;
    load(): Promise<void>;
    /** 作廢之後還沒讀過就讀一次（正在讀或已經讀過時什麼都不做）。顯示 Navidrome 頁籤的 surface 掛載時調。 */
    ensure(): Promise<void>;
    /** 讓下一次 ensure 重新讀（資料保留到新資料到達）。離開 Navidrome 頁籤或首頁時由宿主調。 */
    invalidate(): void;
}

export type LibraryLocalDirectoryTreesSnapshot = {
    trees: LibraryDirectoryNode[];
    /** 至少讀完過一次（空曲庫的「匯入資料夾」提示要等它）。 */
    loaded: boolean;
};

/** 本地資料夾樹資源（實現在 core/directory/localDirectoryTrees.service）：按曲庫讀匯入根的快照建樹，晚到的舊讀取丟掉。 */
export interface LibraryLocalDirectoryTreesResource {
    getSnapshot(): LibraryLocalDirectoryTreesSnapshot;
    subscribe(listener: () => void): () => void;
    /** songs 不給時由服務自己讀曲庫（恢復忽略目錄之後用）。 */
    load(songs?: readonly LocalSong[]): Promise<void>;
    /** 按這份曲庫讀過（同一個陣列）且沒作廢時什麼都不做，否則按它讀。顯示本地頁籤的 surface 掛載與曲庫變化時調。 */
    ensure(songs: readonly LocalSong[]): Promise<void>;
    /** 讓下一次 ensure 重新讀（樹保留到新樹到達）。離開本地頁籤或首頁時由宿主調。 */
    invalidate(): void;
}

/**
 * 首頁此刻掛著的列表（任何 suite 的首頁註冊，見 core/home/useLibraryHomeSurfaceStore）：當前頁籤 / section 的
 * 全部條目（隱藏的也在）、目錄會話 key、隱藏作用域、section 與動作。行為探針與以後的命令面板從這裡讀，不碰元件樹。
 */
export type LibraryHomeListState = {
    tab: LibraryHomeTabKey;
    directoryKey: string;
    hiddenScope: LibraryHiddenScope;
    sections: { id: string; label: string; active: boolean }[];
    items: LibraryHomeCard[];
    isLoading: boolean;
    actions: { id: string; label: string; disabled: boolean }[];
    /** 這個列表支援的批次型別（沒有批次時為 null）。 */
    batchSelectionType: LibraryDirectorySelectionType | null;
    /** 本地資料夾的目錄樹（只有本地 folders 有）。 */
    directoryTrees?: LibraryDirectoryNode[];
};

export interface LibraryHomeListHandle {
    getState(): LibraryHomeListState;
    /** 切到某個 section；沒有這個 section 時返回 false。 */
    setSection(id: string): boolean;
    /** 等價於點右上角的這個動作（停用或不存在時返回 false）。 */
    runAction(id: string): boolean;
    /** 用這個檔案匯入歌單（只有本地列表有）。 */
    importPlaylistFile?(file: File): Promise<boolean>;
}

export type LibraryHomeTabsState = {
    active: LibraryHomeTabKey;
    /** 全部的頁（各組的頁按頁籤條的順序排成一排）。 */
    tabs: LibraryHomeTabView[];
    /** 一級組（兩級頁籤的首頁給；列表形態、只按來源分組的 TUI 不給）。 */
    groups?: LibraryHomeGroupView[];
};

export interface LibraryHomeTabsHandle {
    getState(): LibraryHomeTabsState;
    /** 切到這一頁（它所在的組隨之成為當前組；不存在或不可用時返回 false）。 */
    setTab(tab: LibraryHomeTabKey): boolean;
    /**
     * 首頁自己的 F6 / Shift+F6 頁籤迴圈（bravais），含宿主的擴充套件頁籤：從當前項（開著的擴充套件頁籤，沒有就是原生的當前頁籤）
     * 往後 / 往前切一個，沒得切時返回 false。宿主的整頁頁面（模組的首頁頁面）蓋住首頁、首頁的按鍵監聽讓出時，
     * 頁面裡按同一對鍵轉交到這裡，迴圈不會在進入頁面之後斷掉。沒有這個迴圈鍵的 suite 不提供。
     */
    cycleTab?(delta: 1 | -1): boolean;
}
