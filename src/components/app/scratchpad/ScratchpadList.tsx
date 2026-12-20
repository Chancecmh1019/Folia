import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import type { ScratchpadEntry, ScratchpadGroup } from '../../../stores/useScratchpadStore';
import { ListPlus, Star } from 'lucide-react';
import type { TFunction } from 'i18next';
import ScratchpadGroupHeader from './ScratchpadGroupHeader';
import type { ScratchpadAction } from './scratchpadModel';
import ScratchpadRow, { type ScratchpadRowActions, type ScratchpadRowLabels } from './ScratchpadRow';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';

// src/components/app/scratchpad/ScratchpadList.tsx
// 速記簿收起狀態（抽屜）裡的分組列表：每個來源一組，組頭帶整組動作，組內一行一首。

/** 抽屜交給列表與畫布的動作（ScratchpadHost 組裝）。 */
export type ScratchpadPanelActions = {
    play: (entry: ScratchpadEntry) => void;
    enqueue: (entries: ScratchpadEntry[]) => void;
    /** 開啟歌單選擇器；entries 必須同一來源（同一組）。 */
    addToPlaylist: (entries: ScratchpadEntry[]) => void;
    remove: (keys: string[]) => void;
    move: (groupKey: string, keys: string[], targetIndex: number) => void;
    sourceLabel: (song: SongResult) => string;
    canAddToPlaylist: (song: SongResult) => boolean;
};

/** 一個來源組的組頭按鈕（列表與畫布同一份）：整組入隊、整組加入歌單（這一組的來源允許時）。 */
export const sourceGroupButtons = (
    t: TFunction,
    canAddToPlaylist: boolean,
    onEnqueue: () => void,
    onAddToPlaylist: () => void,
): ScratchpadAction[] => [
    { id: 'enqueue-group', label: t('scratchpad.enqueueGroup'), icon: ListPlus, run: onEnqueue },
    ...(canAddToPlaylist ? [{ id: 'add-group-to-playlist', label: t('scratchpad.addGroupToPlaylist'), icon: Star, run: onAddToPlaylist }] : []),
];

type ScratchpadListProps = {
    groups: ScratchpadGroup[];
    freshKeys: ReadonlySet<string>;
    actions: ScratchpadPanelActions;
    listRef: React.Ref<HTMLDivElement>;
    /** 歌的 key → 那一小行標籤與評論數（useSongNoteChipLines）。 */
    noteLines?: ReadonlyMap<string, string>;
};

const ScratchpadList: React.FC<ScratchpadListProps> = ({ groups, freshKeys, actions, listRef, noteLines }) => {
    const { t } = useTranslation();
    // 身份穩定，行不因為它重渲染（actions 本身由宿主保持穩定）。
    const rowActions = useMemo<ScratchpadRowActions>(() => ({
        play: entry => actions.play(entry),
        enqueue: entry => actions.enqueue([entry]),
        addToPlaylist: entry => actions.addToPlaylist([entry]),
        remove: entry => actions.remove([entry.key]),
    }), [actions]);
    const rowLabels = useMemo<ScratchpadRowLabels>(() => ({
        play: t('scratchpad.play'),
        enqueue: t('scratchpad.enqueue'),
        addToPlaylist: t('scratchpad.addToPlaylist'),
        remove: t('scratchpad.remove'),
    }), [t]);

    return (
        <div ref={listRef} className="scratchpad-list">
            {groups.map(group => {
                const sample = group.entries[0].song;
                const sourceLabel = actions.sourceLabel(sample);
                const canAdd = actions.canAddToPlaylist(sample);
                return (
                    <section key={group.key} className="scratchpad-list-group" data-scratchpad-group={group.key}>
                        <ScratchpadGroupHeader
                            mark="circle"
                            label={sourceLabel}
                            count={group.entries.length}
                            buttons={sourceGroupButtons(t, canAdd, () => actions.enqueue(group.entries), () => actions.addToPlaylist(group.entries))}
                        />
                        <ul>
                            {group.entries.map(entry => (
                                <ScratchpadRow
                                    key={entry.key}
                                    entry={entry}
                                    canAddToPlaylist={canAdd}
                                    isFresh={freshKeys.has(entry.key)}
                                    noteLine={noteLines?.get(getPlaybackSongKey(entry.song))}
                                    actions={rowActions}
                                    labels={rowLabels}
                                />
                            ))}
                        </ul>
                    </section>
                );
            })}
        </div>
    );
};

export default ScratchpadList;
