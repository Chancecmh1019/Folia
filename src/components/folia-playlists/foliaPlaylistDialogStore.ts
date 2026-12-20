import { create } from 'zustand';
import type { FoliaSavableCollection } from '../../library/app/foliaOriginSongs';

// src/components/folia-playlists/foliaPlaylistDialogStore.ts
// Folia 歌單的幾個對話方塊開沒開：新建歌單、調整歌單順序（Folia 頁上的），以及轉存一張平臺歌單 / 專輯、
// 轉存來的歌單從原歌單更新（集合頁上的），以及歌單檔案的匯出（選儲存格式）與匯入（讀檔案、預覽、確認）。各套介面只說「開啟」，對話方塊本身由 FoliaPlaylistDialogsHost 畫
// （掛在資料庫的宿主裡，哪套介面都是同一個）。不存任何設定。

export type FoliaPlaylistDialog = 'create' | 'reorder';

/** 轉存對話方塊在做哪件事：把這張集合存成 Folia 歌單，或者把這張轉存來的歌單從原歌單更新。 */
export type FoliaTransferRequest =
    | { mode: 'save'; collection: FoliaSavableCollection }
    | { mode: 'refresh'; playlistId: string };

/** 匯入對話方塊關掉時的結果：寫成了歌單就有名字和首數；取消、檔案不對、沒寫成是 null。 */
export type FoliaImportOutcome = { playlistName: string | null; count: number };

type FoliaPlaylistDialogState = {
    dialog: FoliaPlaylistDialog | null;
    transfer: FoliaTransferRequest | null;
    /** 匯出對話方塊開著：要匯出的那張歌單。 */
    exportPlaylistId: string | null;
    /** 匯入對話方塊開著：選中的檔案，和關掉時要告訴誰。 */
    importRequest: { file: File; done: (outcome: FoliaImportOutcome) => void } | null;
    open: (dialog: FoliaPlaylistDialog) => void;
    close: () => void;
    openTransfer: (request: FoliaTransferRequest) => void;
    closeTransfer: () => void;
    openExport: (playlistId: string) => void;
    closeExport: () => void;
    openImport: (file: File, done: (outcome: FoliaImportOutcome) => void) => void;
    closeImport: () => void;
};

export const useFoliaPlaylistDialogStore = create<FoliaPlaylistDialogState>(set => ({
    dialog: null,
    transfer: null,
    open: dialog => set({ dialog }),
    close: () => set({ dialog: null }),
    openTransfer: transfer => set({ transfer }),
    closeTransfer: () => set({ transfer: null }),
    exportPlaylistId: null,
    importRequest: null,
    openExport: exportPlaylistId => set({ exportPlaylistId }),
    closeExport: () => set({ exportPlaylistId: null }),
    openImport: (file, done) => set({ importRequest: { file, done } }),
    closeImport: () => set({ importRequest: null }),
}));

export const openFoliaPlaylistDialog = (dialog: FoliaPlaylistDialog) => useFoliaPlaylistDialogStore.getState().open(dialog);
export const openFoliaTransferDialog = (request: FoliaTransferRequest) => useFoliaPlaylistDialogStore.getState().openTransfer(request);
/** 開啟匯出對話方塊（選儲存格式：JSON 或 M3U8）。 */
export const openFoliaExportDialog = (playlistId: string) => useFoliaPlaylistDialogStore.getState().openExport(playlistId);
/**
 * 開啟匯入對話方塊讀這個檔案（JSON 與 M3U 都認）；對話方塊關掉時 resolve。已經開著一個時，新的這次直接算取消。
 */
export const requestFoliaPlaylistImport = (file: File): Promise<FoliaImportOutcome> => new Promise((resolve) => {
    const store = useFoliaPlaylistDialogStore.getState();
    if (store.importRequest) {
        resolve({ playlistName: null, count: 0 });
        return;
    }
    store.openImport(file, (outcome) => {
        useFoliaPlaylistDialogStore.getState().closeImport();
        resolve(outcome);
    });
});
