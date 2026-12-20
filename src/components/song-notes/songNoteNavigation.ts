import type { SongResult } from '../../types';
import { useScratchpadStore } from '../../stores/useScratchpadStore';
import { useSongNotesStore } from './useSongNotesStore';

// src/components/song-notes/songNoteNavigation.ts
// 從別處去速記簿「時刻」頁的兩條路：
// - 看一首歌的評論與標籤（另外三頁卡片上的「評論」鈕）：收起的面板，看那一首（頂上出「回到正在播放」）；
// - 看一個標籤組（命令 #標籤、首頁 Folia 的標籤卡）：展開整頁，滾到那一組。

export const openSongComments = (song: SongResult) => {
    useSongNotesStore.getState().view(song);
    const scratchpad = useScratchpadStore.getState();
    scratchpad.setTab('comments');
    scratchpad.setExpanded(false);
    scratchpad.setOpen(true);
};

export const openSongNoteTag = (tagKey: string) => {
    useSongNotesStore.getState().focusTag(tagKey);
    const scratchpad = useScratchpadStore.getState();
    scratchpad.setTab('comments');
    scratchpad.setExpanded(true);
    scratchpad.setOpen(true);
};
