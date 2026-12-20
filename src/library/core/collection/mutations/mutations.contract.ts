import type { SongResult } from '../../../../types';
import type { DailyStyleGroup, DailyStyleSelection, MediaId } from '../../../../types/onlineMusic';
import type { LibraryCapability } from '../../shared/capability.contract';
import type { LibraryCollectionDescriptor } from '../collection.contract';
import type { LibraryMutationPort, LibraryPlaylistOption } from '../../shared/ports.contract';
import type { CollectionResource } from '../../shared/resource.contract';

// src/library/core/collection/mutations/mutations.contract.ts
// ---- 變更動作（P2）：刪條目、訂閱、改名、刪除集合、重掃、匯出……兩套 UI 調同一個控制器。 ----
// 控制器的實現在 core/collection/mutations/collectionMutations.service，能力規則在 core/collection/mutations/collectionMutationCapabilities。

/**
 * 集合裡的一個條目。同一首歌可以在歌單裡出現多次，entryKey（`${playbackKey}-${occurrence}`，
 * 與網格卡片 id、TUI 行同一格式，見 core/collection/collectionEntries）區分是哪一次。
 */
export type LibraryEntryRef = { entryKey: string; track: SongResult };

/**
 * 動作沒做成的原因：busy 同一動作還在進行（只發了一次請求）；stale 條目已經不在原處；
 * unsupported 這個集合沒有這個動作；limit-reached 上游說沒有更多了；failed 上游或本地出錯。
 */
export type LibraryMutationFailureReason = 'busy' | 'stale' | 'unsupported' | 'limit-reached' | 'failed';

/** 存判別式，文案在 renderer 裡翻譯。 */
export type LibraryMutationResult =
    | { ok: true }
    | { ok: false; reason: LibraryMutationFailureReason; message?: string };

/**
 * 集合的來源分支，逐字對應 GridView 原先的布林（見 core/collection/mutations/collectionMutationCapabilities）。
 * renderer 用它決定文案（例如專輯與歌單的訂閱提示、資料夾刪除要先確認）。
 */
export type CollectionMutationBranches = {
    isLocalCollection: boolean;
    isNavidromeCollection: boolean;
    isDailyRecommendationsCollection: boolean;
    isLocalFolderCollection: boolean;
    isLocalAllSongsCollection: boolean;
    isLocalPlaylistCollection: boolean;
    /** Folia 的「我喜歡的音樂」（isVirtual 的歌單）：能移除、能重排，不能改名、不能刪。 */
    isFoliaFavoritesCollection: boolean;
    isLocalEntityCollection: boolean;
    isNavidromePlaylistCollection: boolean;
    isCloudDrive: boolean;
    isOnlinePlaylist: boolean;
    isOnlineAlbum: boolean;
    canEditOnlineCollectionTracks: boolean;
    canEditOwnedPlaylist: boolean;
    canEditProviderPlaylist: boolean;
    /** 有可編輯的內容（刪條目或改名）：網格的「編輯」開關。 */
    canEditPlaylist: boolean;
    showSubscribeButton: boolean;
    canAddNavidromeToPlaylist: boolean;
};

export type CollectionMutationCapabilities = {
    /** 刪除（或每日推薦的不喜歡）單個條目。 */
    removeEntry: LibraryCapability;
    subscribe: LibraryCapability;
    /** 進入 / 退出編輯（= canEditPlaylist）；編輯模式本身屬於 renderer。 */
    editCollection: LibraryCapability;
    rename: LibraryCapability;
    deleteCollection: LibraryCapability;
    resyncFolder: LibraryCapability;
    resyncAllFolders: LibraryCapability;
    reorderPlaylist: LibraryCapability;
    exportPlaylist: LibraryCapability;
    /** 把這張平臺歌單 / 專輯（線上音源或 Navidrome 的）存成 Folia 歌單：開啟宿主的對話方塊。 */
    saveToFolia: LibraryCapability;
    /** 轉存來的 Folia 歌單從原歌單更新：開啟宿主的對話方塊。 */
    refreshFromOrigin: LibraryCapability;
    addToPlaylist: LibraryCapability;
    createPlaylist: LibraryCapability;
    editEntity: LibraryCapability;
    /** 本地資料夾 / 專輯 / 歌單的自定義封面（開啟宿主的封面對話方塊）。 */
    setCover: LibraryCapability;
    organizeSongInfo: LibraryCapability;
    /** 本地歌曲匹配線上資訊；還要看條目本身是不是本地歌。 */
    matchSong: LibraryCapability;
    /** 每日推薦切換歷史日期 / 重新整理今天。載入中的停用由 renderer 結合資源快照決定。 */
    dailyDate: LibraryCapability;
};

