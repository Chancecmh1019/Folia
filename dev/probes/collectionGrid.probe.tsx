import React from 'react';
import GridView from '../../src/library/suites/grid/collection/GridView';
import { collectionKey, type GridViewCollectionDescriptor } from '../../src/components/app/home/gridViewCollectionAdapters';
import { locatePlayingSong } from '../../src/components/app/playing-song-locator/playingSongLocator';
import { registerOnlineMusicProvider } from '../../src/services/onlineMusic/providerRegistry';
import { getActiveGridViewCollection, useCollectionNavigationStore } from '../../src/stores/useCollectionNavigationStore';
import { useAppViewStore } from '../../src/stores/useAppViewStore';
import { usePlaybackStore } from '../../src/stores/usePlaybackStore';
import { usePlayingSongLocatorStore } from '../../src/stores/usePlayingSongLocatorStore';
import { useStatusMessageStore } from '../../src/stores/useStatusMessageStore';
import type { SongResult, UnifiedSong } from '../../src/types';
import type { OnlineMusicProvider } from '../../src/types/onlineMusic';
import { getPlaybackSongKey } from '../../src/utils/appPlaybackGuards';
import type { CollectionResource } from '../../src/library/core/shared/resource.contract';
import { createCollectionResourceState } from '../../src/library/core/collection/resource/collectionResourceState.service';
import { useCollectionResource } from '../../src/library/core/collection/resource/useCollectionResource';
import type { ProbeDefinition } from './definition';
// dev/probes/collectionGrid.probe.tsx

/**
 * 歌單頁（真實的 GridView）的三件事。
 *
 * 一，歌曲分批到達。線上歌單是一頁一頁讀的：先顯示第一頁，其餘的在後臺補上，YouTube Music
 * 一頁只有 15 或 100 首，一張大歌單要補很多次。這裡的歌由探針給（探針自己的集合資源），按一次
 * 按鈕多給一頁，和後臺補齊對網格來說是一回事：卡片數變多，已有的卡片位置不變。“還在到達”
 * 開啟時，網格把自己當作還沒讀完；“讀取失敗”開啟時，給它的歌算作沒讀全，也不會再來。
 *
 * 二，“定位正在播放的歌”。探針把這一頁登記成正在看的那一頁，按鈕讓某一首成為正在播放的歌；
 * 頁面右下角的定位按鈕（列表面板裡還有一個）只在這一頁已有的卡片裡找，按下就回答，不等，也不去別的歌單；
 * 狀態列的話、還沒人回答的提問都能在這裡看到。“3000 首”用來量大歌單上按下到卡片居中的時間。
 *
 * 三，第二張歌單“Loaded Playlist”：它的歌不由探針給，由線上集合資源（宿主給歌單頁的那一種）向一個假平臺一頁
 * 一頁讀（和讀 YouTube Music、網易雲的歌單是同一段程式碼）。每一次讀取都被探針扣著，按“放行”
 * 才答（開發環境下頁面的讀取會啟動兩次，所以同一頁可能被讀兩次，一起放行）。
 * “從 Loaded Playlist 播放”讓佇列算作從那張歌單開始；“回到開始播放的歌單”是播放器封面上那個按鈕做的事
 * （`locatePlayingSong`）：換到 Loaded Playlist 去找，歌還沒讀到之前頁面不該說“沒有”。
 */

const PLAYLIST = {
    source: 'online',
    providerId: 'netease',
    id: 'paged-playlist',
    name: 'Paged Playlist',
    type: 'playlist',
} as GridViewCollectionDescriptor;

const COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#2f9e44"/></svg>')}`;

const makeTrack = (index: number) => ({
    id: 2_000_000 + index,
    // At least three digits, so that no title of the first thousand is the start of another.
    name: `Track ${String(index).padStart(3, '0')}`,
    artists: [{ id: 7, name: 'Probe Artist' }],
    album: { id: 9, name: 'Probe Album' },
    duration: 180000,
    coverUrl: COVER,
}) as unknown as SongResult;

