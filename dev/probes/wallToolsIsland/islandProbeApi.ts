// dev/probes/wallToolsIsland/islandProbeApi.ts
// window.__wallToolsIslandProbe 的型別：探針（wallToolsIsland.probe）實現它，元件用例 test/component/wallToolsIsland.spec 調它。
// 單獨放一個只有型別的檔案，用例 import 它不會把 React 與 store 拉進 Node 側。

/** 假宿主收到的一次呼叫（下標都是呼叫那一刻 playQueue 裡的下標）。 */
export type IslandProbeCall = {
    kind:
        | 'playQueueSong'
        | 'playQueueSongNext'
        | 'moveQueueSongToEnd'
        | 'removeQueueSong'
        | 'moveQueueSong'
        | 'clearQueue'
        | 'saveQueueAsPlaylist'
        | 'shuffleQueue'
        | 'generateTheme'
        | 'previewVolume'
        | 'openPlayer'
        | 'openSettings';
    /** 點歌播放：歌的 id。 */
    id?: string;
    index?: number;
    from?: number;
    to?: number;
    /** 存為歌單：歌單名。 */
    name?: string;
};

export type IslandProbeApi = {
    calls: () => IslandProbeCall[];
    clearCalls: () => void;
    /** 播放 store 裡此刻的佇列（歌的 id）。 */
    queueIds: () => string[];
    currentId: () => string | null;
    /** 換一條 count 首的佇列（local：全是本地歌，可以存為歌單），currentIndex 那首在播。 */
    seed: (options?: { count?: number; currentIndex?: number; local?: boolean }) => void;
    /** 切歌（不經宿主，模擬自然播完）。 */
    setCurrent: (index: number) => void;
    setFmMode: (on: boolean) => void;
    /** 外部舞台播放（activePlaybackContext = 'stage'）。 */
    setStage: (on: boolean) => void;
    setDaylight: (on: boolean) => void;
    /** 強調色換成正文色（預設暗色主題的樣子）：畫在強調色上的前景要靠 --text-on-accent 才看得見。 */
    setAccentMatchesText: (on: boolean) => void;
    /** 幫助列表的行數（預設 1）：量幫助展開 + 浮島開啟時的高度預算。 */
    setHelpLines: (count: number) => void;
    /** 讓下一次存為歌單失敗。 */
    failNextSave: () => void;
    /** 浮島的開合偏好（useLatticeSettingsStore）。 */
    islandPreference: () => boolean;
};

declare global {
    interface Window {
        __wallToolsIslandProbe?: IslandProbeApi;
    }
}
