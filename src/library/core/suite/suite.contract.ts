import type { LocalSong, SongResult, StatusMessage, Theme } from '../../../types';
import type { MediaId } from '../../../types/onlineMusic';
import type { LibraryAccountActionId, LibraryAccountController, LibraryAccountSurfaceProps } from '../account/account.contract';
import type { LibraryArtistResource } from '../artist/artist.contract';
import type { CollectionNavigationOrigin, LibraryCollectionDescriptor } from '../collection/collection.contract';
import type { LibraryDirectoryBatchController } from '../directory/directory.contract';
import type { LibraryHomeData } from '../home/home.contract';
import type { LibraryHomeResources } from '../home/homeModel.contract';
import type { CollectionMutationController } from '../collection/mutations/mutations.contract';
import type { LibraryPlaybackPort } from '../shared/ports.contract';
import type { CollectionResource } from '../shared/resource.contract';
import type { LibrarySuiteChromeActionMeta } from './suiteChrome.contract';

// src/library/core/suite/suite.contract.ts
// UI suite 的能力契約：core 定義有哪些 surface、每個 surface 上有哪些動作、宿主交給任何一套 suite 的輸入；
// suite 在自己的 entry.ts 裡宣告「我實現了哪些 surface、哪些動作」。沒實現的 surface 由預設 suite（grid）渲染，
// 沒宣告的動作不出現在那套 UI 和命令面板裡（core 判定「這個集合此刻能不能做」，suite 宣告「我的 UI 做不做」，
// 兩者取交集）。發現與解析在 src/library/registry.ts，純規則在 core/suite/librarySuites。
// 這裡只有型別；對 React 元件只用一個結構化的最小型別（契約不 import react）。

/**
 * 目錄 / GridMap 屬於 home；以後有 search 再加。account（A5）是登入彈窗與切換確認框：它不是一頁，疊在首頁之上，
 * 由首頁外殼裡的賬戶宿主按當前 suite 解析（契約見 ./account）。
 */
export type LibrarySurfaceId = 'home' | 'collection' | 'artist' | 'account';

/**
 * suite 的標識，由 registry 從 `suites/<id>/entry.ts` 發現（開發版才有 tui）。用字串而不是寫死的聯合：
 * 合法的 id 只有 registry 知道，state 層不 import registry。
 */
export type LibrarySuiteId = string;

/**
 * 集合 surface 的語義動作（home / directory 的動作 P3 再補）。與其它清單的對應：
 *
 * | LibraryActionId | core 能力來源 | 命令面板（GridSurfaceActionId） |
 * | --- | --- | --- |
 * | play / enqueue | 條目本身可播放 | —（卡片 / 行上的動作） |
 * | play-scope / enqueue-scope | useCollectionActions 的 scope | play-filtered / enqueue-filtered |
 * | shuffle-scope | 同 play-scope（隨機播放當前範圍：打亂後成為佇列，useCollectionActions 的 shuffleScope） | shuffle-play-filtered |
 * | collect / collect-scope | 宿主的播放埠給了 collectTracks（收進速記簿） | collect-filtered（只有 collect-scope） |
 * | save-to-playlist | 宿主的播放埠給了 pickPlaylistFor，且 canPickPlaylistFor 說這首能進（應用的歌單選擇器，含「我喜歡」） | —（卡片上的按鈕） |
 * | filter | 瀏覽會話（總是可用） | —（命令面板的篩選框） |
 * | sort | 本地資料夾才排序 | sort-file-name / sort-modified-date / sort-album-track / sort-toggle-direction |
 * | reload | useCollectionActions 的 reload | reload-online-collection |
 * | resume-sync | 資源的 sync 中斷 | — |
 * | remove-entry | CollectionMutationCapabilities.removeEntry | — |
 * | subscribe | .subscribe | toggle-subscribe |
 * | rename | .rename | — |
 * | delete-collection | .deleteCollection | — |
 * | resync-folder | .resyncFolder | resync-folder |
 * | resync-all-folders | .resyncAllFolders | resync-all-folders |
 * | reorder-playlist | .reorderPlaylist | reorder-playlist |
 * | export-playlist | .exportPlaylist | export-playlist |
 * | save-to-folia | .saveToFolia（平臺歌單 / 專輯存成 Folia 歌單） | save-to-folia |
 * | refresh-from-origin | .refreshFromOrigin（轉存來的 Folia 歌單從原歌單更新） | refresh-from-origin |
 * | edit-entity | .editEntity | edit-entity |
 * | set-cover | .setCover | set-cover |
 * | organize-song-info | .organizeSongInfo | organize-song-info |
 * | match-song | .matchSong | — |
 * | add-to-playlist | .addToPlaylist | — |
 * | create-playlist | .createPlaylist | — |
 * | daily-date | .dailyDate | — |
 * | open-album / open-artist | 曲目上的專輯 / 歌手能解析出目錄引用（core/shared/trackLinks：resolveTrackAlbumLink / resolveTrackArtistLinks） | —（卡片 / 行上的連結，交給宿主的 onOpenAlbum / onOpenArtist） |
 *
 * CollectionMutationCapabilities.editCollection 不是動作：編輯模式屬於 renderer，網格把它宣告成自己的
 * 區域性動作 `toggle-edit-mode`（同名命令）。對映的程式碼版本在 core/suite/librarySuites 與 collectionSurface。
 */
