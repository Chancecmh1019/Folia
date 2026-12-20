import type { SongResult, StatusMessage } from '../../../types';
import type {
    LocalGridViewCollectionDescriptor,
    NavidromeGridViewCollectionDescriptor,
    OnlineGridViewCollectionDescriptor,
} from '../collection/collection.contract';

// src/library/core/shared/ports.contract.ts
// 宿主提供給 Library Core 的埠：播放埠（交給應用的播放控制器）與變更動作的來源埠
// （本地曲庫、Navidrome、對話方塊、賬戶重新整理、應用內通知）。Core 只依賴這些介面，不知道它們怎麼實現。

/** 把「播放 / 入隊」交給應用現有的播放控制器；核心層不知道佇列怎麼構造。 */
export interface LibraryPlaybackPort {
    playTrack(track: SongResult, queue: SongResult[]): void;
    /** 以這些歌為佇列從頭播放；`shuffle` 時先打亂再入隊（怎麼打亂由宿主的播放控制器決定：均勻洗牌，或開著「一輪不重複」時按輪洗）。 */
    playAll(tracks: SongResult[], options?: LibraryPlayAllOptions): void;
    enqueueTrack(track: SongResult): void;
    /**
     * 整批入隊。`suppressToast` 讓佇列不彈自己的「已加入」提示（呼叫方要報自己的，例如歌手頁的「已加入 N 首熱門歌曲」）；
     * 返回佇列真正收下的條數（已在佇列裡的不算），宿主不報數時為 void。
     */
    enqueueAll(tracks: SongResult[], options?: LibraryEnqueueOptions): number | void;
    /**
     * fb3：暫停 / 繼續正在播放的那首（宿主的播放開關）。「播放後進入的檢視」是「留在原處」時，網格卡片上正在播放的
     * 那首的播放鍵改為它。宿主沒給時為 undefined（卡片照舊「立即播放」）。
     */
    togglePlayback?(): void;
    /**
     * 收進速記簿（不動佇列的暫存區）：這一首或這一批，origin 說從哪收來的（集合名）。宿主沒給時為 undefined，
     * 集合的 collect / collect-scope 入口就不出現。和播放、入隊一樣是「這些歌交給應用」，所以放在播放埠上。
     */
    collectTracks?(tracks: SongResult[], origin?: LibraryCollectOrigin): void;
    /**
     * 開啟應用的歌單選擇器（按歌自己的來源列歌單，線上歌還有「我喜歡」一行），把這幾首放進去；與集合變更裡只管
     * Navidrome 的 add-to-playlist 不是一回事。宿主沒給時為 undefined。
     */
    pickPlaylistFor?(tracks: SongResult[]): void;
    /** 這首能不能交給選擇器（來源支援歌單或紅心）；與 pickPlaylistFor 一起給。 */
    canPickPlaylistFor?(track: SongResult): boolean;
}

/** 整批播放的選項。`shuffle`：以打亂後的順序入隊（隨機播放），不是隻打亂已有的佇列。 */
export type LibraryPlayAllOptions = { shuffle?: boolean };

/** 收進速記簿時記下的出處（速記簿行上的小字）。 */
export type LibraryCollectOrigin = { label: string };

/** 整批入隊的選項（與應用播放控制器 addOnlineSongsToQueue 的同名選項一致）。 */
export type LibraryEnqueueOptions = { suppressToast?: boolean };

/** 「加入歌單」選擇器裡的一項。 */
export type LibraryPlaylistOption = { id: string | number; name: string; description?: string };

