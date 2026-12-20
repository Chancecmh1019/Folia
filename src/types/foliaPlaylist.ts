import type { SongResult } from '../types';

// src/types/foliaPlaylist.ts
// Folia 聚合歌單：跨來源的歌單，歸宿主保管（不在任何音源模組的儲存裡）。讀寫在 src/services/foliaPlaylist/。

/** 從哪張賬號歌單轉存來的；自己建的沒有。 */
export type FoliaPlaylistOrigin = {
    sourceId: string;
    collectionId: string;
    name: string;
    savedAt: number;
    /** 轉存時選的「改由某個音源播放」：那個音源的 id。之後從原歌單重新整理時，新來的歌也按它換。沒選就沒有。 */
    playVia?: string;
    /** 上一次從原歌單重新整理的時間；沒重新整理過就沒有。 */
    refreshedAt?: number;
    /** 原來那張是歌單還是專輯（重新整理時按它去讀）；沒寫的是歌單。 */
    collectionType?: 'playlist' | 'album';
    /**
     * 原來那張歌單在音源那邊的附帶資料（集合描述上的 providerData：有的音源讀歌單的歌時要它，光有 id 不夠）。
     * 重新整理時原樣交回給那個音源。只是那張歌單公開的標識，沒有賬號與憑據；沒有就不寫。
     */
    collectionData?: unknown;
    /**
     * 這個出處是從讀入的歌單檔案來的：是哪家的哪張歌單只是檔案說的，沒人核對過。自己轉存來的沒有這個記號。
     * 記號由讀檔案的程式碼加（foliaPlaylistFile.ts），不從檔案裡讀。
     */
    fromFile?: true;
    /**
     * 出處來自檔案（fromFile）時：使用者確認「可以向這個音源讀這張歌單」的時刻。沒確認之前「從原歌單更新」不去讀
     *（foliaPlaylistService 的 refreshFoliaPlaylistFromOrigin 會拒絕），確認過就不再問。
     */
    confirmedAt?: number;
};

export type FoliaPlaylistEntry = {
    /** 實際播放的那首：getPlaybackSongKey（`online:<音源>:<id>`、`navidrome:<id>`、`local:<id>`）。去重與行的身份。 */
    key: string;
    /** 顯示用的快照（toStoredSongSnapshot）：來源停用或解除安裝後照樣能顯示。本地歌只留引用，顯示以曲庫裡的記錄為準。 */
    song: SongResult;
    addedAt: number;
    /** 轉存時換了來源的，記下原來是哪首；沒換的不寫。 */
    originalKey?: string;
    /** 這一條是跟著原歌單來的（轉存時帶進來，或重新整理時加的）；使用者自己加進這張歌單的沒有。規則見 utils/foliaPlaylistTransfer.ts。 */
    fromOrigin?: boolean;
};

/** 一張歌單自己的東西（不含條目）。 */
export type FoliaPlaylistInfo = {
    /** 新建的是 `folia_playlist_<時間>_<隨機>`；從本地歌單遷來的沿用原來的 `local_playlist_…`。 */
    id: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    /** 固定的那張「我喜歡的音樂」：不能刪、不能改名。 */
    isFavorite?: boolean;
    origin?: FoliaPlaylistOrigin;
};

/**
 * 歌單的摘要：介面常駐記憶體的只有它（歌單列表、首頁的卡片、收藏框）。條目不在這裡——開啟歌單、整張播放、
 * 排序、匯出時才去讀（foliaPlaylistService 的 getFoliaPlaylist / getFoliaPlaylistEntries）。
 */
export type FoliaPlaylistSummary = FoliaPlaylistInfo & {
    /** 條目數。 */
    entryCount: number;
    /** 自動封面用：歌單最前面一段裡第一首帶封面的非本地歌的封面地址。 */
    coverUrl?: string;
    /** 自動封面用：歌單最前面一段裡的本地歌的 id（按歌單裡的順序，有上限）；封面由曲庫裡的記錄給。 */
    coverLocalSongIds?: string[];
};

/** 一張歌單連同它的全部條目（按需讀出來的，不常駐）。 */
export type FoliaPlaylist = FoliaPlaylistInfo & {
    entries: FoliaPlaylistEntry[];
};

/**
 * 問目標音源「對應歌曲」時一首都沒問成的原因（前四種和 services/onlineMusic/songCounterparts.ts 的同一組）；
 * `failed`：問了，但全都超時或出錯。
 */
export type FoliaPlayViaUnavailable = 'not-registered' | 'switched-off' | 'not-configured' | 'unsupported' | 'failed';

/** 把一張平臺歌單轉存成 Folia 歌單要給的東西。 */
export type FoliaSaveCollectionInput = {
    /** 新歌單的名字；空的會 reject。 */
    name: string;
    /** 原歌單的歌，按原歌單的順序；由呼叫方讀好傳進來。 */
    songs: readonly SongResult[];
    /** 原歌單是哪個音源的哪一張、叫什麼。 */
    origin: Pick<FoliaPlaylistOrigin, 'sourceId' | 'collectionId' | 'name' | 'collectionType' | 'collectionData'>;
    /** 「改由某個音源播放」：目標音源的 id。不給就原樣存。 */
    playVia?: string;
    /** 使用者取消了：問完音源、動筆之前看一眼，已經取消就什麼都不寫（拋 AbortError）。 */
    signal?: AbortSignal;
};

export type FoliaSaveCollectionResult = {
    /** 換成目標音源來播的。 */
    swapped: number;
    /** 沒換、照原樣存的。 */
    notSwapped: number;
    /** 原歌單裡重複的（沒有再加一條）。 */
    duplicates: number;
    /** 不收的：舞台歌。 */
    rejected: number;
    /** 選了目標音源卻一首都沒問成的原因；歌單照樣建，全部照原樣存，目標音源照樣記著（重新整理時再試）。 */
    playViaUnavailable?: FoliaPlayViaUnavailable;
    /** 問成了一部分時，沒問成（超時、出錯、總時限到了沒輪到）的首數；它們照原樣存，算在 notSwapped 裡。 */
    playViaFailed?: number;
};

export type FoliaRefreshFromOriginResult = {
    /** 原歌單裡新出現、加進歌單的。 */
    added: number;
    /** 這次換成目標音源來播的（新加的和原來沒換的都算）。 */
    swapped: number;
    /** 原歌單裡已經沒有的：留在歌單裡，從此算使用者自己加的。 */
    detached: number;
    /** 原歌單裡的歌因為和歌單裡已有的條目重複而沒加的。 */
    duplicates: number;
    /** 不收的：舞台歌。 */
    rejected: number;
    /** 原歌單讀回來是空的：什麼都沒改（更像是讀失敗，不拿它把整張歌單和原歌單斷開）。 */
    originEmpty?: boolean;
    /** 有目標音源卻一首都沒問成的原因；這次沒換，其餘照常重新整理。 */
    playViaUnavailable?: FoliaPlayViaUnavailable;
    /** 問成了一部分時，沒問成（超時、出錯、總時限到了沒輪到）的首數；這些這次沒換。 */
    playViaFailed?: number;
};

/** 往歌單里加一批歌的結果。 */
export type FoliaPlaylistAddResult = {
    added: number;
    /** 歌單裡已經有的（含這一批裡重複的）。 */
    duplicates: number;
    /** 不收的：舞台歌。 */
    rejected: number;
};
