import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
    getActiveGridViewCollection,
    subscribeCollectionPop,
    useCollectionNavigationStore,
    type CollectionNavigationSnapshot,
} from '../../stores/useCollectionNavigationStore';
import { LocalSong, SongResult, UnifiedSong } from '../../types';
import type { FoliaPlaylist } from '../../types/foliaPlaylist';
import { getFoliaEntryLocalSongId, getFoliaPlaylistLocalSongIds } from '../../utils/foliaPlaylistEntries';
import { getNavidromeConfig, navidromeApi } from '../../services/navidromeService';
import { getLocalCoverAssetUrl } from '../../services/localCoverAssetUrl';
import { notifyLocalSongsPatched } from '../../services/localMusicEvents';
import {
    collectionKey,
    GridViewCollectionDescriptor,
    LocalGridViewCollectionDescriptor,
    isLocalGridViewCollection,
    isNavidromeGridViewCollection,
    refreshLocalGridViewCollection,
    resolveFoliaPlaylistTracks,
    resolveLocalAlbumArtistDisplay,
    resolveLocalGridViewTracks,
} from '../../components/app/home/gridViewCollectionAdapters';
import { createLibraryPlaybackPort } from './createLibraryPlaybackPort';
import { createLibraryMutationPort } from './createLibraryMutationPort';
import { useCollectionResource } from '../core/collection/resource/useCollectionResource';
import { useCollectionMutations } from '../core/collection/mutations/useCollectionMutations';
import { useArtistResource } from '../core/artist/useArtistResource';
import type { LibraryLocalCatalogSnapshot } from '../core/home/home.contract';
import { LocalLibraryEntityPanel } from '../../components/modal/LocalLibraryEntityPanel';
import { LocalFolderSongInfoPanel } from '../../components/modal/LocalFolderSongInfoPanel';
import { LocalSongMetadataMatchDialog } from '../../components/modal/LocalSongMetadataMatchDialog';
import { useScratchpadStore } from '../../stores/useScratchpadStore';
import { useFoliaPlaylistContent } from '../../stores/useFoliaPlaylistsStore';
import { getFoliaPlaylist } from '../../services/foliaPlaylist/foliaPlaylistService';
import LocalCollectionCoverDialog from '../../components/local-collection-cover/LocalCollectionCoverDialog';
import { COVER_PICK_THUMBNAIL_SIZE } from '../../components/local-collection-cover/LocalCollectionCoverSongPicks';
import FoliaPlaylistOrderEditor from '../../components/folia-playlist-order/FoliaPlaylistOrderEditor';
import FoliaPlaylistDialogsHost from '../../components/folia-playlists/FoliaPlaylistDialogsHost';
import { describeFoliaProvenance } from '../../components/folia-playlists/foliaTransferText';
import {
    buildFoliaPlaylistCoverSongs,
    resolveLocalCollectionCover,
    resolveLocalCollectionTrackCover,
} from '../core/collection/cover/localCollectionCover';
import { LIST_ROW_COVER_SIZE } from '../../services/playbackAdapters';
import { useLocalCollectionCoverUrls } from '../core/collection/cover/useLocalCollectionCoverUrls';
import { followEntityRedirect } from '../../utils/localLibraryIndex';
import { buildLocalCatalogIndex, resolveLocalCatalogLink } from '../core/shared/localCatalogLinks';
import { resolveSongCatalogRef } from '../../services/onlineMusic/catalogRefs';
import { getSongCoverUrl } from '../../services/onlineMusic/songMetadata';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import { useThemeSettingsStore } from '../../stores/useThemeSettingsStore';
import { useAppViewStore } from '../../stores/useAppViewStore';
import { countRender } from '../../dev/renderCount';
import { useLibraryBackdrop } from './useLibraryBackdrop';
import { useLibrarySuiteStore } from '../core/suite/useLibrarySuiteStore';
import { useLibraryBrowseSessionStore } from '../core/shared/useLibraryBrowseSessionStore';
import type { LibraryNavigationContext, LibrarySurfaceId } from '../core/suite/suite.contract';
import {
    forgetLibraryLayouts,
    hasLibrarySuiteChoice,
    listLibrarySuiteOverlays,
    resolveLibraryStage,
    resolveLibrarySurface,
} from '../registry';
import { resolveLibraryLayerPresentation } from '../core/suite/libraryStage';
import { projectNavigationTrail, resolveCollectionPush } from '../core/collection/collectionNavigation';
import { LIBRARY_HOME_SESSION_KEY } from './librarySuiteChoice';
import LibrarySuiteStageSlot from './LibrarySuiteStageSlot';

// src/library/app/GridViewOverlayHost.tsx
// Hosts the GridView overlay outside Grid3D so it can be opened/restored independently.
// R3 起集合層與歌手頁經 registry 解析：當前選中的 suite 實現了就由它渲染，否則回退預設 suite（grid）。
// 宿主只交出契約裡的輸入（core/suite/suite.contract）；網格專屬的轉場（移形換影的入場計劃、返回時的測量、
// 常駐的轉場層）由網格 entry 的 transitions 提供，宿主不再直接 import 任何 suite。
// B1 起還掛生效 suite 的常駐舞臺（manifest 的 stage，見 LibrarySuiteStageSlot）：當前層歸帶 stage 的 suite 時
// 不墊背景板、不藏首頁（規則在 core/suite/libraryStage）；grid / TUI 沒有 stage，行為不變。
//
// 返回的語義（P4.5，同一個手勢在每套 suite 裡含義相同）：
// - 返回按鈕 = 完成（onDone）：清掉這一層的瀏覽會話，讓每套 suite 忘掉這一層的佈局記錄，再返回；
// - Escape 與瀏覽器後退 = 離開但保留（onBack / popstate）。
// 兩條返回路徑都只讓渲染這一層的 suite 跑一次 beforeBack：應用內返回在這裡先跑，再走歷史後退；瀏覽器後退
// 不經過這裡，由導航 store 在 popstate 彈棧之前通知（subscribeCollectionPop），介面那時還是返回前的樣子。
// N1 起「進入的正好是上一層」（歌手 ↔ 專輯來回點，折成一次返回）與麵包屑跳層（onPopTo）也是彈棧：導航層走瀏覽器
// 歷史退回，beforeBack 同樣由彈棧通知跑一次；這兩條路徑在宿主這裡都不跑 beforePush / beforeBack。

