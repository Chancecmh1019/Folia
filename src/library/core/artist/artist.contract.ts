import type { LocalSong, SongResult } from '../../../types';
import type { LocalLibraryAssignment, LocalLibraryEntity } from '../../../types/localLibrary';
import type { LibraryCapability } from '../shared/capability.contract';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import type { LibraryArtistActionId } from '../suite/suite.contract';

// src/library/core/artist/artist.contract.ts
// 歌手頁的契約：宿主按 collectionKey 持有的歌手資源（詳情、熱門歌曲、專輯與專輯的後臺分頁）。
// 原先這些都是 ArtistGridView 的元件狀態（artistInfo / topSongs / albums / loading / backgroundLoading /
// backgroundLoadFailed + loadGenerationRef）；挪到 core 之後，任何一套 suite 的歌手頁都只訂閱同一份快照。
// 這裡只有資料與判別式，不出現成品錯誤文案、ReactNode 或動畫值。

/** 本地曲庫的 catalog（實體與歸屬）。ready=false 表示宿主還沒讀完——這時本地歌手只能說「載入中」，不能說「沒有內容」。 */
export type LibraryLocalCatalog = {
    readonly ready: boolean;
    /** 讀不出來（不會再來）：本地歌手這時是讀失敗，不是一直「載入中」。沒有時當作還在讀。 */
    readonly failed?: boolean;
    readonly entities: LocalLibraryEntity[];
    readonly assignments: LocalLibraryAssignment[];
};

/** 本地歌手的輸入：宿主的 catalog 快照與本地歌曲（宿主每次變化都交給資源，資源同步重算）。 */
export type LibraryArtistLocalLibrary = {
    readonly catalog: LibraryLocalCatalog;
    readonly songs: LocalSong[];
};

/**
 * idle：還沒開始（宿主的 ensure 還沒到，介面按載入中處理）；loading：詳情 / 熱門歌曲載入中（本地：catalog 未就緒）；
 * ready：詳情與熱門歌曲已到（專輯可能還在後臺分頁）；error：本輪載入失敗（見 error）。
 */
export type LibraryArtistStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * 載入失敗的種類（判別式，翻譯在渲染時做）：
 * - load-failed：上游請求失敗（線上詳情 / 熱門歌曲拋錯，Navidrome 拿不到歌手）；
 * - source-unavailable：來源不可用（Navidrome 沒有配置）。
 */
export type LibraryArtistLoadError = 'load-failed' | 'source-unavailable';

/**
 * 專輯的後臺分頁（只有在線歌手有）：沒有 / 進行中（下一頁的 offset）/ 在某個 offset 處中斷。
 * 中斷的原因：failed 是那一頁請求失敗（介面給重試，retryAlbums 從這個 offset 續）；paused 是資源被暫停
 * （宿主離開了這個歌手頁），複用時 ensure 自動從這個 offset 續，介面按「還在載入」處理。
 */
export type LibraryArtistAlbumSync =
    | { readonly state: 'none' }
    | { readonly state: 'syncing'; readonly offset: number }
    | { readonly state: 'interrupted'; readonly offset: number; readonly reason: 'failed' | 'paused' };

/** 歌手詳情（名字、頭像、簡介、統計）。 */
export type LibraryArtistDetail = {
    readonly id?: string | number;
    readonly name: string;
    readonly coverUrl?: string;
    readonly description?: string;
    readonly trackCount?: number;
    readonly albumCount?: number;
    readonly aliases?: string[];
};

/** 歌手的一張專輯；線上專輯原樣帶著 provider 的欄位（開啟時作為連結提示交給宿主）。 */
export type LibraryArtistAlbum = {
    readonly id: string | number;
    readonly name: string;
    readonly coverUrl?: string;
    readonly publishedAt?: number;
    /** 曲目數（線上 provider 給了才有，Navidrome 是 songCount，本地按歌數）；未知時沒有。 */
    readonly trackCount?: number;
    readonly providerId?: string;
    readonly [field: string]: unknown;
};

/** urgent 立即提交；background 是專輯的後臺分頁，renderer 放進 transition、拖拽中可以先暫存（同集合資源）。 */
export type LibraryArtistUpdateHint = 'urgent' | 'background';

