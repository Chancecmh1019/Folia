import type { SongResult, StageSource } from '../../../types';
import type { GridViewCollectionDescriptor } from './gridViewCollectionAdapters';
import type { HomeSurfaceProps } from './homeSurfaceTypes';
import { resolveSearchSource, type SearchSource } from '../../../stores/useSearchNavigationStore';
import type { ProviderAccountSummary } from '../../../types/onlineMusic';
import type { LibraryAccountController } from '../../../library/core/account/account.contract';
import { openSettings } from '../../../stores/useSettingsModalStore';
import { noteQueueStarted } from '../playing-song-locator/playingSongLocator';

// src/components/app/home/buildHomeModel.ts

export type HomeViewModel = {
    surfaceProps: HomeSurfaceProps;
    /** 線上賬戶 controller（App 持有，見 library/app/useLibraryAccountController），首頁外殼交給首頁 surface。 */
    account: LibraryAccountController;
    onOpenCollection: (collection: GridViewCollectionDescriptor) => void;
    onPushCollection: (collection: GridViewCollectionDescriptor) => void;
    /** 跳到集合棧的第 depth 層（保留的層數，0 為整個關掉），瀏覽器歷史同步退回；見 useAppNavigation 的 popCollectionTo。 */
    onPopCollectionTo: (depth: number) => void;
    onBackCollection: () => void;
};

// What this file can read for itself, so the caller never names it. See useHomeModel below.
type HomeModelAmbient = {
    currentSong: HomeSurfaceProps['currentTrack'];
    activePlaybackContext: 'main' | 'stage';
    navidromeEnabled: HomeSurfaceProps['navidromeEnabled'];
};

// The playlists shown without a platform: one array, so that what is drawn from it is not drawn again.
const NO_PLAYLISTS: HomeSurfaceProps['playlists'] = [];

export type HomeModelDeps = {
    account: LibraryAccountController;
    /** controller 快照裡的當前平臺摘要（未變時身份穩定）；首頁的賬戶與線上歌單優先取它。 */
    activeProvider?: ProviderAccountSummary;
    // App's playSong: its 4th argument is navigation options, not the surface's `from`, so it is wrapped below.
    playSong: (song: SongResult, queue?: SongResult[], isFmCall?: boolean) => void;
    navigateToPlayer: HomeSurfaceProps['onBackToPlayer'];
    navigateToLattice: NonNullable<HomeSurfaceProps['onOpenLattice']>;
    /** fb3：暫停 / 繼續（應用的 togglePlay；useHomeModel 給它穩定身份）。 */
    togglePlayback: NonNullable<HomeSurfaceProps['onTogglePlayback']>;
    /** fb3：按「播放後進入的檢視」進入播放檢視（播放膠囊的同一個導航）。 */
    enterPlaybackView: NonNullable<HomeSurfaceProps['onEnterPlaybackView']>;
    refreshOnlineProviderPlaylists: () => Promise<unknown>;
    focusedPlaylistIndex?: HomeSurfaceProps['focusedPlaylistIndex'];
    setFocusedPlaylistIndex?: HomeSurfaceProps['setFocusedPlaylistIndex'];
    navigateToSearch: (args: { query: string; sourceTab: SearchSource; replace?: boolean }) => void;
    localSongs: HomeSurfaceProps['localSongs'];
    localLibraryCatalog: HomeSurfaceProps['localLibraryCatalog'];
    localPlaylists: HomeSurfaceProps['localPlaylists'];
    onRefreshLocalPlaylists: HomeSurfaceProps['onRefreshLocalPlaylists'];
    onRefreshLocalSongs: HomeSurfaceProps['onRefreshLocalSongs'];
    onAddLocalSongToQueue?: HomeSurfaceProps['onAddLocalSongToQueue'];
    localMusicState: HomeSurfaceProps['localMusicState'];
    setLocalMusicState: HomeSurfaceProps['setLocalMusicState'];
    onAddNavidromeSongsToQueue?: HomeSurfaceProps['onAddNavidromeSongsToQueue'];
    navidromeFocusedAlbumIndex?: HomeSurfaceProps['navidromeFocusedAlbumIndex'];
    setNavidromeFocusedAlbumIndex?: HomeSurfaceProps['setNavidromeFocusedAlbumIndex'];
    stageSource?: StageSource | null;
    openStagePlayer: () => Promise<void>;
    theme: HomeSurfaceProps['theme'];
    playAll: (songs: SongResult[]) => void;
    /** 隨機播放：這批歌打亂後再從頭播（播放控制器決定怎麼洗，「一輪不重複」也在那裡）。 */
    shufflePlayAll: (songs: SongResult[]) => void;
    addAllToQueue: (songs: SongResult[], options?: { suppressToast?: boolean }) => number | void;
    addSongToQueue: (song: SongResult) => void;
    onStatusMessage?: HomeSurfaceProps['onStatusMessage'];
    onOpenCollection: (collection: GridViewCollectionDescriptor) => void;
    onPushCollection: (collection: GridViewCollectionDescriptor) => void;
    onPopCollectionTo: (depth: number) => void;
    onBackCollection: () => void;
};