export type LibraryActionId =
    | 'play'
    | 'enqueue'
    | 'play-scope'
    | 'shuffle-scope'
    | 'enqueue-scope'
    | 'collect'
    | 'collect-scope'
    | 'save-to-playlist'
    | 'filter'
    | 'sort'
    | 'reload'
    | 'resume-sync'
    | 'remove-entry'
    | 'subscribe'
    | 'rename'
    | 'delete-collection'
    | 'resync-folder'
    | 'resync-all-folders'
    | 'reorder-playlist'
    | 'export-playlist'
    | 'save-to-folia'
    | 'refresh-from-origin'
    | 'edit-entity'
    | 'set-cover'
    | 'organize-song-info'
    | 'match-song'
    | 'add-to-playlist'
    | 'create-playlist'
    | 'daily-date'
    | 'open-album'
    | 'open-artist';

/**
 * 首頁 surface 的語義動作（P3.4 補上；suite 在 entry 的 home 聲明裡列出自己實現了哪些）。目錄（GridMap / TUI 的
 * 目錄列表）是首頁的一部分，目錄命令面板的動作與它們一一對應（core/directory/directorySurface 的
 * DIRECTORY_SURFACE_ACTION_SOURCES）；首頁列表右上角的動作（匯入、重新整理）對應 home-* 這幾個。
 *
 * | LibraryHomeActionId | 目錄 surface 動作 / 首頁列表動作 |
 * | --- | --- |
 * | directory-filter | —（命令面板的篩選框，目錄會話的 query） |
 * | directory-select | select-all、clear-selection（以及 suite 自己的選擇入口） |
 * | directory-play-selection / directory-enqueue-selection | play-selection / enqueue-selection |
 * | directory-create-playlist | create-playlist |
 * | directory-remove-selection | remove-selection |
 * | directory-rescan-root / directory-remove-root / directory-clear-ignore | rescan-root / remove-root / clear-ignore |
 * | directory-manage-hidden / directory-toggle-hidden | manage-hidden / toggle-hidden |
 * | home-import-folder / home-refresh-folders / home-import-playlist | 本地列表的 import-folder / refresh-folders / import-playlist |
 * | home-refresh-navidrome | Navidrome 列表的 refresh |
 * | explore-collect / explore-save-to-playlist | 探索頁歌曲卡片上的加入速記簿 / 收藏到歌單（宿主的播放埠給了 collectTracks / pickPlaylistFor，與集合頁的 collect / save-to-playlist 同一對） |
 */
export type LibraryHomeActionId =
    | 'directory-filter'
    | 'directory-select'
    | 'directory-play-selection'
    | 'directory-enqueue-selection'
    | 'directory-create-playlist'
    | 'directory-remove-selection'
    | 'directory-rescan-root'
    | 'directory-remove-root'
    | 'directory-clear-ignore'
    | 'directory-manage-hidden'
    | 'directory-toggle-hidden'
    | 'home-import-folder'
    | 'home-refresh-folders'
    | 'home-import-playlist'
    | 'home-refresh-navidrome'
    | 'explore-collect'
    | 'explore-save-to-playlist';

