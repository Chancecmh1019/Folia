// dev/probes/homeBehavior/homeFixtureRules.ts
// 首頁探針的本地曲庫規則。和 libraryBehavior/fixtureRules 一樣刻意不 import 任何東西：探針拿它寫種子，
// component 用例拿它算期望值。線上與 Navidrome 的首頁資料規則放在共用的 libraryBehavior/fixtureRules 裡
// （假 provider 與 Navidrome 墊片是兩個探針共用的）。
//
// 資料夾刻意做成巢狀的：批次刪除的路徑規則（只選父資料夾時只刪歌、父子都選時刪整個資料夾、All Songs 跳過）
// 只有在有子資料夾時才分得出來。

export type HomeLocalSongRule = {
    index: number;
    folder: string;
    album: string;
    artist: string;
};

/** 八首本地歌：兩個匯入根（Music、Extra），Music 下有巢狀的 Alpha/Live。 */
export const HOME_LOCAL_SONGS: readonly HomeLocalSongRule[] = [
    { index: 1, folder: 'Music/Alpha', album: 'Alpha Album', artist: 'Local Artist' },
    { index: 2, folder: 'Music/Alpha', album: 'Alpha Album', artist: 'Local Artist' },
    { index: 3, folder: 'Music/Alpha', album: 'Alpha Album', artist: 'Local Artist' },
    { index: 4, folder: 'Music/Alpha/Live', album: 'Alpha Album', artist: 'Local Artist' },
    { index: 5, folder: 'Music/Alpha/Live', album: 'Beta Album', artist: 'Local Artist' },
    { index: 6, folder: 'Music/Beta', album: 'Beta Album', artist: 'Other Artist' },
    { index: 7, folder: 'Music/Beta', album: 'Beta Album', artist: 'Other Artist' },
    { index: 8, folder: 'Extra', album: 'Beta Album', artist: 'Other Artist' },
];

export const homeLocalSongId = (index: number): string => `home-local-${index}`;
export const homeLocalSongIds = (indexes: readonly number[]): string[] => indexes.map(homeLocalSongId);
export const homeLocalSongsIn = (folder: string): number[] => (
    HOME_LOCAL_SONGS.filter(song => song.folder === folder).map(song => song.index)
);

/** 已匯入的根目錄（目錄樹的根節點）與被忽略的子目錄（目錄樹裡能「恢復並重掃」）。 */
export const HOME_LOCAL_ROOTS = ['Extra', 'Music'] as const;
export const HOME_LOCAL_IGNORED_FOLDER = 'Music/Hidden';

/** 本地自建歌單（可隱藏，作用域 local）。 */
export const HOME_LOCAL_PLAYLIST = { name: 'Home Mix', songs: [2, 6, 8] } as const;

export const HOME_ALL_SONGS_ID = 'folder-__all-songs__';
export const homeFolderId = (folder: string): string => `folder-${folder}`;
/** 資料夾頁籤的卡片順序：虛擬的 All Songs 在最前，其餘按名字排序。 */
export const HOME_LOCAL_FOLDER_IDS = [
    HOME_ALL_SONGS_ID,
    homeFolderId('Extra'),
    homeFolderId('Music/Alpha'),
    homeFolderId('Music/Alpha/Live'),
    homeFolderId('Music/Beta'),
];

/** 資料夾匯入的替身寫進曲庫的那首歌（匯入後出現一個新資料夾）。 */
export const HOME_IMPORTED_SONG: HomeLocalSongRule = { index: 9, folder: 'Imported', album: 'Imported Album', artist: 'Imported Artist' };
