import type { LocalSong } from '../../types';
import type { FoliaPlaylist, FoliaPlaylistAddResult, FoliaPlaylistSummary } from '../../types/foliaPlaylist';
import type { FoliaEntryAvailabilityDeps } from '../../library/core/foliaPlaylist/foliaPlaylist.contract';
import { createSafeObjectUrl } from '../../utils/blobGuards';
import { sanitizeDownloadFileName } from '../../utils/downloadFileName';
import { getNavidromeConfig, navidromeApi } from '../navidromeService';
import { omni } from '../onlineMusic/omni';
import {
    FOLIA_PLAYLIST_FILE_EXTENSION,
    FOLIA_PLAYLIST_FILE_MAX_BYTES,
    FOLIA_PLAYLIST_FILE_MAX_ENTRIES,
    detectPlaylistFileFormat,
    parseFoliaPlaylistFile,
    previewFoliaPlaylistFile,
    serializeFoliaPlaylistFile,
    type FoliaFileNavidromeUrls,
    type FoliaPlaylistFileError,
    type FoliaPlaylistFileExport,
    type FoliaPlaylistFilePreview,
} from './foliaPlaylistFile';
import { matchM3uPathsToLocalSongs, parseM3uPlaylist, serializeFoliaPlaylistToM3u8, type FoliaPlaylistM3uExport } from './foliaPlaylistM3u';
import {
    addLocalSongsToFoliaPlaylist,
    addSongsToFoliaPlaylist,
    createFoliaPlaylistFromEntries,
    createFoliaPlaylistFromLocalSongs,
} from './foliaPlaylistService';

// src/services/foliaPlaylist/foliaPlaylistFileIo.ts
// 歌單檔案的進出：匯出成 JSON 或 M3U8（下載），讀一個檔案並認出是哪種、給出預覽，確認之後才寫歌單。
// 規則在 foliaPlaylistFile.ts（JSON）與 foliaPlaylistM3u.ts（M3U）；這裡接上曲庫、音源的狀態、Navidrome 的配置和下載。
// 讀檔案只讀不寫：預覽出來之前、使用者取消、檔案不對，歌單都不動。

/** 把一段文字下載成檔案（歌單檔案、「時刻」的檔案共用）。 */
export const downloadText = (content: string, fileName: string, mimeType: string): void => {
    const url = createSafeObjectUrl(new Blob([content], { type: mimeType }));
    if (!url) throw new Error('Failed to create playlist download');
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
};

/** 匯出之前先算一遍兩種格式各寫得進幾首（匯出窗口裡要寫明）。 */
export const describeFoliaPlaylistExports = (
    playlist: FoliaPlaylist,
    localSongs: readonly LocalSong[],
    name: string,
): { json: FoliaPlaylistFileExport; m3u: FoliaPlaylistM3uExport } => ({
    json: serializeFoliaPlaylistFile(playlist, localSongs, { name }),
    m3u: serializeFoliaPlaylistToM3u8({ ...playlist, name }, [...localSongs]),
});

/** 下載歌單的 JSON 檔案；`name` 是給人看的歌單名（「我喜歡的音樂」用翻譯過的名字）。 */
export const downloadFoliaPlaylistJson = (playlist: FoliaPlaylist, localSongs: readonly LocalSong[], name: string): FoliaPlaylistFileExport => {
    const exported = serializeFoliaPlaylistFile(playlist, localSongs, { name });
    downloadText(exported.content, `${sanitizeDownloadFileName(name, 'playlist')}${FOLIA_PLAYLIST_FILE_EXTENSION}`, 'application/json;charset=utf-8');
    return exported;
};

/** 下載歌單的 .m3u8（只有本地歌）。 */
export const downloadFoliaPlaylistM3u = (playlist: FoliaPlaylist, localSongs: readonly LocalSong[], name: string): FoliaPlaylistM3uExport => {
    const exported = serializeFoliaPlaylistToM3u8({ ...playlist, name }, [...localSongs]);
    downloadText(exported.content, `${sanitizeDownloadFileName(name, 'playlist')}.m3u8`, 'application/vnd.apple.mpegurl;charset=utf-8');
    return exported;
};

export type PlaylistFileReadError = FoliaPlaylistFileError | 'unknown-format' | 'unreadable';

export type PlaylistFileReading =
    | { format: 'json'; preview: FoliaPlaylistFilePreview }
    | {
        format: 'm3u';
        /** 檔案裡寫的歌單名；沒寫就是 ''。 */
        name: string;
        /** 檔案裡的路徑數。 */
        total: number;
        /** 對上了曲庫裡唯一一首歌的，按檔案裡的順序。 */
        matchedSongs: LocalSong[];
        /** 沒對上的，和對上不止一首的。 */
        skippedCount: number;
    }
    | { format: 'error'; error: PlaylistFileReadError };

