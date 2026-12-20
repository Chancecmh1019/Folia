import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type {
    LibraryDirectoryBatchActionId,
    LibraryDirectoryBatchCapabilities,
    LibraryDirectoryBatchConfig,
    LibraryDirectoryBatchContext,
    LibraryDirectoryBatchSnapshot,
} from './directory.contract';
import type { LibraryMutationResult } from '../collection/mutations/mutations.contract';
import { resolveDirectoryBatchCapabilities, runDirectoryBatchAction } from './directoryBatch';

// src/library/core/directory/useLibraryDirectoryActions.ts
// 目錄批次動作的繫結：訂閱控制器的快照（哪個動作在進行），給出能力（支援哪些動作、此刻能不能對選中的歌動手）
// 與一個 run 入口。面板按鈕與命令面板都用這裡的 capabilities 與 run，同源、不各自判斷。

const IDLE: LibraryDirectoryBatchSnapshot = { pending: null };
const noSubscription = () => () => {};

export const useLibraryDirectoryActions = (
    config: LibraryDirectoryBatchConfig | undefined,
    context: LibraryDirectoryBatchContext,
): {
    capabilities: LibraryDirectoryBatchCapabilities | null;
    run: (action: LibraryDirectoryBatchActionId, arg?: string) => Promise<LibraryMutationResult>;
} => {
    const controller = config?.controller;
    const snapshot = useSyncExternalStore(
        controller ? controller.subscribe : noSubscription,
        controller ? controller.getSnapshot : () => IDLE,
    );
    const capabilities = useMemo(
        () => (config ? resolveDirectoryBatchCapabilities(config, context, snapshot.pending) : null),
        [config, context, snapshot.pending],
    );
    const run = useCallback((action: LibraryDirectoryBatchActionId, arg?: string) => (
        config
            ? runDirectoryBatchAction(config, action, context, arg)
            : Promise.resolve<LibraryMutationResult>({ ok: false, reason: 'unsupported' })
    ), [config, context]);

    return { capabilities, run };
};
