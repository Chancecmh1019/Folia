import type { FoliaPlaylist, FoliaPlaylistSummary } from '@/types/foliaPlaylist';

// test/unit/helpers/foliaPlaylistSummary.ts
// 單測裡手寫的一張完整歌單 → 介面常駐的那種摘要（儲存裡是寫的時候算好的，見 foliaPlaylistStorage.ts）。

export const summaryOfFoliaPlaylist = (playlist: FoliaPlaylist): FoliaPlaylistSummary => {
    const { entries, ...info } = playlist;
    const coverLocalSongIds = entries.flatMap(entry => (entry.key.startsWith('local:') ? [entry.key.slice('local:'.length)] : []));
    const coverUrl = entries
        .filter(entry => !entry.key.startsWith('local:'))
        .map(entry => (entry.song as { album?: { coverUrl?: string } }).album?.coverUrl)
        .find(Boolean);
    return {
        ...info,
        entryCount: entries.length,
        ...(coverUrl ? { coverUrl } : {}),
        ...(coverLocalSongIds.length > 0 ? { coverLocalSongIds } : {}),
    };
};
