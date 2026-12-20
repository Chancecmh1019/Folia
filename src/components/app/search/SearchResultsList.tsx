import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { List, useListRef } from 'react-window';
import type { UnifiedSong } from '../../../types';
import type { MediaId } from '../../../types/onlineMusic';
import type { SearchCollectionResult } from '../../../stores/useSearchNavigationStore';
import SearchResultRow from './SearchResultRow';
import SearchCollectionRow from './SearchCollectionRow';

// src/components/app/search/SearchResultsList.tsx

/** 結果到了之後這麼久，行的入場動畫放完：再滾出來的行不再滑入（search.css 的 data-search-entered）。 */
const ROW_REVEAL_MS = 1000;
/** 看得見的最後一行離列表末尾不到這麼多行，就算滾到底了，提前要下一頁。 */
const REACH_END_ROWS = 4;

type SongHandlers = {
    onPlayTrack: (track: UnifiedSong) => void;
    onAddTrackToQueue: (track: UnifiedSong) => void;
    onCollectTrack?: (track: UnifiedSong) => void;
    canSaveTrackToPlaylist?: (track: UnifiedSong) => boolean;
    onSaveTrackToPlaylist?: (track: UnifiedSong) => void;
    onOpenArtist: (track: UnifiedSong, artistName: string, artistId?: MediaId, entityId?: string) => void;
    onOpenAlbum: (track: UnifiedSong, albumName: string, albumId?: MediaId, entityId?: string) => void;
};

type SearchResultsListProps = SongHandlers & {
    /** 單曲結果；搜專輯、歌單時給 collections。 */
    tracks?: UnifiedSong[];
    collections?: SearchCollectionResult[];
    /** 換了這組結果（來源、種類或詞變了）就再放一次入場動畫。 */
    revealKey: string;
    scrollTop: number;
    onScrollTopChange: (scrollTop: number) => void;
    onOpenCollection: (collection: SearchCollectionResult) => void;
    /** 滾到（接近）底了：要下一頁。沒有下一頁或正在載入時不給。 */
    onReachEnd?: () => void;
};

type SongRowProps = SongHandlers & { tracks: UnifiedSong[] };
type CollectionRowProps = { collections: SearchCollectionResult[]; onOpenCollection: (collection: SearchCollectionResult) => void };

const SongRow = ({ index, style, tracks, ...handlers }: { index: number; style: React.CSSProperties } & SongRowProps) => (
    <SearchResultRow track={tracks[index]} index={index} style={style} {...handlers} />
);

const CollectionRow = ({ index, style, collections, onOpenCollection }: { index: number; style: React.CSSProperties } & CollectionRowProps) => (
    <SearchCollectionRow collection={collections[index]} index={index} style={style} onOpenCollection={onOpenCollection} />
);

const SearchResultsList: React.FC<SearchResultsListProps> = ({
    tracks,
    collections,
    revealKey,
    scrollTop,
    onScrollTopChange,
    onPlayTrack,
    onAddTrackToQueue,
    onCollectTrack,
    canSaveTrackToPlaylist,
    onSaveTrackToPlaylist,
    onOpenArtist,
    onOpenAlbum,
    onOpenCollection,
    onReachEnd,
}) => {
    const listRef = useListRef(null);
    const latestScrollTopRef = useRef(scrollTop);
    const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // 入場放完的是哪一組結果：換組的那一次渲染裡就不相等，行從第一幀起帶著動畫。
    const [enteredKey, setEnteredKey] = useState<string | null>(null);
    const isCollectionList = Boolean(collections);
    const rowCount = collections ? collections.length : tracks?.length ?? 0;
    const songRowProps = useMemo<SongRowProps>(() => ({
        tracks: tracks ?? [],
        onPlayTrack,
        onAddTrackToQueue,
        onCollectTrack,
        canSaveTrackToPlaylist,
        onSaveTrackToPlaylist,
        onOpenArtist,
        onOpenAlbum,
    }), [canSaveTrackToPlaylist, onAddTrackToQueue, onCollectTrack, onOpenAlbum, onOpenArtist, onPlayTrack, onSaveTrackToPlaylist, tracks]);
    const collectionRowProps = useMemo<CollectionRowProps>(() => ({
        collections: collections ?? [],
        onOpenCollection,
    }), [collections, onOpenCollection]);

    useEffect(() => {
        const element = listRef.current?.element;
        if (element && Math.abs(element.scrollTop - scrollTop) > 1) {
            element.scrollTop = scrollTop;
        }
        latestScrollTopRef.current = scrollTop;
    }, [listRef, scrollTop, tracks, collections]);

    useEffect(() => {
        const timer = setTimeout(() => setEnteredKey(revealKey), ROW_REVEAL_MS);
        return () => clearTimeout(timer);
    }, [revealKey]);

    useEffect(() => () => {
        if (commitTimerRef.current) {
            clearTimeout(commitTimerRef.current);
        }
        onScrollTopChange(latestScrollTopRef.current);
    }, [onScrollTopChange]);

    // react-window 在可見範圍或這個回撥換了時回撥它：onReachEnd 重新給出（上一頁到了）、行數變了，
    // 都會再看一眼是不是還在底部；其餘重渲染保持同一個函式，不重複要。
    const handleRowsRendered = useCallback((visibleRows: { startIndex: number; stopIndex: number }) => {
        if (onReachEnd && rowCount > 0 && visibleRows.stopIndex >= rowCount - REACH_END_ROWS) onReachEnd();
    }, [onReachEnd, rowCount]);

    const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
        latestScrollTopRef.current = event.currentTarget.scrollTop;
        if (commitTimerRef.current) {
            clearTimeout(commitTimerRef.current);
        }
        commitTimerRef.current = setTimeout(() => {
            onScrollTopChange(latestScrollTopRef.current);
        }, 120);
    };

    return (
        <div className="search-list h-full w-full" data-search-entered={enteredKey === revealKey ? '' : undefined}>
            {isCollectionList ? (
                <List
                    listRef={listRef}
                    rowCount={rowCount}
                    rowHeight={84}
                    rowComponent={CollectionRow as any}
                    rowProps={collectionRowProps}
                    overscanCount={6}
                    className="custom-scrollbar"
                    style={{ height: '100%', width: '100%' }}
                    onScroll={handleScroll}
                    onRowsRendered={handleRowsRendered}
                />
            ) : (
                <List
                    listRef={listRef}
                    rowCount={rowCount}
                    rowHeight={76}
                    rowComponent={SongRow as any}
                    rowProps={songRowProps}
                    overscanCount={6}
                    className="custom-scrollbar"
                    style={{ height: '100%', width: '100%' }}
                    onScroll={handleScroll}
                    onRowsRendered={handleRowsRendered}
                />
            )}
        </div>
    );
};

export default SearchResultsList;
