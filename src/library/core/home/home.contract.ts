import type {
    HomeViewTab,
    LocalLibraryAssignment,
    LocalLibraryEntity,
    LocalLibraryGroup,
    LocalSong,
    SongResult,
    StatusMessage,
    Theme,
} from '../../../types';
import type { FoliaPlaylistSummary } from '../../../types/foliaPlaylist';
import type { OnlineProviderId, ProviderCollection, ProviderUser } from '../../../types/onlineMusic';
import type { NavidromeSong } from '../../../types/navidrome';
import type { GridViewCollectionDescriptor } from '../collection/collection.contract';

// src/library/core/home/home.contract.ts
// 首頁 surface 的資料契約：應用的首頁模型（buildHomeModel）交給任何一套 suite 的同一份輸入——賬戶與線上歌單、
// 本地曲庫、Navidrome、舞臺入口、播放回調。原先定義在 components/app/home/homeSurfaceTypes.ts（那裡保留同名別名）；
// 放進 core 之後 suite 的首頁元件按契約接收，不再依賴應用外殼的型別。P3.3 提取首頁模型時在這裡繼續收攏。
// 契約只引用 src/types，所以 hook 裡的幾個型別（本地曲庫快照、線上 provider 平臺）在這裡按結構寫一份；
// 兩邊一旦不一致，Home.tsx 把首頁模型交給 surface 的那一行就會編譯失敗。

export type LibraryHomeLocalMusicState = {
    activeRow: 0 | 1 | 2;
    selectedGroup: LocalLibraryGroup | null;
    detailStack: LocalLibraryGroup[];
    detailOriginView: 'home' | 'player' | null;
    focusedFolderIndex: number;
    focusedAlbumIndex: number;
    focusedArtistIndex: number;
    focusedPlaylistIndex: number;
};

/** 與 React 的 `Dispatch<SetStateAction<T>>` 同形；契約不 import react。 */
export type LibraryStateSetter<T> = (next: T | ((previous: T) => T)) => void;

/** 本地曲庫的實體與歸屬快照（與 hooks/useLocalLibraryCatalog 的 LocalLibraryCatalogSnapshot 同形）。 */
export type LibraryLocalCatalogSnapshot = {
    entities: LocalLibraryEntity[];
    assignments: LocalLibraryAssignment[];
    ready: boolean;
    /** 讀不出來，也沒有之前的可用（hooks/useLocalLibraryCatalog）：等下去不會 ready。 */
    failed?: boolean;
    reload: () => Promise<void>;
    /** 本地专辑借给自己没封面的歌的那张（services/playbackAdapters 的 LocalLibraryDisplayCatalog.albumCoverOf，#1507）。 */
    albumCoverOf?: (albumEntityId: string, size?: number) => string | undefined;
};

/** 首頁模型給出的資料與回撥（即原 HomeSurfaceProps）。集合宿主與埠也從這裡取來源回撥。 */
export interface LibraryHomeData {
    /** `from`: the collection on whose page the queue `playlistCtx` is started; none for a queue started anywhere else. */
    onPlaySong: (song: SongResult, playlistCtx?: SongResult[], isFmCall?: boolean, from?: GridViewCollectionDescriptor) => void;
    onBackToPlayer: () => void;
    /**
     * fb3：暫停 / 繼續正在播放的那首（與播放條、空格同一個開關）。資料庫裡「正在播放的那張卡」上的播放鍵用它，
     * 而不是再「立即播放」一次。身份穩定。
     */
    onTogglePlayback?: () => void;
    /**
     * fb3：進入播放檢視——按「播放後進入的檢視」去 Lattice 或播放頁，「留在原處」時去播放頁（與播放膠囊同一條規則）。
     * bravais 正在播放的聚焦卡上的「進入」按鈕用它。身份穩定。
     */
    onEnterPlaybackView?: () => void;
    onRefreshUser: () => void;
    user: ProviderUser | null;
    playlists: ProviderCollection[];
    cloudPlaylist?: ProviderCollection | null;
    currentTrack?: SongResult | null;
    localSongs: LocalSong[];
    localLibraryCatalog: LibraryLocalCatalogSnapshot;
    /** Folia 聚合歌單（舊的本地歌單已並進去）；本地頁籤只顯示其中的本地歌。 */
    localPlaylists: FoliaPlaylistSummary[];
    onRefreshLocalPlaylists: () => Promise<void> | void;
    onRefreshLocalSongs: () => Promise<void> | void;
    onAddLocalSongToQueue?: (song: LocalSong) => void;
    focusedPlaylistIndex?: number;
    setFocusedPlaylistIndex?: (index: number) => void;
    localMusicState: LibraryHomeLocalMusicState;
    setLocalMusicState: LibraryStateSetter<LibraryHomeLocalMusicState>;
    onAddNavidromeSongsToQueue?: (songs: NavidromeSong[]) => void;
    navidromeFocusedAlbumIndex?: number;
    setNavidromeFocusedAlbumIndex?: (index: number) => void;
    /** 已經 submitSearch 過的搜尋壓進歷史；sourceTab 與提交時同一個來源（線上頁籤傳當前 provider id）。 */
    onSearchCommitted: (query: string, sourceTab: HomeViewTab | OnlineProviderId, replace?: boolean) => void;
    stageEnabled?: boolean;
    stageIsActive?: boolean;
    onOpenStagePlayer?: () => void;
    theme: Theme;
    onOpenSettings?: (initialTab?: 'help' | 'options') => void;
    /** `source`: what the wall shows (the app's LatticeSource in stores/useAppViewStore); the play queue when left out. */
    onOpenLattice?: (source?: 'queue' | 'explore') => void;
    navidromeEnabled?: boolean;
    /** `options.shuffle`：隨機播放，這批歌打亂後再成為佇列。 */
    onPlayAll?: (songs: SongResult[], from?: GridViewCollectionDescriptor, options?: { shuffle?: boolean }) => void;
    onAddAllToQueue?: (songs: SongResult[], options?: { suppressToast?: boolean }) => number | void;
    onAddSongToQueue?: (song: SongResult) => void;
    onStatusMessage?: (message: StatusMessage) => void;
}
