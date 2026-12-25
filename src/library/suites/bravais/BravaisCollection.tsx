import React, { useCallback, useMemo, useRef } from 'react';
import { useIsPresent } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import type { LibraryActionId, LibraryCollectionSurfaceProps } from '../../core/suite/suite.contract';
import { collectionDisplayName, collectionKey } from '../../core/collection/collectionIdentity';
import { NO_RENDERER_SURFACE_ACTIONS, buildCoreSurfaceParams, buildGridSurfaceState, runGridSurfaceAction } from '../../core/collection/collectionSurface';
import { resolveDeclaredMutationActions } from '../../core/suite/librarySuites';
import { resolveTrackAlbumLink, resolveTrackArtistLinks } from '../../core/shared/trackLinks';
import { useCollectionResourceState } from '../../core/collection/resource/useCollectionResourceState';
import { useCollectionView } from '../../core/collection/useCollectionView';
import { useCollectionActions } from '../../core/collection/mutations/useCollectionActions';
import { useCollectionMutationSnapshot } from '../../core/collection/mutations/useCollectionMutations';
import { useLocalTrackSortStore } from '../../core/directory/useLocalTrackSortStore';
import { useGridSurfaceRegistration } from '../../../hooks/useGridSurfaceRegistration';
import { canResolveSongCatalogRef, resolveCollectionArtistCatalogId } from '../../../services/onlineMusic/catalogRefs';
import { useNavigationPageKey } from '../../../components/app/playing-song-locator/useNavigationPageKey';
import type { BravaisItem, BravaisLayer, BravaisLayerLocate, BravaisSeamModel } from './bravaisLayer';
import type { BravaisSeamAlbumArtist, BravaisSeamArtistSongs } from './bravaisSeamModels';
import { ARTIST_SONGS_COLLECTION_TYPE } from '../../core/artist/artistModel';
import { collectQueuedKeys, findNowPlayingKey, projectCollectionTracks } from './bravaisProjection';
import { describeBravaisSourcedTrack, describeBravaisTrack } from './describeBravaisTrack';
import type { BravaisPlaylistScope } from './bravaisFormModel';
import { useBravaisCollectionFilter } from './useBravaisCollectionFilter';
import { useBravaisCollectionForms } from './useBravaisCollectionForms';
import { useBravaisCollectionSeam } from './useBravaisCollectionSeam';
import { useBravaisLayerRegistration } from './useBravaisLayerRegistration';
import { useBravaisPopTo } from './useBravaisPopTo';
import { useBravaisMutationNotice } from './useBravaisMutationNotice';
import { useBravaisDeleteMode } from './useBravaisDeleteMode';
import { useBravaisPlaybackMarks } from './useBravaisPlaybackMarks';
import { useBravaisSessionFocus } from './useBravaisSessionFocus';
import { projectBravaisSeamAlbum } from './bravaisAlbumModel';
import { assignAlbumCoverArt } from './bravaisAlbumWall';

// src/library/suites/bravais/BravaisCollection.tsx
// 集合 surface（B7：全部 23 個動作）。它不畫牆：訂閱 core binding，把曲目投影成層描述推進 stage store，再向命令面板註冊
// 集合動作（useGridSurfaceRegistration + buildCoreSurfaceParams，按 entry 的宣告過濾）。畫面上只有一個不可見、鋪滿的
// 錨點（頁面教程的 none 標記與探針要的語義屬性）。
// 雙模式（設計稿 §4）：沒有過濾時層是無限拼貼（全部條目），過濾時退化為有限拼貼（只放匹配項，嚴格 rank），清空後翻回
// 無限拼貼、起點偏移保留——這兩種層只差 mode / items / wall.filterKey，stage 按它們翻牌。縫裡的集合塊、列表面板、
// 表單態與結果提示的投影在 useBravaisCollectionSeam，過濾在 useBravaisCollectionFilter。
// Folia 歌單的刪除模式（useBravaisDeleteMode）也是有限拼貼：草稿裡移出的條目從牆和列表上藏起，其餘的帶上 X。

