import type { LocalSong } from '../../../types';
import type {
    LibraryDirectoryBatchActionId,
    LibraryDirectoryBatchContext,
    LibraryDirectoryBatchController,
    LibraryDirectoryBatchPending,
    LibraryDirectoryBatchPort,
    LibraryDirectoryBatchRunOptions,
    LibraryDirectoryBatchSnapshot,
} from './directory.contract';
import type { LibraryMutationFailureReason, LibraryMutationResult } from '../collection/mutations/mutations.contract';

// src/library/core/directory/localDirectoryActions.service.ts
// 本地目錄（首頁本地曲庫的資料夾 / 專輯 / 歌手）的批次動作層。規則原樣搬自 LocalGrid3DView 的批次配置：
// - 播放 / 入隊 / 新建歌單：把範圍的歌曲 id 按宿主此刻的曲庫解析成歌（順序 = 範圍的順序，找不到的跳過）；
// - 刪除：只有「整個資料夾都被選中」的真實資料夾才按資料夾刪（刪最上層的那個路徑），其餘按歌 id 刪；
//   「全部歌曲」這類虛擬條目不對應資料夾，從不按資料夾刪；然後刷新曲庫；
// - 恢復忽略目錄、重掃根、移除根：調對應服務後刷新曲庫。
// 副作用都經宿主裝配的 LibraryDirectoryBatchPort；同一時間只允許一個動作（進行中再提交返回 busy），
// 進行中的動作在快照裡，面板與命令面板據此停用。

const OK: LibraryMutationResult = { ok: true };
const fail = (reason: LibraryMutationFailureReason, message?: string): LibraryMutationResult => (
    message === undefined ? { ok: false, reason } : { ok: false, reason, message }
);

/** 按範圍的歌曲 id（已去重保序）從曲庫取歌；曲庫裡已經沒有的跳過。 */
export const resolveDirectoryBatchSongs = (
    songs: readonly LocalSong[],
    trackIds: readonly string[],
): LocalSong[] => {
    const songsById = new Map(songs.map(song => [song.id, song]));
    return trackIds
        .map(id => songsById.get(id))
        .filter((song): song is LocalSong => Boolean(song));
};

/**
 * 刪除選中範圍時要按資料夾刪的路徑（最上層的那些）。一個真實資料夾只有在它和它所有子目錄裡的歌都在範圍裡時
 * 才算「整個選中」——只選了本層（子目錄沒選）不能把子目錄一併刪掉。虛擬條目（「全部歌曲」）不算資料夾。
 */
export const resolveFolderRemovalPaths = (
    context: LibraryDirectoryBatchContext,
    songs: readonly Pick<LocalSong, 'id' | 'folderName'>[],
): string[] => {
    const selectedIds = new Set(context.trackIds);
    // A direct-only selection must not ignore descendants that the user excluded.
    // 虛擬條目（「全部歌曲」）不對應任何資料夾，不按資料夾刪；它的歌照常按 id 刪。
    const folderPaths = context.items
        .filter(item => !item.isVirtual)
        .map(item => item.path || item.name)
        .filter(path => songs.every(song => (
            !(song.folderName === path || song.folderName?.startsWith(`${path}/`)) || selectedIds.has(song.id)
        )));
    return folderPaths.filter(path => !folderPaths.some(parent => path !== parent && path.startsWith(`${parent}/`)));
};

/** 建立本地目錄批次動作控制器。埠在呼叫時現讀（宿主每次渲染都可能換新的曲庫）。 */
export const createLocalDirectoryActions = (port: LibraryDirectoryBatchPort): LibraryDirectoryBatchController => {
    let snapshot: LibraryDirectoryBatchSnapshot = { pending: null };
    const listeners = new Set<() => void>();

    const setPending = (pending: LibraryDirectoryBatchPending | null) => {
        snapshot = { pending };
        listeners.forEach(listener => listener());
    };

    // 獨佔地跑一個動作：進行中再提交返回 busy；拋錯記下並返回 failed；收尾（after）也在 pending 期間。
    const run = async (
        pending: LibraryDirectoryBatchPending,
        work: () => Promise<void>,
        options?: LibraryDirectoryBatchRunOptions,
    ): Promise<LibraryMutationResult> => {
        if (snapshot.pending) return fail('busy');
        setPending(pending);
        try {
            await work();
            await options?.after?.();
            return OK;
        } catch (error) {
            console.error(`[LibraryDirectory] Batch action ${pending.action} failed:`, error);
            return fail('failed', error instanceof Error ? error.message : undefined);
        } finally {
            setPending(null);
        }
    };

    const songsOf = (context: LibraryDirectoryBatchContext) => resolveDirectoryBatchSongs(port.getLocalSongs(), context.trackIds);

    // 播放 / 入隊：範圍裡沒有可解析的歌時什麼都不做（與原先 queue.length > 0 的守衛一致）。
    const playback = (action: LibraryDirectoryBatchActionId, context: LibraryDirectoryBatchContext, deliver: (songs: LocalSong[]) => Promise<void> | void) => {
        if (context.trackIds.length === 0) return Promise.resolve(fail('unsupported'));
        return run({ action }, async () => {
            const songs = songsOf(context);
            if (songs.length > 0) await deliver(songs);
        });
    };

    return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        play: context => playback('play', context, songs => port.playLocalSongs(songs)),
        enqueue: context => playback('enqueue', context, songs => port.enqueueLocalSongs(songs)),
        createPlaylist: (name, context) => {
            if (context.trackIds.length === 0 || !name.trim()) return Promise.resolve(fail('unsupported'));
            return run({ action: 'create-playlist' }, async () => {
                await port.createLocalPlaylist(name, songsOf(context));
                await port.refreshLibrary();
            });
        },
        remove: (context, options) => {
            if (context.trackIds.length === 0) return Promise.resolve(fail('unsupported'));
            return run({ action: 'remove' }, async () => {
                for (const path of resolveFolderRemovalPaths(context, port.getLocalSongs())) {
                    await port.deleteFolderSongs(path);
                }
                await port.deleteSongsByIds(context.trackIds);
                await port.refreshLibrary();
            }, options);
        },
        // 忙碌標記落在資料夾所在的匯入根上（路徑的第一段），與原先目錄樹那一行的轉圈一致。
        clearIgnore: (folderPath, options) => run({ action: 'clear-ignore', rootPath: folderPath.split('/')[0] }, async () => {
            await port.clearFolderIgnore(folderPath);
            await port.refreshLibrary();
        }, options),
        rescanRoot: (rootPath, options) => run({ action: 'rescan-root', rootPath }, async () => {
            await port.resyncFolder(rootPath);
            await port.refreshLibrary();
        }, options),
        removeRoot: (rootPath, options) => run({ action: 'remove-root', rootPath }, async () => {
            await port.removeImportedRoot(rootPath);
            await port.refreshLibrary();
        }, options),
    };
};
