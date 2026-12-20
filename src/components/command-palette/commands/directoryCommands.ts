import { Eye, EyeOff, FolderX, ListChecks, ListPlus, ListX, Play, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { createDirectorySurfaceCommand } from '../commandFactories';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/directoryCommands.ts
// 首頁目錄（GridMap）的批選與隱藏動作，從鍵盤也能到。
//
// 只在 GridMap 正在互動時出現（它註冊 directory surface，見 core/directory/useLibraryDirectorySurfaceStore），
// 能不能做來自 core 的批次能力——與批次面板的按鈕同一個來源，面板不可點的時候命令也不出現。
// 都不帶 executeShortcut：刪除要確認，其餘是只在地圖上才有意義的上下文動作。
// 後四條作用於目錄裡的焦點那一項（隱藏焦點歌單、重掃 / 移除焦點匯入根、恢復焦點忽略目錄），只有有焦點概念的目錄
// （TUI 的目錄列表）釋出它們；網格用卡片與批次面板目錄樹上的按鈕做同樣的事。移除匯入根同樣先確認。

export const directoryCommands: CommandPaletteCommand[] = [
    createDirectorySurfaceCommand(
        'directory-play-selection',
        'Play selected cards',
        'Play the songs of the cards selected on the map, in card order',
        ['play selection', 'batch play', '播放選中', '批量播放'],
        'play-selection',
        Play,
    ),
    createDirectorySurfaceCommand(
        'directory-enqueue-selection',
        'Queue selected cards',
        'Add the songs of the cards selected on the map to the queue',
        ['enqueue selection', 'batch queue', '加入佇列', '批次入隊'],
        'enqueue-selection',
        ListPlus,
    ),
    createDirectorySurfaceCommand(
        'directory-create-playlist',
        'New playlist from selection',
        'Create a Folia playlist with the songs of the selected cards',
        ['playlist from selection', 'save selection', '新建歌單', '選中建歌單'],
        'create-playlist',
        Plus,
        {
            requiresInput: true,
            placeholder: context => context.shared.t('home.gridFolderPlaylistNamePlaceholder', 'Playlist name'),
        },
    ),
    createDirectorySurfaceCommand(
        'directory-remove-selection',
        'Remove selected from library',
        'Ask to remove the selected folders and their songs from the local library',
        ['delete selection', 'remove folders', '刪除選中', '從曲庫刪除'],
        'remove-selection',
        Trash2,
    ),
    createDirectorySurfaceCommand(
        'directory-select-all',
        'Select all filtered cards',
        'Open the batch panel and select every card the filter shows',
        ['select all', 'batch select', '全選', '批次選擇'],
        'select-all',
        ListChecks,
    ),
    createDirectorySurfaceCommand(
        'directory-clear-selection',
        'Clear selection',
        'Deselect every card on the map',
        ['deselect', 'select none', '取消選擇', '清空選擇'],
        'clear-selection',
        ListX,
    ),
    createDirectorySurfaceCommand(
        'directory-manage-hidden',
        'Manage hidden playlists',
        'Show hidden playlists on the map so you can hide or unhide them, or leave that view',
        ['hide playlists', 'unhide', 'hidden', '隱藏歌單', '管理隱藏', '取消隱藏'],
        'manage-hidden',
        EyeOff,
    ),
    createDirectorySurfaceCommand(
        'directory-toggle-hidden',
        'Hide or unhide the focused playlist',
        'Hide the focused playlist from the home directory, or bring it back',
        ['hide', 'unhide', 'hide playlist', '隱藏', '取消隱藏'],
        'toggle-hidden',
        Eye,
    ),
    createDirectorySurfaceCommand(
        'directory-rescan-root',
        'Rescan the focused imported folder',
        'Scan the focused imported root folder again',
        ['rescan', 'rescan folder', '重新掃描', '重掃'],
        'rescan-root',
        RefreshCw,
    ),
    createDirectorySurfaceCommand(
        'directory-remove-root',
        'Remove the focused imported folder',
        'Ask to remove the focused imported root folder and its songs from the local library',
        ['remove root', 'remove imported folder', '移除匯入目錄', '移除根目錄'],
        'remove-root',
        FolderX,
    ),
    createDirectorySurfaceCommand(
        'directory-clear-ignore',
        'Restore the focused ignored folder',
        'Stop ignoring the focused folder and scan it again',
        ['restore folder', 'unignore', '恢復目錄', '取消忽略'],
        'clear-ignore',
        RotateCcw,
    ),
];