/**
 * 歌手頁 surface 的語義動作（P4.2）。能力由 core/artist/artistSurface 從歌手資源的快照判定（純規則），
 * suite 在 entry 的 artist 聲明裡列出自己實現了哪些，兩者取交集才出現在那套 UI 與命令面板裡。
 *
 * | LibraryArtistActionId | core 能力 | 命令面板（LibraryArtistSurfaceActionId） |
 * | --- | --- | --- |
 * | play / enqueue | 有可播放的熱門歌曲（單曲，卡片 / 行上的動作） | — |
 * | play-scope | 可播放的熱門歌曲 > 0（以它們為佇列從第一首播） | play-top-songs |
 * | shuffle-scope | 同 play-scope（隨機播放熱門歌曲：打亂後成為佇列） | shuffle-top-songs |
 * | enqueue-scope | 可入隊的熱門歌曲 > 0（靜默整批入隊，歌手頁報實際收下的條數） | enqueue-top-songs |
 * | filter | 總是可用（瀏覽會話的 query，只篩專輯名） | —（命令面板的篩選框） |
 * | reload | 線上 / Navidrome 歌手（或任何載入失敗的歌手）不在載入中 | reload |
 * | resume-sync | 專輯分頁失敗中斷 | retry-albums |
 * | edit-entity | 本地歌手且描述帶實體 id | edit-entity |
 * | open-album / open-artist | 有專輯 / 有熱門歌曲（專輯卡、歌曲上的歌手 / 專輯連結） | — |
 * | open-all-songs | 線上歌手、詳情已到且熱門歌曲之外還有歌（快照的 hasMoreSongs）；開啟「全部歌曲」那一層集合 | open-all-songs |
 */
export type LibraryArtistActionId =
    | 'play'
    | 'enqueue'
    | 'play-scope'
    | 'shuffle-scope'
    | 'enqueue-scope'
    | 'filter'
    | 'reload'
    | 'resume-sync'
    | 'edit-entity'
    | 'open-album'
    | 'open-artist'
    | 'open-all-songs';

/**
 * 某個 surface 上實際渲染它的那套 suite 宣告的動作：core 動作與 suite 自己的區域性動作
 * （網格的 toggle-info-panel、toggle-track-list、toggle-edit-mode……）。宿主按 registry 解析後傳給 surface，
 * surface 向命令面板釋出時只發布這裡有的（再與 core 能力取交集）。
 */
export type LibraryDeclaredActions = {
    /**
     * 集合 surface 是 LibraryActionId，首頁 surface 是 LibraryHomeActionId，歌手 surface 是 LibraryArtistActionId，
     * 賬戶 surface 是 LibraryAccountActionId（它的 props 裡收窄成 LibraryAccountDeclaredActions）。
     */
    readonly actions: readonly (LibraryActionId | LibraryHomeActionId | LibraryArtistActionId | LibraryAccountActionId)[];
    readonly extraActions: readonly string[];
};

/**
 * 最小的元件型別：能被當成 `(props) => 節點` 呼叫即可。React 的函式元件、memo / lazy 元件都滿足它；
 * registry 把它還原成 React 元件型別再交給宿主渲染。
 */
export type LibrarySurfaceComponent<Props> = (props: Props) => unknown;

/**
 * 集合層的導航動作：宿主實現（壓棧、返回、解析目錄引用）。
 *
 * 返回分兩種，同一個手勢在每套 suite 裡含義相同（P4.5，由宿主執行，suite 只按手勢選一個呼叫）：
 * - onDone：顯式的返回按鈕 = 看完了。宿主清掉這一層的瀏覽會話（篩選、焦點），並讓每套 suite 忘掉這一層的佈局記錄
 *   （manifest 的 layout.forget），然後返回；下次開啟從頭開始。
 * - onBack：離開但保留（Escape 階梯的最後一步、刪掉集合之後、宿主自己的自動返回）。瀏覽器後退同樣保留，
 *   它不經過 suite，由宿主在 popstate 彈棧前跑 suite 的 beforeBack。
 */
