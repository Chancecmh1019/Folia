import { MessageSquareQuote, Pin } from 'lucide-react';
import type { CommandPaletteCommand } from '../types';
import { createToggleCommand } from '../commandFactories';
import { useScratchpadStore } from '../../../stores/useScratchpadStore';
import { isStagePlaybackSong } from '../../../utils/appPlaybackGuards';
import { markSongMoment } from '../../song-notes/songNotePin';
import { useSongNotesStore } from '../../song-notes/useSongNotesStore';

// src/components/command-palette/commands/songNoteCommands.ts
// 歌曲評論的命令（plan/music-notes-integration-plan.md「命令」）：
// - 記下這個時刻（執行模式 `:k`，取 mark 的末字母；`:m`、`:s`、`:p` 都已有）：在正在播的這首的當前位置留一道時間軸標記，不寫字，
//   想寫字就到速記簿「評論」頁裡改，或把膠囊右側的槽位換成「記下這個時刻」（點了彈框寫一句）；
//   槽位和這條命令是一對（PLAYER_CONTROL_SLOT_COMMAND_IDS），能不能用跟這裡的 isAvailable 走；
// - 寫評論：開啟速記簿的「評論」頁（看正在播的這首），輸入框接焦點。

export const songNoteCommands: CommandPaletteCommand[] = [
    createToggleCommand(
        'song-notes-mark-moment',
        'playback',
        'Mark this moment',
        'Leave a timeline mark on the current song at this position',
        ['mark', 'pin', 'bookmark', 'timestamp', 'comment', '標記', '時刻', '書籤', '時間軸', '評論', '圖釘'],
        markSongMoment,
        {
            icon: Pin,
            executeShortcut: 'k',
            // 也上膠囊上方那排浮動命令：點了和槽位一樣，在按鈕上方彈「記下這個時刻」小框（借槽位 mark-moment 的解析）。
            isAvailable: context => (context ? Boolean(context.shared.currentSong && !isStagePlaybackSong(context.shared.currentSong)) : true),
        },
    ),
    createToggleCommand(
        'song-notes-write',
        'panel',
        'Write a comment',
        'Open the Moments page of the scratchpad for the current song',
        ['comment', 'note', 'tag', 'review', '評論', '筆記', '標籤', '寫評論', '速記簿'],
        () => {
            useSongNotesStore.getState().view(null);
            useSongNotesStore.getState().requestCompose();
            const scratchpad = useScratchpadStore.getState();
            scratchpad.setTab('comments');
            scratchpad.setExpanded(false);
            scratchpad.setOpen(true);
        },
        { icon: MessageSquareQuote },
    ),
];
