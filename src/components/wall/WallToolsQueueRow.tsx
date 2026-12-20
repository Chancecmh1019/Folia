import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import type { RowComponentProps } from 'react-window';
import { GripVertical, ListEnd, ListPlus, Trash2 } from 'lucide-react';
import type { SongResult } from '../../types';
import { getSongTag, isSongShownUnplayable } from '../../services/onlineMusic/songAvailability';
import { getSongArtistLabel } from '../../services/onlineMusic/songMetadata';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { queueRowShift } from './queueDragGeometry';
import type { QueueDrag } from './useQueueDragReorder';

// src/components/wall/WallToolsQueueRow.tsx
// 佇列浮島（WallToolsQueueIsland）的一行（40px）：拖動手柄、主按鈕（標題 + 歌手，點了播放、不跳頁；當前歌曲有標記，
// 不可用的歌帶標籤）、懸停 / 聚焦時出現的三個動作（下一首播放、移到末尾、移除）。外部舞臺播放時只讀：沒有手柄和動作。
// 正在播放的那一行（顯示的那首或內部 currentSong）只有「移到末尾」：不能移除（與 Electron 舞臺的 remove 一致），
// 「下一首播放」對它是空操作。
// 放在浮島外面（理由同 panelTab/QueueTab 的 QueueRow）：切歌、拖拽只改 rowProps 裡的資料，行不重掛，懸停中的動作按鈕不閃。
// 拖拽中每一行按 rowProps 的 drag（from / to）自己算讓開的位移（queueRowShift），自動滾動中途才掛載的行也對得上；
// 被拖的那一行留在原位但不顯示（由浮島畫的幽靈行代替）。
// 搜尋篩選中（matches 不為 null）第 index 行顯示佇列裡第 matches[index] 首，沒有手柄（篩選中不拖拽排序）。

/** 行要調的動作（浮島給一份身份穩定的物件，行不因為它重渲染）。除了 keyDown，引數都是佇列下標。 */
export type QueueIslandRowActions = {
    play: (index: number) => void;
    playNext: (index: number) => void;
    moveToEnd: (index: number) => void;
    remove: (index: number) => void;
    /** 主按鈕上的按鍵（Enter / Alt+↑↓ / Delete / ↑↓），由浮島統一處理；row 是列表裡的位置。 */
    keyDown: (row: number, event: ReactKeyboardEvent<HTMLButtonElement>) => void;
    /** 手柄上按下指標：交給 useQueueDragReorder。 */
    beginDrag: (index: number, event: ReactPointerEvent<HTMLElement>) => void;
};

export type QueueIslandRowProps = {
    playQueue: SongResult[];
    /** 搜尋命中的佇列下標（列表第 n 行是佇列第 matches[n] 首）；不篩選時為 null。 */
    matches: number[] | null;
    /** 顯示歌曲（selectDisplaySong）的 key：畫「當前」標記。 */
    currentSongKey: string | null;
    /** 內部 currentSong 的 key（automix 交叉淡入時是淡入的那首，和顯示的那首不同）：它也不能移除。 */
    playingSongKey: string | null;
    /** 外部舞臺播放：只能點歌播放，不能編輯佇列。 */
    readOnly: boolean;
    drag: QueueDrag | null;
    actions: QueueIslandRowActions;
    labels: {
        unavailable: string;
        video: string;
        playNext: string;
        moveToEnd: string;
        remove: string;
        dragHandle: string;
    };
};

export function WallToolsQueueRow({
    index: row,
    style,
    ariaAttributes,
    playQueue,
    matches,
    currentSongKey,
    playingSongKey,
    readOnly,
    drag,
    actions,
    labels,
}: RowComponentProps<QueueIslandRowProps>): ReactElement | null {
    const index = matches ? matches[row] ?? -1 : row;
    const song = playQueue[index];
    if (!song) return null;
    const songKey = getPlaybackSongKey(song);
    const isCurrent = songKey === currentSongKey;
    const isUnavailable = isSongShownUnplayable(song);
    const tag = getSongTag(song, labels);
    const shift = drag ? queueRowShift(index, drag.from, drag.to) : 0;
    const className = [
        'lattice-tools-island-row',
        isCurrent ? 'is-current' : '',
        isUnavailable ? 'is-unavailable' : '',
        drag ? 'is-dragging' : '',
        drag?.from === index ? 'is-drag-source' : '',
    ].filter(Boolean).join(' ');
    const isPlaying = isCurrent || songKey === playingSongKey;
    const rowActions = readOnly ? [] : [
        ...(isPlaying ? [] : [{ id: 'play-next', label: labels.playNext, icon: ListPlus, run: actions.playNext }]),
        { id: 'move-to-end', label: labels.moveToEnd, icon: ListEnd, run: actions.moveToEnd },
        ...(isPlaying ? [] : [{ id: 'remove', label: labels.remove, icon: Trash2, run: actions.remove }]),
    ];

    return (
        <div
            {...ariaAttributes}
            // 讓開的位移疊在 react-window 自己的定位（translateY）後面。
            style={shift ? { ...style, transform: `${style.transform ?? ''} translateY(${shift}px)` } : style}
            className={className}
            data-queue-row={row}
            data-queue-index={index}
            data-queue-key={songKey}
        >
            {!readOnly && !matches && (
                <span
                    className="lattice-tools-island-handle"
                    role="presentation"
                    title={labels.dragHandle}
                    onPointerDown={event => actions.beginDrag(index, event)}
                >
                    <GripVertical aria-hidden="true" />
                </span>
            )}
            <button
                type="button"
                className="lattice-tools-island-song"
                aria-current={isCurrent ? 'true' : undefined}
                onClick={() => actions.play(index)}
                onKeyDown={event => actions.keyDown(row, event)}
            >
                <span className="lattice-tools-island-marker" aria-hidden="true" />
                <span className="lattice-tools-island-text">
                    <span className="lattice-tools-island-title">
                        <span className="lattice-tools-island-name">{song.name}</span>
                        {tag && <span className="lattice-tools-island-tag">{tag}</span>}
                    </span>
                    <span className="lattice-tools-island-artist">{getSongArtistLabel(song)}</span>
                </span>
            </button>
            {rowActions.length > 0 && (
                <span className="lattice-tools-island-row-actions">
                    {rowActions.map(({ id, label, icon: Icon, run }) => (
                        <button
                            key={id}
                            type="button"
                            className="lattice-tools-island-row-action"
                            data-queue-row-action={id}
                            title={label}
                            aria-label={label}
                            onClick={event => {
                                // 滑鼠點的：行的內容馬上會變（挪走 / 刪掉），焦點別留在這顆按鈕上露出聚焦框。
                                if (event.detail > 0) event.currentTarget.blur();
                                run(index);
                            }}
                        >
                            <Icon aria-hidden="true" />
                        </button>
                    ))}
                </span>
            )}
        </div>
    );
}
