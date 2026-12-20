import type { LocalSong } from '../types';

// src/utils/localLibraryNames.ts
// Normalizes local-library names and recognizes explicit semicolon/slash-separated artist credits.

export const normalizeLocalLibraryName = (value: string): string => (
  value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase()
);

export const cleanLocalLibraryName = (value?: string): string | undefined => {
  const cleaned = value?.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  return cleaned || undefined;
};

export const splitLocalLibraryArtistNames = (value?: string): string[] => {
  const cleaned = cleanLocalLibraryName(value);
  if (!cleaned) return [];

  const seen = new Set<string>();
  return cleaned
    .split(/[;；/／]/u)
    .map(part => cleanLocalLibraryName(part))
    .filter((part): part is string => {
      if (!part) return false;
      const normalized = normalizeLocalLibraryName(part);
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
};

export const getImportedArtistNames = (song: LocalSong): string[] => (
  song.importedMetadata.artistNames.flatMap(splitLocalLibraryArtistNames)
);

export const getImportedAlbumName = (song: LocalSong): string | undefined => (
  cleanLocalLibraryName(song.importedMetadata.albumName)
);

export const getMatchedArtistNames = (song: LocalSong): string[] => {
  return song.onlineMetadata?.artists.flatMap(artist => splitLocalLibraryArtistNames(artist.name)) || [];
};

export const getRelativeParentFolder = (song: LocalSong): string => {
  const normalizedPath = song.filePath.replace(/\\/gu, '/');
  const lastSlash = normalizedPath.lastIndexOf('/');
  const parent = lastSlash > 0 ? normalizedPath.slice(0, lastSlash) : '';
  const root = cleanLocalLibraryName(song.folderName) || '';
  if (!root) return parent;
  const rootIndex = parent.indexOf(root);
  return rootIndex >= 0 ? parent.slice(rootIndex + root.length).replace(/^\/+|\/+$/gu, '') : parent;
};

export const getAlbumImportContextKey = (song: LocalSong, albumName: string): string => (
  [
    normalizeLocalLibraryName(song.folderName || ''),
    normalizeLocalLibraryName(getRelativeParentFolder(song)),
    normalizeLocalLibraryName(albumName),
  ].join('\u0000')
);

/**
 * 一首歌匯入時的專輯上下文鍵（資料夾 + 匯入的專輯名），沒有專輯名時沒有。
 * 每次寫進 local_music 時重新算一遍存成帶索引的 albumContextKey，匯入歸屬按它找同資料夾的同名專輯，不用讀整張表。
 * 存下來的是算好的值：改這個函式、getAlbumImportContextKey、getRelativeParentFolder 或 normalizeLocalLibraryName
 * 的結果，要同時升 appDatabase 的版本、在升級裡重新回填，不然已存的鍵對不上，同資料夾消歧會悄悄失效。
 */
export const getLocalSongAlbumContextKey = (song: LocalSong): string | undefined => {
  const albumName = getImportedAlbumName(song);
  return albumName ? getAlbumImportContextKey(song, albumName) : undefined;
};
