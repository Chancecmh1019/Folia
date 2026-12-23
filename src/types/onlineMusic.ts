import type { PersonalFmCatalog, PersonalFmLaunch } from './personalFm';
import type { LyricData, ReplayGainInfo, SongResult, UnifiedSong } from '../types';

// src/types/onlineMusic.ts

export type MediaId = string | number;
export type OnlineProviderId = 'netease' | (string & {});
// Lowest first as `omni` orders them: standard, high, ultra, lossless, hires. 'ultra' is a level
// only for a provider that lists it (YouTube Music, for a Premium member); everywhere else a stored
// 'ultra' stands for 'high'.
export type AudioQualityPreference = 'standard' | 'high' | 'ultra' | 'lossless' | 'hires';
export type ProviderCatalogEntityKind = 'album' | 'artist' | 'playlist';

export interface ProviderCatalogRef {
    providerId: OnlineProviderId;
    kind: ProviderCatalogEntityKind;
    id: MediaId;
}

/** A catalog ref of a song's album or artist, with the name the song gives that album or artist. */
export interface ProviderNamedCatalogRef extends ProviderCatalogRef {
    name: string;
}

/**
 * What a song's album and artists open as at its provider (`omni.getSongCatalogRefs`): null, and
 * left out of `artists`, for one the provider cannot open.
 */
export interface ProviderSongCatalogRefs {
    album: ProviderNamedCatalogRef | null;
    artists: ProviderNamedCatalogRef[];
}

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type PlaybackSourceRef =
    | {
        kind: 'online';
        providerId: OnlineProviderId;
        mediaId: string;
        variant?: string;
        providerData?: Record<string, JsonValue>;
    }
    | { kind: 'local'; mediaId: string }
    | { kind: 'navidrome'; mediaId: string }
    | { kind: 'stage'; mediaId: string };

export interface ProviderCapabilities {
    search: boolean;
    playback: boolean;
    lyrics: boolean;
    auth: boolean;
    userLibrary: boolean;
    playlists: boolean;
    albums: boolean;
    artists: boolean;
    recommendations: boolean;
    mutations: boolean;
    /** Personal FM can be steered by mode/scene, i.e. `getPersonalFm` honours PersonalFmRequestOptions. */
    personalFmModes?: boolean;
    wordByWordLyrics: boolean;
    userCloud?: boolean;
    /**
     * The account's listening ranking as the platform counts it (`library.getListeningRankCollections`,
     * `catalog.getListeningRankTracks`): not the plays Folia keeps of its own.
     */
    listeningRank?: boolean;
    historyRecommendations?: boolean;
    /** Daily recommendations can be narrowed to styles the account picks (`recommendations.getDailyStyle*`). */
    dailyStyleRecommendations?: boolean;
    /**
     * The account keeps preferences that steer what the provider recommends, read and saved through
     * `recommendations.getRecommendationPreferences` / `saveRecommendationPreferences`; where the app
     * offers them is `recommendations.preferenceEntries`.
     */
    recommendationPreferences?: boolean;
    playlistSubscription?: boolean;
    playlistTrackMutations?: boolean;
    likes?: boolean;
    userAlbums?: boolean;
    /** The provider accepts a listening report for a track the user actually played. */
    playbackReports?: boolean;
    /** The provider has a recommendation page of its own, read through `explore`. */
    explore?: boolean;
    /**
     * The provider sounds its songs in a player of its own outside this app. `externalPlayback`
     * steers that player; `playback.getAudioSource` is not used.
     */
    externalPlayback?: boolean;
    /**
     * The provider can look a song up by id with `playback.getSongDetail`; absent reads as true
     * wherever `playback` is there.
     */
    songDetail?: boolean;
}

export interface ProviderAvailability {
    configured: boolean;
    reason?: 'not-configured' | 'runtime-unavailable';
    /** Optional i18n key explaining a disabled platform row; kept provider-owned. */
    messageKey?: string;
}

export interface ProviderAccountSummary {
    providerId: OnlineProviderId;
    displayName: string;
    shortName: string;
    /** 短名的 i18n key（OnlineMusicProvider.shortNameKey）；介面按它取當前語言的名字。沒有就顯示 shortName。 */
    shortNameKey?: string;
    availability: ProviderAvailability;
    /** False for a provider with no account at all (a Folium mod source): it is used without signing in. Absent means true. */
    requiresAccount?: boolean;
    status: 'unknown' | 'authenticated' | 'anonymous' | 'error';
    user: ProviderUser | null;
    collections: ProviderCollection[];
    error?: string;
    hydration?: 'loading' | 'ready';
    freshness?: 'stale' | 'refreshing' | 'fresh' | 'error';
    lastUpdatedAt?: number;
}

export interface ProviderPage<T> {
    items: T[];
    total?: number;
    hasMore: boolean;
    nextOffset: number;
}

export interface ProviderAudioSource {
    url: string;
    fetchedAt: number;
    expiresAt?: number;
    quality: AudioQualityPreference;
    replayGain?: ReplayGainInfo;
    /**
     * The URL plays a preview clip of the song, not the whole of it: what a platform gives an account
     * that may not play the whole song. The clip plays with a notice and is never stored as the song. Omni notes it with the URL (`omni.isPreviewAudioSource`), which is where
     * playback and the media cache ask.
     */
    preview?: boolean;
    /**
     * Where the preview clip starts inside the song, in milliseconds. Only meaningful with `preview`;
     * absent means the clip starts at the song's start. Playback reads it with the URL
     * (`omni.previewClipStartMsOfAudioSource`) to line the lyrics up with the clip.
     */
    clipStartMs?: number;
}

export type ProviderSongAvailabilityState = 'playable' | 'unavailable' | 'unknown';

export type ProviderSongUnavailableReason = 'taken-down' | 'restricted';

export interface ProviderSongAvailability {
    state: ProviderSongAvailabilityState;
    label?: string;
    /**
     * state 'unavailable' 只能搭配 'taken-down'；不帶 reason 的 'unavailable'（mod provider）也按 taken-down 處理。
     * 許可權 / 付費 / 地區這類限制只能是 state 'unknown' + reason 'restricted'，交給執行時判定。
     * 執行時失敗永不回寫這裡。
     */
    reason?: ProviderSongUnavailableReason;
}

export interface ProviderSongReplacement {
    song: UnifiedSong;
    label?: string;
}

export interface ChorusRange {
    startTime: number;
    endTime: number;
}

export interface ProviderLyricsResult {
    lyrics: LyricData | null;
    mainText?: string | null;
    wordByWordText?: string | null;
    translationText?: string | null;
    romanizationText?: string | null;
    isPureMusic: boolean;
    chorusRanges?: ChorusRange[];
}

export interface ProviderAlbumSummary {
    id: MediaId;
    name: string;
    coverUrl?: string;
    entityId?: string;
    catalogRef?: ProviderCatalogRef;
}

export interface ProviderSongMetadata {
    artists: ProviderArtistSummary[];
    album: ProviderAlbumSummary;
    durationMs: number;
    coverUrl?: string;
    aliases: string[];
    translatedNames: string[];
}

export interface ProviderUser {
    id: MediaId;
    nickname: string;
    avatarUrl?: string;
    backgroundUrl?: string;
    vipType?: number;
}

export interface ProviderArtistSummary {
    id: MediaId;
    name: string;
    entityId?: string;
    catalogRef?: ProviderCatalogRef;
}

export interface ProviderHistoryEntry {
    id: string;
    label: string;
    providerData?: Record<string, JsonValue>;
}

/** The span a listening ranking counts plays over: the last week, or all the account's time. */
export type ListeningRankRange = 'week' | 'all';