// suite 的切換浮層：懶載入、且只在 DEV 下引用，生產包不受影響（生產建置裡也只有一套 suite）。
const DevLibraryRendererSwitch = import.meta.env.DEV ? React.lazy(() => import('./DevLibraryRendererSwitch')) : null;
const HAS_SUITE_CHOICE = hasLibrarySuiteChoice();
/** 在首頁上切 suite 時交給 switchLibrarySuite 的會話 key（首頁沒有集合瀏覽會話，沖刷什麼都不做）。 */
const HOME_SUITE_SESSION_KEY = LIBRARY_HOME_SESSION_KEY;
// 聲明瞭轉場層的 suite：常駐渲染，只有當前負責集合層的那套收到 enabled。
const SUITE_OVERLAYS = listLibrarySuiteOverlays();

/** 導航快照 → 交給 suite 的導航上下文（轉場鉤子與 stage 共用一種形狀；B11 起帶上每一層的麵包屑）。 */
const toNavigationContext = (snapshot: CollectionNavigationSnapshot | null): LibraryNavigationContext => {
    const depth = snapshot?.stack.length ?? 0;
    return {
        depth,
        origin: snapshot?.origin ?? null,
        activeType: snapshot?.stack[depth - 1]?.type ?? null,
        trail: projectNavigationTrail(snapshot),
    };
};

/** 導航發生之前的棧狀態，交給 suite 的轉場鉤子。 */
const readNavigationContext = (): LibraryNavigationContext => (
    toNavigationContext(useCollectionNavigationStore.getState().snapshot)
);

type GridViewOverlayHostProps = {
    surfaceProps: HomeSurfaceProps;
    onOpenCollection: (collection: GridViewCollectionDescriptor) => void;
    onPushCollection: (collection: GridViewCollectionDescriptor) => void;
    /** 跳到導航棧第 depth 層（保留的層數，0 為整個關掉）；交給 surface 的 onPopTo。 */
    onPopCollectionTo: (depth: number) => void;
    onBackCollection: () => void;
    isInteractive?: boolean;
    children: (
        openGridView: (collection: GridViewCollectionDescriptor) => void,
        isHomeGridInteractive: boolean,
    ) => React.ReactNode;
};

// How long the home surface stays shown under a collection page that opens: longer than the
// page's own fade to opaque (0.3s), which is what covers it.
const HOME_HIDDEN_AFTER_SECONDS = 0.45;

const getPersistentCoverUrl = (url?: string) => (
    url && !url.startsWith('blob:') ? url : undefined
);

const resolveLocalCollectionCoverUrlFromTracks = (
    tracks: UnifiedSong[],
    localSongs: LocalSong[],
): string | undefined => {
    const songsById = new Map(localSongs.map(song => [song.id, song]));
    const songs = tracks
        .map(track => track.localRef ? songsById.get(track.localRef.songId) : undefined)
        .filter((song): song is LocalSong => Boolean(song))
        .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    const preferredSong = songs.find(song => {
        if (song.libraryCover && getLocalCoverAssetUrl(song.libraryCover.assetId)) return true;
        const hasEmbeddedCover = Boolean(getLocalCoverAssetUrl(song.localCoverAssetId));
        if (song.useOnlineCover) {
            return song.onlineMetadata?.coverUrl || hasEmbeddedCover;
        }
        return hasEmbeddedCover || song.onlineMetadata?.coverUrl;
    });

    if (!preferredSong) {
        // 沒有帶封面的本地歌（Folia 聚合歌單裡全是別的來源的歌時）：用第一首帶封面的條目的那張。
        return tracks.flatMap(track => (track.localRef ? [] : getSongCoverUrl(track) || []))[0];
    }

    const libraryCover = getLocalCoverAssetUrl(preferredSong.libraryCover?.assetId, 512);
    if (libraryCover) return libraryCover;
    if (preferredSong.useOnlineCover && preferredSong.onlineMetadata?.coverUrl) {
        return preferredSong.onlineMetadata.coverUrl;
    }

    const localCoverUrl = getLocalCoverAssetUrl(preferredSong.localCoverAssetId, 512);
    if (localCoverUrl) return localCoverUrl;

    return preferredSong.onlineMetadata?.coverUrl;
};

const resolveLiveLocalCollection = (
    collection: LocalGridViewCollectionDescriptor,
    surfaceProps: HomeSurfaceProps,
    catalog: LibraryLocalCatalogSnapshot,
    t: TFunction,
    language: string,
    /** 這張歌單讀出來的全部條目（開啟著的那一張）；還沒讀到是 null，這時先用摘要裡有的。 */
    content: FoliaPlaylist | null,
): LocalGridViewCollectionDescriptor | null => {
    if (!collection.playlistId) {
        return refreshLocalGridViewCollection(
            collection,
            surfaceProps.localSongs,
            catalog.ready ? catalog : undefined,
        );
    }

    const playlist = surfaceProps.localPlaylists.find(item => item.id === collection.playlistId);
    if (!playlist) {
        return null;
    }

    // songIds 只是歌單裡的本地歌（自定義封面對話方塊、自動封面用）；歌單本身混著各個來源，首數按全部條目算。
    // 條目讀到之前用摘要裡記著的那一小段本地歌和條目數。
    const loaded = content?.id === playlist.id ? content : null;
    const validSongIds = new Set(surfaceProps.localSongs.map(song => song.id));
    const localSongIds = loaded ? getFoliaPlaylistLocalSongIds(loaded) : playlist.coverLocalSongIds ?? [];
    const songIds = localSongIds.filter(songId => validSongIds.has(songId));

    return {
        ...collection,
        name: playlist.name,
        songIds,
        trackCount: (loaded ? loaded.entries.length : playlist.entryCount) - (localSongIds.length - songIds.length),
        isVirtual: playlist.isFavorite,
        // 轉存來的歌單在詳情裡寫明出處（來自哪張、上次更新時間、現在改由誰播放）。
        ...(playlist.origin ? { description: describeFoliaProvenance(playlist.origin, t, language) } : {}),
    };
};

