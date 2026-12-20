import type { SongResult } from '../../../types';
import type {
    FoliaPlayViaUnavailable,
    FoliaPlaylist,
    FoliaPlaylistAddResult,
    FoliaPlaylistEntry,
    FoliaPlaylistOrigin,
    FoliaPlaylistSummary,
    FoliaRefreshFromOriginResult,
    FoliaSaveCollectionInput,
    FoliaSaveCollectionResult,
} from '../../../types/foliaPlaylist';

// src/library/core/foliaPlaylist/foliaPlaylist.contract.ts
// Folia 聚合歌單給介面用的契約：讀寫的埠，以及一條條目現在能不能播。
// 歌單的摘要介面從 useFoliaPlaylistsStore 讀（寫完會自己重讀），一張歌單的條目用 useFoliaPlaylistContent 按需讀；
// 寫操作返回的也只是摘要（不為了返回值去讀全部條目）。這裡的埠是寫操作，由宿主裝配
// （src/library/app/createFoliaPlaylistPort.ts），suite 不直接碰 src/services/foliaPlaylist。

export type {
    FoliaPlayViaUnavailable,
    FoliaPlaylist,
    FoliaPlaylistAddResult,
    FoliaPlaylistEntry,
    FoliaPlaylistOrigin,
    FoliaPlaylistSummary,
    FoliaRefreshFromOriginResult,
    FoliaSaveCollectionInput,
    FoliaSaveCollectionResult,
};

/** 一個能把別家的歌「改由它來播」的音源，以及它現在能不能問。 */
export type FoliaPlayViaTarget = {
    sourceId: string;
    /** 現在問不了的原因（沒配好之類）；能問就沒有。停用、只用於匹配的音源不會列出來。 */
    unavailable?: FoliaPlayViaUnavailable;
};

export interface FoliaPlaylistPort {
    /** 建一張歌單，可以帶上第一批歌（任何來源，一批裡可以有多個來源）。名字是空的會 reject。 */
    create(name: string, songs?: readonly SongResult[], options?: { origin?: FoliaPlaylistOrigin }): Promise<FoliaPlaylistSummary>;
    /** 「我喜歡的音樂」不能改名、空名字、歌單不存在：null。 */
    rename(playlistId: string, name: string): Promise<FoliaPlaylistSummary | null>;
    /** 「我喜歡的音樂」不能刪、歌單不存在：false。 */
    remove(playlistId: string): Promise<boolean>;
    /** 往歌單里加歌：任何來源，一批裡可以有多個來源；已經在裡面的（同一個 key）不重複加，舞臺歌不收。 */
    addSongs(playlistId: string, songs: readonly SongResult[]): Promise<{ playlist: FoliaPlaylistSummary | null; result: FoliaPlaylistAddResult }>;
    /** 按條目的 key 移除。 */
    removeEntries(playlistId: string, keys: readonly string[]): Promise<FoliaPlaylistSummary | null>;
    /** 重排歌：orderedKeys 是 expectedKeys（草稿開始時的順序）的一個排列；歌單期間被改過就不寫，返回 null。 */
    reorderEntries(playlistId: string, orderedKeys: readonly string[], expectedKeys: readonly string[]): Promise<FoliaPlaylistSummary | null>;
    /** 重排歌單本身：orderedIds 是現有歌單 id 的一個排列，否則不寫，返回 false。 */
    reorderPlaylists(orderedIds: readonly string[]): Promise<boolean>;
    /** 把一首歌放進或移出「我喜歡的音樂」（任何來源；本地歌會換算到重複匯入組裡 canonical 的那條）。 */
    setFavorite(song: SongResult, shouldFavorite: boolean): Promise<FoliaPlaylistSummary | null>;
    /**
     * 「改由某個音源播放」能選哪些音源：聲明瞭能替 originSourceId 的歌答「對應歌曲」的那些（只憑 id 精確對應，
     * 不按歌名歌手找）。同步讀此刻的狀態；音源增減、開關、配置變了要重讀。
     */
    getPlayViaTargets(originSourceId: string): FoliaPlayViaTarget[];
    /**
     * 把一張平臺歌單轉存成 Folia 歌單：歌由呼叫方讀好傳進來。選了 playVia 的，能精確對應的歌換成那個音源的並記下
     * 原來是哪首，其餘照原樣存；結果裡有換了幾首、沒換幾首。名字是空的會 reject。
     */
    saveCollection(input: FoliaSaveCollectionInput): Promise<{ playlist: FoliaPlaylistSummary; result: FoliaSaveCollectionResult }>;
    /**
     * 從原歌單重新整理一張轉存來的歌單：原歌單現在的歌由 fetchOriginSongs 去讀（讀不到就拋錯，什麼都不寫）。
     * 只加不刪：原歌單裡新的歌加進來（按上次選的目標音源換），已經沒有的歌和使用者自己加的條目都留著。
     * options.playVia 給了就改用它並記下來（null：從此不換）。歌單不存在、不是轉存來的：null。
     * options.signal 取消了的話，在動筆之前停下（拋 AbortError），什麼都不寫；saveCollection 的 input.signal 同理。
     */
    refreshFromOrigin(
        playlistId: string,
        fetchOriginSongs: (origin: FoliaPlaylistOrigin) => Promise<readonly SongResult[]>,
        options?: { playVia?: string | null; signal?: AbortSignal },
    ): Promise<{ playlist: FoliaPlaylistSummary; result: FoliaRefreshFromOriginResult } | null>;
    /**
     * 出處是讀入的檔案說的歌單（origin.fromFile、還沒有 confirmedAt）：使用者確認了可以向那個音源讀那張歌單，記在歌單上。
     * 沒確認之前 refreshFromOrigin 會 reject。shown 是給使用者看的那個出處；歌單上的已經不是它了就不記，返回 false。
     */
    confirmOrigin(playlistId: string, shown: Pick<FoliaPlaylistOrigin, 'sourceId' | 'collectionId'>): Promise<boolean>;
}

/**
 * 一條條目現在的來源狀態：
 * - available：來源在，可以去播（這首歌本身下架、沒版權之類是播放時才知道的事，不在這裡）；
 * - source-off：音源被關掉或只用於匹配（設定 → 音源裡能再開啟）；
 * - source-missing：音源沒有註冊——模組被解除安裝了，或者還沒載入完；
 * - local-missing：本地曲庫裡沒有這首（讀歌單列表時這種行會被直接刪掉，所以只在兩次讀之間短暫出現）；
 * - navidrome-unconfigured：沒有配置 Navidrome 伺服器。
 */
export type FoliaEntryAvailability =
    | { state: 'available' }
    | { state: 'source-off'; sourceId: string }
    | { state: 'source-missing'; sourceId: string }
    | { state: 'local-missing' }
    | { state: 'navidrome-unconfigured' };

/** 判斷來源狀態要問的幾件事；宿主的預設裝配在 src/library/app/createFoliaPlaylistPort.ts。 */
export interface FoliaEntryAvailabilityDeps {
    hasLocalSong(songId: string): boolean;
    /** 音源已經註冊（它的模組裝著並且載入了）。 */
    isSourceRegistered(sourceId: string): boolean;
    /** 音源在「設定 → 音源」裡是啟用的（不是停用，也不是只用於匹配）。 */
    isSourceSwitchedOn(sourceId: string): boolean;
    isNavidromeConfigured(): boolean;
}