export interface ProviderCollection {
    /** A provider's named radio stream: selecting the card starts FM with this mode. */
    personalFm?: PersonalFmLaunch;
    /** The account's listening ranking over this span (type `listening_rank`): read-only, made by the platform. */
    listeningRank?: ListeningRankRange;
    providerId: OnlineProviderId;
    id: MediaId;
    name: string;
    /**
     * `artist_songs` is every song of the artist whose id this is (the artist page's "all songs", #918):
     * a read-only list the app makes, read through `catalog.getArtistSongs`.
     */
    type: 'playlist' | 'album' | 'artist' | 'radio' | 'cloud' | 'listening_rank' | 'artist_songs' | string;
    coverUrl?: string;
    description?: string;
    trackCount?: number;
    albumCount?: number;
    isOwned?: boolean;
    creator?: ProviderUser;
    artists?: ProviderArtistSummary[];
    aliases?: string[];
    publishedAt?: number;
    publisher?: string;
    playCount?: number;
    updatedAt?: number;
    tracksUpdatedAt?: number;
    isLiked?: boolean;
    providerData?: Record<string, JsonValue>;
}

export type LoginState =
    | { state: 'waiting' }
    | { state: 'scanned' }
    | { state: 'confirmed' }
    // `failure`：provider 對這次過期還知道的事實（比如過多久才能再要一個碼）；是哪一種情況照舊按掃沒掃過碼分。
    | { state: 'expired'; failure?: LoginFailureDetail }
    // `failure`：provider 對這次失敗知道的事實，登入視窗據此分出是哪一種情況。
    // `transient`：這一次檢查在網路這一層沒有成功（沒拿到平臺的回答，比如連線被重置），碼在平臺那邊還有效：
    // 登入接著檢查，連著幾次都這樣才算失敗。
    | { state: 'error'; message?: string; failure?: LoginFailureDetail; transient?: boolean };

// 掃碼登入失敗的幾種形態，寫在診斷報告的 `failure:` 那一行。登入視窗畫什麼看的是 LoginCaseId。
// 沒掃碼就過期屬於正常情況，不算失敗；掃過碼卻過期，多半是手機端確認被拒。
export type LoginFailureKind =
    | 'start-error'
    | 'check-error'
    | 'expired-after-scan'
    | 'account-refresh-failed';

// 一次登入停在哪一步：'start' 建二維碼或開始瀏覽器登入，'open' 開啟登入的頁面，'wait' 等待期間過期，
// 'check' 檢查掃碼或瀏覽器的結果，'account' 確認之後讀賬號。
export type LoginStep = 'start' | 'open' | 'wait' | 'check' | 'account' | 'form';

// 登入沒有成功時能分出的情況。每一種的類別、給出的操作、有沒有詳情，見 services/onlineMusic/login/loginFailureCase.ts 的表。
export type LoginCaseId =
    | 'code-expired' | 'expired-after-scan' | 'browser-unfinished' | 'not-authorized'
    | 'unreachable' | 'no-answer'
    | 'refused' | 'retry-later' | 'device-limit' | 'wrong-scan-app'
    | 'local-service-stopped' | 'local-service-unavailable' | 'cannot-listen'
    | 'no-browser' | 'browser-still-open' | 'browser-closed-early' | 'browser-unread' | 'browser-not-opened'
    | 'account-not-read'
    | 'unknown';

// provider 對一次登入失敗知道的事實。只放可以公開貼出來的內容：不含 cookie、token、IP 或賬號資訊。
export interface LoginFailureDetail {
    // 只有 provider 認得出是哪一種情況時，由它直接點名；不點名就由共用的規則按下面的事實去分。
    case?: LoginCaseId;
    // 平臺自己的狀態碼和原話，平臺說了才有。
    code?: string;
    message?: string;
    httpStatus?: number;
    // 平臺轉述的上游狀態碼，和它要求等多久再試。
    upstreamCode?: string;
    retryAfterMs?: number;
    // 桌面端主程序給這次失敗起的代號（在瀏覽器裡確認的登入）。
    mainCode?: string;
}

// 一首線上歌要播放地址、一個集合讀歌曲沒有成功時能分出的情況。每一種停不停播放、給不給重試，
// 見 services/onlineMusic/failure/onlineFailureCase.ts 的表。
export type OnlineFailureCaseId =
    | 'unreachable' | 'local-service-stopped' | 'retry-later'
    | 'sign-in-needed' | 'account-refused' | 'subscription-required' | 'purchase-required' | 'entitlement-required'
    | 'preview-only' | 'region-restricted' | 'not-configured'
    | 'taken-down' | 'no-audio' | 'audio-unplayable' | 'not-public'
    | 'refused' | 'unknown';

// 沒有成功的是哪一種請求：一首歌的播放地址，或者一個集合（歌單、專輯）的歌曲。
export type OnlineFailureOperation = 'audio' | 'collection';

// provider 對一次沒有成功的請求知道的事實。只放可以公開貼出來的內容：不含 cookie、token、IP 或賬號資訊。
export interface OnlineFailureDetail {
    // 只有 provider 認得出是哪一種情況時，由它直接點名；不點名就由共用的規則按下面的事實去分。
    case?: OnlineFailureCaseId;
    // 平臺自己的狀態碼和原話，平臺說了才有。
    code?: string;
    message?: string;
    httpStatus?: number;
    // 平臺轉述的上游狀態碼，和它要求等多久再試。
    upstreamCode?: string;
    retryAfterMs?: number;
    // 平臺沒給地址、原因說不準時，它的回答透出來的「可能」的原因：登入後可能能放，可能要會員，可能限地區。
    // 只是可能，情況不變，介面只多說一句。
    likelyCause?: 'sign-in' | 'subscription' | 'region';
    // 發出請求時這個平臺沒有登入的賬號：要登入的失敗說「登入後才能播放」，不說「登入已失效」。
    signedOut?: boolean;
}

export type ProviderErrorCode =
    | 'auth-required'
    | 'unsupported'
    // 集合設為不公開，當前這條讀取路徑沒資格讀它。與 `unsupported`（這個後端或 provider 沒有這項能力）
    // 分開，介面才能只在這種情況下給出「不是公開歌單」的解釋。
    | 'not-public'
    // 平臺或它的服務沒能接下這次請求（沒有配置、沒有在跑、拒絕了）；從不表示歌曲下架。
    | 'unavailable'
    // 平臺答了，卻沒給這首歌的音訊，為什麼不知道。
    | 'not-playable'
    | 'preview-only'
    // The platform plays for paying accounts only, and this account does not pay.
    | 'subscription-required'
    | 'region-restricted'
    | 'network'
    | 'invalid-response';

export class OnlineProviderError extends Error {
    constructor(
        public readonly code: ProviderErrorCode,
        message: string,
        public readonly providerId?: OnlineProviderId,
        public readonly cause?: unknown,
        /** 非 2xx 響應的 HTTP 狀態，與響應體裡的 code 分開；只有按 HTTP 狀態分流的 transport 會傳。 */
        public readonly httpStatus?: number,
        /** 後端要求的冷卻時長（429 退避）；只有能讀出它的 transport 會傳。 */
        public readonly retryAfterMs?: number,
    ) {
        super(message);
        this.name = 'OnlineProviderError';
    }
}

/**
 * Who is searching. `session` tells apart callers whose paging must not disturb each other; absent
 * is the host's own UI.
 */
export interface ProviderSearchContext {
    session?: string;
}

/** What a search looks for: songs, albums or playlists (`omni.getProviderSearchKinds`). */
export type ProviderSearchKind = 'song' | 'album' | 'playlist';

