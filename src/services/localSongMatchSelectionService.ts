import type { AmllDbPlatform, LocalSong, LyricData, LyricProviderSource } from '../types';
import type { OnlineMetadataCandidate } from './onlineMetadataSearchService';
import { cacheLocalSongOnlineCover, removeCachedCover } from './coverCache';
import { releaseAutoMatchedCovers } from './localMetadataCoverDownloads';
import { sourceProvidesSongMetadata } from '../utils/lyrics/matchResult';
import { applyMatchedMetadata, restoreImportedMetadata } from './localLibraryCatalogService';
import { noteLocalSongLyricSearchCleared } from './localLyricSearchStop';

// src/services/localSongMatchSelectionService.ts
// Applies what the user picked in the metadata and lyric match dialogs through one selection contract.
// Automatic matching does not come through here: it fills gaps through localLibraryFieldPlanWrites.ts.

export type LocalSongMetadataSelection = 'online' | 'imported' | 'keep';
export type LocalSongCoverSelection = 'online' | 'embedded' | 'keep';
export type LocalSongLyricsSelection = 'online' | 'local' | 'embedded' | 'automatic' | 'keep';

export interface LocalSongOnlineLyricsSelection {
  lyrics: LyricData;
  songId: number | string;
  source: LyricProviderSource;
  providerPlatform?: AmllDbPlatform;
  isPureMusic: boolean;
}

export interface ApplyLocalSongMatchSelectionInput {
  songId: string;
  candidate?: OnlineMetadataCandidate;
  metadata: LocalSongMetadataSelection;
  cover: LocalSongCoverSelection;
  lyrics: LocalSongLyricsSelection;
  onlineLyrics?: LocalSongOnlineLyricsSelection;
  setNoAutoMatch?: boolean;
  /**
   * With metadata 'imported': "don't use online data". The stored online match is forgotten too, whichever way it was
   * taken (restoreImportedMetadata).
   */
  forgetOnlineMatch?: boolean;
  /** true = 標記為純音樂（不再自動匹配歌詞），false = 取消標記；不傳則不動。優先於 lyrics 的選擇。 */
  setPureMusicMark?: boolean;
  lyricsFailed?: boolean;
}

export interface ApplyLocalSongMatchSelectionResult {
  coverAttempted: boolean;
  coverCached: boolean;
  lyricsApplied: boolean;
  partialLyricsFailure: boolean;
}

/**
 * The metadata and cover switches of a match dialog as the person left them. undefined: not touched, so that part of
 * the song stays as it is. Only a switch actually turned off puts the file's values back (restoreImportedMetadata
 * resets every shown name, filled or set by hand alike).
 */
export interface LocalSongMatchSwitches {
  useOnlineMetadata?: boolean;
  useOnlineCover?: boolean;
}

/**
 * What the switches mean for a candidate. A cover switch on for a candidate without a cover leaves the cover as it is.
 * The candidate is handed on only where something of it is used: stored whole, it would replace the stored match.
 */
export const resolveMatchSwitchSelection = (
  candidate: OnlineMetadataCandidate,
  switches: LocalSongMatchSwitches,
): Pick<ApplyLocalSongMatchSelectionInput, 'candidate' | 'metadata' | 'cover'> => {
  const metadata: LocalSongMetadataSelection = switches.useOnlineMetadata === undefined
    ? 'keep'
    : switches.useOnlineMetadata ? 'online' : 'imported';
  const cover: LocalSongCoverSelection = switches.useOnlineCover === undefined
    ? 'keep'
    : !switches.useOnlineCover ? 'embedded' : candidate.coverUrl ? 'online' : 'keep';
  return { candidate: metadata !== 'keep' || cover === 'online' ? candidate : undefined, metadata, cover };
};

// 歌詞匹配彈窗確認時，按來源和開關決定後設資料與封面怎麼處理。
// 不提供後設資料的來源（AMLL）只寫歌詞：不傳候選，後設資料和封面保持原樣，
// 否則別名會被當成多位歌手寫進本地庫，沒有封面的候選還會清掉已快取的線上封面。
// 沒碰過的開關（undefined）那一項也保持原樣：只換歌詞時，補上的欄位和線上封面都不動。
export const resolveLyricMatchMetadataSelection = (
  source: LyricProviderSource,
  candidate: OnlineMetadataCandidate,
  switches: LocalSongMatchSwitches,
): Pick<ApplyLocalSongMatchSelectionInput, 'candidate' | 'metadata' | 'cover'> => {
  if (!sourceProvidesSongMetadata(source)) {
    return { candidate: undefined, metadata: 'keep', cover: 'keep' };
  }
  return resolveMatchSwitchSelection(candidate, switches);
};