type BuildHomeModelParams = HomeModelAmbient & HomeModelDeps;

// Builds the full Home model from raw app dependencies so App.tsx no longer assembles nested props inline.
export const buildHomeModel = ({
    account,
    activeProvider,
    playSong,
    navigateToPlayer,
    navigateToLattice,
    togglePlayback,
    enterPlaybackView,
    refreshOnlineProviderPlaylists,
    currentSong,
    focusedPlaylistIndex,
    setFocusedPlaylistIndex,
    navigateToSearch,
    localSongs,
    localLibraryCatalog,
    localPlaylists,
    onRefreshLocalPlaylists,
    onRefreshLocalSongs,
    onAddLocalSongToQueue,
    localMusicState,
    setLocalMusicState,
    onAddNavidromeSongsToQueue,
    navidromeFocusedAlbumIndex,
    setNavidromeFocusedAlbumIndex,
    stageSource,
    activePlaybackContext,
    openStagePlayer,
    theme,
    navidromeEnabled,
    playAll,
    shufflePlayAll,
    addAllToQueue,
    addSongToQueue,
    onStatusMessage,
    onOpenCollection,
    onPushCollection,
    onPopCollectionTo,
    onBackCollection,
}: BuildHomeModelParams): HomeViewModel => {
    // Whatever starts a queue from the home screen says where: on a collection's page (`from`),
    // or anywhere else (the explore tab, an artist's page, a card's own "play", the personal
    // radio). "Locate the playing song" goes by it (playing-song-locator/playingSongLocator.ts).
    return {
        account,
        onOpenCollection,
        onPushCollection,
        onPopCollectionTo,
        onBackCollection,
        surfaceProps: {
            onPlaySong: (song, queue, isFmCall, from) => {
                // (A song played with no queue of its own joins the queue there is.)
                if (queue?.length) noteQueueStarted(from ?? null, [song, ...queue]);
                playSong(song, queue, isFmCall);
            },
            onBackToPlayer: navigateToPlayer,
            onOpenLattice: navigateToLattice,
            onTogglePlayback: togglePlayback,
            onEnterPlaybackView: enterPlaybackView,
            onRefreshUser: () => refreshOnlineProviderPlaylists(),
            // An anonymous selected provider must not inherit a different platform's account.
            // The active platform's account, as the account layer holds it; none without a platform (Folium 2.0 §7).
            user: activeProvider?.user ?? null,
            playlists: activeProvider?.collections.filter(collection => collection.type !== 'cloud') ?? NO_PLAYLISTS,
            cloudPlaylist: activeProvider?.collections.find(collection => collection.type === 'cloud') ?? null,
            currentTrack: currentSong,
            onPlayAll: (songs, from, options) => {
                noteQueueStarted(from ?? null, songs);
                // 隨機播放：整批交給播放控制器打亂再播，第一首也是隨機的。
                if (options?.shuffle) shufflePlayAll(songs);
                else playAll(songs);
            },
            onAddAllToQueue: addAllToQueue,
            onAddSongToQueue: addSongToQueue,
            onStatusMessage,
            focusedPlaylistIndex,
            setFocusedPlaylistIndex,
            onOpenSettings: openSettings,
            onSearchCommitted: (query, sourceTab, replace = false) => {
                navigateToSearch({ query, sourceTab: resolveSearchSource(sourceTab), replace });
            },
            localSongs,
            localLibraryCatalog,
            localPlaylists,
            onRefreshLocalPlaylists,
            onRefreshLocalSongs,
            onAddLocalSongToQueue,
            localMusicState,
            setLocalMusicState,
            onAddNavidromeSongsToQueue,
            navidromeFocusedAlbumIndex,
            setNavidromeFocusedAlbumIndex,
            stageEnabled: Boolean(stageSource),
            stageIsActive: activePlaybackContext === 'stage',
            onOpenStagePlayer: () => {
                void openStagePlayer();
            },
            theme,
            navidromeEnabled,
        },
    };
};
