import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalLibraryGroup } from '../types';
import {
    type SearchReturnView,
    type SearchSource,
    useSearchNavigationStore,
} from '../stores/useSearchNavigationStore';
import {
    type CollectionNavigationOrigin,
    type CollectionNavigationSnapshot,
    notifyCollectionPop,
    useCollectionNavigationStore,
} from '../stores/useCollectionNavigationStore';
import type { GridViewCollectionDescriptor } from '../library/core/collection/collection.contract';
import { collectionHashPath } from '../library/core/collection/collectionIdentity';
import { resolveCollectionPopTo } from '../library/core/collection/collectionNavigation';
import {
    APP_HISTORY_SESSION,
    createNavigationHistoryJournal,
    findCollectionTraversal,
    findLayerBaseIndex,
    type NavigationHistoryState,
} from './navigationHistoryJournal';
import { useAppViewStore } from '../stores/useAppViewStore';
import type { AppView, LatticeSource } from '../stores/useAppViewStore';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { resolvePlaybackSurface, usePlaybackEntryViewStore, type PlaybackEntryView } from '../stores/usePlaybackEntryViewStore';

// src/hooks/useAppNavigation.ts

type ViewState = AppView;

type LocalMusicNavigationState = {
    activeRow: 0 | 1 | 2;
    selectedGroup: LocalLibraryGroup | null;
    detailStack: LocalLibraryGroup[];
    detailOriginView: 'home' | 'player' | null;
    focusedFolderIndex: number;
    focusedAlbumIndex: number;
    focusedArtistIndex: number;
    focusedPlaylistIndex: number;
};

export type { NavigationHistoryState };

const LAST_APP_VIEW_KEY = 'last_app_view';
const OPEN_PLAYER_ON_LAUNCH_KEY = 'open_player_on_launch';

const buildHistoryState = (
    view: ViewState,
    search: NavigationHistoryState['search'] = null,
    collection: NavigationHistoryState['collection'] = null,
    appHistoryIndex = 0,
): NavigationHistoryState => ({
    view,
    search,
    collection,
    appHistoryIndex,
    appHistorySession: APP_HISTORY_SESSION,
});

const getAppHistoryIndex = (state: unknown): number => {
    if (!state || typeof state !== 'object') return 0;
    const index = (state as Partial<NavigationHistoryState>).appHistoryIndex;
    return typeof index === 'number' && Number.isFinite(index) && index >= 0 ? index : 0;
};

export const shouldNavigatePlayerBackThroughHistory = (
    state: NavigationHistoryState | null,
): boolean => state?.view === 'player' && getAppHistoryIndex(state) > 0;

export const shouldReplacePlayerNavigation = (
    state: NavigationHistoryState | null,
): boolean => state?.view === 'player';

export const resolvePlayerCapsuleNavigationTarget = (
    view: ViewState,
    playbackEntryView: PlaybackEntryView,
): 'player' | 'lattice' | null => {
    if (view === 'lattice') return null;
    // fb3：「留在原處」沒有自己的檢視，顯式要求進入播放檢視（膠囊、啟動、bravais 的「進入」）時去播放頁。
    // 私人 FM 也去 Lattice：那裡換成電臺牆（lattice/radio/）。
    return resolvePlaybackSurface(playbackEntryView) === 'lattice' ? 'lattice' : 'player';
};

const getSearchHistorySnapshot = (): NavigationHistoryState['search'] => {
    const searchState = useSearchNavigationStore.getState();
    return searchState.isSearchOpen
        ? {
            // 記下的是搜出當前結果的詞：恢復時按它查快取，輸入框裡沒提交的字查不到。
            query: searchState.submittedQuery,
            sourceTab: searchState.searchSourceTab,
            kind: searchState.searchKind,
            returnView: searchState.searchReturnView,
        }
        : null;
};

