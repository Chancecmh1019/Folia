import { Captions, ChartBar, Crosshair, Heart, LayoutGrid, ListMusic, PanelsTopLeft, Pin, Repeat, Shuffle, SkipBack, SkipForward, Star, Timer, Volume2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { PlayerControlSlotActionId } from '../../types/playerControlSlots';
import { noteLoopButtonPress } from '../../services/ponder/loopShuffleHint';
import { loopModeIcon, loopModeLabelName } from '../shared/loopModeDisplay';
import { openSongNotePin } from '../song-notes/songNotePin';

// src/components/floating-player/playerControlSlotActions.ts
// 進度條膠囊上使用者能擺的控制元件清單：右側兩個槽位和膠囊上方浮出的那一排（浮島）共用這一份。
//
// 儲存庫裡沒有中心化的播放動作登入檔，最接近的是 command palette 的 playbackCommands；
// 這裡只登記「已有圖示 + 已有 handler」的播放相關動作，圖示沿用那些命令自己宣告的那一個。
// 會開啟介面的動作不去碰側邊面板 tab，而是複用命令面板的 surface（音量滑塊、佇列列表等）。
// id 和預設值本身是跨層合同，放在 src/types/playerControlSlots.ts。

export type { PlayerControlSlotActionId };

/** 槽位渲染所需的全部輸入；由 buildAppOverlaysModel 組裝，全部來自已有 handler。 */
export type PlayerControlSlotContext = {
    loopMode: 'off' | 'all' | 'one';
    onToggleLoop: () => void;
    onPrev: () => void;
    onNext: () => void;
    canPrev: boolean;
    canNext: boolean;
    onShuffle: () => void;
    canShuffle: boolean;
    onLike: () => void;
    isLiked: boolean;
    likeDisabled: boolean;
    onToggleTimeline: () => void;
    hasLyrics: boolean;
    /**
     * 命令面板的 invokeCommandById：帶 surface 的打開面板，不帶的直接執行。
     * 開啟介面的槽位全部走它，而不是自己去開側邊面板 tab。
     */
    invokeCommandById: (commandId: string) => void;
    /**
     * 該命令此刻能不能用。必須和命令面板同一套判斷 —— 否則 Personal FM 裡
     * 面板已經把佇列命令藏起來了，槽位卻還能點開它。
     */
    canInvokeCommandById: (commandId: string) => boolean;
};

/** 單個槽位算出來的渲染結果。 */
export type ResolvedPlayerControlSlot = {
    icon: LucideIcon;
    /** 圖示是否填充（目前只有「喜愛」用得上）。 */
    filled: boolean;
    /** 是否處於「已開啟」的高亮態（迴圈非 off、已喜愛）。 */
    active: boolean;
    disabled: boolean;
    /** anchor 是點下的那個按鈕的位置：「記下這個時刻」把小框彈在它上方，其餘動作用不上。 */
    onActivate: (anchor?: DOMRect) => void;
    labelKey: string;
};

/** 設定下拉里的靜態展示項：圖示固定取一個代表態，不需要執行時狀態。 */
export const PLAYER_CONTROL_SLOT_OPTIONS: readonly { id: PlayerControlSlotActionId; icon: LucideIcon; labelKey: string; }[] = [
    { id: 'loop', icon: Repeat, labelKey: 'options.playerControlSlotAction_loop' },
    { id: 'prev', icon: SkipBack, labelKey: 'options.playerControlSlotAction_prev' },
    { id: 'next', icon: SkipForward, labelKey: 'options.playerControlSlotAction_next' },
    { id: 'shuffle', icon: Shuffle, labelKey: 'options.playerControlSlotAction_shuffle' },
    { id: 'like', icon: Heart, labelKey: 'options.playerControlSlotAction_like' },
    { id: 'lyrics-timeline', icon: ChartBar, labelKey: 'options.playerControlSlotAction_lyricsTimeline' },
    { id: 'volume', icon: Volume2, labelKey: 'options.playerControlSlotAction_volume' },
    { id: 'queue', icon: ListMusic, labelKey: 'options.playerControlSlotAction_queue' },
    { id: 'song-wall', icon: PanelsTopLeft, labelKey: 'options.playerControlSlotAction_songWall' },
    { id: 'sleep-timer', icon: Timer, labelKey: 'options.playerControlSlotAction_sleepTimer' },
    { id: 'locate', icon: Crosshair, labelKey: 'options.playerControlSlotAction_locate' },
    { id: 'mark-moment', icon: Pin, labelKey: 'options.playerControlSlotAction_markMoment' },
    { id: 'add-to-playlist', icon: Star, labelKey: 'options.playerControlSlotAction_addToPlaylist' },
    { id: 'subtitles', icon: Captions, labelKey: 'options.playerControlSlotAction_subtitles' },
    { id: 'lyric-style', icon: LayoutGrid, labelKey: 'options.playerControlSlotAction_lyricStyle' },
];

/**
 * 槽位動作和命令面板裡做同一件事的那條命令。歌詞時間軸沒有對應命令，不在表裡。
 * 用來判斷「面板裡常用的這條命令能不能放進槽位」。
 */
export const PLAYER_CONTROL_SLOT_COMMAND_IDS: Readonly<Record<Exclude<PlayerControlSlotActionId, 'lyrics-timeline'>, string>> = {
    loop: 'playback-loop',
    prev: 'playback-prev',
    next: 'playback-next',
    shuffle: 'playback-shuffle',
    like: 'playback-like',
    volume: 'playback-volume',
    queue: 'queue',
    'song-wall': 'navigate-lattice',
    'sleep-timer': 'sleep-timer',
    locate: 'locate-playing-song',
    'mark-moment': 'song-notes-mark-moment',
    'add-to-playlist': 'playback-add-to-playlist',
    subtitles: 'settings-subtitles',
    'lyric-style': 'visualizer-picker',
};

/** 命令 id 反查槽位動作；不是任何槽位動作的命令返回 null。 */
export const playerControlSlotActionForCommand = (commandId: string): PlayerControlSlotActionId | null => {
    const entry = Object.entries(PLAYER_CONTROL_SLOT_COMMAND_IDS).find(([, id]) => id === commandId);
    return entry ? entry[0] as PlayerControlSlotActionId : null;
};

/**
 * 把一個槽位 id 和當前播放上下文解析成可直接渲染的按鈕描述。
 * 開啟介面的四個動作統一轉成 openCommandById，複用命令面板已經做好的 surface。
 */
export const resolvePlayerControlSlot = (
    id: PlayerControlSlotActionId,
    context: PlayerControlSlotContext,
): ResolvedPlayerControlSlot => {
    switch (id) {
        case 'loop':
            return {
                // 迴圈按鈕的圖示和提示文本反映當前模式，是這批動作裡唯一的三態圖示。
                icon: loopModeIcon(context.loopMode),
                filled: false,
                active: context.loopMode !== 'off',
                disabled: false,
                onActivate: () => {
                    // 切迴圈本身會彈一條模式提示，這一條要在它之後才蓋得住。
                    context.onToggleLoop();
                    noteLoopButtonPress();
                },
                labelKey: `player.${loopModeLabelName(context.loopMode)}`,
            };
        case 'prev':
            return {
                icon: SkipBack,
                filled: false,
                active: false,
                disabled: !context.canPrev,
                onActivate: context.onPrev,
                labelKey: 'options.playerControlSlotAction_prev',
            };
        case 'next':
            return {
                icon: SkipForward,
                filled: false,
                active: false,
                disabled: !context.canNext,
                onActivate: context.onNext,
                labelKey: 'options.playerControlSlotAction_next',
            };
        case 'shuffle':
            return {
                icon: Shuffle,
                filled: false,
                active: false,
                disabled: !context.canShuffle,
                onActivate: context.onShuffle,
                labelKey: 'options.playerControlSlotAction_shuffle',
            };
        case 'like':
            return {
                icon: Heart,
                filled: context.isLiked,
                active: context.isLiked,
                disabled: context.likeDisabled,
                onActivate: context.onLike,
                labelKey: 'options.playerControlSlotAction_like',
            };
        case 'volume':
            return {
                icon: Volume2,
                filled: false,
                active: false,
                disabled: !context.canInvokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS.volume),
                onActivate: () => context.invokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS.volume),
                labelKey: 'options.playerControlSlotAction_volume',
            };
        case 'queue':
            return {
                icon: ListMusic,
                filled: false,
                active: false,
                disabled: !context.canInvokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS.queue),
                onActivate: () => context.invokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS.queue),
                labelKey: 'options.playerControlSlotAction_queue',
            };
        case 'song-wall':
            return {
                icon: PanelsTopLeft,
                filled: false,
                active: false,
                // The command hides itself on the wall, so the slot greys out there instead of
                // offering a trip to the surface the user is already looking at.
                disabled: !context.canInvokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS['song-wall']),
                onActivate: () => context.invokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS['song-wall']),
                labelKey: 'options.playerControlSlotAction_songWall',
            };
        case 'sleep-timer':
            return {
                icon: Timer,
                filled: false,
                active: false,
                disabled: !context.canInvokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS['sleep-timer']),
                onActivate: () => context.invokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS['sleep-timer']),
                labelKey: 'options.playerControlSlotAction_sleepTimer',
            };
        case 'locate':
            return {
                icon: Crosshair,
                filled: false,
                active: false,
                disabled: !context.canInvokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS.locate),
                onActivate: () => context.invokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS.locate),
                labelKey: 'options.playerControlSlotAction_locate',
            };
        case 'mark-moment':
            return {
                icon: Pin,
                filled: false,
                active: false,
                // 和命令同一套判斷：沒在播、或是外部播放器的舞臺歌，就不能記。
                disabled: !context.canInvokeCommandById(PLAYER_CONTROL_SLOT_COMMAND_IDS['mark-moment']),
                onActivate: anchor => openSongNotePin(anchor),
                labelKey: 'options.playerControlSlotAction_markMoment',
            };
        case 'add-to-playlist':
        case 'subtitles':
        case 'lyric-style': {
            // 開啟命令面板裡那塊介面（加到歌單、字幕調節、歌詞樣式選擇器），和命令同一套可用判斷。
            const commandId = PLAYER_CONTROL_SLOT_COMMAND_IDS[id];
            const option = PLAYER_CONTROL_SLOT_OPTIONS.find(entry => entry.id === id);
            return {
                icon: option?.icon ?? LayoutGrid,
                filled: false,
                active: false,
                disabled: !context.canInvokeCommandById(commandId),
                onActivate: () => context.invokeCommandById(commandId),
                labelKey: option?.labelKey ?? 'options.playerControlSlotAction_lyricStyle',
            };
        }
        case 'lyrics-timeline':
        default:
            return {
                icon: ChartBar,
                filled: false,
                active: false,
                disabled: !context.hasLyrics,
                onActivate: context.onToggleTimeline,
                labelKey: 'options.playerControlSlotAction_lyricsTimeline',
            };
    }
};
