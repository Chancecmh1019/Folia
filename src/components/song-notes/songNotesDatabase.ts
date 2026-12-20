import Dexie, { type Table } from 'dexie';
import type { SongNoteComment, SongNoteRow, SongNoteTag } from './songNotesModel';

// src/components/song-notes/songNotesDatabase.ts
// 歌曲評論自己的資料庫（IndexedDB，名字 FoliaSongNotesDB）：
// - songs：一首寫過評論或打過標籤的歌一行，主鍵 getPlaybackSongKey；tags 是 multiEntry 索引（按標籤找歌），
//   updatedAt 索引（最近評論過的歌）；
// - comments：一條評論一行，songKey 索引（讀一首歌的評論），createdAt 索引；
// - tags：一個標籤一行，主鍵是規整後的小寫，order 索引（標籤之間的先後）。
// 和 FoliaPlaylistsDB 一樣不放進 KineticPlayerDB：給那個庫加表要升它的版本號，舊版本的 Folia 打不開，使用者一降級就壞；
// 單獨一個庫，按類別清快取也碰不到它。速記簿移除一首歌不碰這裡：評論是歌自己的，長期留著。

export const SONG_NOTES_DATABASE_NAME = 'FoliaSongNotesDB';

export class SongNotesDatabase extends Dexie {
    songs!: Table<SongNoteRow, string>;
    comments!: Table<SongNoteComment, string>;
    tags!: Table<SongNoteTag, string>;

    constructor(name = SONG_NOTES_DATABASE_NAME) {
        super(name);
        this.version(1).stores({
            songs: 'key, *tags, updatedAt',
            comments: 'id, songKey, createdAt',
            tags: 'key, order',
        });
    }
}

let database: SongNotesDatabase | null = null;

/** 用到時才開庫。單測經 setSongNotesDatabaseForTest 換一個進來。 */
export const songNotesDatabase = (): SongNotesDatabase => {
    database ??= new SongNotesDatabase();
    return database;
};

/** 單測用：換一個庫（null：下次用到時按預設的名字重開）。 */
export const setSongNotesDatabaseForTest = (next: SongNotesDatabase | null): void => {
    database = next;
};