export interface OnlineSearchProvider {
    /**
     * A provider that keeps what it read of a search between its pages keeps it apart for each
     * `context.session`; one that keeps nothing between pages ignores the context.
     */
    searchSongs(query: string, limit: number, offset: number, context?: ProviderSearchContext): Promise<ProviderPage<UnifiedSong>>;
    /**
     * Albums found by the query, as collections of type 'album' that `catalog.getAlbumTracks` opens.
     * Left out where the platform has no album search: the search page then offers no album tab.
     */
    searchAlbums?(query: string, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>>;
    /**
     * Playlists found by the query, as collections of type 'playlist' that `catalog.getPlaylistTracks`
     * opens. Left out where the platform has no playlist search.
     */
    searchPlaylists?(query: string, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>>;
}

/** A song of another source as a source is asked for its counterpart of it: ids and public details, nothing else. */
export interface ForeignSongQuery {
    sourceId: string;
    id: string;
    publicId?: string;
    title: string;
    artists: string[];
    album?: string;
    durationMs?: number;
    coverUrl?: string;
}

export interface OnlinePlaybackProvider {
    /**
     * The song by id, or null where the platform has no song by it. Takes the song's `UnifiedSong.id`
     * and also its `sourceRef.mediaId`; a platform whose two differ accepts both, in its own folder.
     */
    getSongDetail(id: MediaId): Promise<UnifiedSong | null>;
    /**
     * Songs by id, many at once, in the order of `ids`: null for an id the platform has no song
     * by. An id is either kind `getSongDetail` takes. Left out where the platform looks songs up
     * one at a time; `omni.getSongDetails` then asks `getSongDetail` for each. An answer that
     * refuses the request rejects: it is not a row of nulls.
     */
    getSongDetails?(ids: MediaId[]): Promise<(UnifiedSong | null)[]>;
    /**
     * How many ids one request of `getSongDetails` carries, for a platform whose request takes no
     * more. `omni.getSongDetails` hands it groups of at most this many, one after another, each
     * through the caller's runner, so that each request is counted. Left out: all the ids in one
     * call. A positive integer; any other value counts as left out.
     */
    songDetailsPerRequest?: number;
    // 拿不到地址而知道為什麼的拋錯（provider 的 `describeFailure` 說它的意思）；null 是沒有地址、也沒有可說的。
    getAudioSource(song: SongResult, quality: AudioQualityPreference): Promise<ProviderAudioSource | null>;
    /**
     * The quality levels the provider really tells apart, for one whose audio does not differ at
     * all four. Without it, all four (standard, high, lossless, hires). The quality option shows these levels only, and
     * `getAudioSource` is asked for one of them: under a stored preference the provider does not
     * list, the nearest level it lists at or below it (`omni.resolveAudioQuality`).
     * The list may change with the account (YouTube Music lists 'ultra' for a member only), so
     * it is read when it is needed. A provider that lists its levels and serves a song at another
     * one of them than it was asked for says so in the source's `quality`.
     */
    audioQualityLevels?: readonly AudioQualityPreference[];
    /**
     * The i18n key of the words the quality option shows instead of its pick list, while the stored
     * preference does not choose this provider's sound (it plays through a player of its own that has
     * its own setting). Read when it is needed: it may change with the way it plays.
     */
    audioQualityNoticeKey?: string;
    /**
     * The i18n key of the notice shown when a preview clip of this provider's song plays
     * (`ProviderAudioSource.preview`), for a provider whose clips mean something else than
     * "this account may only preview it". Without it, `status.songPreviewOnly`.
     */
    previewNoticeKey?: string;
    getAvailability?(song: SongResult): ProviderSongAvailability;
    getReplacement?(song: SongResult): Promise<ProviderSongReplacement | null>;
    /**
     * The ids of the other sources whose songs this one can name its own counterpart of from the song's ids
     * alone. Read when it is needed (it may change with the source's setup). Without it, or empty,
     * `getCounterparts` is not asked. Asked through services/onlineMusic/songCounterparts.ts only.
     */
    counterpartSources?: readonly string[];
    /**
     * This source's own song for each of `songs`, in their order; null where it has no exact counterpart.
     * Reads and changes nothing. The songs carry ids and public details only (ForeignSongQuery).
     */
    getCounterparts?(songs: ForeignSongQuery[]): Promise<(UnifiedSong | null)[]>;
    /**
     * The song `song` is played as in its place, or null where it plays as itself: a music video
     * that a list showed as itself, played as its song version.
     */
    getPlayedSong?(song: SongResult): Promise<UnifiedSong | null>;
    /**
     * For a provider that keeps its audio in a cache of its own instead of the media cache: puts the
     * file that `url` (one of its audio URLs) plays into that cache, and resolves to whether it is
     * there. Reading the URL of a kept file reads the kept copy.
     */
    keepAudio?(url: string): Promise<boolean>;
    /** Whether the file `url` plays is in that cache already. */
    hasKeptAudio?(url: string): Promise<boolean>;
}

/**
 * One finished listening report, in the only two units a provider can be told the truth in:
 * how many seconds of this track were really rendered, and how long the track is.
 *
 * `playedSeconds` is never a position on the progress bar - a listener who drags to the end has
 * not listened to the song. Callers must hand over accumulated playback and must already have
 * capped it at `totalSeconds`; nothing downstream can tell an inflated number from a real one.
 */
export interface ProviderPlaybackReport {
    playedSeconds: number;
    totalSeconds?: number;
    quality?: AudioQualityPreference;
}

export interface OnlinePlaybackReportProvider {
    /**
     * Whether a play of this song can be reported at all: one whose id may not name a track in the
     * platform's catalogue cannot. Without it, any song of the platform can.
     */
    canReport?(song: SongResult): boolean;
    reportPlayback(song: SongResult, report: ProviderPlaybackReport): Promise<void>;
}

/**
 * What an external player outside this app has loaded, as its provider says it.
 * `mediaId` is the id the provider gave the player (not necessarily the song's `UnifiedSong.id`);
 * `isStatusForSong` tells whether it is a given song.
 */
export interface ProviderExternalPlaybackStatus {
    /** Live broadcasts have no seekable song timeline or natural track ending. */
    live?: boolean;
    mediaId: string;
    isPlaying: boolean;
    positionMs: number;
    durationMs: number;
    /** The player's own state says the track ran out. */
    ended: boolean;
    /** An intentional player-side seek, so small backward jumps must not be smoothed away. */
    seeking?: boolean;
    /** The player accepted a start/resume and is still buffering; this is not a user pause. */
    starting?: boolean;
}

/**
 * A player outside Folia that a provider steers: the provider's song plays there (inside a page
 * this app cannot route as audio), and the app drives the transport and follows its clock.
 * Only the song's own provider can answer these calls.
 */
/** The way a song of a provider plays (OnlineMusicProvider.routeOf). */
export type ProviderPlaybackRoute = 'audio' | 'external' | 'surface';

/** What a provider says of one kind of item (OnlineMusicProvider.itemKinds); a trait left out is a song's. */
export interface ProviderItemKind {
    /** `none`: never lyrics; `own`: only the provider's own; `match`: matched like a song's. */
    lyrics?: 'none' | 'own' | 'match';
    /** It can be liked. */
    likable?: boolean;
    /** A play of it is reported to the provider. */
    reported?: boolean;
}

export interface OnlineExternalPlaybackProvider {
    /** False only for songs this external route already knows it cannot start; no network reads. */
    canPlay?(song: SongResult): boolean;
    /** Prepare a bounded successor queue without interrupting the current song. */
    prepareNext?(song: SongResult, upcoming: SongResult[]): Promise<void>;
    /** Whether a handoff can reuse an already prepared successor (not a guarantee of buffered audio). */
    isPrepared?(song: SongResult): boolean;
    /** Starts `song` in the player at `startSec`, replacing whatever it played; resolves once started. */
    play(song: SongResult, startSec: number): Promise<void>;
    /**
     * The player already has `song` loaded (started by a window of this app that is gone): take it
     * as this provider's current playback without starting it, so successors can be prepared for it.
     */
    adopt?(song: SongResult): void;
    /*
     * The calls below name no song in the contract; the host still passes the song it means (`song`), so a source
     * with two players of its own (playback.external@1 and playback.surface@1) sends each to that song's player.
     */
    pause(song?: SongResult): Promise<void>;
    resume(song?: SongResult): Promise<void>;
    seek(seconds: number, song?: SongResult): Promise<void>;
    /** Sets the player's own output level (0 to 1, linear, 0 when muted): its audio never passes through the app's gain. */
    setVolume?(volume: number, song?: SongResult): Promise<void>;
    /**
     * Turns the player's own single-track repeat on or off: on, it plays the track again by itself
     * at its end (no gap), its position going from the end back to the start. Only single loop:
     * what plays after a track is always Folia's queue, so the player's list repeat stays off.
     * Without it (or when the player still reports an end), the route starts the track again itself.
     */
    setRepeatOne?(enabled: boolean, song?: SongResult): Promise<void>;
    /** The player's state now, from no cache. */
    getStatus(song: SongResult): Promise<ProviderExternalPlaybackStatus>;
    /** Whether the player's loaded track is `song` (the id in `status` may be a playback id). */
    isStatusForSong(song: SongResult, status: ProviderExternalPlaybackStatus): boolean;
    /**
     * A player that shows a picture on the player page (Folium 2 `playback.surface`): puts the picture of
     * `song` into `container`, a box the host keeps under the player page; answers what takes it out. Asked
     * only for a song whose route is `surface` (OnlineMusicProvider.routeOf). Never throws: null when nothing
     * was put in (the source threw), and the player page keeps its own background.
     */
    mount?(container: HTMLElement, song: SongResult): (() => void) | null;
}

/** An alternate title and artist that belong to the same song. */
export interface ProviderLyricSearchAlias { song: SongResult; title: string; artist: string; album?: string }

export interface OnlineLyricsProvider {
    getSearchAlias?(song: SongResult, alternate?: boolean): Promise<ProviderLyricSearchAlias | null>;
    /** Can supply a second catalog language when the first alias did not match. */
    supportsAlternateAlias?: boolean;
    getLyrics(song: SongResult, context?: { userId?: MediaId | null }): Promise<ProviderLyricsResult>;
    /**
     * Where its own lyrics are word-level, the automatic pick asks only the listener's preferred
     * source before them, and takes that source's words alone over them: another source may have
     * words too, but not this platform's own timing. The listener can turn this off (lyric
     * settings), and the platform's lyrics are then matched like any other source's.
     * Off where the platform leaves the choice to the automatic pick.
     */
    prefersOwnWordByWord?: boolean;
    getChorusRanges?(songId: MediaId): Promise<ChorusRange[]>;
    // 這首歌的歌手在別的平臺上可能用的另一個名字；沒有就返回 null。
    getAlternateArtistName?(song: SongResult): Promise<string | null>;
    /**
     * The other names these songs' artists go by, as the platform lists them in each artist's own record, keyed by
     * artist id; artists with none are left out. Asked by the match (matchAliases.ts) for the few candidates whose
     * title and length match but whose artist does not.
     */
    getArtistAliases?(songs: SongResult[]): Promise<Record<string, string[]>>;
}

export interface OnlineSongMetadataProvider {
    getSongMetadata(song: SongResult): ProviderSongMetadata;
}

// provider 自行宣告它支援哪幾種掃碼登入方式；不宣告即代表只有單一方式，UI 維持單步流程。
export interface LoginMethod {
    id: string;          // 傳給後端的識別值（QQ: 'qq' | 'wechat'）
    labelKey: string;    // i18n key，由 UI 層翻譯
    iconKey: string;     // 圖示的名字：UI 層按它取 src/assets/providers/ 裡同名的 .svg
    // 選中這種方式時那一行說明（i18n key）：瀏覽器登入的幾種方式靠它說清楚彼此差在哪。不給就用平臺的登入說明。
    noteKey?: string;
    // 開始時先替用的人選上的那一種（例如此刻在用的那一種）：瀏覽器登入停在「開啟瀏覽器」，掃碼登入當場用它要碼，
    // 自帶表單的給表單。都不標時，瀏覽器登入選第一種，掃碼登入停在選方式那一步。
    preferred?: boolean;
    // 這一種方式靠表單登入（貼上一把 token 或 cookie）：選中它時視窗給表單、什麼都不開始，提交走
    // provider 的 submitLoginMethodForm。只有聲明瞭 submitLoginMethodForm 的 provider 的方式才帶它。
    form?: ProviderLoginForm;
}

// —— 平臺的配置清單 ——
// 登入之外、要用的人一步步做完的事（例如裝一個本機程式、填一把金鑰），登入視窗按平臺給的清單逐步畫出來。
// 清單只有資料：每一步的狀態、說明和操作都由平臺決定，視窗不認識任何平臺。

/** 清單裡一步的一個操作。 */
export interface ProviderSetupAction {
    id: string;
    labelKey: string;
    /**
     * link：開啟平臺說的頁面；run：做一件事；pick-file：選一個本機檔案（平臺自己彈系統的選擇框）；
     * submit-secret：交出這一步密碼框裡填的內容。
     */
    kind: 'link' | 'run' | 'pick-file' | 'submit-secret';
    primary?: boolean;
}

/** 清單裡的一步。 */
export interface ProviderSetupStep {
    id: string;
    titleKey: string;
    noteKey?: string;
    /** titleKey 與 noteKey 的插值。 */
    params?: Record<string, string | number>;
    state: 'done' | 'todo' | 'warn' | 'error';
    /** 原樣顯示的一行事實（路徑、版本）；不翻譯。 */
    detail?: string;
    /** 這一步有一個密碼框。saved：已經存過一份（框裡只畫掩碼，要換才清空）。 */
    secret?: { labelKey: string; saved: boolean };
    actions?: ProviderSetupAction[];
}

/** 平臺此刻的配置清單。 */
export interface ProviderSetupView {
    titleKey: string;
    noteKey?: string;
    params?: Record<string, string | number>;
    steps: ProviderSetupStep[];
    /** 每一步都做完了：可以結束。 */
    complete: boolean;
    /** 平臺對剛做的那一個操作說的話（i18n key）；沒有可說的就不給。 */
    message?: { key: string; tone: 'ok' | 'warn' | 'error' };
}

// —— 表單式登入（賬號密碼類平臺）——
// provider 宣告登入視窗要渲染的欄位，登入視窗按宣告畫表單；提交後由 provider 自己完成登入。
// 這樣新平臺接入不需要改登入介面本身（omni 通用能力）。
export interface ProviderLoginFormField {
    key: string;                    // 提交時 values 裡的欄位名
    type: 'text' | 'password' | 'url';
    labelKey?: string;              // i18n key，由 UI 層翻譯；預設用 label
    label?: string;
    placeholderKey?: string;
    placeholder?: string;
    required?: boolean;
}

export interface ProviderLoginForm {
    fields: ProviderLoginFormField[];
    submitLabelKey?: string;
    submitLabel?: string;
    noteKey?: string;               // 表單下方的提示文字（i18n key）
    note?: string;
    /**
     * 提交失敗時按錯誤 code 顯示的 i18n key（鍵是 OnlineProviderError.code，如 'network' / 'auth-required'）。
     * 沒有對應項的 code 由介面顯示通用失敗文案；provider 錯誤資訊只進日誌，不直接上屏。
     */
    errorKeys?: Record<string, string>;
}

// 平臺的記號：一個字和一種顏色，畫在登入視窗、切換器和賬號頭像的角上。平臺自己宣告；沒有宣告的
// （mod 加進來的平臺）由介面從它的短名取第一個字、配一箇中性的顏色。
export interface ProviderMark {
    letter: string;
    color: string;
}

// 登入窗口裡這個平臺自己的文字，都是 i18n key，由 UI 層翻譯。
export interface LoginTexts {
    title: string;
    note: string;
    // 某一種失敗在這個平臺上才說得通的那一句（標題下面的第二行），按情況的名字給。
    caseNotes?: Partial<Record<LoginCaseId, string>>;
}

// 登入要靠的、可以在登入窗口裡重啟的本地服務（桌面端內嵌的後端）此刻的樣子。
export interface LoginLocalServiceStatus {
    // 服務沒能起來。
    failed: boolean;
    // 服務自己的錯誤原話；沒有就是 null。
    error: string | null;
    restarting: boolean;
}

export interface LoginLocalService {
    subscribe(listener: () => void): () => void;
    // 兩次變化之間回同一個物件。
    getStatus(): LoginLocalServiceStatus;
    // 重啟它；回 true 表示它又在跑了。
    restart(): Promise<boolean>;
}

/** 自檢裡一項失敗的原因：Node 錯誤碼（沒有時為 null）、原文、斷在哪一步。 */
export type LoginSelfCheckError = {
    code: string | null;
    message: string;
    phase?: 'dns' | 'tcp' | 'tls' | 'http';
};

export type LoginSelfCheckAddress = { address: string; family: 4 | 6 };

/** 對一個上游域名的檢查：DNS → 分協議族的 TCP + TLS 握手 → 一次真實的 HTTPS 請求。 */
export type LoginSelfCheckHost = {
    host: string;
    dns: {
        addresses: LoginSelfCheckAddress[];
        durationMs: number;
        error: LoginSelfCheckError | null;
        /** DNS 返回了 198.18.0.0/15（TUN 模式代理的 fake-ip）。 */
        fakeIp: boolean;
    };
    connections: Array<LoginSelfCheckAddress & {
        tcpMs: number | null;
        tlsMs: number | null;
        error: LoginSelfCheckError | null;
        protocol?: string | null;
    }>;
    https: {
        httpStatus: number | null;
        durationMs: number;
        remote: LoginSelfCheckAddress | null;
        error: LoginSelfCheckError | null;
        /** 本機時間減伺服器 Date 頭的時間（毫秒）；拿不到時為 null。 */
        clockSkewMs: number | null;
    } | null;
};

/**
 * 掃碼登入失敗後的主動自檢結果。桌面版由主程序檢查本地後端、代理、DNS、TCP / TLS 與 HTTPS；
 * 網頁版只能檢查配置的遠端 API 能不能連上（hosts 為空、proxy 為 null）。
 */
export type LoginSelfCheckResult = {
    providerId: OnlineProviderId;
    runtime: 'electron' | 'web';
    startedAt: number;
    durationMs: number;
    backend: {
        /** 桌面版是內嵌後端的狀態（running / starting / error / unavailable）；網頁版固定為 remote。 */
        status: string;
        port: number | null;
        error: string | null;
        /** 對後端發的一次 HTTP 請求；後端不在執行時為 null。 */
        probe: { ok: boolean; httpStatus: number | null; durationMs: number; error: LoginSelfCheckError | null } | null;
        /** 網頁版檢查的遠端 API 地址。 */
        url?: string;
    } | null;
    proxy: { env: Record<string, string>; system: string | null } | null;
    hosts: LoginSelfCheckHost[];
    /** 桌面版的憑據加密後端（safeStorage）；Linux 上為 basic_text 時，要它加密的登入態無法儲存。網頁版沒有。 */
    credentialStore?: { encryptionAvailable?: boolean; backend?: string | null; error?: string } | null;
    /** 這個 provider 的登入態要 credentialStore 加密才能儲存：自檢才查它。provider 在自己的 runLoginSelfCheck 裡標上。 */
    keepsSignInEncrypted?: boolean;
};

export interface OnlineAuthProvider {
    getLoginStatus(): Promise<ProviderUser | null>;
    /**
     * The listener signs out. The account leaves the screen as soon as this is called, and what
     * shows the account asks the adapter again then: whatever the adapter answers such questions
     * from is dropped before the first wait in here (account/accountRead.ts).
     */
    logout(): Promise<void>;
    /**
     * The platform names nobody, or refuses the sign-in, and the account is about to leave the
     * screen: the adapter drops what it keeps of that sign-in and account. Called before the
     * account store changes; what it returns is waited for after. Left out where the adapter
     * keeps nothing.
     */
    signInRanOut?(): void | Promise<void>;
    /**
     * True where the sign-in goes with what this page keeps of the account: the account kept on
     * disk is shown at once at app start, while the platform is asked who is signed in, and while
     * nobody is shown the account shows as being found out. Without it nothing kept is shown
     * until the platform has named the same user (account/accountRead.ts).
     */
    showsKeptAccountAtStart?: boolean;
    /**
     * What a build from before the account snapshot kept of the signed-in account, asked for where
     * no snapshot is found; null where there is nothing. Only for an adapter that had such caches.
     */
    oldKeptAccount?(): Promise<{ user: ProviderUser; collections: ProviderCollection[]; likedSongIds: MediaId[] } | null>;
    /**
     * What `oldKeptAccount` answered has been saved as the snapshot: the adapter removes those caches,
     * so that they are not made a snapshot again over a newer one. Not called where the save failed:
     * the caches are then asked for again at the next start. Never rejects.
     */
    forgetOldKeptAccount?(): Promise<void>;
    // 登入窗口裡這個平臺自己的標題和說明。
    getLoginTexts?(): LoginTexts;
    // 登入要靠的本地服務：它沒起來時登入視窗顯示它的錯誤原話和重啟的按鈕。
    localService?: LoginLocalService;
    getLoginMethods?(): LoginMethod[];
    // 需要遠端能力發現的 provider 在這裡等待結果；UI 用同一份返回值決定單步或多步流程。
    resolveLoginMethods?(): Promise<LoginMethod[]>;
    startLogin?(methodId?: string): Promise<string>;
    // —— 表單式登入（賬號密碼類平臺）——
    // 聲明後登入視窗按此渲染表單（替代掃碼/瀏覽器確認流程）；提交後 provider 完成登入。
    getLoginForm?(): ProviderLoginForm;
    submitLoginForm?(values: Record<string, string>): Promise<unknown>;
    // 某一種登入方式自帶的表單（LoginMethod.form）提交到這裡，帶著那一種方式的 id。
    submitLoginMethodForm?(methodId: string, values: Record<string, string>): Promise<unknown>;
    // 登入的某一步拋了錯時，provider 把自己的錯誤翻成共用的事實，或者直接點名是哪一種情況；沒有可說的
    // 就回 null，由共用的規則去分（services/onlineMusic/login/loginFailureCase.ts）。在失敗之後才被問到，自己不拋錯。
    describeLoginFailure?(step: LoginStep, error: unknown): LoginFailureDetail | null;
    createQr?(key: string): Promise<string>;
    // 不靠掃碼、而是在瀏覽器裡確認的登入：provider 實現 createQr 或這一個其中之一；輪詢、取消、
    // 過期仍走同一套 key 流程。它在系統瀏覽器裡開啟登入的頁面，地址由 provider 自己決定，呼叫方
    // 不傳 URL。沒有圖片可看，UI 開始登入時就開啟這個頁面（Spotify）。
    openLoginPage?(key: string): Promise<void>;
    // 這一次登入的頁面是不是 provider 在開始登入時自己開啟的、之後也不能再開啟一次（YouTube Music
    // 的瀏覽器登入：那個視窗關掉就是登入結束）。是的話 UI 不在開始時開啟它，也不留“重新開啟”的按鈕。
    opensLoginPageItself?(key: string): boolean;
    checkLogin?(key: string): Promise<LoginState>;
    // 只釋放這一把 key 的會話，實現必須是冪等的：呼叫方在關窗時 fire-and-forget，
    // 未知或已過期的 key 也算成功。沒有會話概念的 provider 不必實現。
    cancelLogin?(key: string): Promise<void>;
    // 這一次登入的有效期。聲明瞭它，UI 才會自己計時並在到點時停止輪詢、給出重試；
    // 不宣告就沿用原本的做法——只認後端報出的過期狀態。
    getLoginTtlMs?(): number;
    // 登入失敗後附進診斷報告的 provider 專屬資訊，每項一行。
    // 只能返回可以公開貼出來的內容：不含 cookie、token、IP 或賬號資訊。
    getLoginDiagnostics?(): Promise<LoginDiagnosticLine[]>;
    // 主動自檢：登入失敗後由登入呼叫一次，結果進診斷報告，結論顯示在登入視窗上。
    // canRunLoginSelfCheck 同步回答此刻能不能檢查（介面據此決定要不要顯示「正在檢查」）。
    canRunLoginSelfCheck?(): boolean;
    runLoginSelfCheck?(): Promise<LoginSelfCheckResult | null>;
    // 登入確認、賬號讀到之後多走的一步：查這個賬號此刻能不能用（例如能不能播放）。回一份配置清單，
    // 登入視窗就停在清單上讓用的人做完；回 null 是沒有要做的。methodId 是這一次選的登入方式。
    // 有時限，超時或拋錯都當作 null：這一步擋不住登入。
    checkAfterLogin?(methodId: string | null): Promise<ProviderSetupView | null>;
    // 平臺此刻的配置清單（登入之後也能從賬號那一幅開啟）；此刻沒有要配置的回 null。視窗開著清單時會反覆問它。
    getSetup?(): Promise<ProviderSetupView | null>;
    // 做清單上的一個操作，回做完之後的清單。value 是 submit-secret 交出的內容。操作失敗寫在回的清單裡，不拋錯。
    runSetupAction?(stepId: string, actionId: string, value?: string): Promise<ProviderSetupView>;
}

declare const builtDiagnosticLine: unique symbol;

// 診斷報告裡 provider 自己的一行。寫它只有一條路：services/onlineMusic/login/loginDiagnosticReport.ts 的
// diagnosticLine。不是它寫出來的行（一個 mod 交來的字串，或者隨便什麼），報告整行轉成字串再印。
export interface LoginDiagnosticLine {
    readonly text: string;
    readonly [builtDiagnosticLine]: true;
}

/** What a read of an account's liked songs brought. */
export interface ProviderLikedSongIds {
    ids: MediaId[];
    /**
     * False whenever the adapter cannot be sure it reached the end of the list: it stopped at a
     * limit of its own, the list is short of the count the platform gives, a page token came
     * twice, or a full page named no next one. Songs past that point may be liked too.
     */
    whole: boolean;
}

export interface OnlineLibraryProvider {
    /** One favorite identity across catalog/library aliases; omitted when playback IDs already match. */
    getSongLikeId?(song: SongResult): MediaId;
    getUserPlaylists(userId: MediaId, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>>;
    /**
     * The id of every liked song. A page the adapter knows it could not read throws. An adapter
     * cannot always know: on some platforms such a page reads as an empty list, so an empty
     * answer does not prove that the account likes nothing (account/keptAfterRead.ts).
     */
    getLikedSongIds?(userId: MediaId): Promise<ProviderLikedSongIds>;
    /**
     * How many songs the platform says the account's liked list holds, in one request; null where
     * its answer names no count. An adapter with no way to ask short of reading the list leaves
     * this out. The count need not be the number of ids `getLikedSongIds` brings (a platform may
     * count songs its list no longer shows): it is only compared with the count of another time
     * (account/readMoments.ts). The answer is the platform's present one, from no cache.
     */
    getLikedSongCount?(userId: MediaId): Promise<number | null>;
    /**
     * Whether each of these songs is liked, by song id, in one request (at most
     * `LIKED_CHECK_SLICE` ids); a song the platform says nothing of is left out. Asked for the
     * songs played and queued where the newest read of the liked ids (`getLikedSongIds`, or the
     * liked list's own read) was not whole (account/likedChecks.ts). An adapter whose
     * `getLikedSongIds` reads the list whole every time leaves this out.
     */
    areSongsLiked?(ids: MediaId[]): Promise<Record<string, boolean>>;
    getUserAlbums?(userId: MediaId, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>>;
    /** The entry that stands for the account's cloud songs among its collections; null where it has none to show. */
    getCloudCollection?(user?: ProviderUser): Promise<ProviderCollection | null>;
    /**
     * The entries that stand for the account's listening ranking among its collections, one a span
     * (type `listening_rank`, `listeningRank` set), with ids that name the user. A span the platform
     * answers with nothing for (no plays, or a ranking the account keeps hidden) has no entry. Throws
     * where the platform could not be read.
     */
    getListeningRankCollections?(user: ProviderUser): Promise<ProviderCollection[]>;
}

export interface OnlineCatalogProvider {
    canResolveSongCatalogRefs?(song: UnifiedSong): boolean;
    resolveSongCatalogRefs?(song: UnifiedSong): Promise<UnifiedSong>;
    getPlaylistTracks?(id: MediaId, limit: number, offset: number, collection?: ProviderCollection): Promise<ProviderPage<UnifiedSong>>;
    getPlaylistDetail?(id: MediaId, collection?: ProviderCollection): Promise<ProviderCollection | null>;
    getCloudTracks?(limit: number, offset: number, collection?: ProviderCollection): Promise<ProviderPage<UnifiedSong>>;
    /** The ranking's songs in the platform's order, each with the `listenCount` it gives where it gives one. */
    getListeningRankTracks?(range: ListeningRankRange, limit: number, offset: number, collection?: ProviderCollection): Promise<ProviderPage<UnifiedSong>>;
    getAlbumTracks?(id: MediaId, limit?: number, offset?: number, collection?: ProviderCollection): Promise<ProviderPage<UnifiedSong>>;
    getAlbumDetail?(id: MediaId, collection?: ProviderCollection): Promise<ProviderCollection | null>;
    getArtistSongs?(id: MediaId, limit: number, offset: number): Promise<ProviderPage<UnifiedSong>>;
    getArtistAlbums?(id: MediaId, limit: number, offset: number): Promise<ProviderPage<ProviderCollection>>;
    getArtistDetail?(id: MediaId): Promise<ProviderCollection | null>;
    getSubscriptionStatus?(type: 'playlist' | 'album', id: MediaId, collection?: ProviderCollection): Promise<boolean>;
}

/**
 * Personal FM tuning, provider-neutral on purpose: only NetEase's `/personal/fm/mode` understands
 * these, and a provider without the concept ignores them rather than failing the call.
 */
export interface PersonalFmRequestOptions {
    mode?: string;
    submode?: string | null;
    /** One of the provider's extra radios; absent for its Personal FM. A provider without stations ignores it. */
    station?: string | null;
}

/**
 * The styles daily recommendations can be narrowed to, in the provider's own groups (genre, mood,
 * scene, language…) and words. Ids are the provider's, written as strings.
 */
export interface DailyStyleGroup {
    id: string;
    name: string;
    tags: { id: string; name: string }[];
}

/** The styles an account has picked: some tags of one group (a provider takes tags of a single group only). */
export interface DailyStyleSelection {
    groupId: string;
    tagIds: string[];
}

/** The daily songs of the picked styles, and the pick they were made for (null where the provider does not say). */
export interface DailyStyleSongs {
    songs: UnifiedSong[];
    selection: DailyStyleSelection | null;
}

/**
 * Words a provider shows with its recommendation preferences: `labelKey` is an i18n key for the
 * user's language, `labelFallback` the provider's own words, shown when the key has no text.
 */
export interface RecommendationPreferenceLabel {
    labelKey?: string;
    labelFallback: string;
}

/** A preference picked from a few options (any number of them), each with the provider's own value. */
export interface RecommendationPreferenceChoice {
    kind: 'choice';
    key: string;
    label: RecommendationPreferenceLabel;
    options: { value: string; label: RecommendationPreferenceLabel }[];
    value: string;
    defaultValue: string;
}

/**
 * A preference on a scale from less to more, the default somewhere between. The numbers are the
 * provider's; the app shows "less … default … more" and no number. `snapWithin`: a value this
 * close to the default is taken for the default.
 */
export interface RecommendationPreferenceRatio {
    kind: 'ratio';
    key: string;
    label: RecommendationPreferenceLabel;
    min: number;
    max: number;
    defaultValue: number;
    snapWithin?: number;
    value: number;
}

/**
 * One recommendation preference. Further kinds may come; the app passes over a kind it does not
 * know, neither showing it nor sending it back.
 */
export type RecommendationPreferenceItem = RecommendationPreferenceChoice | RecommendationPreferenceRatio;

/** The account's recommendation preferences, and a line on what they reach (the provider's words). */
export interface RecommendationPreferences {
    items: RecommendationPreferenceItem[];
    note?: RecommendationPreferenceLabel;
}

/** What changed, by preference key: the option's value for a choice, the number for a ratio. */
export type RecommendationPreferenceChanges = Record<string, string | number>;

/** `confirmed` is false when the provider saved but read back something else, or could not read back. */
export interface RecommendationPreferencesSaveResult {
    confirmed: boolean;
}

/** Where the app offers the account's recommendation preferences. */
export type RecommendationPreferenceEntry = 'explore' | 'personal-fm' | 'daily';

export interface OnlineRecommendationProvider {
    /** The mode choices of the Personal FM, or of the extra radio `station` when one is asked for. */
    getPersonalFmCatalog?(station?: string): Promise<PersonalFmCatalog>;
    getDailySongs?(refresh?: boolean): Promise<UnifiedSong[]>;
    getPersonalFm?(options?: PersonalFmRequestOptions): Promise<UnifiedSong[]>;
    getRecommendedCollections?(limit: number): Promise<ProviderCollection[]>;
    getHistoryEntries?(): Promise<ProviderHistoryEntry[]>;
    getHistoryDates?(): Promise<string[]>;
    getHistorySongs?(entry: ProviderHistoryEntry | string): Promise<UnifiedSong[]>;
    /** `removed`: the song was blacklisted with no replacement; the daily view drops the row. */
    dislikeSong?(id: MediaId): Promise<{ replacement?: UnifiedSong; limitReached?: boolean; removed?: boolean }>;
    /** The style groups to pick from (capability `dailyStyleRecommendations`). */
    getDailyStyleGroups?(): Promise<DailyStyleGroup[]>;
    getDailyStyleSongs?(): Promise<DailyStyleSongs>;
    /** Saves the pick on the account; the next `getDailyStyleSongs` answers for it. */
    setDailyStyle?(selection: DailyStyleSelection): Promise<void>;
    /**
     * Where the app offers the account's recommendation preferences (capability
     * `recommendationPreferences`); the command palette offers them wherever they are supported.
     */
    preferenceEntries?: readonly RecommendationPreferenceEntry[];
    getRecommendationPreferences?(): Promise<RecommendationPreferences>;
    /**
     * Saves what changed and nothing else; the provider writes it the way its platform takes it
     * (the whole set, or the changed fields alone).
     */
    saveRecommendationPreferences?(changes: RecommendationPreferenceChanges): Promise<RecommendationPreferencesSaveResult>;
}

/**
 * One entry of a recommendation page: a song to play, or a card that opens a collection.
 * `wideCoverUrl` is the address of the entry's wide picture (a video still), where it has
 * one: the picture's content is its central 16:9, and what lies outside may be padding.
 * Without it the entry's own cover is its picture, and is taken for a square.
 * `isMix` marks a list the provider makes up anew every time it is opened. No library keeps
 * one, so a card names it as something else than a playlist.
 * `subtitle` is the entry's second line where the provider words it itself (Spotify's adapter
 * does). Without it the line is the artists' names or the list's maker, else what the entry is.
 */
export type ProviderExploreItem =
    | { kind: 'song'; song: UnifiedSong; wideCoverUrl?: string; subtitle?: string }
    | { kind: 'collection'; collection: ProviderCollection; wideCoverUrl?: string; isMix?: boolean; subtitle?: string };

export interface ProviderExploreSection {
    id: string;
    /** The provider's own heading, in the language its pages are read in. May be empty. */
    title: string;
    items: ProviderExploreItem[];
    /** Present when the section has further items; handed back to `getSectionItems`. */
    moreCursor?: string;
    /**
     * Set on a section the provider makes up anew for every read of the page, under another
     * heading. Read anew, the page gives the place of such a section to one of these that the
     * new read brought, in the order they stand and came; it does not keep the one and add the other.
     */
    changesWithRead?: boolean;
}

export interface ProviderExplorePage {
    sections: ProviderExploreSection[];
    /** Present when the page has further sections; handed back to `getFeed`. */
    nextCursor?: string;
    /**
     * Set on the answer to a read from the start by a provider whose page changes only by being
     * read anew: "refresh" then reads the page anew at once, and asks no section to go on through
     * its `moreCursor`, which serves the section's "more" alone. Without it "refresh" is as
     * `OnlineExploreProvider` says.
     */
    refreshReadsAnew?: boolean;
}

export interface ProviderExploreItemsPage {
    items: ProviderExploreItem[];
    moreCursor?: string;
}

/**
 * The provider's own recommendation page (its "home" or "discover"): sections it picks for the
 * account, each a heading over songs and collections of any type. A provider decides what the
 * sections are; the cursors are opaque to callers.
 * Not part of it: the provider's record of what the account itself played ("recently played",
 * "listen again"). The explore page has those sections from the app's own record of plays, the
 * same under every provider; a provider whose page brings such sections leaves them out.
 * A provider need not make the page up anew for every read. "Refresh" therefore shows a
 * section's further items first (`getSectionItems`): a section that has more than it first hands
 * out names them with `moreCursor`, or it has nothing to change to until the page is read anew.
 * A provider whose sections change only with such a read says so with the page it answers
 * (`ProviderExplorePage.refreshReadsAnew`, NetEase's adapter does): every "refresh" is then a
 * read anew, and a `moreCursor` only opens further items of its section ("more").
 * A cursor, of a section or of the page, stands only until the page is next read from its start
 * (`getFeed()` without one). A provider whose cursors name places on the page rather than
 * sections (YouTube's do) must answer one of an earlier read with nothing, never with what
 * stands at that place now. The explore page asks with none of an earlier read once a later one
 * has arrived; after one that failed it may still ask with those it holds.
 * `listened` comes with a read from the start: songs of this provider the listener played in
 * the app, the ones they come back to first. A provider may make sections of its own out of
 * them (YouTube's and Spotify's adapters: the songs like one of them).
 */
export interface OnlineExploreProvider {
    getFeed(cursor?: string, listened?: UnifiedSong[]): Promise<ProviderExplorePage>;
    getSectionItems?(cursor: string): Promise<ProviderExploreItemsPage>;
    /**
     * Of the songs played here, as the app recorded them, which song the platform shows each as, by
     * the id of each: another song (a music video as its song version), or null for the song itself.
     * One the platform could not be asked about is left out. The app's own record of the songs
     * played is set right with them, once a run (ownSections.ts).
     */
    songsShownAs?(songs: UnifiedSong[]): Promise<Map<string, UnifiedSong | null>>;
}

export interface OnlineMutationProvider {
    canAddToPlaylist?(playlist: ProviderCollection): boolean;
    /** 這個歌單能不能進編輯模式加刪歌（「我喜歡」另走 likeSong）；不實現視為能。給自建卻不收寫入的歌單（不是普通目錄的）用。 */
    canEditPlaylistTracks?(playlist: ProviderCollection): boolean;
    likeSong?(song: MediaId | SongResult, liked: boolean): Promise<void>;
    updatePlaylistTracks?(
        operation: 'add' | 'del',
        playlist: MediaId | ProviderCollection,
        tracks: Array<MediaId | SongResult>,
    ): Promise<void>;
    /** Makes an empty playlist of the account's own; without it, the app offers none to make. */
    createPlaylist?(name: string): Promise<ProviderCollection>;
    /** Whether this album or playlist can be saved to the account's library; without it, any can. */
    canSubscribe?(collection: ProviderCollection): boolean;
    subscribePlaylist?(playlist: MediaId | ProviderCollection, subscribed: boolean): Promise<void>;
    subscribeAlbum?(id: MediaId, subscribed: boolean): Promise<void>;
}

// Something a provider has to tell the listener unasked. The text is an i18n key, translated by the UI.
export interface ProviderNotice {
    type: 'error' | 'success' | 'info';
    textKey: string;
    params?: Record<string, string>;
    // Two notices with the same nonce are the same notice.
    nonce?: number;
    durationMs?: number;
}

// 平臺後端原始介面的一類：read 只讀，write 會改動賬號裡的資料，denied 永遠拒絕（登入、會話、憑據，
// 以及把任意請求轉發出去的透傳介面）。
export type ProviderRawEndpointAccess = 'read' | 'write' | 'denied';

// 分類表裡的一行。
export interface ProviderRawEndpoint {
    access: ProviderRawEndpointAccess;
    // 已經有對應能力的 omni 方法名（例如 'getLyrics'）：呼叫方應改用它。
    omni?: string;
    // 指明「當前登入使用者」的引數名（例如 'uid'）：呼叫方沒給時由 omni 填上當前賬號的使用者 id。
    selfParam?: string;
}

/**
 * 平臺後端的原始介面：呼叫平臺還沒有做進 omni 的專有能力的後備通道（Folium 實驗介面 `platform.raw`）。
 * 只有 omni 調它；回答是平臺原始的 JSON，跟隨宿主釘住的後端庫版本，不承諾穩定。會話由 provider 自己
 * 補上，呼叫方碰不到憑據；介面分類表由平臺自己維護，表外的介面按拒絕處理。
 */
export interface OnlineRawRequestProvider {
    // 宿主釘住的後端庫：名字和版本，取自包的後設資料。
    backend: { name: string; version: string };
    // 由宿主自己設定、呼叫方不能給的引數名（會話、代理、來源 IP 這類）。
    reservedParams: readonly string[];
    // 這個平臺自己的憑據欄位名（例如它的會話 cookie 的名字）：回答裡這些欄位和共用的那幾種
    // （cookie、token 等，見 rawResponse.ts）一起剝掉。
    credentialFields?: readonly string[];
    // 一個介面屬於哪一類；不在表裡回 null。
    describeEndpoint(endpoint: string): ProviderRawEndpoint | null;
    // 檢查引數的取值，名字之外的那一層：後端會把一些引數原樣拼進上游請求的路徑（例如 id），這些引數只收
    // 平臺認得的格式，免得 `../` 之類的取值把帶著會話的請求引到表外的介面。有問題回一句說明，沒有回 null。
    checkParams?(endpoint: string, params: Record<string, JsonValue>): string | null;
    // 發出請求，回平臺原始的回答。引數已經過 omni 校驗；`signal` 中止時請求跟著中止。時限由 provider
    // 自己定（照它別的線上請求）。登入失效拋 auth-required，被限流拋帶 HTTP 429 的 OnlineProviderError。
    request(endpoint: string, params: Record<string, JsonValue>, signal: AbortSignal): Promise<unknown>;
}

export interface OnlineMusicProvider {
    id: OnlineProviderId;
    displayName: string;
    shortName?: string;
    /** 介面上顯示的平臺名（i18n key）；不給就用 shortName / displayName。名字由介面翻譯。 */
    shortNameKey?: string;
    mark?: ProviderMark;
    getAvailability?(): ProviderAvailability;
    /**
     * What the provider watches for as long as the app is open (a local service of its own that
     * may fail to start), telling the listener through `tell`. Started once the app is up;
     * answers with the way to stop it. Left out where there is nothing to watch.
     */
    watch?(tell: (notice: ProviderNotice) => void): () => void;
    /**
     * 要一首歌的播放地址、或者讀一個集合的歌曲拋了錯時，provider 把自己的錯誤翻成共用的事實，或者直接點名
     * 是哪一種情況；沒有可說的就回 null，由共用的規則去分（services/onlineMusic/failure/onlineFailureCase.ts）。
     * 在失敗之後才被問到，自己不拋錯。
     */
    describeFailure?(operation: OnlineFailureOperation, error: unknown): OnlineFailureDetail | null;
    capabilities: ProviderCapabilities;
    normalizeSong(raw: unknown): UnifiedSong;
    normalizeUser?(raw: unknown): ProviderUser;
    normalizeCollection?(raw: unknown, type?: string): ProviderCollection;
    songMetadata?: OnlineSongMetadataProvider;
    getSongPageUrl?(song: SongResult): string | null;
    search?: OnlineSearchProvider;
    playback?: OnlinePlaybackProvider;
    /** A player outside this app that sounds this provider's songs (see the capability of the same name). */
    externalPlayback?: OnlineExternalPlaybackProvider;
    /**
     * Which way a song plays, for a provider with more than one (Folium 2 `routeOf`, plan §4.2): `audio` is
     * `playback`'s address, `external` and `surface` are `externalPlayback` (`surface` also shows the player's
     * picture on the player page, `externalPlayback.mount`). Synchronous, no request. Left out, every song
     * plays the one way the provider has (`externalPlayback` over `playback` where it has both).
     */
    routeOf?(song: SongResult): ProviderPlaybackRoute;
    /** The traits of the item kinds besides songs it has (`SongResult.itemKind`, plan §4.4); see itemTraits.ts. */
    itemKinds?: Readonly<Record<string, ProviderItemKind>>;
    playbackReports?: OnlinePlaybackReportProvider;
    lyrics?: OnlineLyricsProvider;
    auth?: OnlineAuthProvider;
    library?: OnlineLibraryProvider;
    catalog?: OnlineCatalogProvider;
    recommendations?: OnlineRecommendationProvider;
    explore?: OnlineExploreProvider;
    mutations?: OnlineMutationProvider;
    /** 平臺後端的原始介面（OnlineRawRequestProvider）；沒有它的平臺不能直通。 */
    raw?: OnlineRawRequestProvider;
}

// Public canonical contract consumed through the omni facade. Provider-prefixed
// names above remain internal adapter vocabulary while the migration completes.
export type OmniProviderId = OnlineProviderId;
export type OmniMediaId = MediaId;
export type OmniProviderCapabilities = ProviderCapabilities;
export type OmniProviderAvailability = ProviderAvailability;
export type OmniProviderSummary = ProviderAccountSummary;
export type OmniAccountState = ProviderAccountSummary;
export type OmniPage<T> = ProviderPage<T>;
export type OmniAudioSource = ProviderAudioSource;
export type OmniSongAvailability = ProviderSongAvailability;
export type OmniSongReplacement = ProviderSongReplacement;
export type OmniLyricsResult = ProviderLyricsResult;
export type OmniPlaybackReport = ProviderPlaybackReport;
export type OmniChorusRange = ChorusRange;
export type OmniAlbum = ProviderAlbumSummary;
export type OmniArtist = ProviderArtistSummary;
export type OmniUser = ProviderUser;
export type OmniCollection = ProviderCollection;
export type OmniHistoryEntry = ProviderHistoryEntry;
export type OmniSongUnavailableReason = ProviderSongUnavailableReason;
export type OmniExploreItem = ProviderExploreItem;
export type OmniExploreSection = ProviderExploreSection;
export type OmniExplorePage = ProviderExplorePage;
export type OmniExploreItemsPage = ProviderExploreItemsPage;
export type OmniSearchKind = ProviderSearchKind;
export { OnlineProviderError as OmniError };

/**
 * Runs one request omni makes to a provider for a caller that counts or limits them
 * (`omni.getSongDetails`). It may refuse a request by rejecting without running `work`, or stop
 * waiting for one that runs by rejecting before `work` settles.
 */
export type OmniRequestRunner = <T>(work: () => Promise<T>) => Promise<T>;

/**
 * What `omni.getSongDetails` found for one id.
 * `found`: the song. `missing`: the provider answered and has no song by that id.
 * `failed`: the request to the provider that was to answer it failed with `error` (a request for
 * many ids fails them all); the ids after it are still asked.
 * `skipped`: no answer for it came through the caller's `run`, which refused that request or an
 * earlier one, or stopped waiting for it; `error` is what `run` rejected with. Nothing after it was
 * asked.
 */
export type OmniSongDetail =
    | { status: 'found'; song: UnifiedSong }
    | { status: 'missing' }
    | { status: 'failed'; error: unknown }
    | { status: 'skipped'; error: unknown };