const GridViewOverlayHost: React.FC<GridViewOverlayHostProps> = ({
    surfaceProps,
    onOpenCollection,
    onPushCollection,
    onPopCollectionTo,
    onBackCollection,
    isInteractive = true,
    children,
}) => {
    countRender('GridViewOverlayHost');
    const { t, i18n } = useTranslation();
    const collectionSnapshot = useCollectionNavigationStore(state => state.snapshot);
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const localLibraryCatalog = surfaceProps.localLibraryCatalog;
    const selectedCollection = getActiveGridViewCollection(collectionSnapshot);
    const suiteId = useLibrarySuiteStore(state => state.suite);
    // 集合層與歌手頁都由選中的 suite 渲染（它沒實現那個 surface 時回退網格；P4.3 起 TUI 也實現了歌手頁）。
    const collectionSurface = resolveLibrarySurface('collection', suiteId);
    const artistSurface = resolveLibrarySurface('artist', suiteId);
    // 轉場屬於渲染集合層的那套 suite：已經開啟的看它所在的 surface；還在首頁時看「將要開啟的集合」由誰渲染
    // （選中 TUI 時，首頁卡片點開的集合是 TUI，不該起飛移形換影）。
    const transitionSurface: LibrarySurfaceId = selectedCollection?.type === 'artist' ? 'artist' : 'collection';
    const transitionOwner = transitionSurface === 'artist' ? artistSurface : collectionSurface;
    // 背景板和轉場啟用狀態由實際渲染這一層的 suite 解析；未宣告背景板時使用中性淡入淡出。
    const backdrop = useLibraryBackdrop(transitionOwner.transitions?.backdrop);
    const activeTransitions = backdrop.enabled ? transitionOwner.transitions : undefined;
    // 生效 suite 的 stage（B1；grid / TUI 沒有，未知 id 回退 grid 也沒有）。當前層由帶 stage 的 suite 渲染時，
    // 畫面歸 stage：不墊背景板、不藏首頁。當前層回退到 grid 時與沒有 stage 一樣。
    const stage = resolveLibraryStage(suiteId);
    const layerPresentation = resolveLibraryLayerPresentation({
        hasOpenLayer: Boolean(selectedCollection),
        stageSuiteId: stage?.suiteId ?? null,
        layerSuiteId: transitionOwner.suiteId,
    });
    const stageNavigation = useMemo(() => toNavigationContext(collectionSnapshot), [collectionSnapshot]);
    // What is under a page: the home grid and the Explore page (`children`). Home put up while
    // the poster wall is being left for a page has that page over it from its first frame, and
    // is left for the wall again: they are not mounted for it, until a page closes onto the
    // home screen itself. Asked of the moment this host is put up, and of no page: put up
    // later (the app is back from the player), it mounts them under whatever page it has. (A
    // flight back to the wall keeps this host for a moment in the wall's view, with no page:
    // what is not mounted is not mounted for that either.)
    const isHomeView = useAppViewStore(state => state.view === 'home');
    const [isSurfaceMounted, setIsSurfaceMounted] = useState(() => (
        !selectedCollection || !useAppViewStore.getState().isLatticeLeftForPage
    ));
    if (!isSurfaceMounted && !selectedCollection && isHomeView) {
        setIsSurfaceMounted(true);
    }
    // In the wall's view this host is up only for a flight back to the wall. Where the home grid
    // is mounted under that page (the host was put up anew, back from the player), it stays
    // hidden once the page is gone: the wall fades in over the page, not over the home screen.
    // (A suite with a stage draws the wall's handoff itself, and is left as it is.)
    const isWallView = useAppViewStore(state => state.view === 'lattice');
    const isSurfaceHidden = layerPresentation.hideHome || (isWallView && !stage);
    const isSurfaceCovered = Boolean(selectedCollection) || (isWallView && !stage);
    const [resolvedLocalCollectionCoverUrl, setResolvedLocalCollectionCoverUrl] = useState<string | undefined>(undefined);
    const [navidromePlaylistItems, setNavidromePlaylistItems] = useState<Array<{ id: string | number; name: string; description?: string; }>>([]);
    const [editingEntityId, setEditingEntityId] = useState<string | null>(null);
    const [orderingPlaylist, setOrderingPlaylist] = useState<FoliaPlaylist | null>(null);
    const [organizingFolder, setOrganizingFolder] = useState<LocalGridViewCollectionDescriptor | null>(null);
    const [matchingSongId, setMatchingSongId] = useState<string | null>(null);
    const [coverEditingCollection, setCoverEditingCollection] = useState<LocalGridViewCollectionDescriptor | null>(null);
    // 本地集合的自定義封面（鍵 → URL）：蓋在下面由曲目推出來的自動封面上。
    const localCollectionCoverUrls = useLocalCollectionCoverUrls();
    const selectedCollectionKey = collectionKey(selectedCollection);
    // 開啟著的是一張 Folia 聚合歌單：它的條目這時才讀（摘要常駐，條目不常駐），關掉就放掉。
    const openPlaylistId = selectedCollection && isLocalGridViewCollection(selectedCollection) ? selectedCollection.playlistId ?? null : null;
    const { playlist: openPlaylist, isLoaded: isOpenPlaylistLoaded, isFailed: isOpenPlaylistFailed } = useFoliaPlaylistContent(openPlaylistId);
    const refreshedSelectedCollection = useMemo(() => {
        if (!selectedCollection || !isLocalGridViewCollection(selectedCollection)) {
            if (selectedCollection?.source !== 'online') return selectedCollection;

            const refreshed = surfaceProps.playlists.find(collection => (
                collection.providerId === selectedCollection.providerId
                && String(collection.id) === String(selectedCollection.id)
            ));
            return refreshed
                ? { ...selectedCollection, ...refreshed, source: 'online' as const, providerId: selectedCollection.providerId }
                : selectedCollection;
        }

        return resolveLiveLocalCollection(selectedCollection, surfaceProps, localLibraryCatalog, t, i18n.language, openPlaylist);
    }, [surfaceProps.localPlaylists, surfaceProps.localSongs, surfaceProps.playlists, localLibraryCatalog, selectedCollection, t, i18n.language, openPlaylist]);
    // Navidrome 歌單的名字以重新整理過的歌單列表為準：改名之後 refreshNavidromePlaylists 帶回新名字，
    // 不必就地改寫導航棧裡的描述（巢狀返回再進來也還是新名字）。單獨一層 memo：別的來源不隨歌單列表換新物件
    // （本地集合的 effect 會清空這個列表，放進同一個 memo 會互相觸發）。
    const liveSelectedCollection = useMemo(() => {
        const collection = refreshedSelectedCollection;
        if (collection?.source !== 'navidrome' || collection.type !== 'playlist') return collection;
        const listed = navidromePlaylistItems.find(item => String(item.id) === String(collection.id));
        return listed && listed.name !== collection.name ? { ...collection, name: listed.name } : collection;
    }, [navidromePlaylistItems, refreshedSelectedCollection]);
    const displaySelectedCollection = useMemo(() => {
        if (!liveSelectedCollection) {
            return null;
        }

        if (!isLocalGridViewCollection(liveSelectedCollection)) {
            return liveSelectedCollection;
        }

        // 設了自定義封面就用它（固定不變）；否則是由曲目推出來的自動封面。自動封面另外帶著，畫曲目的地方
        // （Bravais 的專輯牆）用它：集合封面不影響集合裡的歌。（自定義封面是 blob: 地址，getPersistentCoverUrl
        // 不會把導航棧裡帶著的那張當成自動封面。）
        const automaticCoverUrl = resolvedLocalCollectionCoverUrl || getPersistentCoverUrl(liveSelectedCollection.coverUrl);
        const coverUrl = resolveLocalCollectionCover(liveSelectedCollection, automaticCoverUrl, localCollectionCoverUrls);
        const trackCoverUrl = resolveLocalCollectionTrackCover(
            liveSelectedCollection,
            automaticCoverUrl,
            localLibraryCatalog.albumCoverOf,
            LIST_ROW_COVER_SIZE,
        );

        return {
            ...liveSelectedCollection,
            coverUrl,
            automaticCoverUrl: trackCoverUrl ?? null,
        };
    }, [liveSelectedCollection, localCollectionCoverUrls, localLibraryCatalog.albumCoverOf, resolvedLocalCollectionCoverUrl]);

    // 本地集合的曲目在渲染期算好：放在 effect 裡的話，新開啟的網格第一幀會帶著上一個集合的曲目。
    // Folia 聚合歌單（描述帶 playlistId）的曲目是歌單的全部條目，混著各個來源；別的本地集合按 songIds 從曲庫裡取。
    const localTracks = useMemo(() => {
        if (!liveSelectedCollection || !isLocalGridViewCollection(liveSelectedCollection)) return undefined;
        if (liveSelectedCollection.playlistId) {
            // 條目還在讀（或這一份是上一張歌單的）：先是空的，讀到了再換上。
            const playlist = openPlaylist?.id === liveSelectedCollection.playlistId ? openPlaylist : null;
            return (playlist ? resolveFoliaPlaylistTracks(playlist, surfaceProps.localSongs, localLibraryCatalog) : []) as UnifiedSong[];
        }
        return resolveLocalGridViewTracks(liveSelectedCollection, surfaceProps.localSongs, localLibraryCatalog) as UnifiedSong[];
    }, [liveSelectedCollection, localLibraryCatalog, openPlaylist, surfaceProps.localSongs]);
    // 宿主持有集合資源，網格（以及別的 renderer）只訂閱它：切換 renderer 不會重新請求。
    // 宿主自己不訂閱快照，所以分頁到達不會讓首頁這棵大樹重渲染。歌手頁同理，見下面的 artistResource。
    const collectionResource = useCollectionResource({
        descriptor: liveSelectedCollection && liveSelectedCollection.type !== 'artist' ? liveSelectedCollection : null,
        currentUserId: surfaceProps.user?.id,
        localTracks,
        // Folia 歌單的條目還沒讀到：資源是載入中，不是「就緒的空歌單」（讀失敗了就不再等，按空的顯示，錯誤在日誌裡）。
        localTracksLoading: Boolean(liveSelectedCollection && isLocalGridViewCollection(liveSelectedCollection) && liveSelectedCollection.playlistId)
            && !isOpenPlaylistLoaded && !isOpenPlaylistFailed,
    });
    // 歌手資源：宿主按導航棧裡那一層的 collectionKey 持有（本地描述的 id 會在 catalog 就緒後改寫，不拿它算 key），
    // 本地歌手由宿主這一份 catalog 派生（歌手頁不再自帶第二個 catalog 例項）。宿主同樣不訂閱它的快照。
    const artistLocalLibrary = useMemo(() => ({
        catalog: localLibraryCatalog,
        songs: surfaceProps.localSongs,
    }), [localLibraryCatalog, surfaceProps.localSongs]);
    const isArtistSelected = selectedCollection?.type === 'artist';
    const artistResource = useArtistResource({
        key: isArtistSelected ? selectedCollectionKey : null,
        descriptor: isArtistSelected ? liveSelectedCollection : null,
        local: artistLocalLibrary,
    });
    // 播放與入隊的語義集中在端口裡，網格與別的 renderer 共用。
    // A collection page of tracks: what is played from it is said to be started there (the
    // navigation's descriptor of the page on show), so that "locate the playing song" knows
    // which page to come back to. An artist's page is no such page.
    const playbackPort = useMemo(() => createLibraryPlaybackPort(
        selectedCollection && selectedCollection.type !== 'artist'
            ? {
                ...surfaceProps,
                onPlaySong: (track, queue) => surfaceProps.onPlaySong(track, queue, false, selectedCollection),
                onPlayAll: surfaceProps.onPlayAll && ((songs, _from, options) => surfaceProps.onPlayAll?.(songs, selectedCollection, options)),
            }
            : surfaceProps,
    ), [selectedCollection, surfaceProps]);

    const openGridView = useCallback((collection: GridViewCollectionDescriptor) => {
        onOpenCollection(collection);
    }, [onOpenCollection]);

    // 壓棧 / 返回之前先讓負責集合層的 suite 安排轉場（網格：級聯入場計劃、反向移形換影，原先寫在這裡的
    // 兩段邏輯原樣搬進了 suites/grid/transitions/gridHostTransitions）。
    // 只有真的壓棧才安排入場：要進入的正好是上一層時（N1 摺疊緊鄰往返）是一次返回，反向轉場由彈棧通知跑；
    // 就是當前這一層時什麼都不發生，也不該留下一個沒人用的入場計劃。
    const handlePushCollection = useCallback((col: GridViewCollectionDescriptor) => {
        const decision = resolveCollectionPush(useCollectionNavigationStore.getState().snapshot, col);
        if (decision.kind === 'push') {
            activeTransitions?.beforePush?.(readNavigationContext());
        }
        onPushCollection(col);
    }, [activeTransitions, onPushCollection]);

    // 應用內返回已經跑過 beforeBack 的那次彈棧（彈棧前的快照）：隨後 history.back() 的 popstate 再通知時認出它、不重跑。
    // 快照每次導航都是新物件，按引用比較；沒等來通知（例如返回被忽略）也無妨，下一次彈棧的快照不會是它。
    const armedBackRef = useRef<CollectionNavigationSnapshot | null>(null);
    const handleBackCollection = useCallback(() => {
        activeTransitions?.beforeBack?.(readNavigationContext());
        armedBackRef.current = useCollectionNavigationStore.getState().snapshot;
        onBackCollection();
    }, [activeTransitions, onBackCollection]);

    // 瀏覽器後退（popstate 直接恢復歷史裡的棧，不經過上面的 handleBackCollection）：在 store 變化之前跑同一個
    // beforeBack，網格的反向移形換影與卡片散開和應用內返回一樣出現。
    const activeTransitionsRef = useRef(activeTransitions);
    activeTransitionsRef.current = activeTransitions;
    useEffect(() => subscribeCollectionPop((from) => {
        const armed = armedBackRef.current;
        armedBackRef.current = null;
        if (armed === from) return;
        activeTransitionsRef.current?.beforeBack?.(readNavigationContext());
    }), []);

    useEffect(() => {
        if (
            localLibraryCatalog.ready &&
            selectedCollection &&
            isLocalGridViewCollection(selectedCollection) &&
            selectedCollection.entityId &&
            liveSelectedCollection &&
            isLocalGridViewCollection(liveSelectedCollection) &&
            liveSelectedCollection.trackCount === 0
        ) {
            handleBackCollection();
        }
    }, [handleBackCollection, liveSelectedCollection, localLibraryCatalog.ready, selectedCollection]);

    const showCatalogUnavailable = useCallback(() => {
        surfaceProps.onStatusMessage?.({ type: 'error', text: t('search.catalogUnavailable') });
    }, [surfaceProps, t]);

    const handlePushAlbumCollection = useCallback(async (
        albumId: number | string,
        album?: any,
        track?: SongResult,
    ) => {
        if (!selectedCollection) return;

        const source = selectedCollection.source;
        const albumName = album?.name || '';
        const albumCoverUrl = album?.coverUrl;
        // 點的是當前正在看的這張專輯時直接返回：不必再去解析 catalog（線上路徑會發請求，
        // 解析失敗還會彈「目錄不可用」，而使用者只是點了自己在看的那張專輯）。解析之後再比一次
        // 由 store 的 push 兜底 —— 那條才是所有分支都繞不過的不變式。
        if (selectedCollection.type === 'album' && String(selectedCollection.id) === String(albumId)) {
            return;
        }
        if (source === 'online') {
            let resolvedAlbumId = albumId;
            if (track) {
                try {
                    const ref = await resolveSongCatalogRef(track as UnifiedSong, 'album', {
                        id: albumId,
                        name: albumName,
                        coverUrl: albumCoverUrl,
                        catalogRef: album?.catalogRef,
                    });
                    if (!ref) {
                        showCatalogUnavailable();
                        return;
                    }
                    resolvedAlbumId = ref.id;
                } catch (error) {
                    console.warn('[CatalogNavigation] Failed to resolve nested album:', error);
                    showCatalogUnavailable();
                    return;
                }
            }
            handlePushCollection({
                ...(album && typeof album === 'object' ? album : {}),
                source: 'online',
                providerId: selectedCollection.providerId,
                id: resolvedAlbumId,
                name: albumName,
                type: 'album',
                coverUrl: albumCoverUrl,
            });
        } else if (source === 'navidrome') {
            handlePushCollection({
                source: 'navidrome',
                id: String(albumId),
                name: albumName,
                type: 'album',
                coverUrl: albumCoverUrl,
            });
        } else if (source === 'local') {
            const catalogIndex = buildLocalCatalogIndex(localLibraryCatalog);
            const link = resolveLocalCatalogLink(localLibraryCatalog, surfaceProps.localSongs, {
                kind: 'album',
                entityId: String(albumId),
                name: album?.name,
            }, catalogIndex);
            if (!link) return;
            const localAlbumEntity = link.entity;
            const selectedAlbumSourceId = selectedCollection.entityId
                || (selectedCollection.type === 'album' ? String(selectedCollection.id) : undefined);
            const selectedAlbumEntityId = selectedAlbumSourceId
                ? followEntityRedirect(selectedAlbumSourceId, catalogIndex.entitiesById)
                : undefined;
            if (selectedCollection.type === 'album' && selectedAlbumEntityId === localAlbumEntity.id) {
                return;
            }
            const localAlbumName = localAlbumEntity.displayName;
            const localCoverUrl = albumCoverUrl;
            const albumSongs = link.songs;
            const albumArtist = resolveLocalAlbumArtistDisplay(
                albumSongs.map(song => song.id),
                localLibraryCatalog,
            );
            handlePushCollection({
                source: 'local',
                id: localAlbumEntity.id,
                entityId: localAlbumEntity.id,
                name: localAlbumName,
                type: 'album',
                coverUrl: localCoverUrl,
                description: albumArtist,
                albumArtist,
                songIds: albumSongs.map(song => song.id),
            });
        }
    }, [handlePushCollection, surfaceProps.localSongs, localLibraryCatalog, selectedCollection, showCatalogUnavailable]);

    const handlePushArtistCollection = useCallback(async (
        artistId: number | string,
        artist?: any,
        track?: SongResult,
    ) => {
        if (!selectedCollection) return;

        const source = selectedCollection.source;
        const artistName = artist?.name || String(artistId);
        // 同上：歌手頁的曲目卡片帶著同一張歌手的入口，點它不該再壓一層同樣的歌手頁。
        if (selectedCollection.type === 'artist' && String(selectedCollection.id) === String(artistId)) {
            return;
        }
        if (source === 'online') {
            let resolvedArtistId = artistId;
            if (track) {
                try {
                    const ref = await resolveSongCatalogRef(track as UnifiedSong, 'artist', {
                        id: artistId,
                        name: artistName,
                        catalogRef: artist?.catalogRef,
                    });
                    if (!ref) {
                        showCatalogUnavailable();
                        return;
                    }
                    resolvedArtistId = ref.id;
                } catch (error) {
                    console.warn('[CatalogNavigation] Failed to resolve nested artist:', error);
                    showCatalogUnavailable();
                    return;
                }
            }
            handlePushCollection({
                source: 'online',
                providerId: selectedCollection.providerId,
                id: resolvedArtistId,
                name: artistName,
                type: 'artist',
            });
            return;
        }
        if (source === 'navidrome') {
            handlePushCollection({
                source: 'navidrome',
                id: String(artistId),
                name: artistName,
                type: 'artist',
            });
            return;
        }

        const link = resolveLocalCatalogLink(localLibraryCatalog, surfaceProps.localSongs, {
            kind: 'artist',
            entityId: String(artistId),
            name: artistName,
        });
        if (!link) return;
        const artistEntity = link.entity;
        const artistSongs = link.songs;
        handlePushCollection({
            source: 'local',
            id: artistEntity.id,
            entityId: artistEntity.id,
            name: artistEntity.displayName,
            type: 'artist',
            songIds: artistSongs.map(song => song.id),
        });
    }, [handlePushCollection, surfaceProps.localSongs, localLibraryCatalog, selectedCollection, showCatalogUnavailable]);

    useEffect(() => {
        if (!selectedCollection || !isLocalGridViewCollection(selectedCollection)) {
            setResolvedLocalCollectionCoverUrl(undefined);
        }
        if (!selectedCollection || selectedCollection.source === 'online') {
            setNavidromePlaylistItems([]);
        }
    }, [selectedCollectionKey]);

    useEffect(() => {
        if (!selectedCollection || !isLocalGridViewCollection(selectedCollection)) {
            return;
        }

        if (!liveSelectedCollection || !isLocalGridViewCollection(liveSelectedCollection)) {
            handleBackCollection();
            return;
        }

        // Folia 歌單的條目還沒讀到：曲目是空的不代表歌沒了，等讀到再判斷。
        if (liveSelectedCollection.playlistId && !(isOpenPlaylistLoaded && openPlaylist?.id === liveSelectedCollection.playlistId)) return;

        const resolvedTracks = localTracks ?? [];
        if (liveSelectedCollection.songIds.length > 0 && resolvedTracks.length === 0) {
            handleBackCollection();
            return;
        }

        setNavidromePlaylistItems([]);
        setResolvedLocalCollectionCoverUrl(resolveLocalCollectionCoverUrlFromTracks(
            resolvedTracks,
            surfaceProps.localSongs,
        ));
    }, [
        handleBackCollection,
        surfaceProps.localSongs,
        liveSelectedCollection,
        localTracks,
        selectedCollection,
        isOpenPlaylistLoaded,
        openPlaylist,
    ]);

    const refreshNavidromePlaylists = useCallback(async () => {
        const config = getNavidromeConfig();
        if (!config) {
            setNavidromePlaylistItems([]);
            return;
        }

        const playlists = await navidromeApi.getPlaylists(config);
        setNavidromePlaylistItems(playlists.map(playlist => ({
            id: playlist.id,
            name: playlist.name,
            description: playlist.owner,
        })));
    }, []);

    useEffect(() => {
        if (selectedCollection && isNavidromeGridViewCollection(selectedCollection)) {
            void refreshNavidromePlaylists();
        }
    }, [refreshNavidromePlaylists, selectedCollection]);


    // 「完成」（任意 suite 的返回按鈕）：清掉這一層的瀏覽會話，讓每套 suite 忘掉這一層的佈局記錄，再返回。
    // 鍵與 suite 用的會話鍵一致：歌手頁是導航棧那一層的 collectionKey（= 歌手資源的 key），集合是顯示用描述的
    // collectionKey（本地集合在 catalog 就緒後可能換 id，兩個都清）。先清再返回：正在離開的 TUI 解除安裝時想寫回焦點，
    // 會被會話的「代」擋住（core/shared/useLibraryBrowseSessionStore）。
    const handleDoneCollection = useCallback(() => {
        const keys = new Set([selectedCollectionKey, collectionKey(displaySelectedCollection)].filter(Boolean));
        const sessions = useLibraryBrowseSessionStore.getState();
        keys.forEach(key => {
            forgetLibraryLayouts(key);
            sessions.clearSession(key);
        });
        handleBackCollection();
    }, [displaySelectedCollection, handleBackCollection, selectedCollectionKey]);

    // 來源動作（本地曲庫、Navidrome、對話方塊、賬戶重新整理）集中在變更端口裡，只交給變更控制器；
    // suite 不直接拿埠，所有變更都經控制器（能力判定、進行中標記與重複提交保護在那裡）。
    const mutationPort = useMemo(() => createLibraryMutationPort({
        surface: surfaceProps,
        t,
        dialogs: {
            editEntity: setEditingEntityId,
            editCover: setCoverEditingCollection,
            // 排序編輯器要這張歌單的全部條目：開啟時讀一次（編輯器按草稿開始時的順序核對，不跟著重讀）。
            reorderPlaylist: (playlist) => {
                void getFoliaPlaylist(playlist.id).then(content => setOrderingPlaylist(content)).catch((error: unknown) => {
                    console.error('[FoliaPlaylist] Failed to load a playlist for reordering', error);
                });
            },
            organizeFolder: setOrganizingFolder,
            matchSong: setMatchingSongId,
        },
        navidromePlaylists: navidromePlaylistItems,
        refreshNavidromePlaylists,
    }), [surfaceProps, t, navidromePlaylistItems, refreshNavidromePlaylists]);
    // 變更動作控制器：宿主按集合會話建立與釋放，自己不訂閱快照（不會因進行中的狀態重渲染首頁）。
    // 交給集合 surface：網格與 TUI 都訂閱它（換 suite 不重建，訂閱狀態、進行中的刪除都留在這裡）。
    const collectionMutations = useCollectionMutations({
        descriptor: liveSelectedCollection && liveSelectedCollection.type !== 'artist' ? liveSelectedCollection : null,
        resource: collectionResource,
        port: mutationPort,
        currentUserId: surfaceProps.user?.id,
    });
    const CollectionSurface = collectionSurface.component;
    const ArtistSurface = artistSurface.component;

    const editingEntity = editingEntityId
        ? localLibraryCatalog.entities.find(entity => entity.id === editingEntityId)
        : undefined;
    const editingEntityMemberIds = new Set(localLibraryCatalog.assignments
        .filter(assignment => editingEntity?.kind === 'artist'
            ? assignment.artistEntityIds.includes(editingEntity.id)
            : assignment.albumEntityId === editingEntity?.id)
        .map(assignment => assignment.songId));
    const editingEntitySongs = surfaceProps.localSongs.filter(song => editingEntityMemberIds.has(song.id));
    const organizingFolderSongs = organizingFolder
        ? organizingFolder.songIds
            .map(songId => surfaceProps.localSongs.find(song => song.id === songId))
            .filter((song): song is LocalSong => Boolean(song))
        : [];
    const matchingSong = matchingSongId
        ? surfaceProps.localSongs.find(song => song.id === matchingSongId)
        : undefined;
    // 本地實體、歌曲資訊、手動匹配這幾個彈窗和首頁層在同一個層疊上下文裡，蓋不過左邊的速記簿：開著時讓它藏起來。
    const isScratchpadCovered = Boolean(editingEntity || organizingFolder || matchingSong || orderingPlaylist);
    useEffect(() => {
        useScratchpadStore.getState().setCovered(isScratchpadCovered);
    }, [isScratchpadCovered]);
    useEffect(() => () => useScratchpadStore.getState().setCovered(false), []);

    // 封面對話方塊列的是集合此刻的歌（導航棧裡的描述可能落後於曲庫，取重新整理過的那一份）。
    const coverEditingTarget = coverEditingCollection && liveSelectedCollection
        && isLocalGridViewCollection(liveSelectedCollection)
        && collectionKey(liveSelectedCollection) === collectionKey(coverEditingCollection)
        ? liveSelectedCollection
        : coverEditingCollection;
    const coverEditingSongs = useMemo(() => {
        if (!coverEditingTarget) return [];
        const songsById = new Map(surfaceProps.localSongs.map(song => [song.id, song]));
        return coverEditingTarget.songIds
            .map(songId => songsById.get(songId))
            .filter((song): song is LocalSong => Boolean(song));
    }, [coverEditingTarget, surfaceProps.localSongs]);
    // Folia 聚合歌單的「用一首歌的封面」列全部條目（別的來源的歌用存著的快照裡的封面），不只是其中的本地歌。
    const coverEditingCoverSongs = useMemo(() => {
        // 封面對話方塊是從開啟著的歌單裡開的：條目用那一份。
        const playlist = coverEditingTarget?.playlistId && openPlaylist?.id === coverEditingTarget.playlistId ? openPlaylist : undefined;
        if (!playlist) return undefined;
        const songsById = new Map(surfaceProps.localSongs.map(song => [song.id, song]));
        return buildFoliaPlaylistCoverSongs(
            playlist.entries,
            entry => songsById.get(getFoliaEntryLocalSongId(entry) ?? ''),
            entry => getFoliaEntryLocalSongId(entry) !== null,
            song => getSongCoverUrl(song),
            getLocalCoverAssetUrl,
            COVER_PICK_THUMBNAIL_SIZE,
        );
    }, [coverEditingTarget, openPlaylist, surfaceProps.localSongs]);
    const matchingSongAssignment = matchingSongId
        ? localLibraryCatalog.assignments.find(assignment => assignment.songId === matchingSongId)
        : undefined;

    return (
        <>
            <div
                className="absolute inset-0"
                aria-hidden={isSurfaceCovered}
                style={{
                    visibility: isSurfaceHidden ? 'hidden' : 'visible',
                    // Hidden only once the page that opens has covered it. The home surface
                    // paints a tint and a blur over what the player draws behind it; taken
                    // away at the click, while the page was still see-through, they left that
                    // picture bare for the first frames, which showed as a flash.
                    transition: `visibility 0s linear ${selectedCollection ? HOME_HIDDEN_AFTER_SECONDS : 0}s`,
                    pointerEvents: isSurfaceCovered ? 'none' : 'auto',
                }}
            >
                {isSurfaceMounted && children(openGridView, isInteractive && !selectedCollection)}
            </div>
            {/* 生效 suite 的常駐舞臺：首頁之上、背景板與集合層之下；始終佔這個位置，開啟 / 關閉集合不重掛。 */}
            <LibrarySuiteStageSlot
                stage={stage}
                isInteractive={isInteractive}
                theme={surfaceProps.theme}
                isDaylight={isDaylight}
                navigation={stageNavigation}
                onBackToPlayer={surfaceProps.onBackToPlayer}
                onTogglePlayback={surfaceProps.onTogglePlayback}
                onEnterPlaybackView={surfaceProps.onEnterPlaybackView}
                onOpenLattice={surfaceProps.onOpenLattice}
            />
            <AnimatePresence initial={false}>
                {layerPresentation.showBackdrop && (
                    <motion.div
                        key="library-transition-backdrop"
                        data-library-backdrop=""
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={backdrop.exit
                            ? { opacity: 0, transition: backdrop.exit }
                            : { opacity: 0 }}
                        transition={backdrop.enter}
                        className="fixed inset-0 z-[49] pointer-events-none"
                        style={{ backgroundColor: 'var(--bg-color)' }}
                    />
                )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
                {displaySelectedCollection && (
                    // key 帶上實際渲染它的 suite：切換 suite 時集合層換一個例項；兩個都回退到網格的 suite 之間
                    // 切換（例如歌手頁）不重新掛載。Suspense 給 lazy 的 suite 元件用，即時元件不會掛起。
                    displaySelectedCollection.type === 'artist' ? (
                        <React.Suspense key={`${artistSurface.suiteId}:${selectedCollectionKey}`} fallback={null}>
                            <ArtistSurface
                                collection={displaySelectedCollection}
                                resource={artistResource}
                                playback={playbackPort}
                                theme={surfaceProps.theme}
                                isDaylight={isDaylight}
                                isInteractive={isInteractive}
                                onEditEntity={setEditingEntityId}
                                declaredActions={artistSurface.declaredActions}
                                onBack={handleBackCollection}
                                onDone={handleDoneCollection}
                                onOpenAlbum={handlePushAlbumCollection}
                                onOpenArtist={handlePushArtistCollection}
                                onOpenCollection={handlePushCollection}
                                onPopTo={onPopCollectionTo}
                            />
                        </React.Suspense>
                    ) : (
                        <React.Suspense key={`${collectionSurface.suiteId}:${selectedCollectionKey}`} fallback={null}>
                            <CollectionSurface
                                collection={displaySelectedCollection}
                                resource={collectionResource}
                                playback={playbackPort}
                                mutations={collectionMutations}
                                localSongs={surfaceProps.localSongs}
                                theme={surfaceProps.theme}
                                isDaylight={isDaylight}
                                isInteractive={isInteractive}
                                onStatusMessage={surfaceProps.onStatusMessage}
                                currentUserId={surfaceProps.user?.id}
                                declaredActions={collectionSurface.declaredActions}
                                onBack={handleBackCollection}
                                onDone={handleDoneCollection}
                                onOpenAlbum={handlePushAlbumCollection}
                                onOpenArtist={handlePushArtistCollection}
                                onPopTo={onPopCollectionTo}
                            />
                        </React.Suspense>
                    )
                )}
            </AnimatePresence>
            {/* After the pages: a transition layer's layout effect measures the page that has just
                mounted (the grid's cover lands on it in that commit), and a component later in the
                tree has its layout effects run later. */}
            {SUITE_OVERLAYS.map(({ suiteId: overlaySuiteId, Overlay }) => (
                <Overlay key={overlaySuiteId} enabled={backdrop.enabled && transitionOwner.suiteId === overlaySuiteId} />
            ))}
            {/* 首頁上也有（切換的是首頁 surface；沒有集合會話要衝刷，用首頁的固定 key）；歌手頁上也有（P4.3 起 TUI 實現了歌手頁，
                沖刷的是這一層歌手頁的會話——鍵與歌手資源的 key 相同）。 */}
            {DevLibraryRendererSwitch && HAS_SUITE_CHOICE && (isInteractive || displaySelectedCollection) && (
                <React.Suspense fallback={null}>
                    <DevLibraryRendererSwitch
                        sessionKey={displaySelectedCollection ? selectedCollectionKey : HOME_SUITE_SESSION_KEY}
                        placement={displaySelectedCollection ? (displaySelectedCollection.type === 'artist' ? 'artist' : 'collection') : 'home'}
                    />
                </React.Suspense>
            )}
            {editingEntity && (
                <LocalLibraryEntityPanel
                    entity={editingEntity}
                    sameKindEntities={localLibraryCatalog.entities.filter(entity => entity.kind === editingEntity.kind)}
                    memberSongs={editingEntitySongs}
                    isDaylight={isDaylight}
                    onClose={() => setEditingEntityId(null)}
                    onChanged={async () => {
                        await localLibraryCatalog.reload();
                        await surfaceProps.onRefreshLocalSongs();
                    }}
                />
            )}
            {organizingFolder && (
                <LocalFolderSongInfoPanel
                    folderName={organizingFolder.name}
                    songs={organizingFolderSongs}
                    assignments={localLibraryCatalog.assignments}
                    isDaylight={isDaylight}
                    onClose={() => setOrganizingFolder(null)}
                    onChanged={async () => {
                        await localLibraryCatalog.reload();
                        await surfaceProps.onRefreshLocalSongs();
                    }}
                />
            )}
            {coverEditingTarget && (
                <LocalCollectionCoverDialog
                    collection={coverEditingTarget}
                    songs={coverEditingSongs}
                    coverSongs={coverEditingCoverSongs}
                    isDaylight={isDaylight}
                    onClose={() => setCoverEditingCollection(null)}
                />
            )}
            {orderingPlaylist && (
                <FoliaPlaylistOrderEditor
                    key={orderingPlaylist.id}
                    playlist={orderingPlaylist}
                    localSongs={surfaceProps.localSongs}
                    catalog={localLibraryCatalog}
                    isDaylight={isDaylight}
                    onClose={() => setOrderingPlaylist(null)}
                    onRefresh={surfaceProps.onRefreshLocalPlaylists}
                />
            )}
            <FoliaPlaylistDialogsHost playlists={surfaceProps.localPlaylists} localSongs={surfaceProps.localSongs} isDaylight={isDaylight} />
            {matchingSong && (
                <LocalSongMetadataMatchDialog
                    song={matchingSong}
                    assignment={matchingSongAssignment}
                    isDaylight={isDaylight}
                    onClose={() => setMatchingSongId(null)}
                    onChanged={async () => {
                        await localLibraryCatalog.reload();
                        await surfaceProps.onRefreshLocalSongs();
                        // The player, if it plays this song, picks its cover again (the reload above does not).
                        notifyLocalSongsPatched([matchingSong.id]);
                    }}
                />
            )}
        </>
    );
};

export default GridViewOverlayHost;
