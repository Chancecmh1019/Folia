import { useSyncExternalStore } from 'react';
import type { LibraryHomeActionsController, LibraryHomeActionsSnapshot } from './homeModel.contract';
import { homeScanPercent, isHomeImportBusy } from './homeSources';

// src/library/core/home/useLibraryHomeActions.ts
// 首頁動作控制器的繫結：訂閱快照（哪個匯入在進行、掃描進度），給出三個匯入按鈕共用的「忙」與掃描百分比。
// 訂閱本身讓控制器開始聽掃描進度（最後一個訂閱者離開時停）。

export const useLibraryHomeActions = (controller: LibraryHomeActionsController): {
    snapshot: LibraryHomeActionsSnapshot;
    importBusy: boolean;
    scanPercent: number;
} => {
    const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    return {
        snapshot,
        importBusy: isHomeImportBusy(snapshot),
        scanPercent: homeScanPercent(snapshot.scan),
    };
};
