import React, { useCallback, useMemo, useRef } from 'react';
import { useIsPresent } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { SongResult, StatusMessage } from '../../../types';
import type { LibraryArtistAlbum } from '../../core/artist/artist.contract';
import type { LibraryArtistSurfaceProps } from '../../core/suite/suite.contract';
import { filterArtistAlbums } from '../../core/artist/artistModel';
import { artistAlbumEntryKey } from '../../core/artist/artistSurface';
import { useArtistResourceState } from '../../core/artist/useArtistResourceState';
import { useArtistView } from '../../core/artist/useArtistView';
import { useLibraryArtistSurfaceRegistration } from '../../core/artist/useLibraryArtistSurfaceRegistration';
import { projectArtistItems } from './bravaisArtistModel';
import type { BravaisItem, BravaisLayer, BravaisSeamModel } from './bravaisLayer';
import { collectQueuedKeys, findNowPlayingKey } from './bravaisProjection';
import { describeBravaisTrack } from './describeBravaisTrack';
import { useBravaisArtistLinks } from './useBravaisArtistLinks';
import { useBravaisArtistSeam } from './useBravaisArtistSeam';
import { useBravaisCollectionFilter } from './useBravaisCollectionFilter';
import { useBravaisLayerRegistration } from './useBravaisLayerRegistration';
import { useBravaisPopTo } from './useBravaisPopTo';
import { useBravaisMutationNotice } from './useBravaisMutationNotice';
import { useBravaisPlaybackMarks } from './useBravaisPlaybackMarks';
import { useBravaisSessionFocus } from './useBravaisSessionFocus';

// src/library/suites/bravais/BravaisArtist.tsx
// 歌手頁 surface（B8，設計稿 §10.4：全部 10 個動作，#918 起 11 個）。它不畫牆：訂閱宿主交來的歌手資源，把熱門歌曲與專輯混排成層描述
// 推進 stage store（熱門歌曲在前、專輯在後），再向命令面板註冊歌手頁動作（useLibraryArtistSurfaceRegistration，
// core 能力 ∩ entry 的宣告）。畫面上只有一個不可見、鋪滿的錨點（頁面教程的 none 標記與探針要的語義屬性）。
// - 歌曲磁貼 → 聚焦卡（播放 / 入隊，專輯與其他歌手的連結推入下一層）；專輯磁貼單擊進入專輯（被點的專輯是起點磁貼）。
// - 過濾只篩專輯名（core 約定），熱門歌曲不參與；過濾生效時退化為有限拼貼，熱門歌曲的 rank 離縫最近。
// - 「加入熱門歌曲」的條數提示顯示在縫底（不走 toast）；本地歌手的實體編輯在縫的「⋯ 更多」，用宿主對話方塊。
// - #918「全部歌曲」：線上歌手熱門歌曲之外還有歌時，傾斜資訊條（BravaisSeamPoster）的按鈕排裡多一個「全部歌曲」，
//   由宿主壓進那一層線上集合（type 'artist_songs'，由集合頁渲染）。
// 縫與牆的投影在 useBravaisArtistSeam，聚焦卡上的連結在 useBravaisArtistLinks。

const NO_KEYS: ReadonlySet<string> = new Set();