/**
 * Which view a launch lands on. "Open player on launch" means "open the playback surface", so it
 * follows the stored playback entry preference and reuses the capsule's Lattice rule: Lattice only
 * when it can actually show something (non-empty queue), otherwise the player.
 */
export const resolveStartupView = ({
    openPlayerOnLaunch,
    playbackEntryView,
    queueLength,
}: {
    openPlayerOnLaunch: boolean;
    playbackEntryView: PlaybackEntryView;
    queueLength: number;
}): 'home' | 'player' | 'lattice' => {
    if (!openPlayerOnLaunch) return 'home';
    if (queueLength <= 0) return 'player';
    return resolvePlayerCapsuleNavigationTarget('home', playbackEntryView) ?? 'player';
};

/** Whether a launch wanted Lattice but had to start on the player because the queue was not restored yet. */
export const isStartupLatticeDeferred = ({
    openPlayerOnLaunch,
    playbackEntryView,
}: {
    openPlayerOnLaunch: boolean;
    playbackEntryView: PlaybackEntryView;
}): boolean => openPlayerOnLaunch && playbackEntryView === 'lattice';

// The last session is restored asynchronously (IndexedDB), so the queue is still empty when the
// startup view is chosen; a deferred Lattice launch waits at most this long for it.
const STARTUP_LATTICE_RESTORE_WINDOW_MS = 10000;

const getStartupView = (): ViewState => resolveStartupView({
    openPlayerOnLaunch: localStorage.getItem(OPEN_PLAYER_ON_LAUNCH_KEY) === 'true',
    playbackEntryView: usePlaybackEntryViewStore.getState().playbackEntryView,
    queueLength: usePlaybackStore.getState().playQueue.length,
});

const LOCAL_MUSIC_LAST_ROW_KEY = 'folia_local_music_last_row';

// 摺疊往返（history.back()）與麵包屑跳層（history.go(-k)）是非同步的：popstate 到來之前 store 還是退回前的棧，這時
// 再點一次會按舊棧再算一遍、多退幾步。等 popstate 期間新的壓棧 / 跳層都忽略；popstate 一直不來（理論上不會）時
// 最多等這麼久。應用內返回不受它限制（連按返回本來就該一層層退）。
const COLLECTION_TRAVERSAL_TIMEOUT_MS = 1000;

