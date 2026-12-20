import type { LocalLibrarySnapshot, LocalLibrarySnapshotNode, LocalSong } from '../../../src/types';
import type { FoliaPlaylistSummary } from '../../../src/types/foliaPlaylist';
import {
    getLocalSongs,
    saveDirHandles,
    saveLocalLibrarySnapshot,
    saveLocalSongs,
} from '../../../src/services/db';
import { createFoliaPlaylistFromLocalSongs, getFoliaPlaylistSummaries } from '../../../src/services/foliaPlaylist/foliaPlaylistService';
import { makeLocalSong } from '../libraryBehavior/localFixtures';
import {
    HOME_IMPORTED_SONG,
    HOME_LOCAL_IGNORED_FOLDER,
    HOME_LOCAL_PLAYLIST,
    HOME_LOCAL_ROOTS,
    HOME_LOCAL_SONGS,
    homeLocalSongId,
    type HomeLocalSongRule,
} from './homeFixtureRules';

// dev/probes/homeBehavior/homeLocalFixtures.ts
// 首頁探針的本地曲庫種子（只在沙盒模式寫 IndexedDB）：歌曲、自建歌單，以及目錄樹需要的匯入根控制程式碼與掃描快照。
// 控制程式碼只是 `{ name, kind }` 的普通物件：目錄樹只讀控制程式碼表的鍵；需要真控制程式碼的重掃 / 匯入在探針裡由替身接管
// （見 serviceStubs.ts），所以這裡不必偽造 File System Access API。

/** 一首首頁本地歌：在集合詳情探針的歌上改資料夾、專輯與歌手。 */
export const makeHomeLocalSong = (rule: HomeLocalSongRule): LocalSong => {
    const base = makeLocalSong(rule.index);
    return {
        ...base,
        id: homeLocalSongId(rule.index),
        filePath: `${rule.folder}/${base.fileName}`,
        folderName: rule.folder,
        importedMetadata: {
            ...base.importedMetadata,
            artistNames: [rule.artist],
            albumName: rule.album,
        },
    };
};

export const HOME_LOCAL_FIXTURE_SONGS: LocalSong[] = HOME_LOCAL_SONGS.map(makeHomeLocalSong);

const node = (relativePath: string, children: LocalLibrarySnapshotNode[] = [], ignored = false): LocalLibrarySnapshotNode => ({
    name: relativePath.split('/').pop() || relativePath,
    relativePath,
    hash: `probe:${relativePath}`,
    files: [],
    children,
    ...(ignored ? { ignored: true } : {}),
});

/** 兩個匯入根的掃描快照：Music（Alpha/Live、Beta、被忽略的 Hidden）與 Extra。 */
const HOME_SNAPSHOTS: LocalLibrarySnapshot[] = [
    {
        rootFolderName: 'Music',
        ignoredFolderPaths: [HOME_LOCAL_IGNORED_FOLDER],
        scannedAt: 1700000000000,
        tree: {
            ...node('Music', [
                node('Music/Alpha', [node('Music/Alpha/Live')]),
                node('Music/Beta'),
                node(HOME_LOCAL_IGNORED_FOLDER, [], true),
            ]),
            relativePath: '',
        },
    },
    {
        rootFolderName: 'Extra',
        scannedAt: 1700000000000,
        tree: { ...node('Extra'), relativePath: '' },
    },
];

let seeding: Promise<void> | null = null;

// StrictMode 下掛載 effect 會跑兩遍：種子寫入只做一次（同一頁面內共享這個 promise），否則會建出兩張同名歌單。
const seedOnce = (): Promise<void> => {
    seeding ??= (async () => {
        const stored = await getLocalSongs();
        const storedIds = new Set(stored.map(song => song.id));
        const missing = HOME_LOCAL_FIXTURE_SONGS.filter(song => !storedIds.has(song.id));
        if (missing.length > 0) await saveLocalSongs(missing);
        const playlists = await getFoliaPlaylistSummaries();
        if (!playlists.some(playlist => playlist.name === HOME_LOCAL_PLAYLIST.name)) {
            await createFoliaPlaylistFromLocalSongs(
                HOME_LOCAL_PLAYLIST.name,
                HOME_LOCAL_PLAYLIST.songs.map(index => HOME_LOCAL_FIXTURE_SONGS.find(song => song.id === homeLocalSongId(index))!),
            );
        }
        await saveDirHandles(Object.fromEntries(HOME_LOCAL_ROOTS.map(root => [
            root,
            { name: root, kind: 'directory' } as unknown as FileSystemDirectoryHandle,
        ])));
        await Promise.all(HOME_SNAPSHOTS.map(saveLocalLibrarySnapshot));
    })();
    return seeding;
};

/** 寫入種子（可重複呼叫），返回儲存裡的曲目與歌單。 */
export const seedHomeLibrary = async (): Promise<{ songs: LocalSong[]; playlists: FoliaPlaylistSummary[] }> => {
    await seedOnce();
    return readHomeLibrary();
};

/** 讀回沙盒裡的全部本地曲目與歌單（沙盒頁面裡只有探針自己的資料）。 */
export const readHomeLibrary = async (): Promise<{ songs: LocalSong[]; playlists: FoliaPlaylistSummary[] }> => {
    const [songs, playlists] = await Promise.all([getLocalSongs(), getFoliaPlaylistSummaries()]);
    return { songs, playlists };
};

/** 資料夾匯入替身寫進曲庫的那首歌。 */
export const HOME_IMPORTED_LOCAL_SONG = makeHomeLocalSong(HOME_IMPORTED_SONG);