export type LibraryArtistSnapshot = {
    readonly key: string;
    readonly status: LibraryArtistStatus;
    /** 沒有詳情（線上 provider 不給、本地實體不存在）時為 null：介面顯示空態。 */
    readonly detail: LibraryArtistDetail | null;
    /** 熱門歌曲（最多 10 首，按顯示順序，含不可播放的）；每次變化都是新陣列。 */
    readonly topSongs: SongResult[];
    /**
     * 熱門歌曲之外這位歌手還有歌（線上：取熱門歌曲的那一頁答了 hasMore）。為 true 時歌手頁給「全部歌曲」入口
     * （#918：不在任何專輯裡的單曲只在那裡看得到）。本地與 Navidrome 歌手恆為 false：它們的歌都在專輯裡。
     */
    readonly hasMoreSongs: boolean;
    /** 全部專輯（未篩選），按上游順序去重；每次變化都是新陣列。 */
    readonly albums: LibraryArtistAlbum[];
    readonly albumSync: LibraryArtistAlbumSync;
    readonly error: LibraryArtistLoadError | null;
    readonly hint: LibraryArtistUpdateHint;
};

export type LibraryArtistSource = 'online' | 'navidrome' | 'local';

/**
 * 歌手資源。宿主按 collectionKey 建立並持有（不訂閱快照），suite 只訂閱。每次載入領一個 generation，
 * 被取代的載入（reload、pause、dispose 之後）的應答一律丟棄。
 */
export interface LibraryArtistResource {
    readonly key: string;
    readonly source: LibraryArtistSource;
    getSnapshot(): LibraryArtistSnapshot;
    /** 返回退訂函式。 */
    subscribe(listener: () => void): () => void;
    /**
     * 對齊這份描述（與本地曲庫）：第一次呼叫開始載入；暫停後複用時續上被暫停的專輯分頁；本地歌手每次都按
     * 最新的 catalog 與歌曲同步重算（catalog 未就緒時保持 loading）。同一狀態下重複呼叫不會重複請求。
     */
    ensure(descriptor: LibraryCollectionDescriptor, local?: LibraryArtistLocalLibrary): void;
    /** 專輯分頁失敗後從失敗的 offset 續（詳情與熱門歌曲不重新請求）；不是失敗中斷時忽略。 */
    retryAlbums(): void;
    /** 從頭重新載入（作廢進行中的載入）。 */
    reload(): void;
    /** 宿主離開：作廢進行中的載入，正在分頁的專輯記為 paused 中斷。 */
    pause(): void;
    dispose(): void;
    /** 宿主再次開啟同一個歌手時能否直接複用（詳情已到、沒有失敗）。 */
    canReuse(descriptor: LibraryCollectionDescriptor): boolean;
}

/**
 * 歌手頁每個語義動作此刻的能力（core/artist/artistSurface 的 resolveArtistCapabilities，純規則，只看歌手資源的
 * 快照與描述）。按鈕、鍵位與命令面板共用同一份：suite 只在「宣告 ∩ supported」時給入口，enabled 決定能不能點。
 */
export type LibraryArtistCapabilities = { readonly [Action in LibraryArtistActionId]: LibraryCapability };

/**
 * 歌手頁交給命令面板的動作（artist surface）。與語義動作的對應見 core/artist/artistSurface 的
 * ARTIST_SURFACE_ACTION_SOURCES：play-top-songs → play-scope、shuffle-top-songs → shuffle-scope、enqueue-top-songs → enqueue-scope、
 * reload → reload、retry-albums → resume-sync、edit-entity → edit-entity、open-all-songs → open-all-songs。單曲播放 / 入隊、開啟專輯 / 歌手
 * 作用於某一項，不進命令面板（與集合 surface 的 play / enqueue 一樣）。
 */
export type LibraryArtistSurfaceActionId =
    | 'play-top-songs'
    | 'shuffle-top-songs'
    | 'enqueue-top-songs'
    | 'reload'
    | 'retry-albums'
    | 'edit-entity'
    | 'open-all-songs';

/** 命令面板問歌手頁的狀態；每次現讀，不快取。 */
export interface LibraryArtistSurfaceState {
    /** 歌手資源的 key（= 瀏覽會話的鍵）。 */
    artistKey: string;
    /** 此刻可用的動作（能力 enabled ∩ suite 的宣告）。 */
    availableActions: readonly LibraryArtistSurfaceActionId[];
    playableTopSongCount: number;
    queueableTopSongCount: number;
    /** 全部專輯數與篩選後顯示的專輯數。 */
    albumCount: number;
    shownAlbumCount: number;
    isFilterActive: boolean;
}

/** 正在互動的歌手頁釋出給命令面板的控制程式碼。run 返回動作是否被接下（不可用時為 false）。 */
export interface LibraryArtistSurfaceHandle {
    getState(): LibraryArtistSurfaceState;
    run(action: LibraryArtistSurfaceActionId): boolean;
}