export function useAppNavigation() {
    // The view itself lives in useAppViewStore so that consumers far from here can read it
    // without being handed it; this hook stays the only writer.
    const currentView = useAppViewStore(state => state.view);
    const setCurrentView = useAppViewStore(state => state.setView);
    const [focusedPlaylistIndex, setFocusedPlaylistIndex] = useState(0);
    // 應用歷史記錄的記憶體日誌（N1）：麵包屑跳層（popCollectionTo）據此算出要後退幾步。壽命與這個 hook 相同（App 只掛一份）。
    const [historyJournal] = useState(createNavigationHistoryJournal);
    const pendingTraversalRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [navidromeFocusedAlbumIndex, setNavidromeFocusedAlbumIndex] = useState(0);
    const [localMusicState, setLocalMusicState] = useState<LocalMusicNavigationState>(() => {
        let savedRow = 0;
        try {
            const saved = localStorage.getItem(LOCAL_MUSIC_LAST_ROW_KEY);
            if (saved !== null) {
                const parsed = parseInt(saved, 10);
                // 以前的第 3 行是「歌單」，本地歌單並進 Folia 之後沒有了：存著 3 的落迴資料夾（0）。
                if (!isNaN(parsed) && parsed >= 0 && parsed <= 2) {
                    savedRow = parsed;
                }
            }
        } catch (e) {
            console.warn('[useAppNavigation] Failed to restore local music last row:', e);
        }
        return {
            activeRow: savedRow as LocalMusicNavigationState['activeRow'],
            selectedGroup: null,
            detailStack: [],
            detailOriginView: null,
            focusedFolderIndex: 0,
            focusedAlbumIndex: 0,
            focusedArtistIndex: 0,
            focusedPlaylistIndex: 0,
        };
    });

    useEffect(() => {
        try {
            localStorage.setItem(LOCAL_MUSIC_LAST_ROW_KEY, localMusicState.activeRow.toString());
        } catch (e) {
            console.warn('[useAppNavigation] Failed to save local music last row:', e);
        }
    }, [localMusicState.activeRow]);

    /** 摺疊往返 / 跳層的歷史後退已經落地（popstate）或等不來了：放開壓棧與跳層。 */
    const finishCollectionTraversal = useCallback(() => {
        if (pendingTraversalRef.current !== null) clearTimeout(pendingTraversalRef.current);
        pendingTraversalRef.current = null;
    }, []);

    /** 發出一次歷史後退之前呼叫：在它的 popstate 落地之前忽略新的壓棧與跳層。 */
    const beginCollectionTraversal = useCallback(() => {
        finishCollectionTraversal();
        pendingTraversalRef.current = setTimeout(finishCollectionTraversal, COLLECTION_TRAVERSAL_TIMEOUT_MS);
    }, [finishCollectionTraversal]);

    const restoreHistoryState = useCallback((state: NavigationHistoryState) => {
        localStorage.setItem(LAST_APP_VIEW_KEY, state.view);
        // Before the view: the wall reads what it shows when it is put up.
        if (state.view === 'lattice') useAppViewStore.getState().setLatticeSource(state.latticeSource ?? 'queue');
        setCurrentView(state.view);
        useCollectionNavigationStore.getState().restore(state.collection ?? null);
        if (state.search) {
            useSearchNavigationStore.getState().restoreSearch(state.search);
        } else {
            useSearchNavigationStore.getState().hideSearchOverlay();
        }
    }, [setCurrentView]);

    const pushNavigationState = useCallback(({
        view,
        replace = false,
        hash,
        search = null,
        collection = null,
        latticeSource,
    }: {
        view: ViewState;
        replace?: boolean;
        hash?: string;
        search?: NavigationHistoryState['search'];
        collection?: NavigationHistoryState['collection'];
        latticeSource?: LatticeSource;
    }) => {
        const currentHistoryIndex = getAppHistoryIndex(window.history.state);
        const nextState: NavigationHistoryState = {
            ...buildHistoryState(
                view,
                search,
                collection,
                replace ? currentHistoryIndex : currentHistoryIndex + 1,
            ),
            ...(latticeSource === 'explore' ? { latticeSource } : {}),
        };
        const method = replace ? window.history.replaceState.bind(window.history) : window.history.pushState.bind(window.history);
        // 當前記錄可能是別處直接 pushState 寫的（例如 suite 自己的面板記錄），壓棧前先把它同步進日誌。
        if (!replace) historyJournal.observe(window.history.state);
        method(nextState, '', hash ?? window.location.hash);
        historyJournal.record(nextState, replace ? 'replace' : 'push');
        restoreHistoryState(nextState);
    }, [historyJournal, restoreHistoryState]);

    const resetLocalNavigationContext = useCallback(() => {
        setLocalMusicState(prev => ({
            ...prev,
            activeRow: 0,
            selectedGroup: null,
            detailStack: [],
            detailOriginView: null,
        }));
    }, []);

    useEffect(() => {
        const initialView = getStartupView();
        const initialState = buildHistoryState(initialView);
        window.history.replaceState(
            initialState,
            '',
            initialView === 'player' ? '#player' : initialView === 'lattice' ? '#lattice' : (window.location.pathname + window.location.search),
        );
        historyJournal.reset(initialState);
        restoreHistoryState(initialState);
        resetLocalNavigationContext();

        // A Lattice launch cannot be decided up front: the queue arrives after the session restore.
        // Start on the player (as before) and swap to Lattice in place once the queue lands, but only
        // if the listener has not moved on, so this never overrides a navigation they made.
        let unsubscribeDeferredLattice: (() => void) | null = null;
        let deferredLatticeTimer: ReturnType<typeof setTimeout> | null = null;
        const cancelDeferredLattice = () => {
            unsubscribeDeferredLattice?.();
            unsubscribeDeferredLattice = null;
            if (deferredLatticeTimer !== null) clearTimeout(deferredLatticeTimer);
            deferredLatticeTimer = null;
        };
        const startupOptions = {
            openPlayerOnLaunch: localStorage.getItem(OPEN_PLAYER_ON_LAUNCH_KEY) === 'true',
            playbackEntryView: usePlaybackEntryViewStore.getState().playbackEntryView,
        };
        if (initialView === 'player' && isStartupLatticeDeferred(startupOptions)) {
            const tryUpgrade = () => {
                const playback = usePlaybackStore.getState();
                const historyState = window.history.state as NavigationHistoryState | null;
                const stillOnStartupEntry = useAppViewStore.getState().view === 'player'
                    && historyState?.view === 'player'
                    && getAppHistoryIndex(historyState) === 0;
                if (!stillOnStartupEntry) {
                    cancelDeferredLattice();
                    return;
                }
                if (playback.playQueue.length === 0) return;
                cancelDeferredLattice();
                const target = resolveStartupView({
                    ...startupOptions,
                    queueLength: playback.playQueue.length,
                });
                if (target !== 'lattice') return;
                const upgradedState = buildHistoryState('lattice');
                window.history.replaceState(upgradedState, '', '#lattice');
                historyJournal.record(upgradedState, 'replace');
                restoreHistoryState(upgradedState);
            };
            unsubscribeDeferredLattice = usePlaybackStore.subscribe(tryUpgrade);
            deferredLatticeTimer = setTimeout(cancelDeferredLattice, STARTUP_LATTICE_RESTORE_WINDOW_MS);
        }

        const handlePopState = (event: PopStateEvent) => {
            finishCollectionTraversal();
            const state = event.state as NavigationHistoryState | null;
            if (!state) {
                const fallbackState = buildHistoryState(getStartupView());
                window.history.replaceState(fallbackState, '', fallbackState.view === 'player' ? '#player' : fallbackState.view === 'lattice' ? '#lattice' : '#home');
                historyJournal.reset(fallbackState);
                restoreHistoryState(fallbackState);
                return;
            }
            historyJournal.observe(state);
            // 歷史後退彈掉集合層時（瀏覽器後退，或應用內返回走的 history.back()），先在 store 變化之前通知：
            // 集合宿主據此讓渲染這一層的 suite 跑 beforeBack（網格的反向移形換影），和應用內返回一致。
            notifyCollectionPop(state.collection ?? null);
            restoreHistoryState(state);
        };

        window.addEventListener('popstate', handlePopState);
        return () => {
            cancelDeferredLattice();
            finishCollectionTraversal();
            window.removeEventListener('popstate', handlePopState);
        };
    }, []);

    const navigateToPlayer = useCallback(() => {
        const collection = useCollectionNavigationStore.getState().snapshot;
        const search = getSearchHistorySnapshot();
        const historyState = window.history.state as NavigationHistoryState | null;
        pushNavigationState({
            view: 'player',
            replace: shouldReplacePlayerNavigation(historyState),
            hash: '#player',
            search,
            collection,
        });
    }, [pushNavigationState]);

    const navigateToHome = useCallback(() => {
        if (useAppViewStore.getState().view === 'home') {
            return;
        }
        const collection = useCollectionNavigationStore.getState().snapshot;
        const search = getSearchHistorySnapshot();
        pushNavigationState({
            view: 'home',
            hash: collection?.stack.length
                ? collectionHashPath(collection.stack[collection.stack.length - 1])
                : '#home',
            search,
            collection,
        });
    }, [pushNavigationState]);

    // `source`: the home header's pill, pressed on the explore tab, asks for the explore page's
    // entries. Every other way in shows the play queue. (Several callers are click handlers and
    // hand over the event: whatever is not 'explore' is the queue.)
    const navigateToLattice = useCallback((source?: LatticeSource) => {
        const latticeSource: LatticeSource = source === 'explore' ? 'explore' : 'queue';
        // In Personal FM the queue wall is drawn as the radio wall (Lattice.tsx).
        if (useAppViewStore.getState().view === 'lattice') return;
        useSearchNavigationStore.getState().hideSearchOverlay();
        // A wall opened anew starts where an opening starts, not on the tile an earlier one was left on.
        useAppViewStore.getState().setLatticeReturnTileId(null);
        pushNavigationState({
            view: 'lattice',
            hash: '#lattice',
            latticeSource,
        });
    }, [pushNavigationState]);

    /**
     * Where starting a song lands. Reads the stored preference rather than each caller deciding,
     * so every "play this" path agrees on one answer.
     *
     * Only redirects when the listener is arriving from somewhere else. Player and Lattice are both
     * playback surfaces, and this also runs on auto-advance — moving someone from the one they are
     * watching to the other because a track ended would be the setting reaching too far.
     * Personal FM goes to Lattice too, which shows it as the radio wall.
     */
    const navigateToPlaybackView = useCallback(() => {
        const view = useAppViewStore.getState().view;
        if (view === 'lattice') return;
        const entryView = usePlaybackEntryViewStore.getState().playbackEntryView;
        // fb3「留在原處」：播放不帶人去任何地方——資料庫的卡片 / 牆自己顯示正在播放（暫停 / 繼續）。
        // 已經在播放頁上（例如自動切歌）時照舊走下面的 navigateToPlayer，與另外兩個值一致。
        if (entryView === 'stay' && view !== 'player') return;
        if (entryView === 'lattice' && view !== 'player') {
            navigateToLattice();
            return;
        }
        navigateToPlayer();
    }, [navigateToLattice, navigateToPlayer]);

    const navigateFromPlayerCapsule = useCallback(() => {
        const target = resolvePlayerCapsuleNavigationTarget(
            useAppViewStore.getState().view,
            usePlaybackEntryViewStore.getState().playbackEntryView,
        );
        if (target === 'lattice') {
            navigateToLattice();
        } else if (target === 'player') {
            navigateToPlayer();
        }
    }, [navigateToLattice, navigateToPlayer]);

    const navigateBackFromLattice = useCallback(() => {
        const state = window.history.state as NavigationHistoryState | null;
        if (state?.view === 'lattice' && getAppHistoryIndex(state) > 0) {
            window.history.back();
            return;
        }
        navigateToHome();
    }, [navigateToHome]);

    const navigateDirectHome = useCallback((options?: { clearContext?: boolean; }) => {
        const clearContext = options?.clearContext ?? true;
        if (clearContext) {
            resetLocalNavigationContext();
        }
        useSearchNavigationStore.getState().hideSearchOverlay();
        useCollectionNavigationStore.getState().clear();
        pushNavigationState({
            view: 'home',
            replace: true,
            hash: window.location.pathname + window.location.search,
        });
    }, [pushNavigationState, resetLocalNavigationContext]);

    const navigateBackFromPlayer = useCallback(() => {
        const historyState = window.history.state as NavigationHistoryState | null;
        if (shouldNavigatePlayerBackThroughHistory(historyState)) {
            window.history.back();
            return;
        }
        navigateDirectHome();
    }, [navigateDirectHome]);

    const navigateToSearch = useCallback(({
        query,
        sourceTab,
        replace = false,
        returnView = 'home',
    }: {
        query: string;
        sourceTab: SearchSource;
        replace?: boolean;
        returnView?: SearchReturnView;
    }) => {
        useCollectionNavigationStore.getState().clear();
        // 搜尋先提交、再壓歷史：種類按提交時定下的記（來源搜不到的種類已退回單曲）。
        const search = { query, sourceTab, kind: useSearchNavigationStore.getState().searchKind, returnView };
        pushNavigationState({
            view: 'home',
            replace,
            hash: `#search/${encodeURIComponent(query)}`,
            search,
        });
    }, [pushNavigationState]);

    const closeSearchView = useCallback(() => {
        const searchReturnView = useSearchNavigationStore.getState().searchReturnView;
        useSearchNavigationStore.getState().hideSearchOverlay();
        pushNavigationState({
            view: searchReturnView,
            replace: true,
            hash: searchReturnView === 'player'
                ? '#player'
                : window.location.pathname + window.location.search,
        });
    }, [pushNavigationState]);

    const navigateToCollection = useCallback((
        collection: GridViewCollectionDescriptor,
        origin: CollectionNavigationOrigin,
    ) => {
        const snapshot = useCollectionNavigationStore.getState().openRoot(collection, origin);
        const search = origin === 'search' ? getSearchHistorySnapshot() : null;
        pushNavigationState({
            view: 'home',
            hash: collectionHashPath(collection),
            search,
            collection: snapshot,
        });
    }, [pushNavigationState]);

    /**
     * 把集合棧退到 to（更淺的一層；null 是整個關掉），瀏覽器歷史同步退回（N1，popCollectionTo 用）。
     *
     * 只改 store、或者再寫一條截短的記錄都不夠：下一次瀏覽器後退會回到前面那條帶著長棧的記錄，退掉的層又被恢復出來。
     * 所以先在歷史日誌裡找 to 對應的那條記錄，history.go(-k) 退過去；之後與瀏覽器後退完全同路：popstate →
     * notifyCollectionPop（一次彈多層，宿主讓 suite 只跑一次 beforeBack）→ restoreHistoryState。
     * 找不到（重新整理後日志為空、記錄被別處改寫過……）時兜底：先通知彈棧，再壓一條截短的記錄。已知限制：兜底之後的
     * 瀏覽器後退可能回到跳層之前的位置。
     */
    const traverseCollectionTo = useCallback((to: CollectionNavigationSnapshot | null) => {
        const from = useCollectionNavigationStore.getState().snapshot;
        if (!from) return;
        historyJournal.observe(window.history.state);
        const steps = findCollectionTraversal(historyJournal, getAppHistoryIndex(window.history.state), from, to);
        if (steps !== null) {
            beginCollectionTraversal();
            window.history.go(-steps);
            return;
        }

        notifyCollectionPop(to);
        if (to) {
            pushNavigationState({
                view: 'home',
                hash: collectionHashPath(to.stack[to.stack.length - 1]),
                search: to.origin === 'search' ? getSearchHistorySnapshot() : null,
                collection: to,
            });
            return;
        }
        // 整個關掉：落回根集合開啟之前的地方（與沒有歷史記錄時從根返回一致：播放器開啟的回播放器）。
        const search = from.origin === 'search' ? getSearchHistorySnapshot() : null;
        const view: ViewState = from.origin === 'player' ? 'player' : 'home';
        pushNavigationState({
            view,
            hash: view === 'player'
                ? '#player'
                : search ? `#search/${encodeURIComponent(search.query)}` : '#home',
            search,
            collection: null,
        });
    }, [beginCollectionTraversal, historyJournal, pushNavigationState]);

    /**
     * 應用內返回一層（返回按鈕、Escape，以及摺疊往返）：當前歷史記錄帶集合就 history.back()，之後與瀏覽器後退同路
     * （popstate → 彈棧通知 → 恢復）；沒有歷史記錄時手動彈一層，同樣先通知再改 store。返回值是走了哪條路。
     */
    const popCollectionLayer = useCallback((options?: { leaveLayer?: boolean }): 'history' | 'local' | 'none' => {
        const snapshot = useCollectionNavigationStore.getState().snapshot;
        if (!snapshot) {
            return 'none';
        }
        if (window.history.state?.collection) {
            // leaveLayer（摺疊往返）：當前層之上若壓著 suite 自己的面板記錄（同一個棧，例如 bravais 的列表面板），
            // 連它們一起退，落到上一層；只退一步會只關掉面板、留在這一層。應用內返回不傳——返回先關面板。
            const index = getAppHistoryIndex(window.history.state);
            if (options?.leaveLayer) historyJournal.observe(window.history.state);
            const steps = options?.leaveLayer ? index - findLayerBaseIndex(historyJournal, index) + 1 : 1;
            if (steps > 1) window.history.go(-steps);
            else window.history.back();
            return 'history';
        }

        const nextStack = snapshot.stack.slice(0, -1);
        if (nextStack.length > 0) {
            const next = { ...snapshot, stack: nextStack };
            notifyCollectionPop(next);
            useCollectionNavigationStore.getState().restore(next);
            return 'local';
        }
        notifyCollectionPop(null);
        useCollectionNavigationStore.getState().clear();
        if (snapshot.origin === 'player') {
            setCurrentView('player');
        }
        return 'local';
    }, [historyJournal, setCurrentView]);

    const pushCollection = useCallback((collection: GridViewCollectionDescriptor) => {
        if (pendingTraversalRef.current !== null) return;
        const decision = useCollectionNavigationStore.getState().push(collection);
        if (decision.kind === 'back') {
            // 要進入的正好是上一層（歌手 ↔ 專輯來回點）：當作一次應用內返回，而不是再壓一層（N1 摺疊緊鄰往返）。
            // beforeBack 由彈棧通知跑一次（宿主在這條路上不跑 beforePush / beforeBack）。
            if (popCollectionLayer({ leaveLayer: true }) === 'history') beginCollectionTraversal();
            return;
        }
        if (decision.kind !== 'push') {
            return;
        }
        const snapshot = decision.snapshot;
        pushNavigationState({
            view: 'home',
            hash: collectionHashPath(collection),
            search: snapshot.origin === 'search' ? getSearchHistorySnapshot() : null,
            collection: snapshot,
        });
    }, [beginCollectionTraversal, popCollectionLayer, pushNavigationState]);

    /**
     * 跳到集合棧的第 depth 層（麵包屑點選用）：depth 是保留的層數，與 LibraryNavigationContext.depth 同一種量；
     * 0 表示整個關掉。不比當前淺的 depth 什麼都不做；棧裡有重複的集合時按位置算（點哪一項就退到哪一層）。
     * 走瀏覽器歷史（history.go(-k)），beforeBack 由 popstate 的彈棧通知觸發一次，呼叫方（宿主 / suite）不要自己
     * 再跑 beforeBack。上一次跳層 / 摺疊的 popstate 還沒落地時忽略。
     */
    const popCollectionTo = useCallback((depth: number) => {
        if (pendingTraversalRef.current !== null) return;
        const to = resolveCollectionPopTo(useCollectionNavigationStore.getState().snapshot, depth);
        if (to === undefined) return;
        traverseCollectionTo(to);
    }, [traverseCollectionTo]);

    const backCollection = useCallback(() => {
        popCollectionLayer();
    }, [popCollectionLayer]);

    return {
        currentView,
        focusedPlaylistIndex,
        setFocusedPlaylistIndex,
        navidromeFocusedAlbumIndex,
        setNavidromeFocusedAlbumIndex,
        localMusicState,
        setLocalMusicState,
        navigateToPlayer,
        navigateToPlaybackView,
        navigateFromPlayerCapsule,
        navigateToHome,
        navigateToLattice,
        navigateBackFromLattice,
        navigateBackFromPlayer,
        navigateDirectHome,
        navigateToSearch,
        closeSearchView,
        navigateToCollection,
        pushCollection,
        popCollectionTo,
        backCollection,
    };
}
