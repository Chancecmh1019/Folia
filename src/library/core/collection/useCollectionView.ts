import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import type { SongResult } from '../../../types';
import { isTrackShownUnplayable, readTrackSourcesVersion, subscribeTrackSources } from '../../../services/foliaPlaylist/trackSourceState';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import {
    buildDuplicateOccurrences,
    entryKeyAt,
    findEntryIndex,
    type DuplicateOccurrenceCache,
} from './collectionEntries';
import { matchTrackIndexes } from './collectionQuery';
import {
    deriveDisplayTracks,
    derivePlayableTracks,
    resolveContextTracks,
    resolveTrackClickQueue,
    type LocalTrackSortContext,
} from './collectionView';

// src/library/core/collection/useCollectionView.ts
// 把資源裡的曲目派生成 renderer 要的那幾樣：展示順序、可播放曲目、篩選命中、操作範圍、條目鍵。
// 規則都在 core/collection 的純規則檔案裡，這裡只負責按依賴記憶化，並快取重複序號的掃描（分頁追加時複用字首）。

const NO_HIDDEN_KEYS: ReadonlySet<string> = new Set();

export type CollectionView = {
    displayTracks: SongResult[];
    playableTracks: SongResult[];
    /** 篩選命中的下標（在 displayTracks 裡）；沒有篩選時為 null。 */
    matchIndexes: number[] | null;
    /** 播放 / 入隊「當前範圍」作用的歌。 */
    contextTracks: SongResult[];
    /** 点一首歌时成为队列的歌：默认整个集合，设置开着时是当前范围（见 resolveTrackClickQueue）。 */
    trackClickQueue: SongResult[];
    isFilterActive: boolean;
    occurrences: ReadonlyMap<number, number>;
    entryKeyAt: (index: number) => string | null;
    findEntryIndex: (entryKey: string) => number;
};

export const useCollectionView = ({
    tracks,
    committedQuery,
    hiddenKeys = NO_HIDDEN_KEYS,
    localSort = null,
}: {
    tracks: SongResult[];
    committedQuery: string;
    hiddenKeys?: ReadonlySet<string>;
    localSort?: LocalTrackSortContext | null;
}): CollectionView => {
    const displayTracks = useMemo(
        () => deriveDisplayTracks(tracks, hiddenKeys, localSort),
        [hiddenKeys, localSort, tracks],
    );
    // 播不了的行：平臺說下架的，以及來源此刻不在的（Folia 聚合歌單裡音源被停用、解除安裝的那幾行）。來源的狀態會變，
    // 跟著音源登記表重算。
    const sourcesVersion = useSyncExternalStore(subscribeTrackSources, readTrackSourcesVersion);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sourcesVersion 是 isTrackShownUnplayable 讀的狀態
    const playableTracks = useMemo(() => derivePlayableTracks(displayTracks, isTrackShownUnplayable), [displayTracks, sourcesVersion]);

    const occurrenceCacheRef = useRef<DuplicateOccurrenceCache | null>(null);
    const occurrences = useMemo(() => {
        const { seen, occurrences: next } = buildDuplicateOccurrences(displayTracks, occurrenceCacheRef.current);
        occurrenceCacheRef.current = { source: displayTracks, seen, occurrences: next };
        return next;
    }, [displayTracks]);

    const matchIndexes = useMemo(() => matchTrackIndexes(displayTracks, committedQuery), [committedQuery, displayTracks]);
    const contextTracks = useMemo(() => resolveContextTracks(
        matchIndexes ? matchIndexes.map(index => displayTracks[index]) : null,
        playableTracks,
        isTrackShownUnplayable,
    ), [displayTracks, matchIndexes, playableTracks]);
    const clickPlaysFilteredOnly = useAudioSettingsStore(state => state.trackClickPlaysFilteredOnly);
    const trackClickQueue = useMemo(
        () => resolveTrackClickQueue(playableTracks, contextTracks, clickPlaysFilteredOnly),
        [clickPlaysFilteredOnly, contextTracks, playableTracks],
    );

    const entryKeyAtIndex = useCallback((index: number) => entryKeyAt(displayTracks, occurrences, index), [displayTracks, occurrences]);
    const findEntry = useCallback((entryKey: string) => findEntryIndex(displayTracks, occurrences, entryKey), [displayTracks, occurrences]);

    return useMemo(() => ({
        displayTracks,
        playableTracks,
        matchIndexes,
        contextTracks,
        trackClickQueue,
        isFilterActive: matchIndexes !== null,
        occurrences,
        entryKeyAt: entryKeyAtIndex,
        findEntryIndex: findEntry,
    }), [contextTracks, displayTracks, entryKeyAtIndex, findEntry, matchIndexes, occurrences, playableTracks, trackClickQueue]);
};
