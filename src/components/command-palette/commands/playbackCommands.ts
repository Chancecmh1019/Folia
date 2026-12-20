import { PlayerState } from '../../../types';
import { Heart, ListX, Pause, Pencil, Piano, Play, Repeat, Search, Shuffle, SkipBack, SkipForward, Star, Undo2, Volume1, Volume2, VolumeX } from 'lucide-react';
import { executeModeCommand } from './executeModeCommand';
import { queueCommand } from './queueCommand';
import { volumeCommand } from './volumeCommand';
import { isHifiVolumeFixed, tellHifiVolumeFixed } from '../surfaces/volumeSurface';
import { fmModeCommand } from './fmModeCommand';
import { stationModeCommand } from './stationModeCommand';
import { recommendationPreferencesCommand } from './recommendationPreferencesCommand';
import type { CommandPaletteCommand, CommandPaletteContext } from '../types';
import { createToggleCommand, createReplayGainCommand, createSoundPresetCommand, defineCommand } from '../commandFactories';
import { canShuffleQueue } from '../../../utils/playbackNeighbors';
import { undoFoliumQueueReplace, useFoliumQueueUndoStore } from '../../../mods/runtime/queue/queueReplaceUndo';

// src/components/command-palette/commands/playbackCommands.ts
// Commands in the `playback` group: transport, queue, volume, Personal FM mode, ReplayGain, and
// sound presets.

/** One press of volume up or down, as a fraction of full volume. */
const VOLUME_STEP = 0.05;

/** Volume up and down: on HiFi without software volume the DAC or amplifier sets the level, so they say so instead. */
const stepVolumeUnlessFixed = (context: CommandPaletteContext, delta: number) => {
    if (isHifiVolumeFixed(context)) {
        tellHifiVolumeFixed(context);
        return;
    }
    context.playback.stepVolume(delta);
};

