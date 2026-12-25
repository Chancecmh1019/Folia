import { useWindowButtonsAtTopLeft } from '../../../../hooks/useWindowButtonsAtTopLeft';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { motion, useMotionValue, animate, AnimatePresence, useDragControls, useIsPresent } from 'framer-motion';
import { ChevronLeft, Crosshair, Disc, Download, ImagePlus, Play, Plus, Shuffle, Loader2, Heart, ListOrdered, ListPlus, NotebookPen, Pencil, RefreshCw, Trash2, Star, Tags } from 'lucide-react';
import GridPanelToggleIndicator from '../shared/GridPanelToggleIndicator';
import { useTranslation } from 'react-i18next';
import { SongResult, type LocalSong, type StatusMessage, Theme, type UnifiedSong } from '../../../../types';
import { getTrackSourceKey, getTrackSourceLabel, getTrackSwappedFromLabel, getTrackUnplayableLabel, TRACK_SWAPPED_MARK, isTrackShownUnplayable, readTrackSourcesVersion, subscribeTrackSources, trackSourceHue } from '../../../../services/foliaPlaylist/trackSourceState';
import { formatSongName } from '../../../../utils/songNameFormatter';
import { getSizedCoverUrl } from '../../../../utils/coverUrl';
import { getSongCoverUrl } from '../../../../services/onlineMusic/songMetadata';
import { resolveCollectionArtistCatalogId } from '../../../../services/onlineMusic/catalogRefs';
import { colorWithAlpha } from '../../../../utils/colorMix';
import { onlineFailureOf, type OnlineFailure } from '../../../../services/onlineMusic/failure/onlineFailureCase';
import { onlineFailureMessage } from '../../../../services/onlineMusic/failure/onlineFailureTexts';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { GridLocateButton } from '../../../../components/app/playing-song-locator/GridLocateButton';
import { usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { usePlayingSongLocatorStore } from '../../../../stores/usePlayingSongLocatorStore';
import { answerLocateRequest, locatePlayingSongOnPage } from '../../../../components/app/playing-song-locator/playingSongLocator';
import { resolveLocateStep } from '../../../../components/app/playing-song-locator/resolveLocateStep';
import { useFoliaHexViewport } from '../shared/useFoliaHexViewport';
import { PolaroidCard, fullBleedScrim, type GridItem } from '../shared/PolaroidCard';
import type { GridPlaybackMark } from '../shared/useGridStayPlayback';
import { squareGridCardBox } from '../shared/gridCardLayout';
import {
    gridViewStateStorageKey,
    readStoredGridViewState,
    resolveGridRestoreIndex,
    resolveGridRestoreTarget,
    type GridRestoreTarget,
    type StoredGridViewNavigationState,
} from '../shared/gridViewRestore';
import {
    CARD_TITLE_ATTR,
    GRID_CARD_ITEM_ID_ATTR,
    MORPH_FRAME_ATTR,
    MORPH_TARGET_ATTR,
} from '../transitions/gridMorphContract';
import { useMorphPageExit } from '../transitions/collectionMorphStore';
import { playFlyIn } from '../transitions/morphFlyIn';
import { handOverStandIn, type StandInHandover } from '../transitions/standInHandover';
import {
    collectionMorphEntranceTravel,
    collectionMorphFlyIn,
    collectionMorphSeed,
    type CollectionMorphPlan,
} from '../transitions/morphGeometry';
import ActiveGridMarker from '../shared/ActiveGridMarker';
import { createLazyGridItems } from './lazyGridItems';
import {
    applyHexCardFrameStyles,
    computeHexCardFrame,
    createHexCardFrameStyleCache,
    HEX_CARD_CENTER_SCALE,
    type HexCardFrameStyleCache,
} from '../shared/hexCardTransform';
import PlaylistSelectionDialog from '../../../../components/shared/PlaylistSelectionDialog';
import TextInputDialog from '../../../../components/shared/TextInputDialog';
import ConfirmDialog from '../../../../components/shared/ConfirmDialog';
import GridDailyRecommendationControls from './GridDailyRecommendationControls';
import { getYtmUploadPageUrl, isYtmPrivateUpload, isYtmUploadsReadFailure, playYtmUploadOnYouTubeMusic } from '../../../../services/onlineMusic/ytmUploadPage';
import { SidePanelList, TrackListItem } from '../../../../components/shared/SidePanelList';
import { GridListSearchButton } from '../../../../components/shared/GridListSearchButton';
import { LocalTrackSortDirectionButton, LocalTrackSortMenu } from '../../../../components/shared/LocalTrackSortMenu';
import { deriveProgressiveLoadingState } from '../shared/progressiveGrid';
import { useProgressiveItemEntrance } from '../shared/useProgressiveItemEntrance';
import { useLocalCoverPreloader } from '../../../../hooks/useLocalCoverPreloader';
import { formatLocalAlbumTrackLabel } from '../../../../utils/localSongSorting';
import { resolveCollectionSyncCounts } from '../../../core/collection/collectionProgress';
import { buildCoreSurfaceParams, buildGridSurfaceState, runGridSurfaceAction } from '../../../core/collection/collectionSurface';
import { useGridSurfaceRegistration } from '../../../../hooks/useGridSurfaceRegistration';
import type { CollectionResource } from '../../../core/shared/resource.contract';
import type { CollectionMutationController, LibraryMutationResult } from '../../../core/collection/mutations/mutations.contract';
import type { LibraryDeclaredActions } from '../../../core/suite/suite.contract';
import type { LibraryCollectOrigin } from '../../../core/shared/ports.contract';
import { useSidePanelBottomPx } from '../../../../hooks/usePlayerBottomBarBottomPx';
import { hasBlockingWindow } from '../../../../utils/keyboardTargets';
import { useGridViewSettingsStore } from '../../../../stores/useGridViewSettingsStore';
import { collectionKey, ytmCollectionLabel } from '../../../core/collection/collectionIdentity';
import { useCollectionResourceState } from '../../../core/collection/resource/useCollectionResourceState';
import { useCollectionMutationSnapshot } from '../../../core/collection/mutations/useCollectionMutations';
import { useCollectionView } from '../../../core/collection/useCollectionView';
import { useCommittedQuery } from '../../../core/shared/useCommittedQuery';
import { resolveCollectionArtistLinks } from '../../../core/shared/collectionArtistLinks';
import { useLibrarySessionQuery } from '../../../core/shared/useLibrarySessionQuery';
import { useGridCommandFilter } from '../../../../hooks/useGridCommandFilter';
import {
    getLibraryBrowseSession,
    registerLibrarySessionFlush,
    useLibraryBrowseSessionStore,
} from '../../../core/shared/useLibraryBrowseSessionStore';
import { useLocalTrackSortStore } from '../../../core/directory/useLocalTrackSortStore';
import { formatAlbumDuration } from '../../../core/collection/albumDuration';

interface GridViewProps {
    title: string;
    subtitle?: string;
    items?: GridItem[];
    mode: 'collection' | 'tracks';
    onBack: () => void;
    /** 返回按鈕：看完了（宿主清會話與佈局記錄再返回）。 */
    onDone: () => void;
    onSelectTrack?: (track: SongResult, queue: SongResult[]) => void;
    onSelectCollection?: (item: any) => void;
    onAddTrackToQueue?: (track: SongResult) => void;
    /** fb3：「留在原處」時正在播放的那首的卡片畫成暫停 / 繼續（useGridStayPlayback.markFor）；不給就是普通的播放鍵。 */
    trackPlaybackMark?: (track: SongResult | undefined) => GridPlaybackMark | null;
    isLoading?: boolean;
    theme: Theme;
    isDaylight: boolean;

    // Optional self-contained collection props
    collection?: any;
    onPlayAll?: (songs: SongResult[]) => void;
    /** 隨機播放當前範圍（聲明瞭 shuffle-scope 才給）：給了，資訊面板的「播放全部」切成兩半，右邊一格是它。 */
    onShufflePlayAll?: (songs: SongResult[]) => void;
    onAddAllToQueue?: (songs: SongResult[], options?: { suppressToast?: boolean }) => number | void;
    /** 收進速記簿：聚焦卡片與曲目側欄行上的一首（suite 聲明瞭 collect 才給）。出處由這裡按顯示的集合名補上。 */
    collectTrack?: (songs: SongResult[], origin?: LibraryCollectOrigin) => void;
    /** 收進速記簿：資訊面板與命令面板的當前範圍（聲明瞭 collect-scope 才給）。 */
    collectScope?: (songs: SongResult[], origin?: LibraryCollectOrigin) => void;
    /** 卡片上懸浮的「收藏到歌單」：應用的歌單選擇器（聲明瞭 save-to-playlist 才給），能不能給某首由 canSaveToPlaylist 說。 */
    saveToPlaylist?: (songs: SongResult[]) => void;
    canSaveToPlaylist?: (track: SongResult) => boolean;
    onSelectAlbum?: (albumId: number | string, album?: any, track?: SongResult) => void;
    onSelectArtist?: (artistId: number | string, artist?: any, track?: SongResult) => void;
    /**
     * 曲目的來源：載入、快取、後臺補頁、錯誤與重新拉取都在資源裡（見 library/core/collection/resource）。
     * 宿主持有它，切換 renderer 不會重新請求。
     */
    resource?: CollectionResource | null;
    /**
     * 集合的變更動作控制器（宿主按集合會話持有，見 library/core/collection/mutations/collectionMutations.service）：刪條目、訂閱、
     * 改名、刪除、重掃、匯出、加入歌單……都經它，按鈕的可見與可點也讀它的快照。沒有時（效能探針）什麼都不支援。
     */
    mutations?: CollectionMutationController | null;
    localSongs?: LocalSong[];
    onStatusMessage?: (message: StatusMessage) => void;
    isInteractive?: boolean;
    /**
     * The key the app's navigation knows this page by: collectionKey of the descriptor it was
     * opened with. `collection` may be a refreshed copy with another key (a local album or artist
     * takes the id of the entity it was merged into).
     */
    navigationKey?: string;
    /**
     * Optional shared-element「移形換影」plan, as it stands when the page is
     * first rendered. Either way every non-hero card settles into its grid
     * slot from a short push, in a distance sequence; `kind: 'morph'`
     * additionally means a cover is flying to this page: the page puts up a
     * stand-in card at the hero's place, showing the plan's `coverUrl`, for
     * the cover to land on, which then hands over to the hero. `kind:
     * 'cascade'` (no cover flying) leaves the hero visible. Absent for every
     * other caller, so behavior is unchanged unless the collection morph
     * hands it in.
     */
    morphPlan?: CollectionMorphPlan | null;
    /**
     * 網格 suite 在 entry.ts 裡為集合 surface 宣告的動作（宿主經 registry 解析後傳入）。命令面板只發布
     * 宣告過的；直接掛 GridView 的探針不傳，不過濾。
     */
    declaredActions?: LibraryDeclaredActions;
}

const EMPTY_TRACKS: SongResult[] = [];
// What a page that is given no `items` has for them: the one list, render after render. A list
// made anew in every render made the grid's items anew, and with them every card on the page.
const NO_ITEMS: GridItem[] = [];
// Card box and hex spacing per container-width breakpoint. Module scope so the memo above
// reads as "pick a breakpoint, then apply the square-card option" rather than hiding the
// table inside it.
const resolveGridViewCardBox = (width: number) => {
    if (width < 768) {
        // Mobile/Narrow
        return {
            cardWidth: 180,
            cardHeight: 280,
            spacingX: 205,
            spacingY: 270,
            maxDistance: 420,
            lodStart: 280,
            lodEnd: 320,
        };
    } else if (width < 1440) {
        // Desktop
        return {
            cardWidth: 220,
            cardHeight: 330,
            spacingX: 250,
            spacingY: 320,
            maxDistance: 500,
            lodStart: 340,
            lodEnd: 385,
        };
    } else if (width < 2000) {
        // Large Desktop
        return {
            cardWidth: 250,
            cardHeight: 375,
            spacingX: 285,
            spacingY: 365,
            maxDistance: 580,
            lodStart: 400,
            lodEnd: 450,
        };
    } else {
        // Ultra Desktop
        return {
            cardWidth: 280,
            cardHeight: 420,
            spacingX: 320,
            spacingY: 410,
            maxDistance: 660,
            lodStart: 450,
            lodEnd: 510,
        };
    }
};

const GRID_VIEW_RENDER_BUFFER_FACTOR = 0.75;
const GRID_VIEW_CARD_VISIBILITY_BUFFER = 96;
const TRACK_REMOVAL_ANIMATION_MS = 460;
const TRACK_REMOVAL_BEZIER = [0.22, 0.8, 0.24, 1] as const;

const getLowResCoverUrl = (url: string): string => getSizedCoverUrl(url, 150);

const toHttps = (url?: string): string => {
    if (!url) return '';
    if (
        url.startsWith('http:') &&
        !url.includes('/rest/') &&
        !url.includes('localhost') &&
        !url.includes('127.0.0.1') &&
        !url.includes('192.168.') &&
        !url.includes('10.') &&
        !url.includes('172.')
    ) {
        return url.replace('http:', 'https:');
    }
    return url;
};

const formatAlbumDate = (timestamp?: number) => {
    if (!timestamp || !Number.isFinite(timestamp)) return '';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString();
};

export const GridView: React.FC<GridViewProps> = ({
    title,
    subtitle,
    items = NO_ITEMS,
    mode,
    onBack,
    onDone,
    onSelectTrack,
    onSelectCollection,
    onAddTrackToQueue,
    trackPlaybackMark,
    isLoading = false,
    theme,
    isDaylight,
    collection,
    onPlayAll,
    onShufflePlayAll,
    onAddAllToQueue,
    collectTrack,
    collectScope,
    saveToPlaylist,
    canSaveToPlaylist,
    onSelectAlbum,
    onSelectArtist,
    resource = null,
    mutations = null,
    localSongs,
    onStatusMessage,
    isInteractive = true,
    navigationKey,
    morphPlan = null,
    declaredActions,
}) => {
    const { t } = useTranslation();
    const lowerBackButton = useWindowButtonsAtTopLeft();
    const bottomBarPanelBottomPx = useSidePanelBottomPx();
    const fullBleedCover = useGridViewSettingsStore(state => state.gridViewFullBleedCover);
    // Only the full-bleed layout can be square: the polaroid frame needs the extra height for the
    // printed label under its artwork.
    const squareCards = useGridViewSettingsStore(state => state.gridViewSquareCards) && fullBleedCover;
    const minCardScale = useGridViewSettingsStore(state => state.gridViewMinCardScale);
    const minCardOpacity = useGridViewSettingsStore(state => state.gridViewMinCardOpacity);
    // The stand-in: a card at the hero's place that a cover flying to this page lands on. It is
    // there from the first render (the overlay measures it in the commit that mounts the page),
    // shows the picture that flies, and is the loading card for as long as no track has come.
    // The plan is gone some half a second later; the stand-in is the page's own from then on.
    // `gone`: it has handed over and is off the page, while the hero is still coming to rest.
    const [standIn, setStandIn] = useState<{ coverUrl: string | null; title: string | null; gone?: boolean } | null>(() => (
        morphPlan?.kind === 'morph' ? { coverUrl: morphPlan.coverUrl ?? null, title: morphPlan.title ?? null } : null
    ));
    const standInCardRef = useRef<HTMLDivElement>(null);
    const standInHandoverRef = useRef<StandInHandover | null>(null);
    const pageExit = useMorphPageExit();
    // What the cards enter by. A page a cover flew to keeps its plan for as long as the stand-in
    // shows: its cards may come seconds after the flight, and still take the hero's place under it.
    // And until the hero has come to rest: the plan's end renders every card again, which is
    // not to fall into the middle of the hero's turn.
    // The plan's kind and not the plan: the page's own plan takes over from the flight's when that
    // is taken back (at landing), and every card would be rendered again for a plan that says the same.
    const entranceKind = morphPlan?.kind ?? (standIn ? 'morph' : null);
    const containerRef = useRef<HTMLDivElement>(null);
    const dragControls = useDragControls();
    const [focusedIndex, setFocusedIndex] = useState(0);
    const focusedIndexRef = useRef(0);
    const pendingFocusCommitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isDraggingRef = useRef(false);
    const wheelTargetRef = useRef({ x: 0, y: 0 });
    const pendingRestoreStateRef = useRef<GridRestoreTarget | null>(null);
    const hasRestoredNavigationRef = useRef(false);

    // Track responsive container size to scale grid card dimensions dynamically
    const [containerSize, setContainerSize] = useState(() => {
        if (typeof window === 'undefined') {
            return { width: 0, height: 0 };
        }
        return { width: window.innerWidth, height: window.innerHeight };
    });

    useEffect(() => {
        const element = containerRef.current;
        if (!element) return;

        const updateContainerSize = () => {
            const nextWidth = element.clientWidth;
            const nextHeight = element.clientHeight;

            setContainerSize((prev) => (
                prev.width === nextWidth && prev.height === nextHeight
                    ? prev
                    : { width: nextWidth, height: nextHeight }
            ));
        };

        updateContainerSize();

        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateContainerSize);
            return () => window.removeEventListener('resize', updateContainerSize);
        }

        const observer = new ResizeObserver(() => {
            updateContainerSize();
        });
        observer.observe(element);

        return () => observer.disconnect();
    }, []);

    // Layout values for different container size breakpoints
    const layoutConfig = useMemo(() => {
        const width = containerSize.width;
        const box = resolveGridViewCardBox(width);
        return squareCards ? squareGridCardBox(box) : box;
    }, [containerSize.width, squareCards]);

    // Dynamically calculate visible clipping radius centered on (0,0) viewport coordinates
    const clipRadius = useMemo(() => {
        const { width, height } = containerSize;
        const { cardWidth, cardHeight } = layoutConfig;
        const viewportRadius = Math.sqrt((width / 2) ** 2 + (height / 2) ** 2);
        const cardRadius = Math.sqrt(cardWidth ** 2 + cardHeight ** 2) / 2;
        return viewportRadius + cardRadius + 200; // 200px buffer to prevent visual pop-in during fast drags
    }, [containerSize, layoutConfig]);

    const renderRadius = useMemo(() => (
        clipRadius + Math.max(layoutConfig.spacingX, layoutConfig.spacingY) * GRID_VIEW_RENDER_BUFFER_FACTOR
    ), [clipRadius, layoutConfig.spacingX, layoutConfig.spacingY]);

    const renderRing = useMemo(() => (
        Math.ceil(renderRadius / Math.min(layoutConfig.spacingX, layoutConfig.spacingY)) + 1
    ), [layoutConfig.spacingX, layoutConfig.spacingY, renderRadius]);

    const cardFrameOptions = useMemo(() => ({
        clipRadius,
        maxDistance: layoutConfig.maxDistance,
        lodStart: layoutConfig.lodStart,
        lodEnd: layoutConfig.lodEnd,
        viewportWidth: containerSize.width,
        viewportHeight: containerSize.height,
        cardWidth: layoutConfig.cardWidth,
        cardHeight: layoutConfig.cardHeight,
        visibilityBuffer: GRID_VIEW_CARD_VISIBILITY_BUFFER,
        minScale: minCardScale,
        minOpacity: minCardOpacity,
    }), [
        clipRadius,
        containerSize.height,
        containerSize.width,
        layoutConfig.cardHeight,
        layoutConfig.cardWidth,
        layoutConfig.lodEnd,
        layoutConfig.lodStart,
        layoutConfig.maxDistance,
        minCardOpacity,
        minCardScale,
    ]);

    // 恢復記錄按集合身份分開存：只用 id 時，不同來源、不同 provider 下同 id 的集合會互相恢復對方的焦點和篩選。
    const collectionIdentity = collection?.source ? collectionKey(collection) : '';
    const navigationStorageKey = useMemo(() => {
        if (mode !== 'tracks' || !collection) return null;
        return gridViewStateStorageKey(collectionIdentity || collection.name || title);
    }, [collection, collectionIdentity, mode, title]);
    // 瀏覽會話（篩選詞、看到哪首）的鍵：與列表等別的 renderer 共用，換 renderer 時會話還在。
    const sessionKey = collectionIdentity || `${mode}:${title}`;
    // 恢復目標在掛載時定下（網格按集合 key 掛載）：恢復 effect 和移形換影的 hero 用同一份。
    const [initialRestoreTarget] = useState<GridRestoreTarget | null>(() => (
        navigationStorageKey
            ? resolveGridRestoreTarget(readStoredGridViewState(navigationStorageKey), getLibraryBrowseSession(sessionKey))
            : null
    ));

    // 曲目來自集合資源：載入、快取、後臺補頁、錯誤都在資源裡。拖拽中到達的分頁先暫存，鬆手再提交——
    // 整表更新會重算網格項並重渲染整個渲染環，不能和拖拽搶主執行緒。
    // 刪卡的退出動畫也靠這道門：動畫期間按住展示（holdPresentation），資源與變更控制器照常立即提交。
    const {
        snapshot: resourceSnapshot,
        flushHeld: flushHeldResourceSnapshot,
        holdPresentation,
        releasePresentation,
    } = useCollectionResourceState(resource, {
        holdBackground: () => isDraggingRef.current,
    });
    const tracks = resourceSnapshot?.tracks ?? EMPTY_TRACKS;
    const isOnlineResource = resource?.kind === 'online';
    const loading = resourceSnapshot ? resourceSnapshot.status === 'idle' || resourceSnapshot.status === 'loading' : false;
    const backgroundLoading = resourceSnapshot?.sync.status === 'syncing';
    // 後臺補齊中斷時記下原因和上游 offset：介面要能說明為什麼少了歌，重試要從中斷處續上。
    const backgroundLoadError = resourceSnapshot?.sync.status === 'interrupted'
        ? { message: resourceSnapshot.sync.message, offset: resourceSnapshot.sync.offset, cause: resourceSnapshot.sync.cause }
        : null;
    // 線上集合載入失敗必須和「集合確實是空的」分開顯示：兩者都渲染成空網格的話，
    // provider 側的鑑權、協議或網路故障在介面上就完全不可見。
    // 存判別式而不是成品文案：翻譯要在渲染時做，切換語言才能跟著變。
    const loadError = resourceSnapshot?.error ?? null;
    // An online collection's failure, sorted into a named case (onlineFailureOf) from what was
    // thrown, which the resource hands on: the empty page and the background banner say which case
    // it is, and not the program's own sentence.
    const collectionProviderId = collection?.source === 'online' ? collection.providerId : undefined;
    const failureOf = (cause: unknown, notPublic = false): OnlineFailure => onlineFailureOf(
        { operation: 'collection', providerId: collectionProviderId },
        cause !== undefined ? { error: cause } : { detail: notPublic ? { case: 'not-public' } : {} },
    );
    const loadFailure = loadError && isOnlineResource ? failureOf(loadError.cause, loadError.kind === 'not-public') : null;
    const backgroundFailure = backgroundLoadError ? failureOf(backgroundLoadError.cause) : null;
    const collectionDetail = resourceSnapshot?.detail ?? null;
    // 變更動作的狀態（訂閱、每日推薦的日期與次數、進行中標記、候選歌單）、來源分支與能力都在控制器裡，
    // 網格只訂閱；按鈕的可見 / 可點條件是原先 GridView 的分支布林逐字搬過去的（見 collectionMutationCapabilities）。
    const mutationSnapshot = useCollectionMutationSnapshot(mutations);
    const { branches: mutationBranches, capabilities: mutationCapabilities } = mutationSnapshot;
    const isSourceActionPending = mutationSnapshot.sourceActionPending;
    const [removingTrackKeys, setRemovingTrackKeys] = useState<Set<string>>(() => new Set());
    const trackRemovalTimeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
    const trackRemovalSeqRef = useRef(0);
    // 本地排序選擇跨 renderer 共用（見 useLocalTrackSortStore）。
    const localTrackSortField = useLocalTrackSortStore(state => state.field);
    const localTrackSortDirection = useLocalTrackSortStore(state => state.direction);
    const handleLocalTrackSortFieldChange = useLocalTrackSortStore(state => state.setField);
    const handleLocalTrackSortDirectionChange = useLocalTrackSortStore(state => state.setDirection);
    const [isEditMode, setIsEditMode] = useState(false);
    const [editableTitle, setEditableTitle] = useState(title);
    const [isPlaylistPickerOpen, setIsPlaylistPickerOpen] = useState(false);
    const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);
    const [isDeleteFolderOpen, setIsDeleteFolderOpen] = useState(false);
    // 刪歌單（Folia 歌單、Navidrome 歌單）也先問一句：刪了找不回來。
    const [isDeletePlaylistOpen, setIsDeletePlaylistOpen] = useState(false);
    const [showCutInPanel, setShowCutInPanel] = useState(false);
    const [showSidePanel, setShowSidePanel] = useState(false);
    // 退場動畫期間舊網格仍掛著：只有在場的那一個接鍵盤、篩選框和命令面板，
    // 否則在上一個網格還沒退完時按下的 Enter 會落到它身上。
    const isPresent = useIsPresent();
    const isActive = isInteractive && isPresent;
    // The filter box is the command palette now; this grid only says who owns typing and where the
    // box belongs. See useGridCommandFilter for why all three grids stopped carrying their own.
    // 篩選詞存在瀏覽會話裡（見 useLibrarySessionQuery），換 renderer 不丟。
    const { query: searchQuery, setQuery: setSearchQuery, port: searchQueryPort } = useLibrarySessionQuery(sessionKey);
    const isFiltering = useGridCommandFilter({
        isInteractive: isActive,
        port: searchQueryPort,
        // The box used to be an absolutely positioned child of the canvas; it still is.
        anchorRef: containerRef,
        reopenIfFiltered: true,
    });
    const deferredSearchQuery = useCommittedQuery(searchQuery);

    // 刪除的結果可能在網格解除安裝之後才回來（控制器屬於集合會話，不隨網格解除安裝）：那時什麼都不用做。
    const isMountedRef = useRef(false);
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // Keeps a successfully removed card on screen until its flip-and-fade transition finishes: the resource
    // has already dropped it, the held presentation keeps showing the frame from before until the release.
    const playTrackRemovalAnimation = useCallback((trackKey: string, holdToken: string) => {
        setRemovingTrackKeys(current => new Set(current).add(trackKey));
        const timeout = setTimeout(() => {
            trackRemovalTimeoutsRef.current.delete(trackKey);
            releasePresentation(holdToken);
            setRemovingTrackKeys(current => {
                const next = new Set(current);
                next.delete(trackKey);
                return next;
            });
        }, TRACK_REMOVAL_ANIMATION_MS);
        trackRemovalTimeoutsRef.current.set(trackKey, timeout);
    }, [releasePresentation]);

    useEffect(() => () => {
        trackRemovalTimeoutsRef.current.forEach(timeout => clearTimeout(timeout));
        trackRemovalTimeoutsRef.current.clear();
    }, []);

    const collectionSource = collection?.source as string | undefined;
    const isLocalCollection = collectionSource === 'local';
    // Folia 聚合歌單（本地集合裡帶 playlistId 的那種）混著各個來源的歌：每行標出來源。
    // 卡片記著上一次的屬性不重畫：來源的狀態變了，靠這個版本號讓它們跟上。
    const sourcesVersion = useSyncExternalStore(subscribeTrackSources, readTrackSourcesVersion);
    const showTrackSource = isLocalCollection && Boolean((collection as { playlistId?: string } | null)?.playlistId);
    const isNavidromeCollection = collectionSource === 'navidrome';
    const isAlbumCollection = collection?.type === 'album';
    const isDailyRecommendationsCollection = collectionSource === 'online' && collection?.type === 'daily_recommendations';
    // 每日推薦自帶「重新整理」，私人 FM 不分頁；其餘線上集合都能跳過快取整張重新拉取。
    const canReloadOnlineCollection = mode === 'tracks'
        && collectionSource === 'online'
        && isOnlineResource
        && !isDailyRecommendationsCollection
        && collection?.type !== 'radio';
    // 本地排序只給資料夾（含虛擬的「全部歌曲」）：這是檢視規則，不隨變更能力走。
    const supportsLocalTrackSorting = isLocalCollection && collection?.type === 'folder';
    const {
        isLocalFolderCollection,
        canEditOwnedPlaylist,
        canEditProviderPlaylist,
        canEditPlaylist,
        showSubscribeButton,
        isOnlineAlbum,
        canAddNavidromeToPlaylist,
    } = mutationBranches;
    // 改名成功、宿主的描述還沒跟上時，顯示控制器記下的新名字（不改描述本身，它可能是導航棧裡共用的物件）。
    const identity = collection as (NonNullable<Parameters<typeof ytmCollectionLabel>[0]> & { name?: string }) | undefined;
    const ytmLabel = ytmCollectionLabel(identity, t);
    const collectionName = ytmLabel ?? mutationSnapshot.renamedTo ?? identity?.name;
    // 收進速記簿時記下的出處：和標題一樣用改名後的名字。身份穩定：onCollectTrack 在卡片渲染的依賴裡。
    const onCollectTrack = useMemo(() => {
        if (!collectTrack) return undefined;
        const origin = collectionName ? { label: collectionName } : undefined;
        return (track: SongResult) => collectTrack([track], origin);
    }, [collectTrack, collectionName]);
    const onCollectAll = useMemo(() => {
        if (!collectScope) return undefined;
        const origin = collectionName ? { label: collectionName } : undefined;
        return (songs: SongResult[]) => collectScope(songs, origin);
    }, [collectScope, collectionName]);
    const localSongsById = useMemo(() => new Map(localSongs?.map(song => [song.id, song])), [localSongs]);
    // 只有能選專輯號排序的本地列表才掛軌道號；本地歌單等自定義順序的列表不屬於這個語境。
    const getAlbumTrackLabel = useCallback((track: SongResult): string | null => {
        if (!supportsLocalTrackSorting) return null;
        const localRef = (track as UnifiedSong).localRef;
        if (!localRef) return null;
        const localSong = localSongsById.get(localRef.songId);
        return localSong ? formatLocalAlbumTrackLabel(localSong) : null;
    }, [localSongsById, supportsLocalTrackSorting]);
    // 隱藏、本地排序、篩選與操作範圍的規則見 library/core/collection/collectionView（專輯歸屬以本地曲庫的
    // 專輯實體為準）；別的 renderer 用同一個 hook，所以同一個篩選在兩邊命中同一批歌。
    const localSortContext = useMemo(() => (
        supportsLocalTrackSorting
            ? { songsById: localSongsById, field: localTrackSortField, direction: localTrackSortDirection }
            : null
    ), [localSongsById, localTrackSortDirection, localTrackSortField, supportsLocalTrackSorting]);
    const collectionView = useCollectionView({
        tracks,
        committedQuery: mode === 'tracks' ? deferredSearchQuery : '',
        localSort: localSortContext,
    });
    const {
        displayTracks,
        playableTracks,
        matchIndexes,
        contextTracks: contextActionTracks,
        trackClickQueue,
        occurrences: trackOccurrences,
    } = collectionView;
    // PolaroidCard 的 memo 比较不看 onSelect，卡片手里可能是早先渲染的闭包：点的那一刻再读最新的队列。
    const trackClickQueueRef = useRef(trackClickQueue);
    useEffect(() => {
        trackClickQueueRef.current = trackClickQueue;
    }, [trackClickQueue]);

    useEffect(() => {
        if (isDraggingRef.current || pendingFocusCommitTimeoutRef.current) return;
        focusedIndexRef.current = focusedIndex;
    }, [focusedIndex]);

    useEffect(() => {
        setEditableTitle(title);
        setIsEditMode(false);
    }, [collection?.id, title]);

    useEffect(() => {
        hasRestoredNavigationRef.current = false;
        pendingRestoreStateRef.current = initialRestoreTarget;
    }, [initialRestoreTarget]);

    const canRename = mutationCapabilities.rename.supported;
    const canMatchSong = mutationCapabilities.matchSong.supported;
    const handleSourceEditToggle = useCallback(async () => {
        if (!collection) return;

        if (!isEditMode) {
            setEditableTitle(collectionName || title);
            setIsEditMode(true);
            return;
        }

        // 改名經控制器（空名字或沒變時它直接返回 ok）；沒改成就留在編輯模式。不能改名的集合（每日推薦）直接退出。
        if (canRename && mutations) {
            const result = await mutations.rename(editableTitle);
            if (!result.ok) return;
        }
        setIsEditMode(false);
    }, [
        canRename,
        collection,
        collectionName,
        editableTitle,
        isEditMode,
        mutations,
        title,
    ]);

    // 刪除成功才返回上一層（資料夾、歌單都先經確認對話方塊）。
    const handleDeleteSourceCollection = useCallback(async () => {
        const result = await mutations?.deleteCollection();
        if (result?.ok) onBack();
    }, [mutations, onBack]);

    const handleResyncLocalFolder = useCallback(() => void mutations?.resyncFolder(), [mutations]);
    const handleResyncAllLocalFolders = useCallback(() => void mutations?.resyncAllFolders(), [mutations]);
    const handleExportLocalPlaylist = useCallback(() => void mutations?.exportPlaylist(), [mutations]);
    const handleOrganizeSongInfo = useCallback(() => void mutations?.organizeSongInfo(), [mutations]);
    const handleEditEntity = useCallback(() => void mutations?.editEntity(), [mutations]);
    const handleSetCover = useCallback(() => void mutations?.setCover(), [mutations]);

    const handleAddNavidromeCollectionToPlaylist = useCallback(async (playlistId: string | number) => {
        await mutations?.addToPlaylist(playlistId, playableTracks);
    }, [mutations, playableTracks]);

    const handleCreateNavidromePlaylist = useCallback(async (name: string) => {
        const result = await mutations?.createPlaylist(name, playableTracks);
        if (result?.ok) setIsCreatePlaylistOpen(false);
    }, [mutations, playableTracks]);

    // 續傳、重新拉取都交給資源；資源負責作廢晚到的舊結果。
    const resumeBackgroundSync = () => resource?.resumeSync();
    const reloadOnlineCollection = () => resource?.reload();

    // An owned online playlist edits in place; a local or Navidrome one commits a rename on the way
    // out. Shared so the command palette and the panel button cannot end up meaning different things.
    const handleEditModeToggle = useCallback(() => {
        if (canEditOwnedPlaylist || canEditProviderPlaylist) {
            setIsEditMode(prev => !prev);
            return;
        }
        void handleSourceEditToggle();
    }, [canEditOwnedPlaylist, canEditProviderPlaylist, handleSourceEditToggle]);

    // 訂閱狀態在控制器第一次被訂閱時取。星星一按就變：控制器先改顯示，再在後臺問平臺，請求期間再按只改「要的」，
    // 請求跟著它走；平臺沒答應時星星迴到平臺上的樣子，這裡說一句（按下時的那一頁已經關了也說）。
    const playlistSubscribed = mutationSnapshot.subscribed;
    const [starPresses, setStarPresses] = useState(0);
    const handleToggleSubscribe = async () => {
        if (!mutations) return;
        setStarPresses(count => count + 1);
        const result = await mutations.toggleSubscribe();
        if (!result.ok && result.reason === 'failed') {
            onStatusMessage?.({
                type: 'error',
                text: t(mutations.getSnapshot().subscribed ? 'status.collectionUnsaveFailed' : 'status.collectionSaveFailed'),
                nonce: Date.now(),
            });
        }
    };

    const exitEditMode = useCallback(() => setIsEditMode(false), []);

    // 刪一個條目（每日推薦是「不喜歡並換一首」）：先按住展示，控制器在上游確認後立即提交給資源；成功就給卡片
    // 打上 removing 播退出動畫，動畫結束再放開展示，失敗立即放開。entryKey 就是卡片 id：重複序號在完整的
    // 展示列表上算（不受篩選影響），控制器自己在資源裡解出原始下標。
    const handleRemoveTrack = useCallback(async (track: SongResult, entryKey: string) => {
        if (!mutations || trackRemovalTimeoutsRef.current.has(entryKey)) return;
        trackRemovalSeqRef.current += 1;
        // 每次點選一個 token：同一張卡連點時，被擋掉（busy）的那一次只放開自己的，不會提前放開第一次的。
        const holdToken = `remove:${entryKey}:${trackRemovalSeqRef.current}`;
        holdPresentation(holdToken);
        let result: LibraryMutationResult;
        try {
            result = await mutations.removeEntry({ entryKey, track });
        } catch (error) {
            console.error('Failed to remove track in GridView', error);
            result = { ok: false, reason: 'failed' };
        }
        if (!isMountedRef.current) return;
        if (result.ok) {
            playTrackRemovalAnimation(entryKey, holdToken);
            return;
        }
        releasePresentation(holdToken);
        if (result.reason === 'limit-reached') {
            onStatusMessage?.({
                type: 'info',
                text: t('home.noMoreDailyRecommendations'),
                nonce: Date.now(),
            });
        } else if (result.reason === 'failed') {
            onStatusMessage?.({
                type: 'error',
                text: isDailyRecommendationsCollection ? t('home.dislikeRecommendationFailed') : t('home.removeTrackFailed'),
                nonce: Date.now(),
            });
        }
    }, [
        holdPresentation,
        isDailyRecommendationsCollection,
        mutations,
        onStatusMessage,
        playTrackRemovalAnimation,
        releasePresentation,
        t,
    ]);

    // 網格項**惰性**塑形（見 lazyGridItems.ts）：length 立刻可用，真物件只在被讀到下標時才塑形。
    // 原來整表 map 一遍，5000 首實測 120ms，而分頁每來一頁都要重算 —— 大歌單開啟時卡在這裡。
    // 重複序號由集合檢視維護（分頁追加時複用字首），與條目鍵是同一份。
    const allGridItems = useMemo((): GridItem[] => {
        if (mode === 'collection') {
            return items || [];
        }
        return createLazyGridItems(displayTracks, trackOccurrences);
    }, [mode, items, displayTracks, trackOccurrences]);

    // 曲目模式按曲目本身做匹配，只取命中的網格項：不必為了篩選把整張歌單的卡片都塑形一遍。
    const gridItems = useMemo(() => {
        if (mode === 'tracks') {
            return matchIndexes ? matchIndexes.map(index => allGridItems[index]) : allGridItems;
        }
        // 集合模式（目前沒有呼叫方）沿用對網格項的匹配。
        const query = deferredSearchQuery.trim().toLowerCase();
        if (!query) return allGridItems;

        return allGridItems.filter((item) => {
            const track = item.rawTrack;
            const searchableText = [
                item.searchText,
                typeof item.name === 'string' ? item.name : undefined,
                item.description,
                track?.album?.name,
                track?.artists?.map((artist) => artist.name).join(' '),
            ]
                .filter((value) => value !== undefined && value !== null)
                .join(' ')
                .toLowerCase();

            return searchableText.includes(query);
        });
    }, [allGridItems, deferredSearchQuery, matchIndexes, mode]);
    const hasSearchQuery = deferredSearchQuery.trim().length > 0;
    const shouldAnimateItemEntrance = useProgressiveItemEntrance(
        `${mode}:${collectionIdentity || title}`
    );

    // Coordinate motion values mapping grid drags
    const dragX = useMotionValue(0);
    const dragY = useMotionValue(0);

    // 「看到哪首」以條目鍵寫進瀏覽會話（別的 renderer 也認），網格自己的佈局另存一份。
    const persistNavigationState = useCallback((index: number) => {
        if (!navigationStorageKey) return;

        const safeIndex = Math.max(0, Math.min(index, Math.max(gridItems.length - 1, 0)));
        const focusedEntryKey = gridItems[safeIndex] ? String(gridItems[safeIndex].id) : undefined;
        const state: StoredGridViewNavigationState = {
            focusedEntryKey,
            focusedIndex: safeIndex,
            dragX: dragX.get(),
            dragY: dragY.get(),
        };

        sessionStorage.setItem(navigationStorageKey, JSON.stringify(state));
        useLibraryBrowseSessionStore.getState().setFocusedEntry(sessionKey, focusedEntryKey ?? null);
    }, [dragX, dragY, gridItems, navigationStorageKey, sessionKey]);

    // 切換 renderer 之前，切換器會讓當前網格把焦點寫回會話。寫的是已提交的焦點（Enter 播放的那張），
    // 不是拖拽幀迴圈裡的 focusedIndexRef：篩選剛變化時那個值可能還來自舊的渲染環。
    const committedFocusIndexRef = useRef(focusedIndex);
    committedFocusIndexRef.current = focusedIndex;
    useEffect(() => registerLibrarySessionFlush(sessionKey, () => persistNavigationState(committedFocusIndexRef.current)), [
        persistNavigationState,
        sessionKey,
    ]);

    useEffect(() => {
        const syncWheelTarget = () => {
            wheelTargetRef.current = { x: dragX.get(), y: dragY.get() };
        };
        const unsubX = dragX.on('change', syncWheelTarget);
        const unsubY = dragY.on('change', syncWheelTarget);
        return () => {
            unsubX();
            unsubY();
        };
    }, [dragX, dragY]);

    const {
        coords: baseCoords,
        renderedIndexes,
        renderedIndexesRef,
        updateRenderedIndexesForViewport,
    } = useFoliaHexViewport({
        itemCount: gridItems.length,
        spacingX: layoutConfig.spacingX,
        spacingY: layoutConfig.spacingY,
        renderRadius,
        renderRing,
        fallbackIndexRef: focusedIndexRef,
    });
    // 封面按需取：預載入只需要「視口附近那幾個下標」的封面，不必先把整張歌單的 URL 映成陣列
    // （5000 首那種列表裡，這個陣列以前每頁都要重建一次）。
    const getItemCoverUrl = useCallback(
        (index: number) => gridItems[index]?.coverUrl,
        [gridItems],
    );
    useLocalCoverPreloader(gridItems.length, getItemCoverUrl, renderedIndexes);

    const dragBounds = useMemo(() => {
        if (baseCoords.length === 0) return { left: 0, right: 0, top: 0, bottom: 0 };

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        baseCoords.forEach((c) => {
            if (c.baseX < minX) minX = c.baseX;
            if (c.baseX > maxX) maxX = c.baseX;
            if (c.baseY < minY) minY = c.baseY;
            if (c.baseY > maxY) maxY = c.baseY;
        });

        const bufferX = Math.max(0, containerSize.width / 2 - 2 * layoutConfig.spacingX);
        const bufferY = Math.max(0, containerSize.height / 2 - 2 * layoutConfig.spacingY);

        return {
            left: -maxX - bufferX,
            right: -minX + bufferX,
            top: -maxY - bufferY,
            bottom: -minY + bufferY,
        };
    }, [baseCoords, layoutConfig, containerSize]);

    const commitFocusedIndex = useCallback((index = focusedIndexRef.current) => {
        if (pendingFocusCommitTimeoutRef.current) {
            clearTimeout(pendingFocusCommitTimeoutRef.current);
            pendingFocusCommitTimeoutRef.current = null;
        }

        const safeIndex = Math.max(0, Math.min(index, Math.max(gridItems.length - 1, 0)));
        focusedIndexRef.current = safeIndex;
        setFocusedIndex(prev => (prev === safeIndex ? prev : safeIndex));
    }, [gridItems.length]);

    const scheduleFocusedIndexCommit = useCallback((delayMs = 180) => {
        if (pendingFocusCommitTimeoutRef.current) {
            clearTimeout(pendingFocusCommitTimeoutRef.current);
        }

        pendingFocusCommitTimeoutRef.current = setTimeout(() => {
            pendingFocusCommitTimeoutRef.current = null;
            commitFocusedIndex();
        }, delayMs);
    }, [commitFocusedIndex]);

    // Keep the focused card centred when the spacing of the cards changes (the window crossed a
    // size breakpoint): the offset the grid stands at then points somewhere else. Cards that
    // join the ones there move nothing: every card keeps its place, and so does the view.
    useEffect(() => {
        if (baseCoords.length > 0 && focusedIndex >= 0 && focusedIndex < baseCoords.length) {
            const targetX = -baseCoords[focusedIndex].baseX;
            const targetY = -baseCoords[focusedIndex].baseY;
            dragX.set(targetX);
            dragY.set(targetY);
            updateRenderedIndexesForViewport(targetX, targetY, true);
        }
    }, [layoutConfig.spacingX, layoutConfig.spacingY]);

    // Recenter the viewport on target item coordinate offset
    const centerOnIndex = (index: number, snap = true) => {
        if (index < 0 || index >= baseCoords.length) return;
        const targetX = -baseCoords[index].baseX;
        const targetY = -baseCoords[index].baseY;

        commitFocusedIndex(index);
        updateRenderedIndexesForViewport(targetX, targetY, true);

        if (snap) {
            animate(dragX, targetX, { type: 'spring', stiffness: 220, damping: 28 });
            animate(dragY, targetY, { type: 'spring', stiffness: 220, damping: 28 });
        } else {
            dragX.set(targetX);
            dragY.set(targetY);
        }
    };

    useEffect(() => {
        if (hasRestoredNavigationRef.current) return;

        const pendingState = pendingRestoreStateRef.current;
        if (!pendingState || gridItems.length === 0 || baseCoords.length === 0) return;

        const restoredIndex = resolveGridRestoreIndex({
            target: pendingState,
            itemCount: gridItems.length,
            findEntryIndex: collectionView.findEntryIndex,
            matchIndexes,
        });
        const restoredCoord = baseCoords[restoredIndex];
        if (!restoredCoord) return;

        const restoredX = -restoredCoord.baseX;
        const restoredY = -restoredCoord.baseY;

        commitFocusedIndex(restoredIndex);
        dragX.set(restoredX);
        dragY.set(restoredY);
        wheelTargetRef.current = { x: restoredX, y: restoredY };
        updateRenderedIndexesForViewport(restoredX, restoredY, true);

        hasRestoredNavigationRef.current = true;
        pendingRestoreStateRef.current = null;
    }, [baseCoords, collectionView.findEntryIndex, commitFocusedIndex, dragX, dragY, gridItems.length, matchIndexes, updateRenderedIndexesForViewport]);

    const handleViewportWheel = useCallback((event: WheelEvent) => {
        if (gridItems.length === 0 || event.ctrlKey) return;
        if (event.target instanceof Element && event.target.closest('[data-wheel-scroll-region]')) return;

        event.preventDefault();
        const deltaScale = (event.deltaMode === 1
            ? 32
            : event.deltaMode === 2
                ? Math.max(containerSize.height, 1)
                : 1) * 2.8;
        const horizontalDelta = event.shiftKey && Math.abs(event.deltaX) < 1
            ? event.deltaY
            : event.deltaX;
        const verticalDelta = event.shiftKey && Math.abs(event.deltaX) < 1
            ? 0
            : event.deltaY;

        const targetX = wheelTargetRef.current.x - horizontalDelta * deltaScale;
        const targetY = wheelTargetRef.current.y - verticalDelta * deltaScale;
        const clampedX = Math.max(dragBounds.left, Math.min(dragBounds.right, targetX));
        const clampedY = Math.max(dragBounds.top, Math.min(dragBounds.bottom, targetY));
        wheelTargetRef.current = { x: clampedX, y: clampedY };

        animate(dragX, clampedX, { type: 'spring', stiffness: 560, damping: 48, mass: 0.65 });
        animate(dragY, clampedY, { type: 'spring', stiffness: 560, damping: 48, mass: 0.65 });
        scheduleFocusedIndexCommit(240);
    }, [
        containerSize.height,
        dragX,
        dragY,
        gridItems.length,
        dragBounds,
        scheduleFocusedIndexCommit,
    ]);

    useEffect(() => {
        const element = containerRef.current;
        if (!element) return;

        element.addEventListener('wheel', handleViewportWheel, { passive: false });
        return () => element.removeEventListener('wheel', handleViewportWheel);
    }, [handleViewportWheel]);

    // Centre on the first card when cards first appear, and when the filter changes which ones
    // are shown. Not when further cards join the ones there: an online collection is read page
    // by page (15 or 100 songs a page on YouTube Music), and every page that arrived pulled the
    // listener back to the first card from wherever they had scrolled to.
    const firstCardShownForRef = useRef<string | null>(null);
    useEffect(() => {
        if (gridItems.length === 0) {
            firstCardShownForRef.current = null;
            return;
        }
        if (pendingRestoreStateRef.current && !hasRestoredNavigationRef.current) return;
        const shownFor = firstCardShownForRef.current;
        firstCardShownForRef.current = deferredSearchQuery;
        if (hasRestoredNavigationRef.current) return;
        if (shownFor !== deferredSearchQuery) {
            centerOnIndex(0, false);
        }
    }, [deferredSearchQuery, gridItems.length]);

    useEffect(() => {
        if (!isActive) return;

        // Typing itself is the palette's now; what stays here is the Escape ladder, which is about
        // this grid's own panels and has nothing to do with the filter box.
        const handleEscape = (event: KeyboardEvent) => {
            const target = event.target;
            if (
                target instanceof HTMLInputElement ||
                target instanceof HTMLTextAreaElement ||
                (target instanceof HTMLElement && target.isContentEditable)
            ) {
                return;
            }

            // A window above (e.g. the lyrics timeline opened from the bottom bar) owns its own
            // Escape; auto-repeat would walk the whole ladder and leave the grid.
            if (event.key !== 'Escape' || event.repeat || hasBlockingWindow()) {
                return;
            }

            event.preventDefault();
            // A filter still applied is the first thing Escape undoes, as it always was.
            if (searchQuery) {
                setSearchQuery('');
            } else if (showSidePanel) {
                setShowSidePanel(false);
            } else if (showCutInPanel) {
                setShowCutInPanel(false);
            } else {
                onBack();
            }
        };

        window.addEventListener('keydown', handleEscape);
        return () => window.removeEventListener('keydown', handleEscape);
    }, [isActive, onBack, searchQuery, showCutInPanel, showSidePanel]);

    useEffect(() => {
        updateRenderedIndexesForViewport(dragX.get(), dragY.get(), true);
    }, [dragX, dragY, updateRenderedIndexesForViewport]);

    // Memoize only the nearby card set so React keeps heavy image/button trees out of the drag hot path
    // The card the viewport will actually centre on. GridView restores its
    // scroll/focus from sessionStorage in an EFFECT (after first paint), while
    // React's focusedIndex is still 0 when the cards first render — radiating
    // the fly-in from index 0 of a grid that immediately restores elsewhere is
    // what left the cascade skewed. Reading the same session state GridView
    // restores from (through the same resolver the restore effect uses) keeps
    // the origin exact from frame zero; -1 (restored search filter, whose items
    // are not filtered yet) skips the morph entrance and uses the plain one.
    const morphHeroIndex = useMemo(() => {
        if (mode === 'tracks' && initialRestoreTarget) {
            if (initialRestoreTarget.hadQuery) {
                return -1;
            }
            const restored = resolveGridRestoreIndex({
                target: initialRestoreTarget,
                itemCount: gridItems.length,
                findEntryIndex: collectionView.findEntryIndex,
                matchIndexes,
            });
            if (restored >= 0) {
                return restored;
            }
        }
        return gridItems.length === 0
            ? -1
            : Math.max(0, Math.min(focusedIndex, gridItems.length - 1));
    }, [collectionView.findEntryIndex, focusedIndex, gridItems.length, initialRestoreTarget, matchIndexes, mode]);

    const cardFlyInOffset = useMemo(() => {
        // The hero is the card the restored viewport actually centres on, NOT
        // index 0: a resumed grid may be scrolled anywhere, and radiating from
        // a stale index-0 slot skews the whole cascade.
        const heroIndex = morphHeroIndex;
        if (!entranceKind || heroIndex < 0 || baseCoords[heroIndex] === undefined) {
            return null;
        }
        const hero = baseCoords[heroIndex];
        // 入場的推進距離是短距離的「就位」，不是從螢幕外飛進來（見 morphGeometry 的說明）。
        const reach = collectionMorphEntranceTravel(containerSize);
        const spacing = Math.max(layoutConfig.spacingX, layoutConfig.spacingY) || 1;
        return { hero, reach, spacing };
    }, [baseCoords, containerSize, layoutConfig.spacingX, layoutConfig.spacingY, morphHeroIndex, entranceKind]);

    const memoizedCards = useMemo(() => {
        return renderedIndexes.map((idx) => {
            const item = gridItems[idx];
            const coord = baseCoords[idx];
            if (!item || !coord) return null;

            const initialDx = dragX.get();
            const initialDy = dragY.get();
            const initialFrame = computeHexCardFrame(coord, initialDx, initialDy, cardFrameOptions);

            const animateEntrance = shouldAnimateItemEntrance(String(item.id));
            const trackKey = String(item.id);
            const isRemovingTrack = removingTrackKeys.has(trackKey);
            // 「移形換影」: the hero (the card the viewport restores onto + centres)
            // stays in its place while `kind === 'morph'` (the stand-in covers it,
            // and hands over to it); every other card that is actually on screen
            // settles into its slot from a short radial push, staggered by distance.
            //
            // 屏外的卡不參與：渲染環本身帶 200px 緩衝，那些卡使用者根本看不見，卻要付一次
            // 動畫（大歌單開啟時正是這些併發的動畫和首幀的掛載一起把主執行緒壓住）。
            const cardOnScreen = initialFrame.display !== 'none' && Number.parseFloat(initialFrame.opacity) > 0.05;
            const isMorphHero = Boolean(entranceKind === 'morph' && cardFlyInOffset && idx === morphHeroIndex);
            const isMorphFlyIn = Boolean(entranceKind && cardFlyInOffset && cardOnScreen && !isMorphHero);
            const morphFlyIn = isMorphFlyIn
                ? collectionMorphFlyIn(
                    { x: coord.baseX, y: coord.baseY },
                    { x: cardFlyInOffset!.hero.baseX, y: cardFlyInOffset!.hero.baseY },
                    cardFlyInOffset!.spacing,
                    cardFlyInOffset!.reach,
                    collectionMorphSeed(String(item.id)),
                )
                : null;
            return (
                <div
                    key={`${mode}-${item.id}`}
                    {...{ [GRID_CARD_ITEM_ID_ATTR]: String(item.id) }}
                    ref={(el) => {
                        if (el) {
                            cardWrapperRefs.current[idx] = el;
                            cardFrameStyleCachesRef.current[idx] = createHexCardFrameStyleCache(initialFrame);
                            return;
                        }

                        if (cardWrapperRefs.current[idx]?.dataset.foliaGridItemId === String(item.id)) {
                            cardWrapperRefs.current[idx] = null;
                            cardFrameStyleCachesRef.current[idx] = undefined;
                        }
                    }}
                    className="absolute select-none pointer-events-auto folia-grid-card-frame"
                    style={{
                        transformOrigin: 'center center',
                        contain: 'layout style',
                        backfaceVisibility: 'hidden',
                        perspective: '1200px',
                        display: initialFrame.display || undefined,
                        transform: initialFrame.transform,
                        opacity: initialFrame.opacity,
                        zIndex: initialFrame.zIndex,
                        '--queue-opacity': initialFrame.queueOpacity,
                        '--queue-pe': initialFrame.queuePointerEvents,
                        '--play-opacity': initialFrame.playOpacity,
                        '--play-scale': initialFrame.playScale,
                        '--play-pe': initialFrame.playPointerEvents,
                    } as React.CSSProperties}
                >
                    <motion.div
                        // The fly-in is the card's own Web Animation, begun in the commit that
                        // mounts it (see morphFlyIn.ts). To framer the card is at rest from the start.
                        ref={morphFlyIn ? card => playFlyIn(card, morphFlyIn) : undefined}
                        initial={isMorphHero
                            // Not shown until the stand-in hands over to it: the handover
                            // holds it and brings it in (standInHandover.ts).
                            ? false
                            : isMorphFlyIn
                                ? false
                                : animateEntrance
                                    ? { opacity: 0, scale: 0.98, rotateY: -90 }
                                    : false}
                        animate={isRemovingTrack
                            ? { opacity: [1, 1, 0], scale: [1, 0.98, 0.96], rotateY: [0, 180, 180] }
                            : {
                                // Key set must be identical across branches: if `rotate`
                                // appears only in the fly-in branch and the plan expires
                                // mid-flight, the key vanishes from animate and the card
                                // freezes at its crooked in-between angle forever.
                                opacity: 1,
                                x: 0,
                                y: 0,
                                scale: 1,
                                rotate: 0,
                                rotateY: 0,
                            }}
                        exit={{
                            opacity: 0,
                            scale: 0.98,
                            rotateY: 90,
                            transition: { duration: 0.36, ease: [0.4, 0, 0.2, 1] },
                        }}
                        transition={isRemovingTrack
                            ? { duration: TRACK_REMOVAL_ANIMATION_MS / 1000, times: [0, 0.72, 1], ease: TRACK_REMOVAL_BEZIER }
                            : entranceKind
                                ? { duration: 0.01 }
                                : { duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                            transformStyle: 'preserve-3d',
                            transformOrigin: 'center center',
                            willChange: 'transform, opacity',
                            pointerEvents: isRemovingTrack ? 'none' : undefined,
                            position: 'relative',
                        }}
                    >
                        <div style={{ backfaceVisibility: 'hidden' }}>
                            <PolaroidCard
                                item={item}
                                isDaylight={isDaylight}
                                theme={theme}
                                mode={mode}
                                t={t}
                                cardWidth={layoutConfig.cardWidth}
                                cardHeight={layoutConfig.cardHeight}
                                fullBleedCover={fullBleedCover}
                                sourceLabel={showTrackSource && item.rawTrack ? getTrackSourceLabel(item.rawTrack, t) : undefined}
                                swappedFromLabel={showTrackSource && item.rawTrack ? getTrackSwappedFromLabel(item.rawTrack, t) || undefined : undefined}
                                sourceHue={showTrackSource && item.rawTrack ? trackSourceHue(getTrackSourceKey(item.rawTrack)) : undefined}
                                ytmUploadPageUrl={mode === 'tracks' && item.rawTrack ? getYtmUploadPageUrl(item.rawTrack) : null}
                                sourcesVersion={sourcesVersion}
                                isEditMode={isEditMode}
                                onRemoveTrack={isRemovingTrack ? undefined : () => {
                                    if (item.rawTrack) void handleRemoveTrack(item.rawTrack, trackKey);
                                }}
                                onSelectArtist={onSelectArtist}
                                onSelectAlbum={onSelectAlbum}
                                onBeforeNestedNavigate={() => {
                                    persistNavigationState(idx);
                                }}
                                onEditLocalMetadata={(() => {
                                    const track = item.rawTrack;
                                    const songId = (track as UnifiedSong | undefined)?.localRef?.songId;
                                    if (!track || !songId || !canMatchSong) return undefined;
                                    return () => void mutations?.matchSong(track);
                                })()}
                                onSelect={() => {
                                    if (mode === 'tracks' && onSelectTrack && item.rawTrack) {
                                        persistNavigationState(idx);
                                        onSelectTrack(item.rawTrack, trackClickQueueRef.current);
                                    } else if (mode === 'collection' && onSelectCollection) {
                                        onSelectCollection(item.rawCollection || item);
                                    }
                                }}
                                onCenter={() => {
                                    if (isDraggingRef.current) return;
                                    centerOnIndex(idx, true);
                                }}
                                onAddQueue={() => {
                                    if (mode === 'tracks' && onAddTrackToQueue && item.rawTrack) {
                                        onAddTrackToQueue(item.rawTrack);
                                    }
                                }}
                                // 封面右上角懸浮才出現的兩顆（每張歌曲卡片都有，平時看不見）。
                                onCollect={mode === 'tracks' && onCollectTrack && item.rawTrack
                                    ? () => onCollectTrack(item.rawTrack!)
                                    : undefined}
                                onSaveToPlaylist={mode === 'tracks' && saveToPlaylist && item.rawTrack && canSaveToPlaylist?.(item.rawTrack)
                                    ? () => saveToPlaylist([item.rawTrack!])
                                    : undefined}
                                isFocused={idx === focusedIndex}
                                playbackMark={mode === 'tracks' ? trackPlaybackMark?.(item.rawTrack) ?? null : null}
                            />
                        </div>
                        <div
                            aria-hidden="true"
                            className="absolute inset-0 rounded-xl border shadow-lg theme-polaroid-card flex items-center justify-center"
                            style={{
                                backfaceVisibility: 'hidden',
                                transform: 'rotateY(180deg)',
                            }}
                        >
                            <div className="w-[58%] aspect-square rounded-full border border-current flex items-center justify-center opacity-30">
                                <Disc className="w-1/2 h-1/2" />
                            </div>
                        </div>
                    </motion.div>
                </div>
            );
        });
    }, [
        renderedIndexes,
        gridItems,
        baseCoords,
        isDaylight,
        theme,
        mode,
        t,
        layoutConfig.cardWidth,
        layoutConfig.cardHeight,
        cardFrameOptions,
        fullBleedCover,
        isEditMode,
        focusedIndex,
        onSelectTrack,
        onSelectCollection,
        onSelectArtist,
        onSelectAlbum,
        onAddTrackToQueue,
        onCollectTrack,
        saveToPlaylist,
        canSaveToPlaylist,
        trackPlaybackMark,
        canMatchSong,
        mutations,
        handleRemoveTrack,
        removingTrackKeys,
        persistNavigationState,
        shouldAnimateItemEntrance,
        cardFlyInOffset,
        morphHeroIndex,
        entranceKind,
    ]);

    // Refs for direct DOM manipulation — eliminates per-card useTransform subscriptions
    const cardWrapperRefs = useRef<(HTMLDivElement | null)[]>([]);
    const cardFrameStyleCachesRef = useRef<(HexCardFrameStyleCache | undefined)[]>([]);

    // Cleanup deferred focus state commits on unmount
    useEffect(() => {
        return () => {
            if (pendingFocusCommitTimeoutRef.current) {
                clearTimeout(pendingFocusCommitTimeoutRef.current);
            }
        };
    }, []);

    /**
     * Single centralized rAF loop: subscribes to dragX/dragY ONCE and only
     * updates the mounted viewport-near card set resolved from the hex grid.
     */
    useEffect(() => {
        let rafId: number | null = null;

        const update = () => {
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                const dx = dragX.get();
                const dy = dragY.get();
                updateRenderedIndexesForViewport(dx, dy);

                let closestIdx = focusedIndexRef.current;
                let minDistSq = Infinity;
                const activeIndexes = renderedIndexesRef.current;

                for (let activeIndex = 0; activeIndex < activeIndexes.length; activeIndex++) {
                    const i = activeIndexes[activeIndex];
                    const coord = baseCoords[i];
                    if (!coord) continue;
                    const frame = computeHexCardFrame(coord, dx, dy, cardFrameOptions);

                    // Track closest card for focusedIndex
                    if (frame.distanceSq < minDistSq) {
                        minDistSq = frame.distanceSq;
                        closestIdx = i;
                    }

                    const el = cardWrapperRefs.current[i];
                    if (!el) continue;
                    const cache = cardFrameStyleCachesRef.current[i] ?? {};
                    cardFrameStyleCachesRef.current[i] = cache;
                    applyHexCardFrameStyles(el, frame, cache);
                }

                // Keep continuous focus out of React state during drag frames.
                focusedIndexRef.current = closestIdx;
            });
        };

        // Run once immediately to position all cards
        update();

        const unsubX = dragX.on('change', update);
        const unsubY = dragY.on('change', update);
        return () => {
            unsubX();
            unsubY();
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [dragX, dragY, baseCoords, cardFrameOptions, updateRenderedIndexesForViewport]);

    // Setup arrow keyboard navigation
    useEffect(() => {
        if (!isActive) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable || Boolean(target.closest('button, input, select, textarea, a[href]')))
            ) return;

            if (e.key === 'Enter') {
                if (
                    e.repeat
                    || isEditMode
                    || isFiltering
                    || showSidePanel
                    || showCutInPanel
                    || isPlaylistPickerOpen
                    || isCreatePlaylistOpen
                    || isDeleteFolderOpen
                    || isDeletePlaylistOpen
                ) return;

                const focusedItem = gridItems[focusedIndex];
                if (!focusedItem) return;
                if (mode === 'tracks' && onSelectTrack && focusedItem.rawTrack) {
                    e.preventDefault();
                    persistNavigationState(focusedIndex);
                    onSelectTrack(focusedItem.rawTrack, trackClickQueue);
                } else if (mode === 'collection' && onSelectCollection) {
                    e.preventDefault();
                    onSelectCollection(focusedItem.rawCollection || focusedItem);
                }
                return;
            }

            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault();
                if (gridItems.length === 0) return;

                const curr = baseCoords[focusedIndex];
                let bestNextIdx = focusedIndex;
                let minDist = Infinity;

                baseCoords.forEach((coord, idx) => {
                    if (idx === focusedIndex) return;

                    const dx = coord.baseX - curr.baseX;
                    const dy = coord.baseY - curr.baseY;

                    let isMatch = false;
                    if (e.key === 'ArrowLeft' && dx < -50 && Math.abs(dy) < 180) isMatch = true;
                    if (e.key === 'ArrowRight' && dx > 50 && Math.abs(dy) < 180) isMatch = true;
                    if (e.key === 'ArrowUp' && dy < -50 && Math.abs(dx) < 200) isMatch = true;
                    if (e.key === 'ArrowDown' && dy > 50 && Math.abs(dx) < 200) isMatch = true;

                    if (isMatch) {
                        const dist = dx * dx + dy * dy;
                        if (dist < minDist) {
                            minDist = dist;
                            bestNextIdx = idx;
                        }
                    }
                });

                if (bestNextIdx !== focusedIndex) {
                    centerOnIndex(bestNextIdx, true);
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [
        baseCoords,
        trackClickQueue,
        focusedIndex,
        gridItems,
        isCreatePlaylistOpen,
        isDeleteFolderOpen,
        isDeletePlaylistOpen,
        isEditMode,
        isActive,
        isPlaylistPickerOpen,
        mode,
        onSelectCollection,
        onSelectTrack,
        persistNavigationState,
        isFiltering,
        showCutInPanel,
        showSidePanel,
    ]);

    const progressiveLoading = deriveProgressiveLoadingState(
        gridItems.length,
        isLoading || (mode === 'tracks' && loading),
        backgroundLoading
    );
    const showLoading = progressiveLoading.initialLoading;
    // The stand-in hands over to the hero card (standInHandover.ts). Looked at after every
    // commit: the handover starts in the commit that mounts the hero, which is held out of sight
    // from then on, and is told once the flight to the stand-in is over (the plan is gone). The
    // stand-in goes when the handover says so.
    useLayoutEffect(() => {
        const standInCard = standInCardRef.current;
        if (!standIn || !standInCard) {
            standInHandoverRef.current?.cancel();
            standInHandoverRef.current = null;
            return;
        }
        if (!standInHandoverRef.current) {
            const hero = cardWrapperRefs.current[morphHeroIndex]?.firstElementChild;
            const hasHero = hero instanceof HTMLElement;
            // No hero is to come to a page whose flight is over and that has stopped reading
            // with no cards, or shows cards with the hero not among them. Cards that have been
            // read are mounted a commit later: until then one may come.
            const noHeroToCome = !morphPlan && !showLoading && (gridItems.length === 0 || renderedIndexes.length > 0);
            if (hasHero || noHeroToCome) {
                standInHandoverRef.current = handOverStandIn(
                    standInCard,
                    hasHero ? hero : null,
                    () => setStandIn(current => current && { ...current, gone: true }),
                    () => setStandIn(null),
                );
            }
        }
        if (!morphPlan) standInHandoverRef.current?.land();
    });
    useEffect(() => () => {
        standInHandoverRef.current?.cancel();
        standInHandoverRef.current = null;
    }, []);

    // "Where is the song that is playing" (app/playing-song-locator/playingSongLocator.ts): this page answers the
    // question put to it. A song among its cards is centred. One that is not is reported once no
    // filter hides any card: at once to the page's own button, and to a question the page was
    // opened for once no further card can come. The answer is that the song is not here where
    // the list is whole, and that the page cannot tell where it is not (cards are still to come,
    // or the reading failed). Declared after the effects that place the grid when it opens, so
    // that on a page opened for this the song's card is where it ends.
    const playingSongKey = usePlaybackStore(state => (state.currentSong ? getPlaybackSongKey(state.currentSong) : null));
    const locateRequest = usePlayingSongLocatorStore(state => state.request);
    const isPlayingSongHere = useMemo(() => (
        mode === 'tracks' && playingSongKey !== null && displayTracks.some(track => getPlaybackSongKey(track) === playingSongKey)
    ), [displayTracks, mode, playingSongKey]);
    // Further cards may still come while the resource reads its first page or fills the rest in
    // the background; a read that failed (the first page, a page of the background fill, or a
    // Navidrome read) brings nothing more and leaves the list short of what it did not reach. The
    // snapshot says both in one update with the tracks they speak of.
    // 重讀失敗但手上還是上次整張讀完的那份（resource 的 tracksWhole）：列表是全的，不算「沒讀全」。
    const hasReadFailed = Boolean((loadError && !resourceSnapshot?.tracksWhole) || backgroundLoadError);
    const cardsStillArriving = isLoading || loading || backgroundLoading;
    const pageKey = navigationKey ?? collectionKey(collection);
    const isLocateAsked = locateRequest !== null && mode === 'tracks' && locateRequest.collectionKey === pageKey;
    const locateOnThisPage = useCallback(() => locatePlayingSongOnPage(pageKey), [pageKey]);
    // Counts the times the song was found: the list beside the grid goes to its row each time,
    // also when the grid already stood on its card.
    const [locatedTimes, setLocatedTimes] = useState(0);
    // The row of the focused card in that list. The list holds every track; under a filter the
    // grid has fewer cards, and the card's index among them is another song's row.
    const listFocusedIndex = useMemo(() => {
        const track = hasSearchQuery ? gridItems[focusedIndex]?.rawTrack : undefined;
        const row = track ? displayTracks.indexOf(track) : -1;
        return row >= 0 ? row : focusedIndex;
    }, [displayTracks, focusedIndex, gridItems, hasSearchQuery]);
    useEffect(() => {
        if (!locateRequest || !isActive || !isLocateAsked) return;
        const index = gridItems.findIndex(item => item.rawTrack !== undefined && getPlaybackSongKey(item.rawTrack) === locateRequest.songKey);
        const step = resolveLocateStep({
            isHere: index >= 0,
            isFiltered: Boolean(searchQuery || hasSearchQuery),
            waits: locateRequest.waits,
            cardsStillArriving,
            hasReadFailed,
        });
        if (step.kind === 'wait') return;
        if (step.kind === 'unfilter') {
            // A filter may be what hides it: it is looked for again among all the cards.
            if (searchQuery) setSearchQuery('');
            return;
        }
        if (step.answer === true) {
            centerOnIndex(index, true);
            setLocatedTimes(times => times + 1);
        } else if (step.answer === 'unread') {
            // Why the page took its list for not whole, for the day a listener sees a whole one called so.
            console.log(`[Locate] The list is not whole: ${displayTracks.length} tracks, reading ${isLoading || loading}, filling up ${backgroundLoading}, failed ${hasReadFailed}`);
        }
        answerLocateRequest(locateRequest.nonce, step.answer);
    }, [backgroundLoading, cardsStillArriving, displayTracks.length, gridItems, hasReadFailed, hasSearchQuery, isActive, isLoading, isLocateAsked, loading, locateRequest, searchQuery]);
    // 大歌單要分幾十頁補齊，只寫「載入中」使用者會以為歌丟了；拿得到總數就把進度寫出來。
    const backgroundSyncTotal = collectionDetail?.trackCount ?? collection?.trackCount;
    const backgroundSyncCounts = resolveCollectionSyncCounts(tracks.length, backgroundSyncTotal);
    const backgroundSyncLabel = backgroundLoadError
        ? (backgroundSyncCounts ? t('playlist.syncInterruptedProgress', backgroundSyncCounts) : t('playlist.syncInterrupted'))
        : (backgroundSyncCounts ? t('playlist.syncProgress', backgroundSyncCounts) : t('playlist.loading'));
    // What went wrong, said in the empty page and in the background banner's hover text.
    const uploadsReadFailed = isYtmUploadsReadFailure(collection, loadError?.cause);
    const loadFailureSaid = loadFailure && !hasSearchQuery
        ? uploadsReadFailed ? { title: t('playlist.ytmUploadsReadFailed'), note: undefined, quote: undefined } : onlineFailureMessage(loadFailure, t)
        : null;
    const backgroundFailureSaid = backgroundFailure ? onlineFailureMessage(backgroundFailure, t) : null;

    const displayCollection = mutationSnapshot.renamedTo && collection ? { ...collection, name: mutationSnapshot.renamedTo } : collection;
    const infoCollection = collectionDetail || ytmLabel
        ? { ...displayCollection, ...collectionDetail, ...(ytmLabel ? { name: ytmLabel } : {}) }
        : displayCollection;
    const coverUrl = infoCollection?.coverUrl || '';
    const infoPanelCoverUrl = infoCollection?.coverUrl || '';
    // 只有 tracks 模式下的合集才有切入面板，沒有面板時標題不做成可點控制元件
    const hasCutInPanel = mode === 'tracks' && Boolean(collection);

    // Everything the palette is allowed to do to this grid, and the branch rules that decide which
    // of it applies. Declared next to the buttons it mirrors so the two cannot disagree; the actual
    // gating and dispatch live in ../library/core/collection/collectionSurface.
    // core 動作（播放範圍、排序、重新拉取、來源維護、訂閱）與 TUI 同一個建置函式、同一份控制器快照；
    // 網格只補自己的資訊面板、曲目側欄與編輯模式。
    const gridSurfaceParams = buildCoreSurfaceParams({
        declaredActions,
        filteredTrackCount: contextActionTracks.length,
        isFilterActive: hasSearchQuery,
        supportsLocalTrackSorting,
        sortField: localTrackSortField,
        sortDirection: localTrackSortDirection,
        setSortField: handleLocalTrackSortFieldChange,
        setSortDirection: handleLocalTrackSortDirectionChange,
        canReloadOnlineCollection: canReloadOnlineCollection && !loading,
        playFiltered: () => onPlayAll?.(contextActionTracks),
        shufflePlayFiltered: onShufflePlayAll ? () => onShufflePlayAll(contextActionTracks) : undefined,
        enqueueFiltered: () => onAddAllToQueue?.(contextActionTracks),
        collectFiltered: onCollectAll ? () => onCollectAll(contextActionTracks) : undefined,
        reloadOnlineCollection,
        mutationSnapshot,
        mutations: mutations ?? null,
    }, {
        hasInfoPanel: hasCutInPanel,
        hasTrackList: mode === 'tracks' && displayTracks.length > 0,
        canEditPlaylist,
        isInfoPanelOpen: showCutInPanel,
        isTrackListOpen: showSidePanel,
        isEditMode,
        toggleInfoPanel: () => setShowCutInPanel(current => !current),
        toggleTrackList: () => setShowSidePanel(current => !current),
        toggleEditMode: handleEditModeToggle,
    });
    useGridSurfaceRegistration({
        isInteractive: isActive,
        getState: () => buildGridSurfaceState(gridSurfaceParams),
        run: (action) => runGridSurfaceAction(action, gridSurfaceParams),
    });

    // 專輯歌手：能開啟的才做成按鈕（與 Bravais 專輯海報同一條規則，線上的問平臺，佔位 id 不當真）。
    const albumArtists = infoCollection && Array.isArray(infoCollection.artists)
        ? resolveCollectionArtistLinks(infoCollection, resolveCollectionArtistCatalogId)
        : [];
    const albumAlias = infoCollection?.aliases?.[0];
    const albumPublishedAt = infoCollection?.publishedAt;
    const albumPublisher = infoCollection?.publisher;

    return (
        <motion.div
            data-ponder-page-scope="grid-view-page"
            data-library-renderer="grid"
            data-library-surface="collection"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={pageExit}
            className="fixed inset-0 z-[110] flex flex-col justify-between overflow-hidden select-none"
            style={{
                backgroundColor: 'var(--bg-color)',
                color: 'var(--text-primary)',
            }}
        >
            {coverUrl && (
                <div
                    className="absolute inset-0 pointer-events-none overflow-hidden select-none z-0"
                    style={{ opacity: isDaylight ? 0.18 : 0.12 }}
                >
                    <img
                        src={toHttps(getLowResCoverUrl(coverUrl))}
                        alt=""
                        className="w-full h-full object-cover scale-110 filter blur-[30px]"
                    />
                </div>
            )}
            {/* 「我是當前這層網格」的標記，放在根節點裡：移形換影的測量只在這個子樹裡找卡片和
                落點，否則正在退出的上一層網格會被當成落點。訂閱關在子元件裡，見 ActiveGridMarker。 */}
            <ActiveGridMarker />

            <button
                // 返回按鈕表示看完了（onDone）：宿主清掉瀏覽會話、讓每套 suite 忘掉佈局記錄（網格的 sessionStorage
                // 記錄經 entry 的 layout.forget），再返回。Escape 與瀏覽器後退保留（onBack）。P4.5 起不在這裡清。
                onClick={onDone}
                className={`absolute left-6 ${lowerBackButton ? 'top-12' : 'top-5'} w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-lg hover:scale-105 active:scale-95 z-[70]`}
                style={{
                    backgroundColor: isDaylight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)',
                    backdropFilter: 'blur(8px)',
                }}
            >
                <ChevronLeft size={20} />
            </button>

            {(progressiveLoading.backgroundLoading || backgroundLoadError) && (
                <button
                    type="button"
                    onClick={resumeBackgroundSync}
                    disabled={!backgroundLoadError}
                    className="absolute right-6 top-5 z-[70] flex items-center gap-2 rounded-full px-3 py-2 text-xs tabular-nums backdrop-blur-md disabled:cursor-default"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--bg-color) 65%, transparent)' }}
                    title={backgroundFailureSaid
                        ? t('playlist.syncFailedHint', {
                            error: backgroundFailureSaid.quote
                                ? `${backgroundFailureSaid.title}: ${[backgroundFailureSaid.quote.text, backgroundFailureSaid.quote.code].filter(Boolean).join(' ')}`
                                : backgroundFailureSaid.title,
                        })
                        : backgroundSyncLabel}
                >
                    <RefreshCw size={14} className={progressiveLoading.backgroundLoading ? 'animate-spin' : ''} />
                    {backgroundSyncLabel}
                    {backgroundLoadError && <span className="font-semibold">{t('ui.retry')}</span>}
                </button>
            )}

            {/* Center Clickable Area */}
            <div
                onClick={() => {
                    if (!hasCutInPanel) return;
                    setShowCutInPanel(!showCutInPanel);
                }}
                className={`group/grid-title absolute left-1/2 top-5 -translate-x-1/2 z-[70] text-center flex flex-col items-center select-none transition-all px-5 py-2 rounded-2xl backdrop-blur-md ${hasCutInPanel ? 'cursor-pointer hover:scale-[1.01] active:scale-98' : ''}`}
                style={{
                    backgroundColor: 'color-mix(in srgb, var(--bg-color) 20%, transparent)',
                    color: 'var(--text-primary)',
                }}
            >
                <h2 className="text-lg font-bold tracking-tight flex items-center gap-1.5 justify-center">
                    {infoCollection?.name || collectionName || title}
                    {hasCutInPanel && <GridPanelToggleIndicator isOpen={showCutInPanel} />}
                </h2>
                {(infoCollection?.description || subtitle) && (
                    <p className="mt-0.5 max-w-[min(40rem,calc(100vw-8rem))] text-xs leading-relaxed opacity-50 line-clamp-2 whitespace-normal break-words">
                        {infoCollection?.description || subtitle}
                    </p>
                )}
            </div>

            {/* Honeycomb Drag/Viewport Canvas Area */}
            <div
                ref={containerRef}
                onPointerDown={(event) => {
                    if (event.button !== 0) return; // 僅限滑鼠左鍵或主要指標拖動

                    const target = event.target as HTMLElement;
                    // 如果點選了按鈕、輸入框、連結或設定面板，則不觸發拖動
                    if (
                        target.closest('button') ||
                        target.closest('input') ||
                        target.closest('a') ||
                        target.closest('textarea') ||
                        target.closest('.theme-glass-panel')
                    ) {
                        return;
                    }

                    // 向上遍歷判斷是否在卡片內部點選了具有 cursor-pointer 的非卡片元素（例如歌手、專輯連結）
                    let current: HTMLElement | null = target;
                    while (current && !current.classList.contains('theme-polaroid-card')) {
                        if (current.classList.contains('cursor-pointer')) {
                            return;
                        }
                        current = current.parentElement;
                    }

                    dragControls.start(event);
                }}
                className="w-full flex-1 relative flex items-center justify-center cursor-grab active:cursor-grabbing overflow-hidden"
                style={{ touchAction: 'none' }}
            >
                {showLoading ? (
                    // (The stand-in says it where it shows: both stand at the middle.)
                    !standIn && (
                        <div className="flex flex-col items-center gap-4 opacity-50">
                            <Loader2 className="animate-spin" size={32} />
                            <span className="text-sm font-semibold font-sans">{t('playlist.loading')}</span>
                        </div>
                    )
                ) : gridItems.length === 0 ? (
                    <div className="max-w-md px-6 text-center text-sm font-sans opacity-40">
                        {loadFailureSaid
                            ? (
                                <>
                                    <p>{loadFailureSaid.title}</p>
                                    {uploadsReadFailed && canReloadOnlineCollection && (
                                        <button type="button" className="mt-2 underline" onClick={reloadOnlineCollection}>{t('ui.retry')}</button>
                                    )}
                                    {loadFailureSaid.note && <p>{loadFailureSaid.note}</p>}
                                    {loadFailureSaid.quote && (
                                        <p className="mt-1 text-xs [overflow-wrap:anywhere]">
                                            {loadFailureSaid.quote.text}
                                            {loadFailureSaid.quote.code && <code className="ml-1.5 font-mono">{loadFailureSaid.quote.code}</code>}
                                        </p>
                                    )}
                                </>
                            )
                            : hasSearchQuery ? (t('home.gridSearchNoResults'))
                                // Given no tracks because their read failed: not a collection that holds none.
                                : loadError && !hasSearchQuery ? t('playlist.loadFailedPlain') : (t('home.loadingLibrary'))}
                    </div>
                ) : (
                    <motion.div
                        data-grid-canvas
                        drag
                        dragListener={false}
                        dragControls={dragControls}
                        dragConstraints={dragBounds}
                        dragElastic={0.05}
                        dragTransition={{ power: 0.16, timeConstant: 220 }}
                        onDragStart={() => {
                            if (pendingFocusCommitTimeoutRef.current) {
                                clearTimeout(pendingFocusCommitTimeoutRef.current);
                                pendingFocusCommitTimeoutRef.current = null;
                            }
                            isDraggingRef.current = true;
                        }}
                        onDragEnd={() => {
                            setTimeout(() => {
                                isDraggingRef.current = false;
                                flushHeldResourceSnapshot();
                                scheduleFocusedIndexCommit(140);
                            }, 50);
                        }}
                        style={{ x: dragX, y: dragY, background: 'rgba(0,0,0,0)', touchAction: 'none' }}
                        className="absolute inset-0 flex items-center justify-center cursor-grab active:cursor-grabbing bg-transparent"
                    >
                        <AnimatePresence initial={false}>
                            {memoizedCards}
                        </AnimatePresence>
                    </motion.div>
                )}

                {/* The stand-in: where the centred card stands (the middle of this box, at the
                    centred card's scale), in a card's frame. Not on the canvas, so a drag does
                    not move it from under a cover in flight. It goes when its handover to the
                    hero card says so, by then turned edge-on or faded out: nothing here takes it
                    off the screen. `perspective` as the cards' own boxes have it, for its turn. */}
                {standIn && !standIn.gone && (
                    <motion.div
                        aria-hidden="true"
                        className="absolute left-1/2 top-1/2 z-[60] pointer-events-none"
                        style={{ x: '-50%', y: '-50%', scale: HEX_CARD_CENTER_SCALE, perspective: '1200px' }}
                    >
                        <div
                            ref={standInCardRef}
                            {...{ [MORPH_FRAME_ATTR]: '' }}
                            {...(fullBleedCover ? { [MORPH_TARGET_ATTR]: '' } : {})}
                            className={`relative rounded-xl border shadow-lg theme-polaroid-card ${fullBleedCover ? 'overflow-hidden' : 'p-3'}`}
                            style={{ width: layoutConfig.cardWidth, [fullBleedCover ? 'height' : 'minHeight']: layoutConfig.cardHeight }}
                        >
                            <div
                                {...(fullBleedCover ? {} : { [MORPH_TARGET_ATTR]: '' })}
                                className={fullBleedCover
                                    ? 'absolute inset-0 bg-zinc-200/60 dark:bg-zinc-800/60'
                                    : 'relative w-full aspect-square rounded-lg overflow-hidden bg-zinc-200/60 dark:bg-zinc-800/60 shadow-inner'}
                            >
                                {standIn.coverUrl && (
                                    <img src={standIn.coverUrl} alt="" draggable={false} decoding="sync" className="absolute inset-0 h-full w-full object-cover" />
                                )}
                            </div>
                            {fullBleedCover && <div className="absolute inset-0" style={{ backgroundImage: fullBleedScrim(isDaylight) }} />}
                            {/* The title that flies with the cover (the clicked card's; the
                                collection's own where that card has none), where a card's
                                title stands, and under it what the page is doing. */}
                            <div className={fullBleedCover ? 'absolute inset-x-0 bottom-0 flex flex-col gap-1 p-3 text-left' : 'pt-3 text-left'}>
                                <div
                                    {...{ [CARD_TITLE_ATTR]: '' }}
                                    className={fullBleedCover
                                        ? 'text-sm font-bold tracking-tight leading-snug line-clamp-3 whitespace-normal break-words'
                                        : 'text-s font-bold tracking-tight opacity-90 max-w-full line-clamp-4 whitespace-normal break-words'}
                                >
                                    {ytmLabel ?? standIn.title ?? collectionName ?? title}
                                </div>
                                {showLoading && (
                                    <div className="mt-1 flex items-center gap-2 text-xs font-semibold font-sans opacity-60">
                                        <Loader2 className="animate-spin shrink-0" size={14} />
                                        <span className="truncate">{t('playlist.loading')}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}

                {/* Cut-in Info Panel Overlay */}
                <AnimatePresence>
                    {showCutInPanel && mode === 'tracks' && collection && (
                        <motion.div
                            data-wheel-scroll-region
                            onWheelCapture={event => event.stopPropagation()}
                            initial={{ opacity: 0, x: -60, scale: 0.95 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, x: -60, scale: 0.95 }}
                            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                            className="absolute left-6 top-24 w-80 rounded-3xl z-[80] overflow-y-auto overscroll-contain hide-scrollbar flex flex-col p-6 shadow-2xl border backdrop-blur-2xl pointer-events-auto theme-glass-panel"
                            style={{
                                bottom: bottomBarPanelBottomPx,
                                boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.2)',
                            }}
                        >
                            {/* Cover Image */}
                            <div className="w-full aspect-square rounded-2xl overflow-hidden shadow-lg mb-4 bg-zinc-800/20 relative shrink-0">
                                {infoPanelCoverUrl ? (
                                    <img src={getSizedCoverUrl(toHttps(infoPanelCoverUrl), 512)} alt={infoCollection?.name || title} decoding="async" className="w-full h-full object-cover select-none pointer-events-none" />
                                ) : (
                                    <Disc size={64} className="opacity-20 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                                )}
                                {showSubscribeButton && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            void handleToggleSubscribe();
                                        }}
                                        className="absolute bottom-3 right-3 w-10 h-10 rounded-full flex items-center justify-center transition-all shadow-lg active:scale-90 z-10 border border-white/10 hover:scale-105 cursor-pointer backdrop-blur-md"
                                        style={{
                                            backgroundColor: isDaylight ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.5)',
                                        }}
                                        title={playlistSubscribed ? (isOnlineAlbum ? t('options.unsubscribeAlbum') : t('options.unsubscribePlaylist')) : (isOnlineAlbum ? t('options.subscribeAlbum') : t('options.subscribePlaylist'))}
                                    >
                                        <Star
                                            key={starPresses}
                                            size={18}
                                            className={`${starPresses > 0 ? 'star-pop ' : ''}${playlistSubscribed ? 'text-yellow-500 fill-yellow-500' : 'opacity-60 hover:opacity-100'}`}
                                            style={{ color: playlistSubscribed ? undefined : 'var(--text-primary)' }}
                                        />
                                    </button>
                                )}
                            </div>

                            {/* Title & Creator */}
                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain custom-scrollbar pr-1 space-y-4 text-left min-w-0">
                                <div>
                                    {canRename && isEditMode ? (
                                        <input
                                            value={editableTitle}
                                            onChange={(event) => setEditableTitle(event.target.value)}
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter') {
                                                    event.preventDefault();
                                                    void handleSourceEditToggle();
                                                }
                                            }}
                                            className="w-full rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-xl font-bold outline-none transition-colors focus:border-sky-400"
                                            style={{ color: 'var(--text-primary)' }}
                                            autoFocus
                                        />
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={!mutationCapabilities.editEntity.supported}
                                            onClick={handleEditEntity}
                                            className="text-left text-xl font-bold line-clamp-2 leading-snug disabled:cursor-default"
                                        >
                                            {infoCollection?.name || title}
                                        </button>
                                    )}
                                    {infoCollection?.creator && (
                                        <div className="flex items-center gap-2 mt-2 text-xs opacity-60">
                                            <div className="w-5 h-5 rounded-full overflow-hidden">
                                                <img src={toHttps(infoCollection.creator.avatarUrl)} alt="avatar" className="w-full h-full object-cover" />
                                            </div>
                                            <span className="font-semibold">{infoCollection.creator.nickname}</span>
                                        </div>
                                    )}
                                    <div className="text-[10px] opacity-40 mt-1.5">
                                        {(isDailyRecommendationsCollection || infoCollection?.trackCount !== undefined) && (
                                            <span>{isDailyRecommendationsCollection ? displayTracks.length : infoCollection.trackCount} {t('home.songs')}</span>
                                        )}
                                        {infoCollection?.playCount !== undefined && <span> • {infoCollection.playCount} {t('playlist.plays')}</span>}
                                    </div>
                                    {isDailyRecommendationsCollection && (
                                        <GridDailyRecommendationControls
                                            mutations={mutations}
                                            snapshot={mutationSnapshot}
                                            loading={loading}
                                            isDaylight={isDaylight}
                                            theme={theme}
                                            onBeforeSwitch={exitEditMode}
                                            onStatusMessage={onStatusMessage}
                                        />
                                    )}
                                    {isAlbumCollection && (
                                        <div className="mt-3 space-y-1.5 text-xs opacity-60" style={{ color: 'var(--text-secondary)' }}>
                                            {albumAlias && (
                                                <div className="font-medium opacity-80">{albumAlias}</div>
                                            )}
                                            {albumArtists.length > 0 ? (
                                                <div className="flex flex-wrap gap-x-2 gap-y-1">
                                                    {albumArtists.map(({ artist, targetId }, index) => (
                                                        targetId !== undefined && onSelectArtist ? (
                                                            <button
                                                                key={`${artist.id}-${index}`}
                                                                type="button"
                                                                onClick={() => onSelectArtist(targetId, artist)}
                                                                className="font-semibold hover:underline"
                                                            >
                                                                {artist.name}
                                                            </button>
                                                        ) : (
                                                            <span key={`${artist.id}-${index}`} className="font-semibold">{artist.name}</span>
                                                        )
                                                    ))}
                                                </div>
                                            ) : null}
                                            {albumArtists.length === 0 && infoCollection?.albumArtist && (
                                                <div className="font-semibold">{infoCollection.albumArtist}</div>
                                            )}
                                            {(formatAlbumDate(albumPublishedAt) || albumPublisher) && (
                                                <div>
                                                    {[formatAlbumDate(albumPublishedAt), albumPublisher]
                                                        .filter(Boolean)
                                                        .join(' • ')}
                                                </div>
                                            )}
                                            {isNavidromeCollection && (
                                                <div>
                                                    {[infoCollection?.albumYear, infoCollection?.albumGenre, formatAlbumDuration(infoCollection?.albumDuration)]
                                                        .filter(Boolean)
                                                        .join(' • ')}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {infoCollection?.description && (
                                    <p data-wheel-scroll-region className="text-xs opacity-65 leading-relaxed break-words whitespace-pre-wrap max-h-40 overflow-y-auto overscroll-contain pr-1">
                                        {infoCollection.description}
                                    </p>
                                )}
                            </div>

                            {/* Buttons Area */}
                            <div
                                // 這一排裡有重掃、整理 tag 和刪除，刪除是不可逆的 ——
                                // 思索把整塊認成一個目標，指著哪一顆都講得到。
                                data-ponder={isLocalCollection ? 'local-folder-actions' : 'online-collection-actions'}
                                className="space-y-2 mt-4 pt-4 border-t shrink-0"
                                style={{ borderTopColor: 'color-mix(in srgb, var(--text-primary) 12%, transparent)' }}
                            >
                                {/* 「播放全部」：聲明瞭隨機播放時切成兩半，右邊一格隨機播放（當前範圍打亂後成為佇列）。 */}
                                <div
                                    role={onShufflePlayAll ? 'group' : undefined}
                                    aria-label={onShufflePlayAll ? t('playlist.playAll') : undefined}
                                    className={`w-full flex rounded-full shadow-md transition-transform overflow-hidden${contextActionTracks.length > 0 ? ' hover:scale-102 active:scale-98' : ' opacity-40'}`}
                                    style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-color)' }}
                                >
                                    <button
                                        onClick={() => {
                                            if (onPlayAll && contextActionTracks.length > 0) {
                                                onPlayAll(contextActionTracks);
                                            }
                                        }}
                                        disabled={contextActionTracks.length === 0}
                                        data-grid-action="play-scope"
                                        className="flex-1 min-w-0 py-3 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-default"
                                    >
                                        <Play size={14} fill="currentColor" />
                                        {hasSearchQuery
                                            ? t('playlist.playFilteredTracks', { count: contextActionTracks.length })
                                            : t('playlist.playAll')}
                                    </button>
                                    {onShufflePlayAll && (
                                        <button
                                            onClick={() => {
                                                if (contextActionTracks.length > 0) onShufflePlayAll(contextActionTracks);
                                            }}
                                            disabled={contextActionTracks.length === 0}
                                            data-grid-action="shuffle-scope"
                                            aria-label={t('playlist.shufflePlay')}
                                            title={t('playlist.shufflePlay')}
                                            className="shrink-0 px-4 flex items-center justify-center border-l cursor-pointer disabled:cursor-default"
                                            style={{ borderLeftColor: 'color-mix(in srgb, var(--bg-color) 30%, transparent)' }}
                                        >
                                            <Shuffle size={14} />
                                        </button>
                                    )}
                                </div>
                                <button
                                    onClick={() => {
                                        if (onAddAllToQueue && contextActionTracks.length > 0) {
                                            onAddAllToQueue(contextActionTracks);
                                        }
                                    }}
                                    disabled={contextActionTracks.length === 0}
                                    className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                >
                                    <ListPlus size={14} />
                                    {hasSearchQuery
                                        ? t('playlist.addFilteredTracksToQueue', { count: contextActionTracks.length })
                                        : t('navidrome.addToQueue')}
                                </button>
                                {onCollectAll && (
                                    <button
                                        onClick={() => {
                                            if (contextActionTracks.length > 0) onCollectAll(contextActionTracks);
                                        }}
                                        disabled={contextActionTracks.length === 0}
                                        data-grid-action="collect-scope"
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        <NotebookPen size={14} />
                                        {hasSearchQuery
                                            ? t('scratchpad.collectFiltered', { count: contextActionTracks.length })
                                            : t('scratchpad.collectScope')}
                                    </button>
                                )}
                                {mutationCapabilities.saveToFolia.supported && (
                                    <button
                                        onClick={() => void mutations?.saveToFolia()}
                                        data-grid-action="save-to-folia"
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <ListPlus size={14} />
                                        {t('foliaTransfer.saveAction')}
                                    </button>
                                )}
                                {mutationCapabilities.refreshFromOrigin.supported && (
                                    <button
                                        onClick={() => void mutations?.refreshFromOrigin()}
                                        data-grid-action="refresh-from-origin"
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <RefreshCw size={14} />
                                        {t('foliaTransfer.refreshAction')}
                                    </button>
                                )}
                                {canAddNavidromeToPlaylist && (
                                    <button
                                        onClick={() => setIsPlaylistPickerOpen(true)}
                                        disabled={playableTracks.length === 0 || isSourceActionPending}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        <Plus size={14} />
                                        {t('localMusic.addToPlaylist')}
                                    </button>
                                )}
                                {mutationCapabilities.resyncFolder.supported && (
                                    <button
                                        onClick={handleResyncLocalFolder}
                                        disabled={isSourceActionPending}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        {isSourceActionPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                        {t('localMusic.reimport')}
                                    </button>
                                )}
                                {mutationCapabilities.organizeSongInfo.supported && (
                                    <button
                                        onClick={handleOrganizeSongInfo}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <Tags size={14} />
                                        {t('localMusic.organizeSongInfo')}
                                    </button>
                                )}
                                {mutationCapabilities.resyncAllFolders.supported && (
                                    <button
                                        onClick={handleResyncAllLocalFolders}
                                        disabled={isSourceActionPending}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        {isSourceActionPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                        {t('localMusic.reimport')}
                                    </button>
                                )}
                                {canReloadOnlineCollection && (
                                    <button
                                        onClick={reloadOnlineCollection}
                                        disabled={loading}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                        {t('playlist.reload')}
                                    </button>
                                )}
                                {canEditPlaylist && (
                                    <button
                                        onClick={handleEditModeToggle}
                                        disabled={isSourceActionPending}
                                        // 思索靠這個屬性認出它。類名會改，屬性不會。
                                        data-ponder="grid-view-edit-mode"
                                        className={`w-full py-2.5 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${isEditMode ? 'bg-red-500/20 text-red-500 border border-red-500/30' : 'bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900'}`}
                                    >
                                        {isSourceActionPending ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                                        {isDailyRecommendationsCollection
                                            ? (isEditMode ? t('home.finishManagingRecommendations') : t('home.manageRecommendations'))
                                            : (isEditMode ? t('localMusic.finishEditing') : t('localMusic.editPlaylist'))}
                                    </button>
                                )}
                                {mutationCapabilities.reorderPlaylist.supported && (
                                    <button
                                        onClick={() => void mutations?.reorderPlaylist()}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <ListOrdered size={14} />
                                        {t('localPlaylistOrder.edit')}
                                    </button>
                                )}
                                {mutationCapabilities.exportPlaylist.supported && (
                                    <button
                                        onClick={handleExportLocalPlaylist}
                                        disabled={isSourceActionPending}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                                    >
                                        {isSourceActionPending ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                                        {t('localMusic.exportPlaylist')}
                                    </button>
                                )}
                                {mutationCapabilities.editEntity.supported && (
                                    <button
                                        onClick={handleEditEntity}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <Pencil size={14} />
                                        {t('localMusic.entityInfo', {
                                            kind: collection.type === 'album'
                                                ? t('localMusic.albumLabel')
                                                : t('localMusic.artistLabel'),
                                        })}
                                    </button>
                                )}
                                {mutationCapabilities.setCover.supported && (
                                    <button
                                        onClick={handleSetCover}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold bg-zinc-800/10 dark:bg-zinc-100/10 hover:bg-zinc-900 hover:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <ImagePlus size={14} />
                                        {t('localCollectionCover.menuLabel')}
                                    </button>
                                )}
                                {mutationCapabilities.deleteCollection.supported && (
                                    <button
                                        onClick={() => (isLocalFolderCollection ? setIsDeleteFolderOpen(true) : setIsDeletePlaylistOpen(true))}
                                        disabled={isSourceActionPending}
                                        className="w-full py-2.5 rounded-full text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer bg-red-500/10 text-red-500 border border-red-500/25 hover:bg-red-500/20 disabled:opacity-40"
                                    >
                                        {isSourceActionPending ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                        {isLocalFolderCollection
                                            ? t('localMusic.delete')
                                            : t('localMusic.deletePlaylist')}
                                    </button>
                                )}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            <PlaylistSelectionDialog
                isOpen={isPlaylistPickerOpen}
                title={t('localMusic.addToPlaylist')}
                playlists={mutationSnapshot.availablePlaylists}
                onClose={() => setIsPlaylistPickerOpen(false)}
                onSelect={(playlistId) => {
                    void handleAddNavidromeCollectionToPlaylist(playlistId);
                    setIsPlaylistPickerOpen(false);
                }}
                onCreate={() => setIsCreatePlaylistOpen(true)}
                createLabel={t('localMusic.createPlaylist')}
                isDaylight={isDaylight}
            />
            <TextInputDialog
                isOpen={isCreatePlaylistOpen}
                title={t('localMusic.createPlaylist')}
                placeholder={t('localMusic.enterPlaylistName')}
                confirmLabel={t('localMusic.createPlaylist')}
                onClose={() => setIsCreatePlaylistOpen(false)}
                onConfirm={(name) => {
                    void handleCreateNavidromePlaylist(name);
                }}
                isDaylight={isDaylight}
            />
            <ConfirmDialog
                isOpen={isDeleteFolderOpen}
                title={t('localMusic.deleteFolderTitle')}
                description={t(collection?.name?.replace(/\\/g, '/').includes('/')
                    ? 'localMusic.deleteSubfolderMessage' : 'localMusic.deleteRootFolderMessage', { folderName: collection?.name })}
                confirmText={t('localMusic.deleteFromLibrary')}
                confirmVariant="danger"
                onConfirm={() => {
                    setIsDeleteFolderOpen(false);
                    void handleDeleteSourceCollection();
                }}
                onClose={() => setIsDeleteFolderOpen(false)}
                isDaylight={isDaylight}
            />
            <ConfirmDialog
                isOpen={isDeletePlaylistOpen}
                title={t('libraryTui.confirmDelete', { name: title })}
                description={t('localMusic.deletePlaylistMessage')}
                confirmText={t('localMusic.deletePlaylist')}
                confirmVariant="danger"
                onConfirm={() => {
                    setIsDeletePlaylistOpen(false);
                    void handleDeleteSourceCollection();
                }}
                onClose={() => setIsDeletePlaylistOpen(false)}
                isDaylight={isDaylight}
            />

            {/* Bottom Right Floating Button */}
            {mode === 'tracks' && displayTracks.length > 0 && (
                <GridListSearchButton
                    isDaylight={isDaylight}
                    accentColor={theme.accentColor}
                    listTitle={t('playlist.viewTracks')}
                    searchTitle={t('home.gridSearchPlaceholder')}
                    onOpenList={() => setShowSidePanel(true)}
                    above={playingSongKey !== null && collection ? (
                        <GridLocateButton
                            isDaylight={isDaylight}
                            accentColor={theme.accentColor}
                            isHere={isPlayingSongHere}
                            isSeeking={isLocateAsked}
                            title={t('playlist.locatePlaying')}
                            onLocate={locateOnThisPage}
                        />
                    ) : undefined}
                />
            )}

            {/* Tracks Cut-in Side Panel */}
            {mode === 'tracks' && (
                <SidePanelList
                    isOpen={showSidePanel}
                    onClose={() => setShowSidePanel(false)}
                    title={collectionName || title}
                    items={displayTracks}
                    itemHeight={60}
                    isDaylight={isDaylight}
                    focusedIndex={listFocusedIndex}
                    revealTimes={locatedTimes}
                    hideTitle={supportsLocalTrackSorting}
                    headerLeadingActions={supportsLocalTrackSorting ? (
                        <LocalTrackSortDirectionButton
                            direction={localTrackSortDirection}
                            onDirectionChange={handleLocalTrackSortDirectionChange}
                        />
                    ) : undefined}
                    headerActions={(
                        <>
                            {/* The same question as the button over the grid: is the playing song on this page. */}
                            {playingSongKey !== null && collection && (
                                <button
                                    type="button"
                                    data-list-locate={isPlayingSongHere ? 'here' : 'elsewhere'}
                                    title={t('playlist.locatePlaying')}
                                    aria-label={t('playlist.locatePlaying')}
                                    onClick={locateOnThisPage}
                                    className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
                                >
                                    <Crosshair size={18} style={{ color: isPlayingSongHere ? theme.accentColor : undefined }} />
                                </button>
                            )}
                            {supportsLocalTrackSorting && (
                                <LocalTrackSortMenu
                                    field={localTrackSortField}
                                    onFieldChange={handleLocalTrackSortFieldChange}
                                />
                            )}
                        </>
                    )}
                    renderItem={(track, index, style) => (
                        <TrackListItem
                            key={`${track.id}-${index}`}
                            track={track}
                            index={index}
                            style={style}
                            isUnavailable={isTrackShownUnplayable(track)}
                            ytmUploadPageUrl={getYtmUploadPageUrl(track)}
                            // 列表裡一行只有一串字：換過來源的在來源後面帶同一個記號（懸停說明在卡片上）。
                            sourceLabel={showTrackSource ? `${getTrackSourceLabel(track, t)}${getTrackSwappedFromLabel(track, t) ? ` ${TRACK_SWAPPED_MARK}` : ''}` : undefined}
                            unavailableLabel={getTrackUnplayableLabel(track, t, t('status.songUnavailableTag'))}
                            isActive={index === listFocusedIndex}
                            albumTrackLabel={getAlbumTrackLabel(track)}
                            onPlay={() => {
                                onSelectTrack?.(track, playableTracks);
                            }}
                            onAddToQueue={onAddTrackToQueue ? () => {
                                onAddTrackToQueue(track);
                            } : undefined}
                            onCollect={onCollectTrack ? () => onCollectTrack(track) : undefined}
                        />
                    )}
                />
            )}
        </motion.div>
    );
};

export default GridView;