const BravaisArtist: React.FC<LibraryArtistSurfaceProps> = ({
    collection,
    resource,
    playback,
    isInteractive,
    declaredActions,
    onEditEntity,
    onBack,
    onDone,
    onOpenAlbum,
    onOpenArtist,
    onOpenCollection,
    onPopTo,
}) => {
    const { t } = useTranslation();
    const isPresent = useIsPresent();
    const isActive = isInteractive && isPresent;
    const { snapshot } = useArtistResourceState(resource);
    const notice = useBravaisMutationNotice();
    // 「加入熱門歌曲」的結果（core 交來的 StatusMessage）顯示在縫底，不走應用的 toast。
    const noticeRef = useRef(notice);
    noticeRef.current = notice;
    const setStatus = useMemo(() => (message: StatusMessage) => {
        noticeRef.current.show(message.text, message.type === 'error' ? 'error' : 'info');
    }, []);
    const view = useArtistView({
        collection,
        resource,
        snapshot,
        playback,
        declaredActions,
        onEditEntity,
        onOpenAlbum,
        onOpenCollection,
        setStatus,
    });
    const sessionKey = view.sessionKey;
    const popTo = useBravaisPopTo(onPopTo);
    useLibraryArtistSurfaceRegistration({ isInteractive: isActive, getState: view.surfaceState, run: view.runSurface });

    // 過濾：縫裡自己的輸入位（牆上直接打字，useBravaisCollectionFilter），牆用防抖、組詞按住之後的過濾詞，只篩專輯名。
    const filter = useBravaisCollectionFilter({ sessionKey, isActive });
    const hasDetail = snapshot?.status === 'ready' && Boolean(snapshot.detail);
    const topSongs = hasDetail ? view.topSongs : NO_SONGS;
    const shownAlbums = useMemo(
        () => (hasDetail ? filterArtistAlbums(view.albums, filter.committedQuery) : NO_ALBUMS),
        [filter.committedQuery, hasDetail, view.albums],
    );

    const unknownArtist = t('player.unknownArtist');
    const albumLabel = t('libraryBravais.kind.album');
    const trackCountLabel = useCallback((count: number) => t('libraryBravais.trackCount', { count }), [t]);
    const items = useMemo<readonly BravaisItem[]>(() => projectArtistItems({
        topSongs,
        albums: shownAlbums,
        describeTrack: describeBravaisTrack,
        unknownArtist,
        albumLabel,
        trackCountLabel,
    }), [albumLabel, shownAlbums, topSongs, trackCountLabel, unknownArtist]);
    const songByKey = useMemo(() => {
        const map = new Map<string, SongResult>();
        items.forEach((item, index) => {
            if (item.kind === 'track' && topSongs[index]) map.set(item.key, topSongs[index]);
        });
        return map;
    }, [items, topSongs]);
    const albumByKey = useMemo(() => new Map<string, LibraryArtistAlbum>(
        shownAlbums.map(album => [artistAlbumEntryKey(album), album]),
    ), [shownAlbums]);

    const focus = useBravaisSessionFocus(sessionKey);
    const { playbackKey, queuedPlaybackKeys } = useBravaisPlaybackMarks();
    const nowPlayingKey = useMemo(() => findNowPlayingKey(items, playbackKey), [items, playbackKey]);
    const queuedKeys = useMemo(
        () => (queuedPlaybackKeys.size ? collectQueuedKeys(items, queuedPlaybackKeys) : NO_KEYS),
        [items, queuedPlaybackKeys],
    );

    const { seamCollection, seamArtist, filter: seamFilter, wall, entries, meta, isFilterActive } = useBravaisArtistSeam({
        collection,
        snapshot,
        view,
        shownAlbumCount: shownAlbums.length,
        query: filter.query,
        committedQuery: filter.committedQuery,
        setQuery: filter.setQuery,
        notice,
    });
    const callbacks = useBravaisArtistLinks({
        collection,
        view,
        songByKey,
        albumByKey,
        focus,
        onOpenAlbum,
        onOpenArtist,
        onBack,
        onDone,
    });

    const { capabilities, offers } = view;
    const playScopeEnabled = offers('play-scope') && capabilities['play-scope'].enabled;
    const shuffleScopeEnabled = offers('shuffle-scope') && capabilities['shuffle-scope'].enabled;
    const enqueueScopeEnabled = offers('enqueue-scope') && capabilities['enqueue-scope'].enabled;
    // #918：不可用（詳情沒到、熱門之外沒有歌）時不給，與播放 / 入隊按鈕一樣。
    const allSongsEnabled = offers('open-all-songs') && capabilities['open-all-songs'].enabled;
    const openAllSongs = view.actions.openAllSongs;
    const title = snapshot?.detail?.name || collection.name;
    const scopeLabels = useMemo(() => ({
        play: t('libraryBravaisArtist.playTopSongs'),
        enqueue: t('artistGrid.addTopSongsToQueue'),
    }), [t]);
    const seam = useMemo<BravaisSeamModel>(() => ({
        title,
        crumb: title,
        meta,
        onPlayScope: playScopeEnabled ? callbacks.onPlayScope : undefined,
        onShuffleScope: shuffleScopeEnabled ? callbacks.onShuffleScope : undefined,
        onEnqueueScope: enqueueScopeEnabled ? callbacks.onEnqueueScope : undefined,
        onOpenAllSongs: allSongsEnabled ? openAllSongs : undefined,
        scopeLabels,
        filter: seamFilter,
        collection: seamCollection,
        artist: seamArtist,
    }), [allSongsEnabled, callbacks, enqueueScopeEnabled, meta, openAllSongs, playScopeEnabled, scopeLabels, seamArtist, seamCollection, seamFilter, shuffleScopeEnabled, title]);

    const mode = isFilterActive ? 'finite' : 'infinite';
    const layer = useMemo<BravaisLayer>(() => ({
        key: sessionKey,
        sessionKey,
        surface: 'artist',
        mode,
        items,
        seam,
        isInteractive: isActive,
        focusedEntryKey: focus.initialKey,
        nowPlayingKey,
        queuedKeys,
        onOpenItem: callbacks.onOpenItem,
        onPlayItem: callbacks.onPlayItem,
        onEnqueueItem: callbacks.onEnqueueItem,
        canOpenAlbum: callbacks.canOpenAlbum,
        onOpenAlbum: callbacks.onOpenAlbum,
        canOpenArtist: callbacks.canOpenArtist,
        onOpenArtist: callbacks.onOpenArtist,
        onFocusEntry: callbacks.onFocusEntry,
        onBack: callbacks.onBack,
        onDone: callbacks.onDone,
        onPopTo: popTo,
        wall,
        entries,
    }), [callbacks, entries, focus.initialKey, isActive, items, mode, popTo, nowPlayingKey, queuedKeys, seam, sessionKey, wall]);
    useBravaisLayerRegistration('top', layer, isPresent);

    // 不可見的錨點：鋪滿但不接指標，畫面全在 stage 裡。Ponder 的頁面標記（bravais-wall）要有尺寸才參與解析。
    return (
        <div
            data-library-renderer="bravais"
            data-library-surface="artist"
            data-ponder-page-scope="bravais-wall"
            data-bravais-layer={sessionKey}
            data-bravais-mode={mode}
            aria-hidden
            className="pointer-events-none fixed inset-0"
        />
    );
};

const NO_SONGS: SongResult[] = [];
const NO_ALBUMS: LibraryArtistAlbum[] = [];

export default BravaisArtist;
