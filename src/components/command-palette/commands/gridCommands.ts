import { ArrowDownUp, CalendarClock, FolderSync, ImagePlus, ListOrdered, ListPlus, NotebookPen, PanelLeft, PanelRight, Pencil, RefreshCw, Share, Shuffle, SquarePen, Star, Tags, Type } from 'lucide-react';
import { createGridSurfaceCommand } from '../commandFactories';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/gridCommands.ts
// The track grid's own controls, reachable from the keyboard.
//
// Every one of these existed only as a button or a dropdown item inside GridView, each gated on its
// own branch — sorting is a local-folder idea, reimport is a folder idea, export is a playlist idea.
// The gating is not repeated here: the grid publishes which of them apply right now and the factory
// asks that list, so the panel and the palette cannot drift apart.
//
// None of them carry an `executeShortcut`. Reimport and "organize song info" walk the disk and the
// network; the rest are contextual state that would spend a global prefix for a key that means
// nothing on most screens.

export const gridCommands: CommandPaletteCommand[] = [
    createGridSurfaceCommand(
        'grid-sort-file-name',
        'Sort by file name',
        'Order the local tracks by their file name',
        ['sort filename', '按文件名'],
        'sort-file-name',
        Type,
    ),
    createGridSurfaceCommand(
        'grid-sort-modified-date',
        'Sort by modified date',
        'Order the local tracks by when the file was last changed',
        ['sort date', 'mtime', '按修改時間'],
        'sort-modified-date',
        CalendarClock,
    ),
    createGridSurfaceCommand(
        'grid-sort-album-track',
        'Sort by album track number',
        'Order the local tracks by disc and track number',
        ['sort track number', '按音軌號'],
        'sort-album-track',
        ListOrdered,
    ),
    createGridSurfaceCommand(
        'grid-sort-direction',
        'Reverse sort order',
        'Switch the local track list between ascending and descending',
        ['reverse', 'ascending', 'descending', '倒序', '升序'],
        'sort-toggle-direction',
        ArrowDownUp,
    ),
    createGridSurfaceCommand(
        'grid-toggle-info-panel',
        'Toggle collection panel',
        'Show or hide the collection info and actions panel',
        ['collection info', 'cut in panel', '合集信息'],
        'toggle-info-panel',
        PanelLeft,
    ),
    createGridSurfaceCommand(
        'grid-toggle-track-list',
        'Toggle track list',
        'Show or hide the track list beside the grid',
        ['track list', 'side panel', '曲目列表'],
        'toggle-track-list',
        PanelRight,
    ),
    createGridSurfaceCommand(
        'grid-resync-folder',
        'Reimport this folder',
        'Scan this local folder again and refresh its songs',
        ['rescan', 'reimport folder', '重新掃描'],
        'resync-folder',
        RefreshCw,
    ),
    createGridSurfaceCommand(
        'grid-resync-all-folders',
        'Reimport every folder',
        'Scan every local folder again and refresh the library',
        ['rescan all', 'reimport library', '重新掃描全部'],
        'resync-all-folders',
        FolderSync,
    ),
    createGridSurfaceCommand(
        'grid-organize-song-info',
        'Organize song info',
        'Clean up the titles, artists and albums of this folder',
        ['tags', 'metadata', '後設資料'],
        'organize-song-info',
        Tags,
    ),
    createGridSurfaceCommand(
        'grid-reorder-playlist',
        'Reorder playlist songs',
        'Edit the order of songs in this Folia playlist',
        ['reorder', 'sort songs', 'A-Z', '歌單排序', '調整順序'],
        'reorder-playlist',
        ListOrdered,
    ),
    createGridSurfaceCommand(
        'grid-export-playlist',
        'Export this playlist',
        'Save this Folia playlist as a JSON or M3U8 file',
        ['m3u8', 'json', 'export', '匯出'],
        'export-playlist',
        Share,
    ),
    // Folia 聚合歌單的轉存：開啟的是平臺歌單 / 專輯時有「存成 Folia 歌單」，開啟的是轉存來的 Folia 歌單時有「從原歌單更新」。
    // 兩個都只打開對話方塊（名字、「改由……播放」的選擇在那裡）。
    createGridSurfaceCommand(
        'grid-save-to-folia',
        'Save as a Folia playlist',
        'Save this platform playlist or album as a Folia playlist, optionally played through another source',
        ['folia', 'save playlist', 'copy playlist', 'transfer', '轉存', '存成歌單', '聚合歌單'],
        'save-to-folia',
        ListPlus,
    ),
    createGridSurfaceCommand(
        'grid-refresh-from-origin',
        'Update from the original playlist',
        'Read the original playlist again and add its new songs to this Folia playlist',
        ['folia', 'update playlist', 'refresh', 'sync', '從原歌單更新', '同步歌單', '重新整理歌單'],
        'refresh-from-origin',
        RefreshCw,
    ),
    createGridSurfaceCommand(
        'grid-edit-entity',
        'Edit this album or artist',
        'Open the local library entity editor for this collection',
        ['rename album', 'merge artist', '實體編輯'],
        'edit-entity',
        SquarePen,
    ),
    createGridSurfaceCommand(
        'grid-set-cover',
        'Set collection cover',
        'Choose a fixed cover for this local folder, album or playlist',
        ['cover', 'poster', 'artwork', '封面', '設定封面'],
        'set-cover',
        ImagePlus,
    ),
    createGridSurfaceCommand(
        'grid-toggle-edit-mode',
        'Toggle edit mode',
        'Enter or leave the mode that lets you remove songs from this collection',
        ['edit playlist', 'manage songs', '編輯模式'],
        'toggle-edit-mode',
        Pencil,
    ),
    createGridSurfaceCommand(
        'grid-reload-online-collection',
        'Reload this collection',
        'Skip the cache and load every song of this online collection again',
        ['reload', 'refresh', 'resync', '重新載入', '刷新'],
        'reload-online-collection',
        RefreshCw,
    ),
    // 與資訊面板封面上的星標按鈕同一個動作（變更控制器的 toggleSubscribe）；標題不隨狀態變，面板沒有動態標題。
    createGridSurfaceCommand(
        'grid-toggle-subscribe',
        'Subscribe or unsubscribe',
        'Save this online playlist or album to your library, or remove it if it is already there',
        ['subscribe', 'unsubscribe', 'favorite', 'save album', '收藏', '取消收藏', '訂閱'],
        'toggle-subscribe',
        Star,
    ),
    // 速記簿（core 的 collect-scope）：網格與 Bravais 的集合頁都發布它，範圍與「播放全部 / 入隊」相同。
    createGridSurfaceCommand(
        'grid-collect-filtered',
        'Add these songs to the scratchpad',
        'Put this collection (only the filtered songs while filtering) in the scratchpad without touching the queue',
        ['scratchpad', 'later', 'collect', 'save for later', '速記簿', '稍後再聽', '暫存', '收集'],
        'collect-filtered',
        NotebookPen,
    ),
    // 隨機播放（core 的 shuffle-scope）：與網格資訊面板、Bravais 縫裡「播放全部」右邊那一格同一個動作。
    createGridSurfaceCommand(
        'grid-shuffle-play-filtered',
        'Shuffle play these songs',
        'Make this collection (only the filtered songs while filtering) the play queue in shuffled order and start from a random song',
        ['shuffle', 'shuffle play', 'random', '隨機播放', '亂序播放', '打亂播放'],
        'shuffle-play-filtered',
        Shuffle,
    ),
];