/** 本地曲庫的來源動作；編輯對話方塊由宿主掛載。 */
export interface LibraryLocalMutationPort {
    /** 從 Folia 聚合歌單裡移除條目，按條目的 key（foliaPlaylistEntryKeyOf）。 */
    removePlaylistSongs?: (playlistId: string, entryKeys: string[]) => Promise<void> | void;
    /** 重新讀取本地曲庫（歌單、歌曲）。 */
    refresh?: () => Promise<void> | void;
    renamePlaylist?: (playlistId: string, name: string) => Promise<void> | void;
    deletePlaylist?: (playlistId: string) => Promise<void> | void;
    deleteFolder?: (collection: LocalGridViewCollectionDescriptor) => Promise<void> | void;
    resyncFolder?: (collection: LocalGridViewCollectionDescriptor) => Promise<void> | void;
    resyncAllFolders?: () => Promise<void> | void;
    reorderPlaylist?: (playlistId: string) => void;
    exportPlaylist?: (playlistId: string) => Promise<void> | void;
    editEntity?: (entityId: string) => Promise<void> | void;
    organizeFolder?: (collection: LocalGridViewCollectionDescriptor) => Promise<void> | void;
    matchSong?: (songId: string) => Promise<void> | void;
    /** 本地資料夾 / 專輯 / 歌單的自定義封面對話方塊。 */
    editCover?: (collection: LocalGridViewCollectionDescriptor) => Promise<void> | void;
}

/**
 * Folia 聚合歌單的轉存：把一張平臺歌單 / 專輯存成 Folia 歌單，以及轉存來的歌單從原歌單更新。
 * 兩個動作都只是請宿主開啟它的對話方塊（名字、「改由……播放」的選擇、讀原歌單的進度都在那裡）。
 */
export interface LibraryFoliaMutationPort {
    /** 開啟「存成 Folia 歌單」的對話方塊。 */
    saveCollection?: (collection: OnlineGridViewCollectionDescriptor | NavidromeGridViewCollectionDescriptor) => void;
    /** 開啟「從原歌單更新」的對話方塊。 */
    refreshFromOrigin?: (playlistId: string) => void;
    /** 這張 Folia 歌單是不是轉存來的（記著出處）。同步讀此刻的歌單；出處建歌單時就定了，之後不變。 */
    hasOrigin?: (playlistId: string) => boolean;
}

/** Navidrome 的來源動作。刪歌按資源裡的原始下標，不是介面上的顯示下標。 */
export interface LibraryNavidromeMutationPort {
    availablePlaylists?: LibraryPlaylistOption[];
    removePlaylistSongs?: (playlistId: string, rawIndexes: number[]) => Promise<void> | void;
    renamePlaylist?: (playlistId: string, name: string) => Promise<void> | void;
    deletePlaylist?: (playlistId: string) => Promise<void> | void;
    addToPlaylist?: (playlistId: string | number, songs: SongResult[]) => Promise<void> | void;
    createPlaylist?: (name: string, songs: SongResult[]) => Promise<void> | void;
}

/**
 * 宿主提供的來源動作。線上集合的變更走 omni（由控制器注入），這裡只有應用側才做得到的事：
 * 本地曲庫與 Navidrome 的讀寫、對話方塊、賬戶重新整理和應用內通知。
 */
export interface LibraryMutationPort {
    local?: LibraryLocalMutationPort;
    navidrome?: LibraryNavidromeMutationPort;
    folia?: LibraryFoliaMutationPort;
    /** 集合在上游變了（刪歌、訂閱）：重新整理賬戶裡的歌單列表等。 */
    onCollectionMutated?: () => Promise<void> | void;
    /** renderer 把動作結果翻譯成文案後經由這裡顯示；控制器自己只返回判別式。 */
    statusMessage?: (message: StatusMessage) => void;
    /** 收藏的專輯變了（訂閱 / 取消訂閱專輯）。 */
    notifyFavoriteAlbumsChanged?: () => void;
    /** 平臺確認了一個線上集合的收藏狀態變了（收藏 / 取消收藏）：探索頁不再列出從曲庫裡拿掉的集合。 */
    onCollectionSaved?: (collection: OnlineGridViewCollectionDescriptor, saved: boolean) => void;
}