export type LibraryCollectionNavigation = {
    onBack: () => void;
    onDone: () => void;
    /** album 是介面上已有的專輯摘要（名字、封面、目錄引用），track 是觸發它的那首歌（線上集合按它解析目錄）。 */
    onOpenAlbum: (albumId: number | string, album?: LibraryCatalogLinkHint, track?: SongResult) => void;
    onOpenArtist: (artistId: number | string, artist?: LibraryCatalogLinkHint, track?: SongResult) => void;
    /**
     * 跳到導航棧的第 depth 層（麵包屑點選）：depth 是保留的層數，與 LibraryNavigationContext.depth 同一種量，
     * 0 表示整個關掉；不比當前淺時什麼都不做；棧裡有重複的集合時按位置算。宿主經瀏覽器歷史退回（與瀏覽器後退同路），
     * beforeBack 由宿主在彈棧前跑一次，suite 不要自己再跑。開啟的專輯 / 歌手（onOpenAlbum / onOpenArtist）正好是上一層時
     * 同樣是一次返回（N1 摺疊緊鄰往返），更早的層照常壓棧。
     */
    onPopTo?: (depth: number) => void;
};

/** 開啟專輯 / 歌手時介面上已有的摘要；線上集合的條目原樣帶著 provider 的欄位。 */
export type LibraryCatalogLinkHint = {
    readonly name?: string;
    readonly coverUrl?: string;
    readonly catalogRef?: unknown;
    readonly [field: string]: unknown;
};

/** 每個 surface 都有的輸入。 */
export type LibrarySurfaceBaseProps = {
    /** 只有使用者正看著的那一層可互動（鍵盤、命令面板註冊）。 */
    isInteractive: boolean;
    declaredActions: LibraryDeclaredActions;
};

/**
 * 集合 surface：宿主持有資源與變更控制器（切換 suite 不重新請求），suite 只訂閱。
 * 網格專屬的輸入（移形換影的計劃等）不在這裡，網格從自己的轉場 store 讀。
 */
export type LibraryCollectionSurfaceProps = LibrarySurfaceBaseProps & LibraryCollectionNavigation & {
    collection: LibraryCollectionDescriptor;
    resource: CollectionResource | null;
    playback: LibraryPlaybackPort;
    /** 變更動作控制器；宿主建立、不訂閱。suite 經它刪歌、訂閱、改名……（網格與 TUI 訂閱同一個例項）。 */
    mutations: CollectionMutationController | null;
    localSongs: LocalSong[];
    theme: Theme;
    isDaylight: boolean;
    onStatusMessage?: (message: StatusMessage) => void;
    currentUserId?: MediaId | null;
};

/**
 * 歌手頁 surface：宿主按 collectionKey 持有歌手資源（P4.1 起；詳情、熱門歌曲、專輯與專輯分頁都在資源裡，
 * 本地歌手由宿主的 catalog 派生），suite 只訂閱。播放仍走播放埠。篩選詞與「看到哪一項」在瀏覽會話裡
 * （鍵是 resource.key，即導航棧那一層的 collectionKey），換 suite 不丟（P4.2）。
 */
export type LibraryArtistSurfaceProps = LibrarySurfaceBaseProps & LibraryCollectionNavigation & {
    collection: LibraryCollectionDescriptor;
    /** 歌手資源；宿主建立、不訂閱（換 suite 不重新請求）。 */
    resource: LibraryArtistResource | null;
    playback: LibraryPlaybackPort;
    theme: Theme;
    isDaylight: boolean;
    /** 本地歌手實體的編輯對話方塊（宿主掛載）。 */
    onEditEntity: (entityId: string) => void;
    /**
     * 壓入一層集合（宿主的導航棧，與開啟專輯同一條路）。歌手頁用它開啟「全部歌曲」：core 的 artistSongsCollection
     * 給出那一層的描述（線上集合，type 'artist_songs'），suite 只調 useArtistView 的 openAllSongs。沒給時沒有這個入口。
     */
    onOpenCollection?: (collection: LibraryCollectionDescriptor) => void;
};

/** Host-owned navigation entry; suites present it without knowing its implementation. */
export type LibraryHomeExtraTab = {
    id: string;
    label: string;
    /**
     * 宿主算好的選中態：這個頁面此刻開著。有一個為 true 時原生頁籤都不算選中（aria-selected、高亮），
     * F6 / Tab 迴圈也從它算起。
     */
    active: boolean;
    select: () => void;
};