// The second collection: 70 tracks (the same songs as the first 70 of the page above), read by
// the page's own loader, 15 to a page, each page answered only when the probe lets it go.
const LOADED_PROVIDER = 'probe-paged';
const LOADED_TOTAL = 70;
const LOADED = {
    source: 'online',
    providerId: LOADED_PROVIDER,
    // A fresh id for every visit of the probe: the loader keeps what it has read in the browser.
    id: `loaded-${Date.now()}`,
    name: 'Loaded Playlist',
    type: 'playlist',
} as GridViewCollectionDescriptor;
const heldReads = new Set<() => void>();
// How far into the collection the answered reads have reached.
let readUpTo = 0;
// Once on, every read that is let go is refused.
let refusesReads = false;
const heldListeners = new Set<() => void>();
const noteHeld = () => heldListeners.forEach(listener => listener());
const loadedProvider: OnlineMusicProvider = {
    id: LOADED_PROVIDER, displayName: 'Paged probe',
    capabilities: {
        search: false, playback: false, lyrics: false, auth: false, userLibrary: false, playlists: true, albums: false,
        artists: false, recommendations: false, mutations: false, wordByWordLyrics: false, explore: false,
    },
    normalizeSong: raw => raw as UnifiedSong,
    catalog: {
        async getPlaylistTracks(_id, limit, offset) {
            await new Promise<void>(resolve => {
                const release = () => { heldReads.delete(release); noteHeld(); resolve(); };
                heldReads.add(release);
                noteHeld();
            });
            if (refusesReads) throw new Error('The probe refuses this read');
            const size = Math.max(0, Math.min(PAGE, limit, LOADED_TOTAL - offset));
            readUpTo = Math.max(readUpTo, offset + size);
            const items = Array.from({ length: size }, (_, index) => makeTrack(offset + index) as UnifiedSong);
            return { items, total: LOADED_TOTAL, nextOffset: offset + size, hasMore: offset + size < LOADED_TOTAL };
        },
    },
};
registerOnlineMusicProvider(loadedProvider);

const THEME = { primaryColor: '#4f8cf7', secondaryColor: '#4f8cf7', accentColor: '#4f8cf7' } as never;
const FIRST_PAGE = 40;
const PAGE = 15;
// A long list, to time a press on: the song looked for is its last but one.
const MANY = 3000;
// Two of the first page, one that only a later page brings, one that is in no page, and one near the end of the long list.
const PLAYABLE = [30, 35, 60, 900, MANY - 2];
// Played as if from "Loaded Playlist": one that its last page brings, and one it does not hold.
const PLAYABLE_FROM_LOADED = [65, 900];

/**
 * The tracks the probe gives the first page, as a collection's resource holds them: `arriving`,
 * more are still to come (the background fill); `failed`, the read did not bring them all and
 * no more will come (a Navidrome read that failed).
 */
const createGivenResource = (): CollectionResource & { give: (tracks: SongResult[], arriving: boolean, failed: boolean) => void } => {
    const state = createCollectionResourceState('probe:given', 'navidrome', { status: 'ready' });
    return {
        key: 'probe:given',
        kind: 'navidrome',
        getSnapshot: state.get,
        subscribe: state.subscribe,
        ensure: () => {},
        reload: () => {},
        resumeSync: () => {},
        canReuse: () => false,
        pause: () => {},
        dispose: state.clear,
        removeTracks: async () => {},
        removeAt: () => false,
        replaceTrackAt: () => false,
        replaceAll: async () => false,
        give: (tracks, arriving, failed) => state.set({
            status: failed ? 'error' : 'ready',
            tracks,
            error: failed ? { kind: 'generic', message: '' } : null,
            sync: arriving ? { status: 'syncing' } : { status: 'none' },
        }, 'background'),
    };
};

