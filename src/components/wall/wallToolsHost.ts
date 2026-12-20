import { createContext, useContext } from 'react';
import type { SongResult } from '../../types';

// src/components/wall/wallToolsHost.ts
// 牆面工具（WallToolsButton，Lattice 與 bravais 共用）的宿主上下文：App 在 WallToolsDockHost 上提供一份 host，
// 兩面牆的工具面板從這裡拿洗牌、主題、音量預覽、前往播放器、開啟設定與佇列編輯這些「要動應用」的動作，自己不認識 App。
// 這裡只 import src/types（wall 不依賴 components/app 與 library，Dedicatus D105）。
// 佇列資料本身不經過 host：面板與佇列浮島直接讀 usePlaybackStore（playQueue、currentSong、isFmMode、activePlaybackContext）。
// 沒有 host 的地方（元件探針、Ponder 的合成介面）面板照常畫，只是要宿主的那幾格跳過或停用。

/** host 此刻的可用性（身份穩定的 host 經 getSnapshot / subscribe 讀，只在值變化時通知）。 */
export type WallToolsHostSnapshot = {
    /** 主題生成：ready 可以生成；busy 正在生成；unavailable 沒有能生成主題的歌（沒有歌，或沒有歌詞也不是純音樂）。 */
    themeGeneration: 'ready' | 'busy' | 'unavailable';
    /** 佇列洗牌此刻能不能做：私人 FM、佇列不足兩首、外部 Stage 播放時不能。 */
    canShuffleQueue: boolean;
};

export type WallToolsHost = {
    getSnapshot: () => WallToolsHostSnapshot;
    subscribe: (listener: () => void) => () => void;

    // ---- 牆面動作 ----
    /** 把當前播放佇列打亂一次（命令 playback-shuffle；正在播放的那首留在隊首）。 */
    shuffleQueue: () => void;
    /** 為當前歌曲生成主題（命令 theme-generate-current；不可用時什麼都不做）。 */
    generateTheme: () => void;
    /** 拖動音量時的輸出預覽（不寫偏好、不重渲染應用）；鬆手時呼叫方再寫音量 store。 */
    previewVolume: (volume: number) => void;
    /** 前往播放頁。 */
    openPlayer: () => void;
    /** 開啟設定（選項頁，與播放頁面板的齒輪同一個去處）。 */
    openSettings: () => void;

    // ---- 佇列動作（下標都是 playQueue 裡的下標）----
    /** 播放佇列裡的這首（不跳頁，留在牆上）。 */
    playQueueSong: (song: SongResult) => void;
    /** 把這首挪到正在播放的下一首。 */
    playQueueSongNext: (index: number) => void;
    moveQueueSongToEnd: (index: number) => void;
    removeQueueSong: (index: number) => void;
    /** 把 from 的那首移到 to（拖拽排序；to 是移動完成後的下標）。 */
    moveQueueSong: (from: number, to: number) => void;
    clearQueue: () => void;
    /** 把當前佇列存成 Folia 歌單（任何來源的佇列都行，見 utils/queueReorder 的 canSaveQueueAsPlaylist）；失敗時 reject。 */
    saveQueueAsPlaylist: (name: string) => Promise<void>;
};

export const WallToolsHostContext = createContext<WallToolsHost | null>(null);

/** 牆面工具的宿主（沒有時為 null）。 */
export const useWallToolsHost = (): WallToolsHost | null => useContext(WallToolsHostContext);
