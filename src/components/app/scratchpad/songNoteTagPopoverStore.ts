import { create } from 'zustand';
import type { SongResult } from '../../../types';

// src/components/app/scratchpad/songNoteTagPopoverStore.ts
// 速記簿裡兩塊標籤小浮層開著哪一塊（畫它們的是 ScratchpadTagPopovers，掛在速記簿根上一份）：
// - editor：整理一個標籤（「時刻」展開整頁的組頭）：改名 / 合併、往前往後挪、刪除；
// - batch：給一批歌打標籤或去掉標籤（四頁畫布多選後的浮動選單「打標籤」）。
// 開啟的按鈕在組頭、浮動選單裡，按鈕不知道浮層畫在哪，這裡只記開著什麼、貼著哪個按鈕（視口座標）。

export type SongNoteTagPopover =
    | { kind: 'editor'; tagKey: string; anchor: DOMRect }
    | { kind: 'batch'; songs: SongResult[]; anchor: DOMRect };

type SongNoteTagPopoverState = {
    open: SongNoteTagPopover | null;
};

export const useSongNoteTagPopoverStore = create<SongNoteTagPopoverState>(() => ({ open: null }));

/** 按鈕的位置：組頭、浮動選單裡的按鈕由 data 屬性找（ScratchpadAction 的 run 不帶事件）。找不到時貼著視口正中。 */
const anchorOf = (selector: string): DOMRect => {
    const element = document.querySelector(selector);
    if (element) return element.getBoundingClientRect();
    return new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0);
};

export const openTagEditor = (tagKey: string, groupKey: string) => {
    useSongNoteTagPopoverStore.setState({
        open: { kind: 'editor', tagKey, anchor: anchorOf(`[data-scratchpad-group="${CSS.escape(groupKey)}"] [data-scratchpad-action="manage-tag"]`) },
    });
};

export const openBatchTagger = (songs: readonly SongResult[]) => {
    if (songs.length === 0) return;
    useSongNoteTagPopoverStore.setState({
        open: { kind: 'batch', songs: [...songs], anchor: anchorOf('[data-scratchpad-selection-action="tag"]') },
    });
};

export const closeTagPopover = () => useSongNoteTagPopoverStore.setState({ open: null });