export const playbackCommands: CommandPaletteCommand[] = [
    executeModeCommand,
    queueCommand,
    createToggleCommand(
        'queue-keep-open',
        'playback',
        'Keep queue palette open',
        'Toggle keeping the command palette open after choosing a queue song',
        ['stay open', 'keep queue open', '切歌不關閉', '佇列保持開啟'],
        context => context.playback.setQueuePaletteKeepOpen(!context.playback.queuePaletteKeepOpen),
    ),
    volumeCommand,
    fmModeCommand,
    stationModeCommand,
    recommendationPreferencesCommand,
    createReplayGainCommand('off', 'Disable ReplayGain', 'Play audio without ReplayGain adjustment', ['replaygain off', 'audio gain off', '關閉音訊增益', '關閉 replaygain', 'gbyyzy']),
    createReplayGainCommand('track', 'ReplayGain: Track mode', 'Apply per-track ReplayGain adjustment', ['replaygain track', 'track gain', 'single track gain', '單曲增益', '單曲 replaygain']),
    createReplayGainCommand('album', 'ReplayGain: Album mode', 'Apply album ReplayGain adjustment', ['replaygain album', 'album gain', '專輯增益', '專輯 replaygain']),
    createReplayGainCommand('auto', 'ReplayGain: Smart balance', 'Measure each song’s loudness and turn the loud ones down to match', ['volume balance', 'loudness normalization', 'replaygain auto', '智能平衡', '音量平衡', '響度平衡']),
    {
        id: 'playback-equalizer',
        // It opens the controls panel tab to reach the equalizer, so it needs the player surface.
        scope: 'player-surface',
        executeShortcut: 'e',
        group: 'playback',
        title: 'Audio effects',
        description: 'Open the equalizer and effect chain',
        keywords: ['equalizer', 'audio equalizer', 'eq', '10 band eq', 'effect chain', '均衡器', '音訊均衡器', '十段均衡器', '音效', '效果器', 'jhh', 'ypjhh'],
        execute: (_input, context) => {
            context.panel.setPanelTab('controls');
            context.panel.setIsPanelOpen(true);
            context.playback.openAudioEqualizer();
            return true;
        },
    },
    createSoundPresetCommand('flat', 'Sound: Level', 'Clear the equalizer and every effect', ['flat', 'reset audio effects', '水平', '關閉音效']),
    createSoundPresetCommand('lofi', 'Sound: Lo-Fi', 'Filtered, crushed and wobbly with vinyl noise', ['lofi', 'lo-fi', 'low fidelity', '低保真']),
    createSoundPresetCommand('radio', 'Sound: Radio', 'Narrow band, nearly mono broadcast tone', ['radio', 'am radio', 'telephone', '收音機', '广播']),
    createSoundPresetCommand('hall', 'Sound: Hall', 'Wide stereo image with reverb space', ['hall', 'reverb', 'space', '大廳', '混響', '空間', 'daating']),
    createSoundPresetCommand('vocal', 'Sound: Vocal', 'Lift the voice range and tighten dynamics', ['vocal', 'voice', '人聲']),
    createSoundPresetCommand('bass', 'Sound: Bass boost', 'Heavier low end with extra punch', ['bass boost', 'bass', '低音增強', '重低音']),
    createSoundPresetCommand('custom1', 'Sound: Custom 1', 'Apply the first saved custom sound', ['custom 1', 'custom sound 1', '自定義 1', '自定義音效1', 'zidingyi1', 'zdy1']),
    createSoundPresetCommand('custom2', 'Sound: Custom 2', 'Apply the second saved custom sound', ['custom 2', 'custom sound 2', '自定義 2', '自定義音效2', 'zidingyi2', 'zdy2']),
    // Folium 1.7: offered only while a mod's equalizer curve is kept, playing or on hold.
    defineCommand({
        id: 'playback-sound-mod-curve-release',
        group: 'playback',
        title: 'Sound: Back to my own',
        description: 'Take off the equalizer curve a mod put in place',
        keywords: ['mod curve', 'restore sound', 'my sound', '模組曲線', '換回音效', '我的音效'],
        isAvailable: context => context?.playback.hasModEqualizerCurve() ?? false,
        execute: (_input, context) => {
            context.playback.releaseModEqualizerCurve();
            return true;
        },
    }),
    {
        id: 'playback-play',
        group: 'playback',
        title: 'Play',
        description: 'Start playback when paused',
        keywords: ['播放'],
        icon: Play,
        execute: (_input, context) => {
            if (context.shared.playerState !== PlayerState.PLAYING) {
                context.playback.togglePlay();
            }
            return true;
        },
    },
    {
        id: 'playback-pause',
        group: 'playback',
        title: 'Pause',
        description: 'Pause current playback',
        keywords: ['暫停'],
        icon: Pause,
        execute: (_input, context) => {
            if (context.shared.playerState === PlayerState.PLAYING) {
                context.playback.togglePlay();
            }
            return true;
        },
    },
    createToggleCommand(
        'playback-toggle',
        'playback',
        'Play / Pause',
        'Pause when playing, play when paused',
        ['play pause', 'toggle playback', 'resume', '播放暫停', '暫停播放', '繼續播放'],
        context => context.playback.togglePlay(),
        { icon: Play },
    ),
    createToggleCommand('playback-next', 'playback', 'Next track', 'Play the next track', ['next', '下一首'], context => context.playback.next(), { icon: SkipForward, executeShortcut: 'n' }),
    createToggleCommand('playback-prev', 'playback', 'Previous track', 'Play the previous track', ['prev', 'previous', '上一首'], context => context.playback.prev(), { icon: SkipBack, executeShortcut: 'b' }),
    createToggleCommand('playback-loop', 'playback', 'Toggle loop', 'Change loop mode', ['loop', '迴圈'], context => context.playback.toggleLoop(), { icon: Repeat, executeShortcut: 'l' }),
    createToggleCommand(
        'playback-like',
        'playback',
        'Like current song',
        'Add the current song to your favourites, or take it back out',
        ['like', 'unlike', 'favourite', 'favorite', 'star', '喜歡', '收藏', '取消收藏'],
        context => { void context.playback.toggleSongLike(); },
        {
            icon: Heart,
            // Whether it likes or unlikes is the one thing the static title cannot say.
            isAvailable: context => (context ? Boolean(context.shared.currentSong) : true),
        },
    ),
    createToggleCommand(
        'playback-add-to-playlist',
        'playback',
        'Add to a playlist',
        'Put the current song in one of your playlists',
        ['add to playlist', 'playlist', 'collect', '新增到歌單', '收藏到歌單', '加入歌單'],
        context => context.playback.openAddToPlaylist(),
        {
            icon: Star,
            isAvailable: context => (context ? context.playback.canAddCurrentSongToPlaylist : true),
        },
    ),
    createToggleCommand(
        'playback-mute',
        'playback',
        'Mute',
        'Silence playback, or bring the sound back',
        ['unmute', 'silence', '靜音', '取消靜音'],
        context => context.playback.toggleMute(),
        { icon: VolumeX },
    ),
    createToggleCommand(
        'playback-volume-up',
        'playback',
        'Volume up',
        'Raise the volume by 5%',
        ['louder', 'increase volume', '音量加', '調大音量', '大聲'],
        context => stepVolumeUnlessFixed(context, VOLUME_STEP),
        { icon: Volume2 },
    ),
    createToggleCommand(
        'playback-volume-down',
        'playback',
        'Volume down',
        'Lower the volume by 5%',
        ['quieter', 'decrease volume', '音量減', '調小音量', '小聲'],
        context => stepVolumeUnlessFixed(context, -VOLUME_STEP),
        { icon: Volume1 },
    ),
    createToggleCommand('playback-shuffle', 'playback', 'Shuffle queue', 'Shuffle current play queue', ['shuffle', '打亂', '打亂佇列'], context => context.playback.shuffleQueue(), {
        icon: Shuffle,
        executeShortcut: 'r',
        // The palette's context does not say whether the stage is playing, so that part is false.
        isAvailable: context => (context ? canShuffleQueue(context.playback.queue.length, context.playback.isFmMode, false) : true),
    }),
    {
        id: 'playback-clear-queue',
        isAvailable: context => (context ? !context.playback.isFmMode && context.playback.queue.length > 0 : true),
        group: 'playback',
        title: 'Clear queue',
        description: 'Remove all songs from the current play queue',
        keywords: ['empty queue', 'clear playlist', 'remove all songs', '清空佇列', '清空播放佇列', '清除佇列'],
        icon: ListX,
        execute: (_input, context) => {
            if (context.playback.queue.length === 0) {
                return false;
            }
            context.playback.clearQueue();
            return true;
        },
    },
    {
        // Folium 1.7: the lasting way back from a mod's replaceQueue, for when its notice was pushed off the toast.
        id: 'playback-undo-queue-replace',
        isAvailable: () => useFoliumQueueUndoStore.getState().modId !== null,
        group: 'playback',
        title: 'Undo mod queue replacement',
        description: 'Bring back the play queue from before a mod replaced it',
        keywords: ['undo queue', 'restore queue', '撤銷替換', '恢復佇列', '撤銷佇列'],
        icon: Undo2,
        execute: () => undoFoliumQueueReplace(),
    },
    {
        id: 'playback-auto-match-best-lyric',
        executeShortcut: 'a',
        group: 'playback',
        // 「自動」寫進標題，和開啟匹配視窗的「為當前歌曲匹配歌詞」分開。
        title: 'Auto-match best lyrics',
        description: 'Run automatic best lyric matching for the current song',
        keywords: ['best lyrics', 'auto match lyrics', '最佳歌詞', '匹配最佳歌詞', '自動匹配最佳歌詞', '自動匹配歌詞'],
        execute: (_input, context) => context.playback.runAutoMatchBestLyric(),
    },
    {
        id: 'playback-toggle-pure-music',
        // 只對本地歌曲有意義，與兩個歌詞匹配窗口裡的「標記為純音樂」是同一個開關。
        isAvailable: context => (context ? context.playback.canToggleCurrentSongPureMusicMark : true),
        group: 'playback',
        title: 'Mark or unmark as instrumental',
        description: 'Mark the current local song as instrumental so its lyrics are no longer matched automatically; run again to unmark',
        keywords: ['instrumental', 'pure music', 'no lyrics', '純音樂', '標記純音樂', '取消純音樂', '無歌詞'],
        icon: Piano,
        execute: (_input, context) => context.playback.toggleCurrentSongPureMusicMark(),
    },
    defineCommand({
        id: 'playback-match-lyrics',
        // 與播放面板來源頁的「匹配歌詞」按鈕開啟同一個視窗、問同一個問題（openLyricMatch 自己也按它攔）。
        // 不給 executeShortcut：它只是開啟一個要接著操作的視窗，搜到再回車就夠了。
        isAvailable: context => (context ? context.playback.canOpenLyricMatch : true),
        group: 'playback',
        title: 'Match lyrics for current song',
        description: 'Open the lyric match window of the current song to search each lyric source and save the one you pick',
        keywords: ['match lyrics', 'search lyrics', 'lyric match window', '匹配歌詞', '搜尋歌詞', '換歌詞', '歌詞匹配視窗'],
        icon: Search,
        execute: (_input, context) => context.playback.openLyricMatch(),
    }),
    defineCommand({
        id: 'playback-edit-local-song-info',
        // 與播放面板封面頁的鉛筆、本地頁的「匹配後設資料」同一個視窗、同一個判斷（getEditableLocalSongId）。標題跟視窗
        // 叫「匹配後設資料」，關鍵詞留著「編輯歌曲資訊」，按舊叫法也搜得到。
        isAvailable: context => (context ? context.playback.canEditCurrentLocalSong : true),
        group: 'playback',
        title: 'Match metadata for current song',
        description: 'Open the metadata match window of the current local song to change its title, artists, album or cover',
        keywords: ['edit song info', 'edit metadata', 'match metadata', '編輯歌曲資訊', '修改後設資料', '匹配後設資料'],
        icon: Pencil,
        execute: (_input, context) => context.playback.openCurrentLocalSongEditor(),
    }),
    defineCommand({
        id: 'playback-restore-file-metadata',
        // 與本地檔案頁的「還原為檔案後設資料」按鈕讀同一個答案（localSongEdit.ts 的小 store：正在放的本地歌有沒有
        // 可還原的欄位），按下時現讀，不用建上下文時的快照。不彈確認：只撤自動匹配寫的欄位，手動改的不動，
        // 想要回來可以再匹配。也不給 executeShortcut：改的是曲庫資料，誤按一個字首鍵不該悄悄改掉。
        isAvailable: context => (context ? context.playback.canRestoreCurrentLocalSong() : true),
        group: 'playback',
        title: 'Restore current song to file metadata',
        description: 'Put back the title, artists, album and cover from the file where automatic matching changed them; manual edits stay',
        keywords: ['restore metadata', 'file metadata', 'undo auto match', 'file tags', '還原後設資料', '檔案後設資料', '撤銷自動匹配', '檔案標籤'],
        icon: Undo2,
        execute: (_input, context) => context.playback.restoreCurrentLocalSongToFileMetadata(),
    }),
];
