import type { GridSurfaceActionId, GridSurfaceState } from '../../../src/types/gridCommandSurface';
import type { LibraryDeclaredActions, LibrarySuiteId, LibrarySurfaceId } from '../../../src/library/core/suite/suite.contract';
import type { CollectionNavigationOrigin } from '../../../src/library/core/collection/collection.contract';
import type { LibraryArtistSurfaceActionId, LibraryArtistSurfaceState } from '../../../src/library/core/artist/artist.contract';
import type { ArtistFixtureId, OnlineArtistFixtureId, OnlineFixtureId, ProbeFixtureId } from './fixtureRules';
import type { ProbeFault } from './fakeProviders';
import type { ProbeRefreshKind } from './probeGates';
import type { ProbeCall, ProbeRequest } from './probeLog';

// dev/probes/libraryBehavior/probeApi.ts
// 行為探針掛在 window 上的驅動介面。只有型別：component 用例 import 它不會把探針執行時帶進 Node。

/** 歌手頁上的一張專輯卡：id、名字和它帶著的連結提示（壓棧時宿主據此決定來源與 provider）。 */
export type ProbeArtistAlbum = {
    id: string;
    name: string;
    link: { source?: string; providerId?: string; type?: string };
};

/**
 * 歌手頁的語義檢視。status：loading（初次載入）/ empty（沒有任何內容，空態文案）/ syncing（專輯還在後臺分頁）/
 * interrupted（後臺分頁失敗，有重試）/ ready / error（載入失敗，有重試）；P4.1 起由宿主的歌手資源快照給出。
 */
export type ProbeArtistView = {
    /** 導航棧裡這一層的名字（描述上的名字）。 */
    name: string;
    status: 'loading' | 'empty' | 'syncing' | 'interrupted' | 'ready' | 'error';
    detail: { name: string; cover: string | null; hasBio: boolean } | null;
    /** 熱門歌曲的 playback key，按顯示順序（含不可播放的）。 */
    topSongIds: string[];
    playableTopSongIds: string[];
    /** 當前顯示的專輯（篩選之後），按顯示順序。 */
    albumIds: string[];
    albums: ProbeArtistAlbum[];
    query: string | null;
    panels: { sidePanel: boolean; cutIn: boolean };
};

/** 導航棧裡一層的描述摘要。 */
export type ProbeDescriptor = {
    source: string;
    providerId?: string;
    type: string;
    id: string;
    name: string;
    entityId?: string;
};

