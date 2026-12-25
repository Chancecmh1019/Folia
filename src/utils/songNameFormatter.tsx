import React from 'react';
import { SongResult } from '../types';
import { getProviderSongMetadata } from '../services/onlineMusic/songMetadata';
import { traditionalMusicText } from './traditionalMusicDisplay';

/**
 * 格式化歌曲名稱顯示，包含 alia 和 tns 資訊
 * @param song 歌曲物件
 * @returns React 元素，包含歌曲名稱和別名/翻譯名
 */
export const formatSongName = (song: SongResult): React.ReactNode => {
  const metadata = getProviderSongMetadata(song);
  const aliaText = metadata.aliases[0] ?? null;
  const tnsText = metadata.translatedNames[0] ?? null;
  const hasAlia = aliaText !== null;
  const hasTns = tnsText !== null;

  // 如果都沒有，只返回歌曲名
  if (!hasAlia && !hasTns) {
    return <span>{traditionalMusicText(song.name, song)}</span>;
  }

  // 如果只有 alia，在名字後面用括號顯示
  if (hasAlia && !hasTns) {
    return (
      <span>
        {traditionalMusicText(song.name, song)}
        <span className="opacity-60 font-normal"> ({aliaText === null ? null : traditionalMusicText(aliaText, song)})</span>
      </span>
    );
  }

  // 如果只有 tns，在名字後面用括號顯示
  if (!hasAlia && hasTns) {
    return (
      <span>
        {traditionalMusicText(song.name, song)}
        <span className="opacity-60 font-normal"> ({tnsText === null ? null : traditionalMusicText(tnsText, song)})</span>
      </span>
    );
  }

  // 如果都有，alia 在名字後面用括號顯示，tns 顯示在下一行
  return (
    <span className="block">
      <span>
        {traditionalMusicText(song.name, song)}
        <span className="opacity-60 font-normal"> ({aliaText === null ? null : traditionalMusicText(aliaText, song)})</span>
      </span>
      <span className="block text-xs opacity-50 font-normal mt-0.5">{tnsText === null ? null : traditionalMusicText(tnsText, song)}</span>
    </span>
  );
};
