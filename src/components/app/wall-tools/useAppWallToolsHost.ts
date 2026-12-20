import { useLayoutEffect, useRef, useState } from 'react';
import type { SongResult } from '../../../types';
import type { PlaybackNavigationOptions } from '../../../types/appPlayback';
import type { WallToolsHost, WallToolsHostSnapshot } from '../../wall/wallToolsHost';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { openSettings } from '../../../stores/useSettingsModalStore';

// src/components/app/wall-tools/useAppWallToolsHost.ts
// App 給牆面工具（components/wall 的 WallToolsButton，bravais 與 Lattice 共用）的宿主：在這裡把應用的動作組裝成
// WallToolsHost，經 WallToolsDockHost 的 Provider 交給兩面牆。原先 bravais 經 stage 契約的 tools 埠
// （library/app/useLibraryStageToolsPort，已刪除）拿這些動作，Lattice 拿不到；現在兩面牆讀同一份 host，stage 契約裡不再有 tools。
// - 生成主題、佇列洗牌走命令面板的同一條命令（invokeCommandById），可用性是 canInvokeCommandById 的同一份判定；
// - 音量預覽走應用的 handlePreviewVolume；前往播放器是 navigateToPlayer；開啟設定直接開設定彈窗的選項頁（與播放頁面板的齒輪相同）；
// - 佇列動作：點歌播放（不跳頁）、下一首播放、移到末尾、移除、拖拽移動（createQueueMutations）、清空（clearQueue）、
//   存為歌單（播放頁佇列頁的同一個實現 saveCurrentQueueAsPlaylist）。
//   就地編輯之後的重新預取在 createQueueMutations.updateQueueOrder 裡（播放頁佇列頁、命令面板、浮島同一條路），這裡不再管。
// host 身份在應用的整個壽命裡不變（動作總讀最新的依賴）；可用性變了就發一次通知，面板按 getSnapshot 重畫。

/** 主題生成與佇列洗牌的命令 id（命令面板 settingsCommands / playbackCommands）。 */
export const WALL_TOOLS_THEME_COMMAND = 'theme-generate-current';
export const WALL_TOOLS_SHUFFLE_COMMAND = 'playback-shuffle';

export type WallToolsHostDeps = {
    /** 命令面板的 invokeCommandById / canInvokeCommandById（播放條槽位用的同一對）。 */
    invokeCommandById: (commandId: string) => void;
    canInvokeCommandById: (commandId: string) => boolean;
    /** 主題正在生成（命令此刻不可用的一種，單獨給出來面板才能顯示「生成中」）。 */
    isGeneratingTheme: boolean;
    /** 應用的音量預覽（只動輸出增益）。 */
    previewVolume: (volume: number) => void;
    navigateToPlayer: () => void;
    /** 應用的播放佇列（點歌播放時連同佇列一起交給 playSong）。 */
    playQueue: SongResult[];
    playSong: (song: SongResult, queue: SongResult[], isFmCall: boolean, options: PlaybackNavigationOptions) => unknown;
    moveQueueSongToNext: (index: number) => void;
    moveQueueSongToEnd: (index: number) => void;
    removeQueueSong: (index: number) => void;
    moveQueueSong: (from: number, to: number) => void;
    clearQueue: () => void;
    saveCurrentQueueAsPlaylist: (name: string) => Promise<void>;
};

/** 與洗牌本身（usePlaybackQueueController.shuffleQueue）同一個前提：佇列至少兩首、不是外部 Stage 播放。FM 由命令的可用性管。 */
export const selectQueueShufflable = (state: ReturnType<typeof usePlaybackStore.getState>) => (
    state.playQueue.length > 1 && state.activePlaybackContext !== 'stage'
);

export type WallToolsHostStore = {
    host: WallToolsHost;
    /** 釋出新的可用性；和上一份相同時不通知。 */
    publish: (snapshot: WallToolsHostSnapshot) => void;
};

/** 建一份身份穩定的 host：動作經 latest.current 讀最新的依賴，快照去重後才通知訂閱者。 */
export const createWallToolsHostStore = (latest: { current: WallToolsHostDeps }): WallToolsHostStore => {
    let snapshot: WallToolsHostSnapshot = { themeGeneration: 'unavailable', canShuffleQueue: false };
    const listeners = new Set<() => void>();
    return {
        host: {
            getSnapshot: () => snapshot,
            subscribe: listener => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
            shuffleQueue: () => latest.current.invokeCommandById(WALL_TOOLS_SHUFFLE_COMMAND),
            generateTheme: () => latest.current.invokeCommandById(WALL_TOOLS_THEME_COMMAND),
            previewVolume: volume => latest.current.previewVolume(volume),
            openPlayer: () => latest.current.navigateToPlayer(),
            openSettings: () => openSettings('options'),
            // 留在牆上：點歌只換歌，不跳播放頁（與 Lattice 點海報同一個呼叫）。
            playQueueSong: song => {
                void latest.current.playSong(song, latest.current.playQueue, false, { shouldNavigateToPlayer: false });
            },
            playQueueSongNext: index => latest.current.moveQueueSongToNext(index),
            moveQueueSongToEnd: index => latest.current.moveQueueSongToEnd(index),
            removeQueueSong: index => latest.current.removeQueueSong(index),
            moveQueueSong: (from, to) => latest.current.moveQueueSong(from, to),
            clearQueue: () => latest.current.clearQueue(),
            saveQueueAsPlaylist: name => latest.current.saveCurrentQueueAsPlaylist(name),
        },
        publish: next => {
            if (next.themeGeneration === snapshot.themeGeneration && next.canShuffleQueue === snapshot.canShuffleQueue) return;
            snapshot = next;
            for (const listener of listeners) listener();
        },
    };
};

/** App 裡調一次：返回身份穩定的 host，交給 WallToolsDockHost。 */
export const useAppWallToolsHost = (deps: WallToolsHostDeps): WallToolsHost => {
    const latest = useRef(deps);
    latest.current = deps;
    const [store] = useState(() => createWallToolsHostStore(latest));
    const queueShufflable = usePlaybackStore(selectQueueShufflable);
    const themeGeneration: WallToolsHostSnapshot['themeGeneration'] = deps.isGeneratingTheme
        ? 'busy'
        : deps.canInvokeCommandById(WALL_TOOLS_THEME_COMMAND) ? 'ready' : 'unavailable';
    const canShuffleQueue = queueShufflable && deps.canInvokeCommandById(WALL_TOOLS_SHUFFLE_COMMAND);
    useLayoutEffect(() => {
        store.publish({ themeGeneration, canShuffleQueue });
    }, [store, themeGeneration, canShuffleQueue]);
    return store.host;
};