export type LibraryProbeApi = {
    /** 種子資料（沙盒模式下的 IndexedDB）是否已經就緒。 */
    ready: () => boolean;
    /** 沙盒模式才寫 IndexedDB / Navidrome 配置；測試瀏覽器裡自動開啟。 */
    sandbox: boolean;
    fixtures: () => ProbeFixtureId[];
    /**
     * 等價於在首頁點開這個集合。B11：origin 給 search / player 時等價於從搜尋頁 / 播放頁開啟（根層的來源，
     * bravais 整牆入場）；預設是首頁。
     */
    open: (fixtureId: ProbeFixtureId, origin?: CollectionNavigationOrigin) => void;
    /** 等價於瀏覽器後退：先發「將要彈棧」的通知（宿主讓 suite 跑 beforeBack），再彈棧；不清會話與佈局記錄。 */
    back: () => void;
    /** 瀏覽會話裡這個鍵的篩選詞與焦點（沒有會話時為 null）。 */
    browseSession: (sessionKey: string) => { query: string; focusedEntryKey: string | null } | null;
    /** 導航棧裡每一層的名字，自底向上。 */
    stack: () => string[];
    /** 經由當前註冊的命令篩選寫 query；沒有註冊者時返回 false。 */
    setQuery: (query: string) => boolean;
    getQuery: () => string | null;
    surface: () => GridSurfaceState | null;
    /** 經由當前註冊的 grid surface 執行動作；不在 availableActions 裡時返回 false。 */
    runSurface: (action: GridSurfaceActionId) => boolean;
    /** 與開發版浮層同一條路徑切換 suite（先把焦點寫回會話）。 */
    setSuite: (suite: LibrarySuiteId) => void;
    suite: () => LibrarySuiteId;
    /** setSuite / suite 的舊名（R3 之前叫 renderer）。 */
    setRenderer: (renderer: LibrarySuiteId) => void;
    renderer: () => LibrarySuiteId;
    /** registry 裡這個建置可用的 suite（與 DEV 浮層的按鈕同源）。 */
    suites: () => LibrarySuiteId[];
    /** 當前選中的 suite 下，這個 surface 由誰渲染、聲明瞭哪些動作（回退時是預設 suite 的宣告）。 */
    resolveSurface: (surface: LibrarySurfaceId) => { suiteId: LibrarySuiteId; isFallback: boolean; declaredActions: LibraryDeclaredActions };
    /** 從當前集合壓入一個歌手頁（本地 fixture 的第一個歌手，需要沙盒）；返回是否壓入。 */
    pushArtist: () => boolean;
    /**
     * 從當前集合壓入一個 fixture 集合（與宿主收到 onPushCollection 之後同一條路：N1 的規則，正好是上一層時折成一次返回）；
     * 沒有開啟的集合、fixture 不可用時返回 false。用來在兩個集合頁之間構造緊鄰往返（曲目連結只通向專輯 / 歌手）。
     */
    push: (fixtureId: ProbeFixtureId) => boolean;
    /** 按住這個線上集合的後臺分頁應答（頁面按請求那一刻的上游資料生成），releasePages 時送達。 */
    holdPages: (fixtureId: OnlineFixtureId) => void;
    releasePages: (fixtureId: OnlineFixtureId) => void;
    /** 按住宿主的重新整理（回撥照樣記賬，只是遲遲不完成），releaseRefresh 時繼續。 */
    holdRefresh: (kind: ProbeRefreshKind) => void;
    releaseRefresh: (kind: ProbeRefreshKind) => void;
    /** 按住線上 provider 的變更應答（請求已記賬，上游在放行時才改），releaseMutations 時送達。 */
    holdMutations: () => void;
    releaseMutations: () => void;
    /** 以根層開啟一個歌手頁（線上：搜尋結果同款描述；Navidrome、本地：首頁同款描述；本地 / Navidrome 需要沙盒）。 */
    openArtist: (fixtureId: ArtistFixtureId) => boolean;
    /** 導航棧每一層的描述摘要，自底向上。 */
    stackDescriptors: () => ProbeDescriptor[];
    /** 當前在場歌手頁的語義檢視；沒有歌手頁時為 null。 */
    artist: () => ProbeArtistView | null;
    /** 開啟歌手頁上的一張專輯（網格：專輯側欄那一行的回撥；TUI：雙擊那一行）。 */
    openArtistAlbum: (albumId: string) => boolean;
    /** 開啟歌手頁的專輯側欄 / 資訊面板。 */
    openArtistPanel: (panel: 'side' | 'cut-in') => boolean;
    /** 讓在場歌手頁的資源從頭重新載入（錯誤態「重試」的同一入口）；沒有歌手頁時返回 false。 */
    reloadArtist: () => boolean;
    /** 在場歌手頁在瀏覽會話裡的語義焦點（條目鍵 song:… / album:…）；沒有歌手頁時為 null。 */
    artistFocus: () => string | null;
    /** 網格歌手頁此刻聚焦的卡的條目鍵（頭像 / 簡介卡或不是網格時為 null）。 */
    artistGridFocus: () => string | null;
    /** 當前註冊的歌手頁命令面板 surface 的狀態（P4.2）；沒有時為 null。 */
    artistSurface: () => LibraryArtistSurfaceState | null;
    /** 經由當前註冊的歌手頁 surface 執行動作（命令面板同一條通道）；不可用時返回 false。 */
    runArtistSurface: (action: LibraryArtistSurfaceActionId) => boolean;
    /** 線上歌手在請求賬裡的 target。 */
    artistTarget: (fixtureId: OnlineArtistFixtureId) => string;
    /** 故障注入與延遲（假 provider）；clearFaults 不給 target 時清空全部。 */
    addFault: (fault: ProbeFault) => void;
    clearFaults: (target?: string) => void;
    setLatency: (target: string, latency: { first?: number; rest?: number }) => void;
    /** 按住 / 放行任意 target 的後臺分頁應答（offset > 0；歌單曲目與歌手專輯）。 */
    holdPagesOf: (target: string) => void;
    releasePagesOf: (target: string) => void;
    /** Navidrome 墊片：按住某個端點的應答；放行最新一個或全部；上游給歌手改名。 */
    holdNavidrome: (endpoint: string) => void;
    releaseNavidrome: (endpoint: string, which?: 'newest' | 'all') => number;
    heldNavidrome: (endpoint: string) => number;
    renameNavidromeArtist: (artistId: string, name: string) => void;
    /** 預置假佇列裡已有的歌（playback key）：整批入隊時它們不會再被收下。 */
    seedQueue: (keys: string[]) => void;
    /** 像宿主重新整理本地曲庫那樣重新讀一次（本地歌曲陣列換新，依賴它的 catalog 隨之過載）。 */
    refreshLocal: () => Promise<void>;
    calls: () => ProbeCall[];
    requests: () => ProbeRequest[];
    clearLog: () => void;
};

declare global {
    interface Window {
        __libraryProbe?: LibraryProbeApi;
    }
}