const buildSongPatch = (input: ApplyLocalSongMatchSelectionInput) => {
  // Every choice made here is the user's word on the song: its automatic lyric search, if stopped after misses in a
  // row, counts from none again (localLyricSearchStop.ts).
  const patch: Partial<LocalSong> = { lyricSearchMisses: undefined };
  if (input.setNoAutoMatch !== undefined) patch.noAutoMatch = input.setNoAutoMatch;
  if (input.cover === 'online') {
    patch.useOnlineCover = Boolean(input.candidate?.coverUrl);
    if (input.candidate?.coverUrl && input.metadata === 'imported') {
      patch.onlineMetadata = {
        source: input.candidate.source,
        songId: input.candidate.songId,
        albumId: input.candidate.album?.id,
        title: input.candidate.title,
        artists: input.candidate.artists,
        album: input.candidate.album,
        coverUrl: input.candidate.coverUrl,
        matchMode: 'manual',
        matchedAt: Date.now(),
      };
    }
  }
  if (input.cover === 'embedded') patch.useOnlineCover = false;
  if (input.lyrics === 'online' && input.onlineLyrics) {
    patch.matchedLyrics = input.onlineLyrics.lyrics;
    patch.matchedIsPureMusic = input.onlineLyrics.isPureMusic;
    patch.matchedLyricsSongId = input.onlineLyrics.songId;
    patch.matchedLyricsSource = input.onlineLyrics.source;
    patch.matchedLyricsProviderPlatform = input.onlineLyrics.providerPlatform;
    patch.lyricsSource = 'online';
    patch.hasManualLyricSelection = true;
    // 手動選了線上歌詞，就不再是使用者標記的純音樂。
    patch.markedPureMusic = undefined;
  } else if (input.lyrics === 'local' || input.lyrics === 'embedded') {
    patch.lyricsSource = input.lyrics;
    patch.hasManualLyricSelection = true;
  } else if (input.lyrics === 'automatic') {
    patch.lyricsSource = undefined;
    patch.hasManualLyricSelection = false;
  }
  if (input.setPureMusicMark === true) {
    // 純音樂標記複用已有的「線上判定為純音樂」：播放時歌詞為空、isPureMusic、匯出跳過、自動匹配跳過都現成。
    // lyricsSource 釘在 online，否則按優先順序會改用本地 / 內嵌歌詞；hasManualLyricSelection 防止舊記錄重新整理邏輯重新匹配。
    patch.markedPureMusic = true;
    patch.matchedIsPureMusic = true;
    patch.matchedLyrics = undefined;
    patch.matchedLyricsSongId = undefined;
    patch.matchedLyricsSource = undefined;
    patch.matchedLyricsProviderPlatform = undefined;
    patch.lyricsSource = 'online';
    patch.hasManualLyricSelection = true;
  } else if (input.setPureMusicMark === false) {
    // 取消標記回到自動：沒有線上歌詞也沒有純音樂判定，下次播放會照常自動匹配。
    patch.markedPureMusic = undefined;
    patch.matchedIsPureMusic = undefined;
    patch.lyricsSource = undefined;
    patch.hasManualLyricSelection = false;
  }
  return patch;
};

export const applyLocalSongMatchSelection = async (
  input: ApplyLocalSongMatchSelectionInput,
): Promise<ApplyLocalSongMatchSelectionResult> => {
  const candidateMetadata = input.candidate ? {
    source: input.candidate.source,
    songId: input.candidate.songId,
    title: input.candidate.title,
    artists: input.candidate.artists.length > 0 ? input.candidate.artists : undefined,
    album: input.candidate.album,
    coverUrl: input.candidate.coverUrl,
  } : {};
  const songPatch = buildSongPatch(input);
  // A lyric search under way for the song counts no miss once it ends: the choice came after it began.
  noteLocalSongLyricSearchCleared([input.songId]);

  // A matched cover still downloading for this song would otherwise write over, or take back out, the cover picked here.
  if (input.cover !== 'keep') await releaseAutoMatchedCovers([input.songId]);
  const keepShownCover = input.cover === 'keep';
  if (input.metadata === 'online' && input.candidate) {
    await applyMatchedMetadata(input.songId, candidateMetadata, { songPatch, keepShownCover });
  } else if (input.metadata === 'imported') {
    await restoreImportedMetadata(input.songId, songPatch, { forgetOnlineMatch: input.forgetOnlineMatch });
  } else {
    await applyMatchedMetadata(input.songId, candidateMetadata, { lyricsOnly: true, songPatch, keepShownCover });
  }

  const coverAttempted = input.cover === 'online' && Boolean(input.candidate?.coverUrl);
  const coverCached = coverAttempted && input.candidate?.coverUrl
    ? await cacheLocalSongOnlineCover(input.songId, input.candidate.coverUrl)
    : false;
  if (input.cover === 'embedded') await removeCachedCover(`cover_local_${input.songId}`);

  return {
    coverAttempted,
    coverCached,
    lyricsApplied: input.lyrics !== 'online' || Boolean(input.onlineLyrics) || input.setPureMusicMark === true,
    partialLyricsFailure: Boolean(input.lyricsFailed && !input.onlineLyrics),
  };
};

// 兩個歌詞匹配視窗與命令面板共用：只改純音樂標記，後設資料、封面和其他歌詞選擇都不動。
export const setLocalSongPureMusicMark = async (songId: string, marked: boolean): Promise<void> => {
  await applyLocalSongMatchSelection({
    songId,
    metadata: 'keep',
    cover: 'keep',
    lyrics: 'keep',
    setPureMusicMark: marked,
  });
};
