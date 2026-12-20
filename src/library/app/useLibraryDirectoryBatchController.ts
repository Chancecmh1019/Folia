import { useRef, useState } from 'react';
import type { LibraryDirectoryBatchController } from '../core/directory/directory.contract';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import { createLocalDirectoryActions } from '../core/directory/localDirectoryActions.service';
import { createLibraryDirectoryBatchPort } from './createLibraryDirectoryBatchPort';

// src/library/app/useLibraryDirectoryBatchController.ts
// 首頁外殼持有的目錄批次動作控制器：整個首頁一個、生命週期跟著首頁（進行中的動作與 pending 不因曲庫重新整理、
// 回撥換新而丟）。埠經 ref 現讀最新的 surface，所以控制器本身不隨渲染重建，也不讓外殼多渲染一次。

export const useLibraryDirectoryBatchController = (surface: HomeSurfaceProps): LibraryDirectoryBatchController => {
    // 渲染時賦值（不放 effect）：effect 之前的窗口裡動作會讀到上一次渲染的曲庫。
    const surfaceRef = useRef(surface);
    surfaceRef.current = surface;
    const [controller] = useState(() => createLocalDirectoryActions(
        createLibraryDirectoryBatchPort(() => surfaceRef.current),
    ));
    return controller;
};
