import React, { memo, useState } from 'react';
import { ListPlus, Music2, Play, Star, X } from 'lucide-react';
import type { ScratchpadEntry } from '../../../stores/useScratchpadStore';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { scratchpadCoverUrl } from './scratchpadCover';

// src/components/app/scratchpad/ScratchpadRow.tsx
// 速記簿列表的一行：封面、標題、歌手 · 從哪收來的（來源寫在組頭上）；懸停 / 聚焦時出現四個動作（播放、加入佇列、加入歌單、移除）。
// 點標題播放：插進當前佇列播放，不換佇列（宿主的 playNow）。

export type ScratchpadRowActions = {
    play: (entry: ScratchpadEntry) => void;
    enqueue: (entry: ScratchpadEntry) => void;
    addToPlaylist: (entry: ScratchpadEntry) => void;
    remove: (entry: ScratchpadEntry) => void;
};

export type ScratchpadRowLabels = {
    play: string;
    enqueue: string;
    addToPlaylist: string;
    remove: string;
};

type ScratchpadRowProps = {
    entry: ScratchpadEntry;
    canAddToPlaylist: boolean;
    isFresh: boolean;
    /** 這首的標籤與評論數（「#夜車 · 3 條」），沒有就不畫。 */
    noteLine?: string;
    actions: ScratchpadRowActions;
    labels: ScratchpadRowLabels;
};

const ScratchpadRow: React.FC<ScratchpadRowProps> = ({ entry, canAddToPlaylist, isFresh, noteLine, actions, labels }) => {
    const { song } = entry;
    const coverUrl = scratchpadCoverUrl(song, 96);
    // 本地歌的封面是上次啟動的 blob 地址，重啟後就讀不到了：讀不到時換成佔位圖示。
    const [coverFailed, setCoverFailed] = useState(false);
    const artist = getSongArtistLabel(song);
    const rowActions = [
        { id: 'enqueue', label: labels.enqueue, icon: ListPlus, run: actions.enqueue },
        ...(canAddToPlaylist ? [{ id: 'add-to-playlist', label: labels.addToPlaylist, icon: Star, run: actions.addToPlaylist }] : []),
        { id: 'remove', label: labels.remove, icon: X, run: actions.remove },
    ];

    return (
        <li className={`scratchpad-row${isFresh ? ' is-fresh' : ''}`} data-scratchpad-key={entry.key}>
            <span className="scratchpad-cover" aria-hidden="true">
                {coverUrl && !coverFailed
                    ? <img src={coverUrl} alt="" loading="lazy" decoding="async" onError={() => setCoverFailed(true)} />
                    : <span className="grid h-full w-full place-items-center opacity-50"><Music2 size={16} /></span>}
            </span>
            <button
                type="button"
                className="scratchpad-song"
                title={labels.play}
                onClick={() => actions.play(entry)}
            >
                <span className="scratchpad-name">{song.name}</span>
                <span className="scratchpad-meta">{[artist, entry.origin?.label].filter(Boolean).join(' · ')}</span>
                {noteLine && <span className="scratchpad-row-noteline">{noteLine}</span>}
            </button>
            <span className="scratchpad-row-actions">
                <button
                    type="button"
                    className="scratchpad-icon-button"
                    data-scratchpad-action="play"
                    title={labels.play}
                    aria-label={labels.play}
                    onClick={() => actions.play(entry)}
                >
                    <Play aria-hidden="true" />
                </button>
                {rowActions.map(({ id, label, icon: Icon, run }) => (
                    <button
                        key={id}
                        type="button"
                        className="scratchpad-icon-button"
                        data-scratchpad-action={id}
                        title={label}
                        aria-label={label}
                        onClick={event => {
                            // 滑鼠點的：這一行可能馬上消失（移除），焦點別留在按鈕上露出聚焦框。
                            if (event.detail > 0) event.currentTarget.blur();
                            run(entry);
                        }}
                    >
                        <Icon aria-hidden="true" />
                    </button>
                ))}
            </span>
        </li>
    );
};

export default memo(ScratchpadRow);