export type CollectionMutationSnapshot = {
    /** 訂閱狀態：null 表示還不知道，或這個集合不能訂閱。 */
    readonly subscribed: boolean | null;
    readonly subscribing: boolean;
    /** 刪除請求還沒回來的條目。 */
    readonly pendingEntryKeys: readonly string[];
    readonly dailyLimitReached: boolean;
    /** 共用的來源動作（改名、刪除、重掃、匯出、加入歌單）進行中。 */
    readonly sourceActionPending: boolean;
    /** 每日推薦當前看的日期，'' 表示今天。 */
    readonly dailyDate: string;
    readonly dailyHistoryDates: readonly string[];
    /**
     * 每日推薦能不能看歷史日期：平臺自己有這個功能（能力 historyRecommendations）才有日期可選；沒有它的平臺只有
     * 當天的列表和重新整理。不是每日推薦時為 false。
     */
    readonly dailyHistoryAvailable: boolean;
    /**
     * 每日推薦能不能看風格推薦（#938）：平臺有這個功能（能力 dailyStyleRecommendations）才有。不是每日推薦時為 false。
     */
    readonly dailyStyleAvailable: boolean;
    /** 正在看風格推薦（這時 dailyDate 是 ''）。 */
    readonly dailyStyleShown: boolean;
    /** 可選的風格分組；第一次看風格推薦時才去取，取到之前是空的。 */
    readonly dailyStyleGroups: readonly DailyStyleGroup[];
    /** 上一次取風格分組沒取到（失敗或一組都沒有）；再調 loadDailyStyleGroups 重取。 */
    readonly dailyStyleGroupsFailed: boolean;
    /** 正在看的風格推薦是哪些風格（答覆帶回來的，答覆沒說時是剛儲存的）；還不知道時為 null。 */
    readonly dailyStyleSelection: DailyStyleSelection | null;
    /**
     * 改名成功、但宿主的集合描述還帶著舊名字時的新名字（renderer 顯示它）；宿主的描述跟上或變了就回到 null。
     */
    readonly renamedTo: string | null;
    /** Navidrome「加入歌單」的候選歌單。 */
    readonly availablePlaylists: readonly LibraryPlaylistOption[];
    readonly branches: CollectionMutationBranches;
    readonly capabilities: CollectionMutationCapabilities;
};

/** 控制器跟隨宿主更新的輸入：同一集合會話裡描述、資源（本地集合會換新資源）、埠、使用者都會變。 */
export type CollectionMutationInputs = {
    descriptor: LibraryCollectionDescriptor;
    resource: CollectionResource | null;
    port: LibraryMutationPort;
    currentUserId?: MediaId | null;
};

/**
 * 一個集合會話一個例項（宿主持有，renderer 訂閱）。每個動作執行時重新檢查能力；同一條目 / 同一動作
 * 進行中再次提交返回 busy，只發一次請求。dispose 之後控制器的狀態不再變化、不再通知，
 * 已發出的上游請求照常完成。
 */
export interface CollectionMutationController {
    getSnapshot(): CollectionMutationSnapshot;
    /** 第一個訂閱者到來時才去取訂閱狀態與每日推薦的歷史日期。返回退訂函式。 */
    subscribe(listener: () => void): () => void;
    /** 宿主同步最新輸入；能力隨之重算，有變化才通知。 */
    update(inputs: Partial<CollectionMutationInputs>): void;
    removeEntry(entry: LibraryEntryRef): Promise<LibraryMutationResult>;
    /**
     * 一次移除好幾條，一次寫入（能力同 removeEntry）。現在只有 Folia 歌單支援，別的集合返回 unsupported；
     * 其中任何一條正在刪時整批返回 busy，什麼都不寫。
     */
    removeEntries(entries: readonly LibraryEntryRef[]): Promise<LibraryMutationResult>;
    toggleSubscribe(): Promise<LibraryMutationResult>;
    /** 名字去掉首尾空白；空或與當前顯示的名字（renamedTo ?? 描述的名字）相同時什麼都不做並返回 ok。 */
    rename(name: string): Promise<LibraryMutationResult>;
    /** 成功後由 renderer 返回上一層。 */
    deleteCollection(): Promise<LibraryMutationResult>;
    resyncFolder(): Promise<LibraryMutationResult>;
    resyncAllFolders(): Promise<LibraryMutationResult>;
    reorderPlaylist(): Promise<LibraryMutationResult>;
    exportPlaylist(): Promise<LibraryMutationResult>;
    /** 開啟宿主的「存成 Folia 歌單」對話方塊；結果（存了幾首、換了幾首）由對話方塊自己報。 */
    saveToFolia(): Promise<LibraryMutationResult>;
    /** 開啟宿主的「從原歌單更新」對話方塊。 */
    refreshFromOrigin(): Promise<LibraryMutationResult>;
    /** tracks 由 renderer 給（網格給的是可播放曲目）。 */
    addToPlaylist(playlistId: string | number, tracks: SongResult[]): Promise<LibraryMutationResult>;
    createPlaylist(name: string, tracks: SongResult[]): Promise<LibraryMutationResult>;
    editEntity(): Promise<LibraryMutationResult>;
    /** 開啟宿主的集合封面對話方塊（poster.png、上傳、選一首歌的封面、恢復預設）。 */
    setCover(): Promise<LibraryMutationResult>;
    organizeSongInfo(): Promise<LibraryMutationResult>;
    matchSong(track: SongResult): Promise<LibraryMutationResult>;
    /** date 為 '' 表示今天；afresh 讓上游重新生成今天的推薦。看風格推薦時換日期就回到預設推薦。 */
    setDailyDate(date: string, options?: { afresh?: boolean }): Promise<LibraryMutationResult>;
    /** 換成風格推薦（按賬號已選的風格）；風格分組第一次用到時一起去取。 */
    showDailyStyle(): Promise<LibraryMutationResult>;
    /** 把選的風格存到賬號上，再換成這些風格的推薦。selection 至少要有一個風格。 */
    setDailyStyle(selection: DailyStyleSelection): Promise<LibraryMutationResult>;
    /** 取風格分組（開啟風格選擇時調）：已經取到或正在取時什麼都不做，上次沒取到就再取一次。 */
    loadDailyStyleGroups(): void;
    dispose(): void;
}