/** 首頁 surface：首頁模型的資料，加上開啟集合的入口。 */
export type LibraryHomeSurfaceProps = LibrarySurfaceBaseProps & LibraryHomeData & {
    /**
     * 線上賬戶 controller（宿主建立、壽命與應用相同；見 library/app/useLibraryAccountController）：provider 列表與
     * 當前平臺來自它的快照，選平臺、登出調它的動作。suite 只訂閱，不建立、不 dispose。
     */
    account: LibraryAccountController;
    onOpenGridView: (collection: LibraryCollectionDescriptor) => void;
    /**
     * 播放埠（宿主按首頁模型裝配，與集合頁的同形）。首頁自己的播放仍走 onPlaySong 那幾個回撥；
     * 用到它的是探索頁歌曲卡片上的「加入速記簿」「收藏到歌單」（explore-collect / explore-save-to-playlist）。
     */
    playback: LibraryPlaybackPort;
    /** 本地目錄的批次動作控制器（宿主裝配埠後建立，見 library/app/useLibraryDirectoryBatchController）。 */
    directoryActions?: LibraryDirectoryBatchController;
    /** 首頁的資源與控制器（宿主建立，見 library/app/useLibraryHomeResources）；suite 只訂閱。 */
    homeResources: LibraryHomeResources;
    /** Additional full-page entries; native music-source tabs remain unchanged. */
    extraTabs?: readonly LibraryHomeExtraTab[];
    /** Notify the host when native navigation takes over, even when reselecting the current tab. */
    onNativeTabSelected?: () => void;
};

export type LibrarySurfacePropsMap = {
    home: LibraryHomeSurfaceProps;
    collection: LibraryCollectionSurfaceProps;
    artist: LibraryArtistSurfaceProps;
    account: LibraryAccountSurfaceProps;
};

/** suite 對一個 surface 的實現與宣告。 */
export type LibrarySurfaceDeclaration<Props> = {
    /** 預設 suite 可以是即時元件；其它 suite 必須是 React.lazy（registry 用 eager glob 發現 entry）。 */
    component: LibrarySurfaceComponent<Props>;
    /**
     * 集合 surface 列 LibraryActionId，首頁 LibraryHomeActionId，歌手 LibraryArtistActionId，賬戶 LibraryAccountActionId
     * （建索引時按 surface 校驗；賬戶 surface 還必須列全基礎動作）。
     */
    actions: readonly (LibraryActionId | LibraryHomeActionId | LibraryArtistActionId | LibraryAccountActionId)[];
    /** suite 自己的動作（不在 core 的清單裡），例如網格的資訊面板、曲目側欄、編輯模式。 */
    extraActions?: readonly string[];
};

/**
 * 導航棧裡的一層（麵包屑用，B11）：自底向上按位置排列，棧裡可以有重複的集合（N1 只摺疊緊鄰往返）。
 * key 是那一層的 collectionKey（與瀏覽會話、層描述的鍵同一種），name 是開啟時描述裡的名字（棧頂的名字以 surface
 * 自己的為準：改名、Navidrome 重新整理後的新名字只反映在棧頂）。
 */
export type LibraryNavigationCrumb = {
    readonly key: string;
    readonly name: string;
    readonly type: string;
};

/** 宿主在導航時交給 suite 轉場鉤子的上下文（導航發生之前讀的）。 */
export type LibraryNavigationContext = {
    /** 導航棧當前深度。 */
    depth: number;
    /** 根集合從哪裡開啟（'home' 時返回可以落回首頁卡片）。 */
    origin: CollectionNavigationOrigin | null;
    /** 當前頂層集合的型別。 */
    activeType: string | null;
    /**
     * 導航棧每一層（B11，麵包屑點選跳層用，長度等於 depth）。宿主總會給；預設（舊的呼叫方、測試替身）時當作不知道
     * 中間層的名字。跳層本身走 LibraryCollectionNavigation.onPopTo（depth = 保留的層數，按這裡的位置算）。
     */
    trail?: readonly LibraryNavigationCrumb[];
};

/** 背景板單段淡入或淡出的時長（秒）與貝塞爾曲線。 */
export type LibraryBackdropTween = {
    duration: number;
    ease: [number, number, number, number];
};

/** 背景板與本套轉場的狀態；快照物件在設定未變化時必須穩定。 */
export type LibraryBackdropSnapshot = {
    /** 是否呼叫本套 beforePush / beforeBack、啟用 Overlay。未宣告 backdrop 時預設 true。 */
    enabled: boolean;
    enter: LibraryBackdropTween;
    /** 預設時退場沿用 enter（中性背景板）。 */
    exit?: LibraryBackdropTween;
};

/** suite 自己解析動效設定，宿主只訂閱已解析結果，不知道 suite 的設定名。 */
export type LibrarySuiteBackdrop = {
    getSnapshot: () => LibraryBackdropSnapshot;
    subscribe: (listener: () => void) => () => void;
};