const NO_KEYS: ReadonlySet<string> = new Set();

const BravaisCollection: React.FC<LibraryCollectionSurfaceProps> = ({
    collection,
    resource,
    playback,
    mutations,
    localSongs,
    isInteractive,
    onBack,
    onDone,
    onOpenAlbum,
    onOpenArtist,
    declaredActions,
    onPopTo,
}) => {
    const { t } = useTranslation();
    const isPresent = useIsPresent();
    const isActive = isInteractive && isPresent;
    const sessionKey = collectionKey(collection);
    const popTo = useBravaisPopTo(onPopTo);

    const { snapshot } = useCollectionResourceState(resource);
    const tracks = useMemo(() => snapshot?.tracks ?? [], [snapshot?.tracks]);
    const filter = useBravaisCollectionFilter({ sessionKey, isActive });
    // 與網格、TUI 同一條規則：只有本地資料夾（含「全部歌曲」）按本地排序。
    const supportsLocalTrackSorting = collection.source === 'local' && collection.type === 'folder';
    const sortField = useLocalTrackSortStore(state => state.field);
    const sortDirection = useLocalTrackSortStore(state => state.direction);
    const setSortField = useLocalTrackSortStore(state => state.setField);
    const setSortDirection = useLocalTrackSortStore(state => state.setDirection);
    const localSongsById = useMemo(() => new Map(localSongs?.map(song => [song.id, song])), [localSongs]);
    const localSort = useMemo(() => (
        supportsLocalTrackSorting ? { songsById: localSongsById, field: sortField, direction: sortDirection } : null
    ), [localSongsById, sortDirection, sortField, supportsLocalTrackSorting]);
    const view = useCollectionView({ tracks, committedQuery: filter.committedQuery, localSort });
    const mutationSnapshot = useCollectionMutationSnapshot(mutations);
    const displayTitle = mutationSnapshot.renamedTo ?? collectionDisplayName(collection, t);
    // 收進速記簿時記下的出處：改過名就用新名字（與縫裡的標題一致）。
    const actions = useCollectionActions({
        resource, snapshot, view, port: playback, collectionType: collection.type,
        collectionName: displayTitle,
    });

    // 入口：suite 聲明瞭、控制器也說這個集合支援（宣告 ∩ 能力）。
    const offered = useMemo(
        () => new Set<LibraryActionId>(mutations ? resolveDeclaredMutationActions(declaredActions, mutationSnapshot.capabilities) : []),
        [declaredActions, mutationSnapshot.capabilities, mutations],
    );
    const offers = useCallback((action: LibraryActionId) => offered.has(action), [offered]);
    const declares = useCallback((action: LibraryActionId) => declaredActions.actions.includes(action), [declaredActions]);

    const focus = useBravaisSessionFocus(sessionKey);
    const { playbackKey, queuedPlaybackKeys } = useBravaisPlaybackMarks();
    const unknownArtist = t('player.unknownArtist');
    // 專輯頁：曲目封面的畫法（整面牆拼成封面，或帶單曲封面時切成碎片，bravaisAlbumWall）；只在專輯海報在場時畫出來。
    // 牆畫的是曲目，用自動封面（由歌推出來的那張）：本地專輯設了自定義集合封面時，海報換成那張，牆上的曲目不變。
    const wallCoverUrl = collection.source === 'local' && collection.automaticCoverUrl !== undefined
        ? collection.automaticCoverUrl
        : collection.coverUrl;
    const albumCoverUrl = collection.type === 'album' ? snapshot?.detail?.coverUrl || wallCoverUrl || undefined : undefined;
    const isAlbum = collection.type === 'album';
    const isLocalAlbum = isAlbum && collection.source === 'local';
    const isFoliaPlaylist = collection.source === 'local' && collection.type === 'playlist' && Boolean(collection.playlistId);
    const projectedItems = useMemo(() => {
        const listenCountLabel = (count: number) => t('listeningRank.listenCount', { count });
        // Folia 聚合歌單混著各個來源：每首的副標題帶上來源。
        const describe = isFoliaPlaylist ? (track: SongResult) => describeBravaisSourcedTrack(track, t) : describeBravaisTrack;
        const projected = projectCollectionTracks(view.displayTracks, view.entryKeyAt, describe, unknownArtist, listenCountLabel);
        return isAlbum ? assignAlbumCoverArt(projected, albumCoverUrl, { lendsToCoverless: isLocalAlbum }) : projected;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- view.playableTracks 跟着音源登记表换新：来源停用、启用后副标题与灰显重算
    }, [albumCoverUrl, isAlbum, isFoliaPlaylist, isLocalAlbum, t, unknownArtist, view.displayTracks, view.entryKeyAt, view.playableTracks]);
    const trackByKey = useMemo(() => {
        const map = new Map<string, SongResult>();
        view.displayTracks.forEach((track, index) => {
            const key = view.entryKeyAt(index);
            if (key) map.set(key, track);
        });
        return map;
    }, [view]);
    // 刪除模式：進入 = 開啟列表面板 + 有限拼貼；草稿裡的條目藏起來，退出時整批寫進歌單。
    const notice = useBravaisMutationNotice();
    const deleteModeEnabled = isFoliaPlaylist && Boolean(mutations) && offers('remove-entry');
    const deleteMode = useBravaisDeleteMode({
        layerKey: sessionKey,
        enabled: deleteModeEnabled,
        isActive,
        mutations,
        trackByKey,
        notice,
    });
    const deleteHidden = deleteMode.hidden;
    const deleting = deleteMode.active;
    const allItems = useMemo<readonly BravaisItem[]>(() => {
        if (!deleting && deleteHidden.size === 0) return projectedItems;
        const kept = deleteHidden.size > 0 ? projectedItems.filter(item => !deleteHidden.has(item.key)) : projectedItems;
        return deleting ? kept.map(item => ({ ...item, removable: true })) : kept;
    }, [deleteHidden, deleting, projectedItems]);
    // 命令面板：與網格、TUI 同一個建置函式，按 entry 的宣告過濾；網格的三個區域性動作裡 bravais 只宣告編輯模式（= 刪除模式，見 entry）。
    const surfaceParams = buildCoreSurfaceParams({
        declaredActions,
        supportsLocalTrackSorting,
        canReloadOnlineCollection: actions.capabilities.reload.enabled,
        filteredTrackCount: view.contextTracks.length,
        isFilterActive: view.isFilterActive,
        sortField,
        sortDirection,
        playFiltered: actions.playScope,
        shufflePlayFiltered: declaredActions.actions.includes('shuffle-scope') ? actions.shuffleScope : undefined,
        enqueueFiltered: actions.enqueueScope,
        collectFiltered: actions.capabilities.collect ? actions.collectScope : undefined,
        setSortField,
        setSortDirection,
        reloadOnlineCollection: actions.reload,
        mutationSnapshot,
        mutations,
    }, {
        ...NO_RENDERER_SURFACE_ACTIONS,
        // 命令面板的「切換編輯模式」就是刪除模式。
        canEditPlaylist: deleteModeEnabled,
        isEditMode: deleteMode.active,
        toggleEditMode: deleteMode.toggle,
    });
    useGridSurfaceRegistration({
        isInteractive: isActive,
        getState: () => buildGridSurfaceState(surfaceParams),
        run: action => runGridSurfaceAction(action, surfaceParams),
    });

    // 過濾時只放匹配項（序號徽標保留它在整張列表裡的位置）。
    const items = useMemo<readonly BravaisItem[]>(() => {
        if (!view.matchIndexes) return allItems;
        const byKey = new Map(allItems.map(item => [item.key, item]));
        return view.matchIndexes
            .map(index => byKey.get(view.entryKeyAt(index) ?? ''))
            .filter((item): item is BravaisItem => Boolean(item));
    }, [allItems, view]);
    const nowPlayingKey = useMemo(() => findNowPlayingKey(items, playbackKey), [items, playbackKey]);
    const queuedKeys = useMemo(
        () => (queuedPlaybackKeys.size ? collectQueuedKeys(items, queuedPlaybackKeys) : NO_KEYS),
        [items, queuedPlaybackKeys],
    );

    // 表單態與結果提示。
    const latest = useRef({ trackByKey, actions, view, onOpenAlbum, onOpenArtist, onBack, onDone, declaredActions, focus, filter });
    latest.current = { trackByKey, actions, view, onOpenAlbum, onOpenArtist, onBack, onDone, declaredActions, focus, filter };
    const tracksFor = useCallback((scope: BravaisPlaylistScope): SongResult[] => {
        if (scope.kind === 'collection') return latest.current.view.playableTracks;
        const track = latest.current.trackByKey.get(scope.entryKey);
        return track ? [track] : [];
    }, []);
    const onBackStable = useCallback(() => latest.current.onBack(), []);
    const forms = useBravaisCollectionForms({
        mutations,
        displayTitle,
        tracksFor,
        onBack: onBackStable,
        run: notice.run,
        describe: notice.describe,
    });
    const { seamCollection, filter: seamFilter, wall, entries, matchLabel } = useBravaisCollectionSeam({
        collection,
        mutations,
        snapshot,
        mutationSnapshot,
        view,
        actions,
        offers,
        declares,
        displayTitle,
        itemCount: allItems.length,
        matchCount: items.length,
        query: filter.query,
        committedQuery: filter.committedQuery,
        setQuery: filter.setQuery,
        sort: {
            supported: supportsLocalTrackSorting,
            field: sortField,
            direction: sortDirection,
            setField: setSortField,
            setDirection: setSortDirection,
        },
        trackByKey,
        forms,
        notice,
        deleteMode: deleteModeEnabled ? { active: deleting, toggle: deleteMode.toggle, model: deleteMode.model } : undefined,
    });

    // 回撥身份穩定：執行時讀最新的對映、動作與導航（層描述因此只在資料變化時換身份）。
    const callbacks = useMemo(() => {
        const trackOf = (key: string) => latest.current.trackByKey.get(key);
        const declared = (action: LibraryActionId) => latest.current.declaredActions.actions.includes(action);
        const albumLink = (key: string) => {
            const track = trackOf(key);
            return track && declared('open-album') ? resolveTrackAlbumLink(track, canResolveSongCatalogRef) : null;
        };
        const artistLink = (key: string, index: number) => {
            const track = trackOf(key);
            if (!track || !declared('open-artist')) return null;
            const link = resolveTrackArtistLinks(track, canResolveSongCatalogRef)[index];
            return link && link.targetId !== undefined ? link : null;
        };
        return {
            onPlayItem: (key: string) => {
                const track = trackOf(key);
                if (!track || !declared('play')) return;
                latest.current.focus.persistFocus(key);
                latest.current.actions.playTrack(track);
            },
            onEnqueueItem: (key: string) => {
                const track = trackOf(key);
                if (track && declared('enqueue')) latest.current.actions.enqueueTrack(track);
            },
            canCollectItem: (key: string) => Boolean(trackOf(key)) && declared('collect') && latest.current.actions.capabilities.collect,
            onCollectItem: (key: string) => {
                const track = trackOf(key);
                if (track && declared('collect')) latest.current.actions.collectTrack(track);
            },
            canSaveItemToPlaylist: (key: string) => {
                const track = trackOf(key);
                return Boolean(track) && declared('save-to-playlist') && latest.current.actions.canSaveTrackToPlaylist(track!);
            },
            onSaveItemToPlaylist: (key: string) => {
                const track = trackOf(key);
                if (track && declared('save-to-playlist')) latest.current.actions.saveTrackToPlaylist(track);
            },
            canOpenAlbum: (key: string) => Boolean(albumLink(key)),
            onOpenAlbum: (key: string) => {
                const track = trackOf(key);
                const link = albumLink(key);
                if (!track || !link) return;
                latest.current.focus.persistFocus(key);
                latest.current.onOpenAlbum(link.targetId, { ...link.album }, track);
            },
            canOpenArtist: (key: string, index: number) => Boolean(artistLink(key, index)),
            onOpenArtist: (key: string, index: number) => {
                const track = trackOf(key);
                const link = artistLink(key, index);
                if (!track || !link || link.targetId === undefined) return;
                latest.current.focus.persistFocus(key);
                latest.current.onOpenArtist(link.targetId, { ...link.artist }, track);
            },
            onFocusEntry: (key: string | null) => latest.current.focus.noteFocus(key),
            onBack: () => latest.current.onBack(),
            onDone: () => latest.current.onDone(),
            onPlayScope: () => latest.current.actions.playScope(),
            onShuffleScope: () => latest.current.actions.shuffleScope(),
            onEnqueueScope: () => latest.current.actions.enqueueScope(),
            clearFilter: () => latest.current.filter.setQuery(''),
        };
    }, []);

    // 「定位正在播放」：與網格的集合頁同一個頁鍵（導航棧棧頂的那一份），列表全不全的讀法也與網格相同（GridView）。
    const navigationPageKey = useNavigationPageKey();
    const locatePageKey = navigationPageKey ?? sessionKey;
    const isFiltered = Boolean(filter.query || filter.committedQuery);
    const cardsStillArriving = snapshot
        ? snapshot.status === 'idle' || snapshot.status === 'loading' || snapshot.sync.status === 'syncing'
        : false;
    const hasReadFailed = (snapshot?.error != null && !snapshot.tracksWhole) || snapshot?.sync.status === 'interrupted';
    const locate = useMemo<BravaisLayerLocate>(() => ({
        pageKey: locatePageKey,
        isFiltered,
        cardsStillArriving,
        hasReadFailed,
        clearFilter: callbacks.clearFilter,
    }), [callbacks, cardsStillArriving, hasReadFailed, isFiltered, locatePageKey]);

    const scopeEnabled = actions.capabilities.scope.enabled;
    const declaresScope = declaredActions.actions.includes('play-scope');
    const declaresShuffleScope = declaredActions.actions.includes('shuffle-scope');
    const declaresEnqueueScope = declaredActions.actions.includes('enqueue-scope');
    // 專輯頁的海報資訊（左邊的凝彩海報）：只有專輯型別的集合有，詳情蓋在集合描述上。
    const totalTracks = snapshot?.detail?.trackCount ?? collection.trackCount ?? allItems.length;
    // 專輯歌手可以點開歌手頁（#1058）：能開啟的（core/shared/collectionArtistLinks）交給宿主的 onOpenArtist（不帶曲目，按這張專輯的來源開啟）。
    const declaresOpenArtist = declaredActions.actions.includes('open-artist');
    const seamAlbum = useMemo(() => {
        const album = projectBravaisSeamAlbum({
            collection,
            detail: snapshot?.detail,
            trackCount: totalTracks,
            labels: { kind: t('libraryBravais.kind.album'), trackCount: count => t('libraryBravais.trackCount', { count }) },
            resolveOnlineArtist: resolveCollectionArtistCatalogId,
        });
        if (!album || !declaresOpenArtist || !album.artists.some(artist => artist.targetId !== undefined)) return album;
        return {
            ...album,
            onOpenArtist: ({ name, targetId, catalogRef }: BravaisSeamAlbumArtist) => {
                if (targetId === undefined) return;
                latest.current.onOpenArtist(targetId, { name, ...(catalogRef ? { catalogRef } : {}) });
            },
        };
    }, [collection, declaresOpenArtist, snapshot?.detail, t, totalTracks]);
    // 歌手的「全部歌曲」（#918）：完整等級畫成歌手海報的變體（大字是歌手名，熱門三首換成歌曲總數）。
    const seamArtistSongs = useMemo<BravaisSeamArtistSongs | undefined>(() => (
        collection.type === ARTIST_SONGS_COLLECTION_TYPE
            ? { name: collection.artists?.[0]?.name || displayTitle, coverUrl: collection.coverUrl, trackCount: totalTracks }
            : undefined
    ), [collection.artists, collection.coverUrl, collection.type, displayTitle, totalTracks]);
    // 过滤中「播放全部」「加入队列」只处理筛出的那些，按钮照网格写出条数。
    const scopeCount = view.contextTracks.length;
    const scopeLabels = useMemo(() => (view.isFilterActive ? {
        play: t('playlist.playFilteredTracks', { count: scopeCount }),
        enqueue: t('libraryBravais.enqueueFiltered', { count: scopeCount }),
    } : undefined), [scopeCount, t, view.isFilterActive]);
    const seam = useMemo<BravaisSeamModel>(() => ({
        title: displayTitle,
        crumb: displayTitle,
        // 過濾中顯示「匹配 / 總數」（書脊上也是它）。
        meta: view.isFilterActive ? matchLabel : t('libraryBravais.trackCount', { count: allItems.length }),
        onPlayScope: declaresScope && scopeEnabled ? callbacks.onPlayScope : undefined,
        onShuffleScope: declaresShuffleScope && scopeEnabled ? callbacks.onShuffleScope : undefined,
        onEnqueueScope: declaresEnqueueScope && scopeEnabled ? callbacks.onEnqueueScope : undefined,
        scopeLabels,
        filter: seamFilter,
        collection: seamCollection,
        album: seamAlbum,
        artistSongs: seamArtistSongs,
    }), [seamAlbum, seamArtistSongs, allItems.length, callbacks, declaresEnqueueScope, declaresScope, declaresShuffleScope, displayTitle, matchLabel, scopeEnabled, scopeLabels, seamCollection, seamFilter, t, view.isFilterActive]);

    const layer = useMemo<BravaisLayer>(() => ({
        key: sessionKey,
        sessionKey,
        surface: 'collection',
        mode: view.isFilterActive || deleting ? 'finite' : 'infinite',
        items,
        seam,
        isInteractive: isActive,
        focusedEntryKey: focus.initialKey,
        nowPlayingKey,
        queuedKeys,
        onPlayItem: callbacks.onPlayItem,
        onEnqueueItem: callbacks.onEnqueueItem,
        canCollectItem: callbacks.canCollectItem,
        onCollectItem: callbacks.onCollectItem,
        canSaveItemToPlaylist: callbacks.canSaveItemToPlaylist,
        onSaveItemToPlaylist: callbacks.onSaveItemToPlaylist,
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
        locate,
    }), [callbacks, deleting, entries, focus.initialKey, isActive, items, locate, popTo, nowPlayingKey, queuedKeys, seam, sessionKey, view.isFilterActive, wall]);
    useBravaisLayerRegistration('top', layer, isPresent);

    // 不可見的錨點：鋪滿但不接指標，畫面全在 stage 裡。Ponder 的頁面標記（bravais-wall）要有尺寸才參與解析。
    return (
        <div
            data-library-renderer="bravais"
            data-library-surface="collection"
            data-ponder-page-scope="bravais-wall"
            data-bravais-layer={sessionKey}
            data-bravais-mode={view.isFilterActive || deleting ? 'finite' : 'infinite'}
            aria-hidden
            className="pointer-events-none fixed inset-0"
        />
    );
};

export default BravaisCollection;
