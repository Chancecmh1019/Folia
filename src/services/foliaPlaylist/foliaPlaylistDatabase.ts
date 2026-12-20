import Dexie, { type Table } from 'dexie';
import type { FoliaPlaylistEntry, FoliaPlaylistInfo } from '../../types/foliaPlaylist';

// src/services/foliaPlaylist/foliaPlaylistDatabase.ts
// Folia 聚合歌單自己的資料庫（IndexedDB，名字 FoliaPlaylistsDB），按條目存：
// - playlists：一張歌單一行，只有摘要（名字、時間、出處、條目數、自動封面要的一點東西、歌單之間的先後），沒有條目；
// - entries：一條條目一行，主鍵 [歌單 id, 條目 key]，另有 [歌單 id, 位置號] 的索引（按歌單裡的順序讀）
//   和 localSongId 的索引（只有本地歌的行有這個欄位：曲庫刪歌、重掃之後對著它修）；
// - meta：一行（key 'state'），儲存的版本與「舊結構搬過來了」的標記。
// 不放進 KineticPlayerDB：給那個庫加表要升它的版本號，舊版本的 Folia 打不開版本號更高的庫，使用者一降級就壞。
// 單獨一個庫，舊版本根本看不見它；按類別清快取、清 api_cache 也碰不到它。代價是和曲庫（local_music）不在
// 同一個事務裡：要讀曲庫的操作先在事務外面讀好，再開這個庫的事務（見 foliaPlaylistStorage.ts）。
// 這個庫以後改結構也儘量不升版本號（加欄位不用升；meta.version 是軟的版本標記）。

export const FOLIA_PLAYLISTS_DATABASE_NAME = 'FoliaPlaylistsDB';
export const FOLIA_PLAYLISTS_STATE_KEY = 'state';

/** playlists 表的一行。這個版本不認識的欄位讀寫時原樣帶著。 */
export type FoliaPlaylistRow = FoliaPlaylistInfo & {
    /** 歌單之間的先後（從小到大）。 */
    rank: number;
    entryCount: number;
    coverUrl?: string;
    /** coverUrl 是哪一條條目的（那一條被移走時要重找）。 */
    coverKey?: string;
    coverLocalSongIds?: string[];
};

/** entries 表的一行：條目本身，加上它屬於哪張歌單、排在哪。 */
export type FoliaPlaylistEntryRow = FoliaPlaylistEntry & {
    playlistId: string;
    /** 位置號：留著空隙的整數，見 foliaPlaylistPositions.ts。 */
    pos: number;
    /** 本地歌的行才有：曲庫裡那首歌的 id。 */
    localSongId?: string;
};

export type FoliaPlaylistsStateRow = {
    key: typeof FOLIA_PLAYLISTS_STATE_KEY;
    version: number;
    /** 開始從「一張歌單一行」的舊結構往這邊搬的時間：有它沒有 importedAt，是搬到一半斷了，下次接著搬。 */
    importStartedAt?: number;
    /** 舊結構（api_cache 裡的行，或更早的 local_playlists）搬進來的時間；有它就不再搬。 */
    importedAt?: number;
    /** 那次是從哪搬的、搬了幾張（排查用）。 */
    importedFrom?: 'folia-rows' | 'local-playlists' | 'nothing';
    importedCount?: number;
};

export class FoliaPlaylistsDatabase extends Dexie {
    playlists!: Table<FoliaPlaylistRow, string>;
    entries!: Table<FoliaPlaylistEntryRow, [string, string]>;
    meta!: Table<FoliaPlaylistsStateRow, string>;

    constructor(name = FOLIA_PLAYLISTS_DATABASE_NAME) {
        super(name);
        this.version(1).stores({
            playlists: 'id',
            entries: '[playlistId+key], [playlistId+pos], localSongId',
            meta: 'key',
        });
    }
}

export const foliaPlaylistsDatabase = new FoliaPlaylistsDatabase();
