import type { SongResult } from '../../../types';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import type {
    LibraryArtistAlbum,
    LibraryArtistCapabilities,
    LibraryArtistSnapshot,
    LibraryArtistSurfaceActionId,
} from './artist.contract';
import type { LibraryCapability, LibraryCapabilityReason } from '../shared/capability.contract';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import type { LibraryArtistActionId, LibraryDeclaredActions } from '../suite/suite.contract';
import { collectionKey } from '../collection/collectionIdentity';

// src/library/core/artist/artistSurface.ts
// 歌手頁的純規則（P4.2）：瀏覽會話的鍵與條目鍵、每個語義動作此刻的能力、命令面板釋出哪些動作。
// 能力只從歌手資源的快照與描述推出（加上呼叫方數好的「可播放 / 可入隊的熱門歌曲」條數——可不可播放要問
// provider，屬於 service，由繫結層注入），兩套 suite 對同一個歌手得到同一份答案，再各按自己的宣告過濾。

/**
 * 歌手頁瀏覽會話（篩選詞、看到哪一項）的鍵：歌手資源的 key，也就是宿主導航棧裡那一層的 collectionKey。
 * 本地歌手的描述 id 會在 catalog 就緒後被改寫，所以優先用資源的 key；沒有資源時退回描述的 collectionKey。
 */
export const artistSessionKey = (
    collection: LibraryCollectionDescriptor,
    resource?: { readonly key: string } | null,
): string => resource?.key || collectionKey(collection);

/** 熱門歌曲在會話裡的條目鍵（與 suite 無關：網格的歌曲卡、TUI 的歌曲行認同一個鍵）。 */
export const artistSongEntryKey = (song: SongResult): string => `song:${getPlaybackSongKey(song)}`;

/** 專輯在會話裡的條目鍵。 */
export const artistAlbumEntryKey = (album: Pick<LibraryArtistAlbum, 'id'>): string => `album:${String(album.id)}`;

/** 條目鍵屬於哪一欄（熱門歌曲 / 專輯）；認不出的鍵返回 null。 */
export const artistEntryPane = (entryKey: string | null | undefined): 'songs' | 'albums' | null => {
    if (!entryKey) return null;
    if (entryKey.startsWith('song:')) return 'songs';
    if (entryKey.startsWith('album:')) return 'albums';
    return null;
};

/** 能力規則的輸入。 */
export type ArtistCapabilityInputs = {
    collection: Pick<LibraryCollectionDescriptor, 'source'> & { readonly entityId?: string };
    snapshot: LibraryArtistSnapshot | null;
    /** 熱門歌曲裡可播放的條數（不可播放的不進佇列）。 */
    playableTopSongCount: number;
    /** 「加入熱門歌曲」實際會交給佇列的條數（可播放且按播放鍵去重）。 */
    queueableTopSongCount: number;
};

const capability = (supported: boolean, enabled: boolean, reason?: LibraryCapabilityReason): LibraryCapability => {
    const isEnabled = supported && enabled;
    return {
        supported,
        enabled: isEnabled,
        pending: false,
        ...(isEnabled ? {} : { reason: supported ? reason : 'unsupported' }),
    };
};

/**
 * 歌手頁每個語義動作此刻的能力（對照 core/suite/suite.contract 的 LibraryArtistActionId 表）：
 * - play / enqueue / play-scope / shuffle-scope：有可播放的熱門歌曲；enqueue-scope：有可入隊的熱門歌曲；
 * - filter：總是可用（只篩專輯名）；
 * - reload：線上 / Navidrome 歌手（本地歌手由 catalog 同步派生，沒有可重新拉取的）或任何載入失敗的歌手，載入中不可用；
 * - resume-sync：專輯分頁失敗中斷時才有；
 * - edit-entity：本地歌手且描述帶實體 id（宿主的實體編輯對話方塊）；
 * - open-album：有專輯；open-artist：有熱門歌曲（歌曲上的歌手 / 專輯連結）；
 * - open-all-songs：線上歌手才支援；詳情已到且熱門歌曲之外還有歌（hasMoreSongs）才可用。
 */
export const resolveArtistCapabilities = ({
    collection,
    snapshot,
    playableTopSongCount,
    queueableTopSongCount,
}: ArtistCapabilityInputs): LibraryArtistCapabilities => {
    const status = snapshot?.status ?? 'idle';
    const isLoading = status === 'idle' || status === 'loading';
    const emptyReason: LibraryCapabilityReason = isLoading ? 'loading' : 'empty';
    const albumSync = snapshot?.albumSync;
    const albumsFailed = albumSync?.state === 'interrupted' && albumSync.reason === 'failed';
    const hasPlayable = playableTopSongCount > 0;
    return {
        play: capability(true, hasPlayable, emptyReason),
        enqueue: capability(true, hasPlayable, emptyReason),
        'play-scope': capability(true, hasPlayable, emptyReason),
        'shuffle-scope': capability(true, hasPlayable, emptyReason),
        'enqueue-scope': capability(true, queueableTopSongCount > 0, emptyReason),
        filter: capability(true, true),
        reload: capability(collection.source !== 'local' || status === 'error', !isLoading, 'loading'),
        'resume-sync': capability(albumsFailed, albumsFailed),
        'edit-entity': capability(collection.source === 'local' && Boolean(collection.entityId), true),
        'open-album': capability(true, (snapshot?.albums.length ?? 0) > 0, emptyReason),
        'open-artist': capability(true, (snapshot?.topSongs.length ?? 0) > 0, emptyReason),
        'open-all-songs': capability(
            collection.source === 'online',
            status === 'ready' && Boolean(snapshot?.detail) && Boolean(snapshot?.hasMoreSongs),
            emptyReason,
        ),
    };
};

/** 命令面板動作 → 歌手頁語義動作（suite 在 entry 的 artist 聲明裡列的那套）。 */
export const ARTIST_SURFACE_ACTION_SOURCES: Readonly<Record<LibraryArtistSurfaceActionId, LibraryArtistActionId>> = {
    'play-top-songs': 'play-scope',
    'shuffle-top-songs': 'shuffle-scope',
    'enqueue-top-songs': 'enqueue-scope',
    reload: 'reload',
    'retry-albums': 'resume-sync',
    'edit-entity': 'edit-entity',
    'open-all-songs': 'open-all-songs',
};

const ARTIST_SURFACE_ACTION_ORDER = Object.keys(ARTIST_SURFACE_ACTION_SOURCES) as LibraryArtistSurfaceActionId[];

/**
 * 命令面板此刻可用的歌手頁動作（固定順序）：能力 enabled ∩ suite 的宣告。不給宣告（單測、直接掛元件）時不過濾。
 */
export const resolveArtistSurfaceActions = (
    capabilities: LibraryArtistCapabilities,
    declared?: LibraryDeclaredActions,
): LibraryArtistSurfaceActionId[] => ARTIST_SURFACE_ACTION_ORDER.filter(action => {
    const source = ARTIST_SURFACE_ACTION_SOURCES[action];
    return capabilities[source].enabled && (!declared || declared.actions.includes(source));
});

/**
 * suite 自己的入口（按鈕、鍵位）出不出現：聲明瞭、且這個歌手支援（不看 enabled——載入中的動作仍然出現，只是不可用）。
 */
export const resolveOfferedArtistActions = (
    declared: LibraryDeclaredActions,
    capabilities: LibraryArtistCapabilities,
): LibraryArtistActionId[] => (Object.keys(capabilities) as LibraryArtistActionId[])
    .filter(action => capabilities[action].supported && declared.actions.includes(action));
