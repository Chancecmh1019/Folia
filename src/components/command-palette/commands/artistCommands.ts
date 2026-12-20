import { ListMusic, ListPlus, Play, RefreshCw, RotateCcw, Shuffle, SquarePen } from 'lucide-react';
import { createArtistSurfaceCommand } from '../commandFactories';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/artistCommands.ts
// 歌手頁的動作，從鍵盤也能到（P4.2）。
//
// 只在歌手頁正在互動時出現（它註冊 artist surface，見 core/artist/useLibraryArtistSurfaceStore），能不能做來自
// core 的歌手能力（core/artist/artistSurface）再與渲染它的 suite 的宣告取交集——與頁面上的按鈕、鍵位同一個來源。
// 單曲的播放 / 入隊、開啟專輯 / 歌手作用於某一張卡或某一行，不在這裡（與集合頁一致）；篩選是命令面板自己的篩選框。
// 都不帶 executeShortcut：它們只在歌手頁上有意義，不值得佔一個全域性字首。

export const artistCommands: CommandPaletteCommand[] = [
    createArtistSurfaceCommand(
        'artist-play-top-songs',
        'Play top songs',
        "Play the artist's playable top songs from the first one",
        ['play artist', 'play popular', '播放熱門', '播放歌手'],
        'play-top-songs',
        Play,
    ),
    createArtistSurfaceCommand(
        'artist-shuffle-top-songs',
        'Shuffle play top songs',
        "Make the artist's playable top songs the play queue in shuffled order",
        ['shuffle artist', 'shuffle popular', 'random', '隨機播放熱門', '隨機播放歌手', '打亂播放'],
        'shuffle-top-songs',
        Shuffle,
    ),
    createArtistSurfaceCommand(
        'artist-enqueue-top-songs',
        'Queue top songs',
        "Add the artist's top songs to the play queue",
        ['queue popular', 'add top songs', '熱門歌曲入隊', '加入佇列'],
        'enqueue-top-songs',
        ListPlus,
    ),
    createArtistSurfaceCommand(
        'artist-reload',
        'Reload artist',
        'Load the artist page again from the source',
        ['refresh artist', 'retry', '重新載入', '刷新歌手'],
        'reload',
        RefreshCw,
    ),
    createArtistSurfaceCommand(
        'artist-retry-albums',
        'Resume loading albums',
        'Retry the album page that failed and keep loading the rest',
        ['retry albums', 'resume albums', '繼續載入專輯', '重試'],
        'retry-albums',
        RotateCcw,
    ),
    createArtistSurfaceCommand(
        'artist-edit-entity',
        'Edit artist info',
        'Open the local library editor for this artist',
        ['edit artist', 'artist info', '編輯歌手', '歌手信息'],
        'edit-entity',
        SquarePen,
    ),
    // #918：不在任何專輯裡的單曲只在「全部歌曲」那一層看得到；只給線上歌手，熱門歌曲之外還有歌時才出現。
    createArtistSurfaceCommand(
        'artist-open-all-songs',
        'Open all songs',
        'List every song by this artist on one page, including singles outside any album',
        ['every song', 'artist songs', 'singles', '所有歌曲', '單曲'],
        'open-all-songs',
        ListMusic,
    ),
];