/**
 * suite 自帶的集合層轉場（網格的移形換影）。宿主只在「渲染當前集合層的就是這套 suite」且未關閉動態效果時呼叫，
 * 其它情況下 Overlay 收到 enabled=false。
 */
export type LibrarySuiteTransitions = {
    /** 不宣告則使用中性背景板，並保持本套轉場鉤子可用。 */
    backdrop?: LibrarySuiteBackdrop;
    /** 常駐在集合層之上的轉場層；需要從掛載起就在（例如捕獲首頁卡片的點選）。 */
    Overlay?: LibrarySurfaceComponent<{ enabled: boolean }>;
    /** 壓入下一層之前。 */
    beforePush?: (context: LibraryNavigationContext) => void;
    /**
     * 返回上一層之前（介面與導航 store 都還是返回前的樣子）。應用內返回（返回按鈕、Escape）與瀏覽器後退都會呼叫
     * （後者由宿主在 popstate 彈棧前呼叫，P4.5），一次返回只調用一次。
     */
    beforeBack?: (context: LibraryNavigationContext) => void;
    /** 切換 suite 時：丟掉還沒用掉的轉場計劃（它是給切換前那次入場準備的）。每套 suite 都會收到。 */
    reset?: () => void;
};

/** 透出的播放頁畫面（reportPlayerBackdrop）：畫不畫歌詞文字、加不加模糊。 */
export type LibraryPlayerBackdrop = { readonly lyrics: boolean; readonly blur: boolean };

/**
 * stage 的輸入（B1）。stage 是一套 suite 常駐在首頁與集合層之間的舞臺（bravais 的整面牆），橫跨 surface：
 * 首頁與集合 / 歌手 surface 只把自己的層描述交給 suite 內部的 store，由 stage 統一畫出來。
 * 宿主（GridViewOverlayHost）只掛**當前生效 suite** 的 stage，開啟 / 關閉集合不重掛；首頁外殼整個解除安裝時
 * （播放頁全屏後 Home 返回 null）它跟著解除安裝，所以 stage 要跨解除安裝保留的佈局應放進 sessionStorage 或 store。
 */
export type LibrarySuiteStageProps = {
    /** 首頁外殼層的值（不是首頁 surface 的值：集合層開啟時 stage 仍可互動）。另一層蓋在上面時為 false。 */
    isInteractive: boolean;
    theme: Theme;
    isDaylight: boolean;
    /** 當前集合導航快照（只讀）：stage 據此知道「現在是哪一層」，用於轉場方向與層棧。首頁時 depth 為 0。 */
    navigation: LibraryNavigationContext;
    /**
     * 報告 stage 此刻是否**完全**蓋住了下面的播放頁（B6b）。報 true 時，首頁完全顯示（淡入結束）之後宿主解除安裝
     * visualizer，不再在牆下面全速渲染；首頁被設定彈窗 / 面板蓋住、回到播放頁或改報 false 時立即重新掛載。
     * 只有畫面完全不透光時才報 true（bravais 的「實色」檔）；有任何透光處（窗、半透明材質）必須報 false。
     * 預設視為 false。stage 解除安裝、換 suite 時宿主自動復位為 false，不需要 stage 在解除安裝時報 false。
     * 引用在同一次掛載內穩定；值不變時重複報告沒有開銷。
     */
    reportPlayerOcclusion: (occludes: boolean) => void;
    /**
     * 報告透出的播放頁畫面怎麼畫（bravais「牆後的畫面」設定）：`lyrics` 畫歌詞文字、`blur` 加模糊。宿主只在首頁顯示著時
     * 按它調整 visualizer（文字開關、visualizer 那一層的模糊），播放頁不受影響。只有畫面有透光處時才可能報 true；預設與
     * 復位都是兩項 false（首頁 visualizer 不畫文字、不模糊，與沒有 stage 的 suite 一樣）。引用同一次掛載內穩定。
     */
    reportPlayerBackdrop: (backdrop: LibraryPlayerBackdrop) => void;
    /**
     * 回到播放頁（首頁資料的 onBackToPlayer，與網格首頁右下角 › 同一個回撥）。stage 橫跨首頁與集合層，所以在這裡給，
     * 而不是只給首頁 surface（實測意見回饋 1）。bravais 左上角的隱藏式返回在首頁根層、有正在播放 / 已載入的歌時用它；
     * 不在根層時那顆按鈕是縫裡 ‹ 的層返回，不用它。預設時首頁根層不畫那顆按鈕。
     */
    onBackToPlayer?: () => void;
    /** fb3：暫停 / 繼續正在播放的那首（首頁資料的 onTogglePlayback）。正在播放的聚焦卡上的播放鍵用它。預設時照舊立即播放。 */
    onTogglePlayback?: () => void;
    /**
     * fb3：進入播放檢視（首頁資料的 onEnterPlaybackView：按「播放後進入的檢視」去 Lattice 或播放頁，「留在原處」時去播放頁）。
     * 正在播放的聚焦卡上的「進入」按鈕用它；預設時不畫那顆按鈕。
     */
    onEnterPlaybackView?: () => void;
    /**
     * 進入 Lattice（首頁資料的 onOpenLattice，與首頁工具格「佇列拼貼」同一個入口；翻牌交接照常發生）。bravais 右下角工具面板的
     * 「前往 Lattice」用它；預設時不畫那一格。
     */
    onOpenLattice?: () => void;
};

