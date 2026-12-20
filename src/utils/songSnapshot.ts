import type { SongResult, UnifiedSong } from '../types';
import { normalizePlaybackSongSource } from './appPlaybackGuards';

// src/utils/songSnapshot.ts
// 一首歌存下來的樣子，速記簿與 Folia 聚合歌單共用：兩邊的條目互相搬不用轉換。

/** 存下來的樣子：補上 sourceRef；本地歌只留 songId 引用（blob、檔案控制程式碼都不跨啟動）。 */
export const toStoredSongSnapshot = (song: SongResult): SongResult => {
    // foliaOriginalKey 是歌單詳情裡那一行的記號（這一條換過來源），不跟著歌存到別處。
    const { foliaOriginalKey: _rowMark, ...unified } = normalizePlaybackSongSource(song) as UnifiedSong & { localData?: { id?: string } };
    const localSongId = unified.localRef?.songId || unified.localData?.id;
    if (!localSongId) return unified;
    const { localData: _legacyLocalData, ...snapshot } = unified;
    return { ...snapshot, isLocal: true, localRef: { songId: localSongId } } as UnifiedSong;
};