const availabilityDeps = (): FoliaEntryAvailabilityDeps => ({
    hasLocalSong: () => true,
    isSourceRegistered: sourceId => omni.getProviderNaming(sourceId) !== null,
    isSourceSwitchedOn: sourceId => omni.isSourceSwitchedOn(sourceId),
    isNavidromeConfigured: () => getNavidromeConfig() !== null,
});

/** 用這臺裝置上配的 Navidrome 賬號拼地址；沒配回 null。 */
export const navidromeUrls = (): FoliaFileNavidromeUrls | null => {
    const config = getNavidromeConfig();
    return config ? {
        stream: songId => navidromeApi.getStreamUrl(config, songId),
        coverArt: coverArtId => navidromeApi.getCoverArtUrl(config, coverArtId, 600),
    } : null;
};

/** 認出一段檔案內容是哪種歌單並給出預覽。不寫任何東西。 */
export const readPlaylistFileText = (text: string, localSongs: readonly LocalSong[]): PlaylistFileReading => {
    const format = detectPlaylistFileFormat(text);
    if (format === 'json') {
        const parsed = parseFoliaPlaylistFile(text);
        if (!parsed.ok) return { format: 'error', error: parsed.error };
        return { format: 'json', preview: previewFoliaPlaylistFile(parsed.file, localSongs, availabilityDeps(), navidromeUrls()) };
    }
    if (format === 'm3u') {
        const parsed = parseM3uPlaylist(text);
        // 和 JSON 一樣的條目上限：每條路徑都要對著曲庫找一遍。
        if (parsed.paths.length > FOLIA_PLAYLIST_FILE_MAX_ENTRIES) return { format: 'error', error: 'too-large' };
        const matched = matchM3uPathsToLocalSongs(parsed.paths, [...localSongs]);
        const songsById = new Map(localSongs.map(song => [song.id, song]));
        return {
            format: 'm3u',
            name: parsed.name?.trim() ?? '',
            total: parsed.paths.length,
            matchedSongs: matched.matchedSongIds.flatMap(songId => songsById.get(songId) ?? []),
            skippedCount: matched.unmatchedPaths.length + matched.ambiguousPaths.length,
        };
    }
    return { format: 'error', error: 'unknown-format' };
};

/** 讀一個歌單檔案：先看大小，再按內容認格式（不只看副檔名）。不寫任何東西。 */
export const readPlaylistFile = async (file: File, localSongs: readonly LocalSong[]): Promise<PlaylistFileReading> => {
    if (file.size > FOLIA_PLAYLIST_FILE_MAX_BYTES) return { format: 'error', error: 'too-large' };
    try {
        return readPlaylistFileText(await file.text(), localSongs);
    } catch (error) {
        // 讀不出檔案，或者預覽時出了錯（比如 Navidrome 的伺服器地址寫壞了，拼不出地址）。
        console.warn('[FoliaPlaylist] Could not read a playlist file', error);
        return { format: 'error', error: 'unreadable' };
    }
};

/** 一次讀入裡能寫進歌單的歌數。 */
export const countImportableSongs = (reading: PlaylistFileReading): number => (
    reading.format === 'json' ? reading.preview.entries.length : reading.format === 'm3u' ? reading.matchedSongs.length : 0
);

/**
 * 把預覽過的檔案寫成歌單。`mergeInto` 給了：並進那張已有的歌單（已在裡面的不重複加，並進去的算使用者自己加的，
 * 不帶「跟著原歌單」的標記，也不改那張歌單的出處）；沒給：新建一張，條目帶著檔案裡的加入時間、換過來源的記號和出處
 * （出處由服務層標成「檔案說的、還沒確認」）。
 */
export const importPlaylistFileReading = async (
    reading: Exclude<PlaylistFileReading, { format: 'error' }>,
    options: { name: string; mergeInto?: string },
): Promise<{ playlist: FoliaPlaylistSummary | null; result: FoliaPlaylistAddResult }> => {
    if (options.mergeInto) {
        return reading.format === 'json'
            ? addSongsToFoliaPlaylist(options.mergeInto, reading.preview.entries.map(entry => entry.song))
            : addLocalSongsToFoliaPlaylist(options.mergeInto, reading.matchedSongs);
    }
    const playlist = reading.format === 'json'
        ? await createFoliaPlaylistFromEntries(options.name, reading.preview.entries, { origin: reading.preview.origin })
        : await createFoliaPlaylistFromLocalSongs(options.name, reading.matchedSongs);
    return { playlist, result: { added: playlist.entryCount, duplicates: 0, rejected: 0 } };
};