/**
 * suite 自己的佈局記錄（滾動位置、座標……，屬於 suite，不進 core）。「完成」（返回按鈕）時宿主讓**每一套** suite
 * 忘掉這一層的記錄——不只是正在渲染它的那套：在 TUI 裡點了返回，下次在網格里開啟也該從頭開始。
 */
export type LibrarySuiteLayout = {
    /** 忘掉這一層（鍵是瀏覽會話的鍵：集合是 collectionKey，歌手頁是導航棧那一層的 collectionKey）的佈局記錄。 */
    forget: (sessionKey: string) => void;
};

export type LibrarySuiteManifest = {
    id: LibrarySuiteId;
    /** 切換浮層上的名字（i18n key）。 */
    labelKey: string;
    /** false 時 registry 當它不存在（例如開發版專用的 suite 在生產建置裡）。預設為可用。 */
    available?: boolean;
    surfaces: { readonly [Surface in LibrarySurfaceId]?: LibrarySurfaceDeclaration<LibrarySurfacePropsMap[Surface]> };
    transitions?: LibrarySuiteTransitions;
    /** 有佈局記錄的 suite 才給（網格：集合與歌手頁的 sessionStorage 記錄）。 */
    layout?: LibrarySuiteLayout;
    /**
     * 常駐舞臺（B1，見 LibrarySuiteStageProps）。只在這套 suite 生效時掛載；渲染當前層的 suite 有 stage 時，宿主不畫
     * 集合層的中性背景板、也不隱藏首頁（畫面由 stage 負責）。與 transitions.Overlay 不同：Overlay 是每套 suite
     * 都常駐掛載的轉場層，enabled=false 表示「不做轉場」；stage 是這套 suite 的畫面本身。
     * 非預設 suite 必須用 React.lazy（沒選中它的使用者不載入它的 chunk）。
     */
    stage?: LibrarySurfaceComponent<LibrarySuiteStageProps>;
    /**
     * stage 參與與 Lattice 的翻牌交接：進 / 出 Lattice 時兩面牆短暫同時掛著，看起來是同一面牆換了內容。協議是 app 層的
     * useWallHandoffStore（stage 以「首頁牆」登記 peer、按會話階段合上 / 張開縫與窗、翻出 / 翻進磁貼）。離開 Lattice
     * 回首頁的那一刻 stage 還沒掛上，宿主要提前知道該不該讓 Lattice 留著等它接手，所以靜態宣告在這裡。預設為 false：
     * Lattice 照舊整層淡出（grid / TUI 沒有 stage，不宣告）。
     */
    stageWallHandoff?: boolean;
    /**
     * 外觀動作（B2，見 ./suiteChrome）：只出現在命令面板裡的 suite 自有操作。這裡靜態宣告後設資料，命令由命令面板按它
     * 生成（id 為 `<suiteId>-<動作 id>`）；執行時由 suite 用 useLibrarySuiteChromeRegistration 註冊實現，只有註冊著的
     * 那套 suite 的動作可用。不宣告則沒有外觀動作（grid 與 TUI 都不宣告：網格的區域性動作走 grid surface）。
     */
    chromeActions?: readonly LibrarySuiteChromeActionMeta[];
};