const CollectionGridProbe: React.FC = () => {
    const [count, setCount] = React.useState(FIRST_PAGE);
    const [isArriving, setIsArriving] = React.useState(false);
    // 給這一頁的歌沒讀全（Navidrome 的頁面就是這樣拿歌的：讀取失敗時，給它的可能只是一部分，或一首都沒有）。
    const [hasGivenFailed, setHasGivenFailed] = React.useState(false);
    // 每按一次“歌單變了”加一：Loaded Playlist 的歌曲數變了，頁面會自己把它重讀一遍。
    const [loadedChanges, setLoadedChanges] = React.useState(0);
    const loaded = React.useMemo(() => (loadedChanges === 0 ? LOADED : { ...LOADED, trackCount: LOADED_TOTAL + loadedChanges }), [loadedChanges]);
    const tracks = React.useMemo(() => Array.from({ length: count }, (_, index) => makeTrack(index)), [count]);
    const [given] = React.useState(createGivenResource);
    React.useLayoutEffect(() => given.give(tracks, isArriving, hasGivenFailed), [given, hasGivenFailed, isArriving, tracks]);
    // The second page reads its tracks as the host has them read: through an online collection's resource.
    const status = useStatusMessageStore(state => state.message);
    const request = usePlayingSongLocatorStore(state => state.request);
    const open = useCollectionNavigationStore(state => getActiveGridViewCollection(state.snapshot));
    const isLoadedOpen = open !== null && collectionKey(open) === collectionKey(LOADED);
    // The second page reads its tracks as the host has them read: through an online collection's
    // resource, asked for while that page is open.
    const loadedResource = useCollectionResource({ descriptor: isLoadedOpen ? loaded as never : null });
    const held = React.useSyncExternalStore(
        listener => { heldListeners.add(listener); return () => heldListeners.delete(listener); },
        () => heldReads.size,
    );
    // Every status line shown since the probe opened: one that came and went is still seen here.
    const [said, setSaid] = React.useState<string[]>([]);
    React.useEffect(() => useStatusMessageStore.subscribe(state => {
        const text = state.message?.text;
        if (text) setSaid(current => [...current, text]);
    }), []);
    const buttonClass = 'rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10';

    // This page is the one on screen, and nothing plays yet.
    React.useEffect(() => {
        useCollectionNavigationStore.getState().openRoot(PLAYLIST, 'home');
        usePlaybackStore.setState({ currentSong: null, playQueue: [] });
        usePlayingSongLocatorStore.getState().setRequest(null);
        useStatusMessageStore.getState().setMessage(null);
        // The app's navigation, as far as this probe has screens: a collection page over another.
        const pushCollection = (collection: GridViewCollectionDescriptor) => { useCollectionNavigationStore.getState().push(collection); };
        usePlayingSongLocatorStore.getState().setNavigator({ navigateToHome: () => {}, navigateToCollection: pushCollection, pushCollection });
        return () => {
            useCollectionNavigationStore.getState().clear();
            usePlayingSongLocatorStore.getState().setNavigator(null);
        };
    }, []);

    return (
        <div
            className="min-h-screen bg-zinc-900 text-zinc-200"
            data-probe-tracks={count}
            data-probe-status={status?.text ?? ''}
            data-probe-said={said.join(' | ')}
            data-probe-request={request ? 'asked' : 'none'}
            data-probe-open={isLoadedOpen ? 'loaded' : 'given'}
            data-probe-held={held}
            data-probe-read={readUpTo}
        >
            {/* 工具條必須在網格之上：GridView 是 fixed inset-0 z-[110]。 */}
            <div className="flex flex-wrap items-center gap-2 p-4" style={{ position: 'relative', zIndex: 200 }}>
                <button type="button" data-probe-add-page className={buttonClass} onClick={() => setCount(current => current + PAGE)}>
                    再到一頁（{PAGE} 首）
                </button>
                <button type="button" data-probe-arriving={isArriving ? 'on' : 'off'} className={buttonClass} onClick={() => setIsArriving(current => !current)}>
                    還在到達：{isArriving ? '是' : '否'}
                </button>
                <button type="button" data-probe-given-failed={hasGivenFailed ? 'on' : 'off'} className={buttonClass} onClick={() => setHasGivenFailed(current => !current)}>
                    讀取失敗：{hasGivenFailed ? '是' : '否'}
                </button>
                {PLAYABLE.map(index => (
                    <button key={index} type="button" data-probe-play={index} className={buttonClass} onClick={() => usePlaybackStore.setState({ currentSong: makeTrack(index), playQueue: [makeTrack(index)] })}>
                        播放第 {index} 首
                    </button>
                ))}
                {/* 問的是另一張歌單的頁面：這一頁不該動，也不該替它回答。 */}
                <button
                    type="button"
                    data-probe-ask-another
                    className={buttonClass}
                    onClick={() => usePlayingSongLocatorStore.getState().setRequest({ nonce: -1, collectionKey: 'online:playlist:another', songKey: getPlaybackSongKey(makeTrack(5)), waits: true })}
                >
                    問另一頁
                </button>
                {PLAYABLE_FROM_LOADED.map(index => (
                    <button
                        key={index}
                        type="button"
                        data-probe-play-from-loaded={index}
                        className={buttonClass}
                        onClick={() => {
                            usePlayingSongLocatorStore.getState().setSource({ collection: LOADED, songKeys: new Set([getPlaybackSongKey(makeTrack(index))]) });
                            usePlaybackStore.setState({ currentSong: makeTrack(index), playQueue: [makeTrack(index)] });
                        }}
                    >
                        從 Loaded Playlist 播放第 {index} 首
                    </button>
                ))}
                {/* 播放器封面上的“來自某歌單”按鈕做的事：回到佇列開始的那張歌單。 */}
                <button type="button" data-probe-go-to-source className={buttonClass} onClick={locatePlayingSong}>
                    回到開始播放的歌單
                </button>
                {/* 篩選框歸命令面板管，這裡沒有面板：直接把篩選詞交給頁面登記的那個入口。 */}
                <button type="button" data-probe-filter className={buttonClass} onClick={() => useAppViewStore.getState().commandFilter?.setQuery('Track 03')}>
                    篩選“Track 03”
                </button>
                <button type="button" data-probe-many className={buttonClass} onClick={() => setCount(MANY)}>
                    {MANY} 首
                </button>
                <button type="button" data-probe-release className={buttonClass} disabled={held === 0} onClick={() => [...heldReads].forEach(letGo => letGo())}>
                    放行（扣着 {held} 次讀取）
                </button>
                {/* 之後放行的讀取都失敗：補齊重試幾次後放棄，歌單停在沒讀完的地方。 */}
                <button type="button" data-probe-refuse-reads className={buttonClass} onClick={() => { refusesReads = true; }}>
                    之後的讀取都失敗
                </button>
                <button type="button" data-probe-change-loaded className={buttonClass} onClick={() => setLoadedChanges(count => count + 1)}>
                    Loaded Playlist 變了
                </button>
                <span className="text-xs opacity-60">現在 {count} 首 · 正在看 {isLoadedOpen ? 'Loaded Playlist' : 'Paged Playlist'}</span>
            </div>
            {isLoadedOpen ? (
                <GridView
                    key="loaded"
                    title="Loaded Playlist"
                    mode="tracks"
                    collection={loaded as never}
                    resource={loadedResource}
                    theme={THEME}
                    isDaylight={false}
                    isInteractive
                    onBack={() => {}}
                    onDone={() => {}}
                />
            ) : (
                <GridView
                    key="given"
                    title="Paged Playlist"
                    mode="tracks"
                    collection={PLAYLIST as never}
                    resource={given}
                    theme={THEME}
                    isDaylight={false}
                    isInteractive
                    onBack={() => {}}
                    onDone={() => {}}
                />
            )}
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'collectionGrid',
    title: '歌單頁：歌曲分批到達，定位正在播放的歌',
    description: '真實的 GridView，歌由探針一頁一頁給。驗證：滾到別處後再到一頁不會把檢視拉回原來那張卡片；頁面自己的定位按鈕只在這一頁找，按下就回答（居中、沒有、或沒讀完）；“回到開始播放的歌單”換到佇列開始的那一張，歌讀到之前不說“沒有”。',
    Component: CollectionGridProbe,
};

export default definition;
