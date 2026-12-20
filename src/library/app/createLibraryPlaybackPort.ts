import type { SongResult, UnifiedSong } from '../../types';
import type { LibraryPlaybackPort } from '../core/shared/ports.contract';
import { resolveNavidromePlaybackCarrier } from '../../utils/appPlaybackGuards';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import { collectToScratchpad } from '../../stores/useScratchpadStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../stores/useAddToPlaylistStore';

// src/library/app/createLibraryPlaybackPort.ts
// 把首頁 surface 上的播放回調裝配成 Library Core 的播放埠。核心層只說「播這首、以這些為佇列」，
// 佇列怎麼建、本地與 Navidrome 走哪條入隊路徑，仍由應用現有的播放控制器決定。

type PlaybackSurface = Pick<
    HomeSurfaceProps,
    | 'onPlaySong'
    | 'onPlayAll'
    | 'onAddAllToQueue'
    | 'onAddSongToQueue'
    | 'onAddLocalSongToQueue'
    | 'onAddNavidromeSongsToQueue'
    | 'onTogglePlayback'
    | 'localSongs'
>;

export const createLibraryPlaybackPort = (surface: PlaybackSurface): LibraryPlaybackPort => ({
    playTrack: (track, queue) => surface.onPlaySong(track, queue),
    playAll: (tracks, options) => surface.onPlayAll?.(tracks, undefined, options),
    // 單曲入隊按來源分流：本地歌交給本地佇列，Navidrome 歌交出它的播放載體，其餘走線上入隊。
    enqueueTrack: (track: SongResult) => {
        const unifiedTrack = track as UnifiedSong;
        const localSongId = unifiedTrack.localRef?.songId;
        const localSong = localSongId ? surface.localSongs.find(song => song.id === localSongId) : undefined;
        if (unifiedTrack.isLocal && localSong) {
            surface.onAddLocalSongToQueue?.(localSong);
            return;
        }
        if (unifiedTrack.isNavidrome) {
            const naviSong = resolveNavidromePlaybackCarrier(unifiedTrack);
            if (naviSong) {
                surface.onAddNavidromeSongsToQueue?.([naviSong]);
                return;
            }
        }
        surface.onAddSongToQueue?.(track);
    },
    // 選項與返回的條數原樣轉交：歌手頁的「加入熱門歌曲」靠它們靜默佇列提示、報出佇列實際收下的數量。
    enqueueAll: (tracks, options) => surface.onAddAllToQueue?.(tracks, options),
    // fb3：宿主的播放開關原樣轉交（「留在原處」時網格卡片上正在播放的那首的播放鍵用它）。
    togglePlayback: surface.onTogglePlayback,
    // 速記簿：收進來不動佇列（提示由速記簿自己報）。
    collectTracks: (tracks, origin) => {
        collectToScratchpad(tracks, origin);
    },
    // 卡片上的「收藏到歌單」：應用的歌單選擇器（與播放頁的星標同一個），按歌自己的來源列歌單，線上歌還有「我喜歡」。
    pickPlaylistFor: tracks => {
        if (tracks.length > 0) openAddSongsToPlaylist(tracks);
    },
    canPickPlaylistFor: canOpenPlaylistPickerFor,
});
