import { useCallback, useDeferredValue, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { SongResult, StatusMessage } from '../../../types';
import type {
    LibraryArtistAlbum,
    LibraryArtistCapabilities,
    LibraryArtistResource,
    LibraryArtistSnapshot,
    LibraryArtistSurfaceActionId,
    LibraryArtistSurfaceState,
} from './artist.contract';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import type { LibraryPlaybackPort } from '../shared/ports.contract';
import type { LibraryArtistActionId, LibraryCatalogLinkHint, LibraryDeclaredActions } from '../suite/suite.contract';
import { artistAlbumLink, artistSongsCollection, filterArtistAlbums } from './artistModel';
import {
    artistSessionKey,
    resolveArtistCapabilities,
    resolveArtistSurfaceActions,
    resolveOfferedArtistActions,
} from './artistSurface';
import { isSongUnavailable } from '../../../services/onlineMusic/songAvailability';
import { addArtistTopSongsToQueue, selectQueueableTopSongs } from '../../../utils/artistTopSongsQueue';
import { useLibrarySessionQuery } from '../shared/useLibrarySessionQuery';
import { applyLocalArtistAlbumCoverOverrides } from '../collection/cover/localCollectionCover';
import { useLocalCollectionCoverUrls } from '../collection/cover/useLocalCollectionCoverUrls';

// src/library/core/artist/useArtistView.ts
// 歌手頁的檢視與語義動作（P4.2），網格與 TUI 共用：篩選詞讀寫瀏覽會話（換 suite 不丟），專輯按篩選只看名字，
// 熱門歌曲的可播放 / 可入隊集合，能力（core/artist/artistSurface 的純規則）與「宣告 ∩ 能力」，以及播放 / 入隊 /
// 範圍 / 重新載入 / 續頁 / 編輯 / 開啟專輯這些動作和命令面板 surface 的 getState / run。
// 快照由 suite 自己訂閱後交進來（網格拖拽時會暫存後臺分頁，這裡只讀它給的那一份）。回撥保持穩定，執行時讀最新的值。
// 本地歌手的專輯設了自定義封面的（core/collection/cover），albums 帶的是那張封面（與首頁、專輯頁同一張）。

const EMPTY_SONGS: SongResult[] = [];
const EMPTY_ALBUMS: LibraryArtistAlbum[] = [];

type UseArtistViewParams = {
    collection: LibraryCollectionDescriptor;
    resource: LibraryArtistResource | null;
    snapshot: LibraryArtistSnapshot | null;
    playback: LibraryPlaybackPort;
    declaredActions: LibraryDeclaredActions;
    onEditEntity?: (entityId: string) => void;
    onOpenAlbum?: (albumId: number | string, album?: LibraryCatalogLinkHint, track?: SongResult) => void;
    /** 宿主壓入一層集合（「全部歌曲」）；沒給時 open-all-songs 不出現。 */
    onOpenCollection?: (collection: LibraryCollectionDescriptor) => void;
    /** 「加入熱門歌曲」的結果提示（應用的全域性提示通道）。 */
    setStatus: (message: StatusMessage) => void;
};

export type ArtistView = ReturnType<typeof useArtistView>;

export const useArtistView = ({
    collection,
    resource,
    snapshot,
    playback,
    declaredActions,
    onEditEntity,
    onOpenAlbum,
    onOpenCollection,
    setStatus,
}: UseArtistViewParams) => {
    const { t } = useTranslation();
    const sessionKey = artistSessionKey(collection, resource);
    const { query, setQuery, port: queryPort } = useLibrarySessionQuery(sessionKey);
    const deferredQuery = useDeferredValue(query);

    const topSongs = snapshot?.topSongs ?? EMPTY_SONGS;
    const snapshotAlbums = snapshot?.albums ?? EMPTY_ALBUMS;
    // 自定義封面蓋在資源派生出來的自動封面上：資源不必為換封面重新派生，所有 suite 的歌手頁都經這裡拿專輯。
    const coverOverrides = useLocalCollectionCoverUrls();
    const isLocalArtist = collection.source === 'local';
    const albums = useMemo(
        () => (isLocalArtist ? applyLocalArtistAlbumCoverOverrides(snapshotAlbums, coverOverrides) as LibraryArtistAlbum[] : snapshotAlbums),
        [coverOverrides, isLocalArtist, snapshotAlbums],
    );
    // 不可播放的熱門歌曲不進佇列（與歌單 / 專輯頁一致）；入隊還要按播放鍵去重。
    const playableTopSongs = useMemo(() => topSongs.filter(song => !isSongUnavailable(song)), [topSongs]);
    const queueableTopSongs = useMemo(() => selectQueueableTopSongs(topSongs), [topSongs]);
    const shownAlbums = useMemo(() => filterArtistAlbums(albums, deferredQuery), [albums, deferredQuery]);
    const linkSource = useMemo(() => ({
        source: collection.source,
        providerId: collection.source === 'online' ? collection.providerId : undefined,
    }), [collection]);

    const entityId = collection.source === 'local' ? collection.entityId : undefined;
    const canOpenCollection = Boolean(onOpenCollection);
    const capabilities: LibraryArtistCapabilities = useMemo(() => {
        const resolved = resolveArtistCapabilities({
            collection: { source: collection.source, entityId },
            snapshot,
            playableTopSongCount: playableTopSongs.length,
            queueableTopSongCount: queueableTopSongs.length,
        });
        // 宿主不給壓棧的口子時（直接掛元件、單測）沒有「全部歌曲」可去。
        return canOpenCollection
            ? resolved
            : { ...resolved, 'open-all-songs': { supported: false, enabled: false, pending: false, reason: 'unsupported' } };
    }, [canOpenCollection, collection.source, entityId, playableTopSongs.length, queueableTopSongs.length, snapshot]);
    const offered = useMemo(
        () => new Set(resolveOfferedArtistActions(declaredActions, capabilities)),
        [capabilities, declaredActions],
    );
    const offers = useCallback((action: LibraryArtistActionId) => offered.has(action), [offered]);

    const latest = useRef({ collection, snapshot, resource, playback, playableTopSongs, topSongs, entityId, onEditEntity, onOpenAlbum, onOpenCollection, setStatus, t, linkSource });
    latest.current = { collection, snapshot, resource, playback, playableTopSongs, topSongs, entityId, onEditEntity, onOpenAlbum, onOpenCollection, setStatus, t, linkSource };

    const actions = useMemo(() => ({
        /** 播放這首，以可播放的熱門歌曲為佇列。 */
        playSong: (song: SongResult) => latest.current.playback.playTrack(song, latest.current.playableTopSongs),
        enqueueSong: (song: SongResult) => latest.current.playback.enqueueTrack(song),
        /** 從第一首起播放全部可播放的熱門歌曲。 */
        playScope: () => {
            const songs = latest.current.playableTopSongs;
            if (songs.length > 0) latest.current.playback.playAll(songs);
        },
        /** 隨機播放可播放的熱門歌曲：打亂後成為佇列（宿主負責打亂）。 */
        shuffleScope: () => {
            const songs = latest.current.playableTopSongs;
            if (songs.length > 0) latest.current.playback.playAll(songs, { shuffle: true });
        },
        /** 靜默整批入隊熱門歌曲，歌手頁自己報佇列實際收下的條數；返回那個條數。 */
        enqueueScope: (): number => addArtistTopSongsToQueue({
            songs: latest.current.topSongs,
            addAllToQueue: latest.current.playback.enqueueAll,
            setStatus: latest.current.setStatus,
            t: latest.current.t,
        }),
        reload: () => latest.current.resource?.reload(),
        retryAlbums: () => latest.current.resource?.retryAlbums(),
        editEntity: () => {
            const { entityId: id, onEditEntity: edit } = latest.current;
            if (id && edit) edit(id);
        },
        /** 開啟一張專輯：連結提示帶上歌手頁的來源與 provider（artistAlbumLink，與網格專輯卡帶的同一份）。 */
        openAlbum: (album: LibraryArtistAlbum) => {
            const link = artistAlbumLink(album, latest.current.linkSource);
            latest.current.onOpenAlbum?.(link.id, link);
        },
        /** 開啟這位歌手的「全部歌曲」（線上集合，宿主壓棧）；詳情沒到或不是線上歌手時什麼都不做。 */
        openAllSongs: () => {
            const { collection: current, snapshot: shot, onOpenCollection: open, t: translate } = latest.current;
            if (!open || shot?.status !== 'ready' || !shot.detail) return;
            const artistName = shot.detail.name || current.name;
            const target = artistSongsCollection(current, shot.detail, translate('artistGrid.allSongsCollectionName', { artistName }));
            if (target) open(target);
        },
    }), []);

    const isFilterActive = query.trim().length > 0;
    const surfaceState = (): LibraryArtistSurfaceState => ({
        artistKey: sessionKey,
        availableActions: resolveArtistSurfaceActions(capabilities, declaredActions),
        playableTopSongCount: playableTopSongs.length,
        queueableTopSongCount: queueableTopSongs.length,
        albumCount: albums.length,
        shownAlbumCount: shownAlbums.length,
        isFilterActive,
    });
    /** 命令面板執行一個動作：不在此刻可用的動作裡就拒絕（固定位、過期的面板都可能走到這裡）。 */
    const runSurface = (action: LibraryArtistSurfaceActionId): boolean => {
        if (!surfaceState().availableActions.includes(action)) return false;
        switch (action) {
            case 'play-top-songs': actions.playScope(); return true;
            case 'shuffle-top-songs': actions.shuffleScope(); return true;
            case 'enqueue-top-songs': actions.enqueueScope(); return true;
            case 'reload': actions.reload(); return true;
            case 'retry-albums': actions.retryAlbums(); return true;
            case 'edit-entity': actions.editEntity(); return true;
            case 'open-all-songs': actions.openAllSongs(); return true;
            default: return false;
        }
    };

    return {
        sessionKey,
        query,
        setQuery,
        queryPort,
        topSongs,
        playableTopSongs,
        queueableTopSongs,
        albums,
        shownAlbums,
        isFilterActive,
        capabilities,
        offers,
        actions,
        surfaceState,
        runSurface,
    };
};
