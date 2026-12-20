// dev/probes/libraryBehavior/fixtureRules.ts
// 行為探針的資料規則。刻意不 import 任何東西：探針拿它生成 fixture，component 用例拿它算期望值，
// 兩邊用的是同一條規則，而不是各自抄一份數字。

export const PROBE_PROVIDER_A = 'probe-a';
export const PROBE_PROVIDER_B = 'probe-b';
export const PROBE_WORDS = ['Amber', 'Birch', 'Cedar', 'Dune', 'Ember'] as const;
export const PROBE_TRACKS_UPDATED_AT = 1710000000000;

export const range = (count: number, start = 0): number[] => (
    Array.from({ length: count }, (_, index) => start + index)
);

export const onlineSongName = (index: number): string => `Track ${index} ${PROBE_WORDS[index % PROBE_WORDS.length]}`;
export const isProbeUnavailable = (index: number): boolean => index % 50 === 25;
export const hasGuestArtist = (index: number): boolean => index % 7 === 0;
export const hasSecondAlbum = (index: number): boolean => index % 10 === 0;
export const hasAlias = (index: number): boolean => index % 9 === 0;
export const hasTranslatedName = (index: number): boolean => index % 11 === 0;

export const PROBE_ALIAS = 'Alias Kite';
export const PROBE_TRANSLATED_NAME = '译名';

/** 歌單裡重複條目的位置：key 是上游原始位置，value 是那裡實際放的歌。 */
export const DUPE_POSITIONS: Readonly<Record<number, number>> = { 20: 5, 40: 6, 160: 10, 200: 170 };

/** online-owned-dupes 裡第一首歌再次出現的原始位置（在第一頁之後）。 */
export const OWNED_DUPE_POSITION = 160;

/** online-owned-twice 裡第二首歌（序號 1）再次出現的原始位置（在第一頁裡）。 */
export const OWNED_TWICE_POSITION = 6;

export type OnlineFixtureId =
    | 'online-big'
    | 'online-dupes'
    | 'online-flaky'
    | 'online-broken'
    | 'online-slow'
    | 'online-private'
    | 'online-empty'
    | 'online-owned'
    | 'online-owned-dupes'
    | 'online-owned-twice'
    | 'online-public'
    | 'online-daily'
    | 'collide-a'
    | 'collide-b';

export type LocalFixtureId = 'local-all' | 'local-folder' | 'local-playlist' | 'local-album';
export type NavidromeFixtureId = 'navi-album' | 'navi-playlist' | 'navi-playlist-dupes';
export type ProbeFixtureId = OnlineFixtureId | LocalFixtureId | NavidromeFixtureId;

export type OnlineFixtureRule = {
    providerId: string;
    collectionId: string;
    type: 'playlist' | 'daily_recommendations';
    name: string;
    /** 歌曲 id 字首；歌曲 id = `${prefix}-${index}`。 */
    prefix: string;
    /** 上游原始順序（含重複）。 */
    rawIndexes: number[];
    isOwned?: boolean;
    /** 集合詳情裡的描述（歌單簡介）；首頁列表那一份不帶。 */
    description?: string;
};

/** online-dupes 的描述：一行，原樣顯示。 */
export const PROBE_SHORT_DESCRIPTION = 'Songs that show up twice, kept as the upstream sent them.';
/** online-owned-twice 的描述：多段、帶首尾空白，收起時要截斷，展開後在塊內滾動。 */
export const PROBE_LONG_DESCRIPTION = [
    '',
    '  A long playlist description that keeps going well past the four lines the seam shows before it is opened.',
    'It has several paragraphs, separated by line breaks, so the expanded text keeps them.',
    '',
    'The second paragraph repeats a few sentences to push the text past the expanded cap as well: '
        + 'Amber, Birch, Cedar, Dune and Ember are the words every probe track borrows. '.repeat(6).trim(),
    '',
    'The last line ends the description.  ',
    '',
].join('\n');

export const ONLINE_FIXTURES: Readonly<Record<OnlineFixtureId, OnlineFixtureRule>> = {
    'online-big': { providerId: PROBE_PROVIDER_A, collectionId: 'big', type: 'playlist', name: 'Big Playlist', prefix: 'big', rawIndexes: range(350) },
    'online-dupes': {
        providerId: PROBE_PROVIDER_A,
        collectionId: 'dupes',
        type: 'playlist',
        name: 'Duplicate Entries',
        prefix: 'dupes',
        rawIndexes: range(220).map(position => DUPE_POSITIONS[position] ?? position),
        description: PROBE_SHORT_DESCRIPTION,
    },
    'online-flaky': { providerId: PROBE_PROVIDER_A, collectionId: 'flaky', type: 'playlist', name: 'Flaky Paging', prefix: 'flaky', rawIndexes: range(400) },
    'online-broken': { providerId: PROBE_PROVIDER_A, collectionId: 'broken', type: 'playlist', name: 'Broken Paging', prefix: 'broken', rawIndexes: range(400) },
    'online-slow': { providerId: PROBE_PROVIDER_A, collectionId: 'slow', type: 'playlist', name: 'Slow First Page', prefix: 'slow', rawIndexes: range(3000) },
    'online-private': { providerId: PROBE_PROVIDER_A, collectionId: 'private', type: 'playlist', name: 'Private Playlist', prefix: 'private', rawIndexes: range(5) },
    'online-empty': { providerId: PROBE_PROVIDER_A, collectionId: 'empty', type: 'playlist', name: 'Empty Playlist', prefix: 'empty', rawIndexes: [] },
    'online-owned': { providerId: PROBE_PROVIDER_A, collectionId: 'owned', type: 'playlist', name: 'Owned Playlist', prefix: 'owned', rawIndexes: range(12), isOwned: true },
    // 自己的歌單，第一首在後臺分頁裡（原始位置 160）又出現一次：刪掉它之後晚到的那一頁不能把它帶回來。
    'online-owned-dupes': {
        providerId: PROBE_PROVIDER_A,
        collectionId: 'owned-dupes',
        type: 'playlist',
        name: 'Owned Duplicates',
        prefix: 'odupes',
        rawIndexes: range(220).map(position => (position === OWNED_DUPE_POSITION ? 0 : position)),
        isOwned: true,
    },
    // 自己的歌單，第二首在第一頁裡（原始位置 6）又出現一次：首頁不去重，兩個條目都在介面上。
    // 刪其中一個，上游按歌刪，兩個都沒了。
    'online-owned-twice': {
        providerId: PROBE_PROVIDER_A,
        collectionId: 'owned-twice',
        type: 'playlist',
        name: 'Owned Twice',
        prefix: 'otwice',
        rawIndexes: range(12).map(position => (position === OWNED_TWICE_POSITION ? 1 : position)),
        isOwned: true,
        description: PROBE_LONG_DESCRIPTION,
    },
    'online-public': { providerId: PROBE_PROVIDER_A, collectionId: 'public', type: 'playlist', name: 'Public Playlist', prefix: 'public', rawIndexes: range(30) },
    'online-daily': { providerId: PROBE_PROVIDER_A, collectionId: 'daily_recommendations', type: 'daily_recommendations', name: 'Daily Picks', prefix: 'daily', rawIndexes: range(10) },
    'collide-a': { providerId: PROBE_PROVIDER_A, collectionId: 'same', type: 'playlist', name: 'Same Id (A)', prefix: 'ca', rawIndexes: range(5) },
    'collide-b': { providerId: PROBE_PROVIDER_B, collectionId: 'same', type: 'playlist', name: 'Same Id (B)', prefix: 'cb', rawIndexes: range(5) },
};

/** 曲目卡片上「專輯」連結指向的線上專輯。 */
export const PROBE_ALBUM = { id: 'al-1', name: 'Probe Album', prefix: 'alb', rawIndexes: range(10) } as const;
export const PROBE_SECOND_ALBUM = { id: 'al-2', name: 'Second Album' } as const;
export const PROBE_FIRST_PAGE = 150;
export const PROBE_BACKGROUND_PAGE = 1000;

export const onlineSongId = (prefix: string, index: number): string => `${prefix}-${index}`;
export const onlinePlaybackKey = (providerId: string, songId: string): string => `online:${providerId}:${songId}`;

/** 與 GridView 篩選實際生效的那幾項一致：歌名、別名、譯名、歌手（兩種拼法）、專輯名。 */
export const onlineSearchText = (index: number): string => {
    const artists = ['Probe Artist', ...(hasGuestArtist(index) ? ['Guest Singer'] : [])];
    const searchText = [
        onlineSongName(index),
        hasAlias(index) ? PROBE_ALIAS : undefined,
        hasTranslatedName(index) ? PROBE_TRANSLATED_NAME : undefined,
    ].filter(Boolean).join(' ');
    return [
        searchText,
        artists.join(', '),
        hasSecondAlbum(index) ? PROBE_SECOND_ALBUM.name : PROBE_ALBUM.name,
        artists.join(' '),
    ].join(' ').toLowerCase();
};

/**
 * 當前程式碼載入完一個線上集合後的曲目順序：首頁原樣保留（頁內重複不去重），後續頁按
 * playback key 去重追加。這是現狀語義的記錄，不是「應該如此」。
 */
export const expectedLoadedIndexes = (rawIndexes: number[], firstPage = PROBE_FIRST_PAGE): number[] => {
    const first = rawIndexes.slice(0, firstPage);
    const seen = new Set(first);
    const result = [...first];
    rawIndexes.slice(firstPage).forEach(index => {
        if (seen.has(index)) return;
        seen.add(index);
        result.push(index);
    });
    return result;
};

/** 期望的可播放順序（篩選可選）。 */
export const expectedPlayableIndexes = (loadedIndexes: number[], query = ''): number[] => {
    const needle = query.trim().toLowerCase();
    return loadedIndexes.filter(index => (
        !isProbeUnavailable(index)
        && (!needle || onlineSearchText(index).includes(needle))
    ));
};

// ---- 本地 ----

export const LOCAL_SONG_COUNT = 8;
export const LOCAL_BASE_TIME = 1700000000000;
export const LOCAL_PLAYLIST_NAME = 'Probe Local Playlist';
/** 本地歌單裡放的歌（按順序）。 */
export const LOCAL_PLAYLIST_SONGS = [1, 2, 3, 4, 5, 6];

export const localSongId = (index: number): string => `probe-local-${index}`;
export const localSongTitle = (index: number): string => `Local ${PROBE_WORDS[index % PROBE_WORDS.length]} ${index}`;
export const localFolderName = (index: number): string => (index <= 5 ? 'Folder A' : 'Folder B');
export const localAlbumName = (index: number): string => (index <= 4 ? 'Alpha Album' : 'Beta Album');
/** 每張專輯內倒序編號：album-track 排序與檔名排序一定不同。 */
export const localTrackNumber = (index: number): number => (index <= 4 ? 5 - index : 9 - index);
/** 修改時間倒序：按修改時間排序與檔名排序一定不同。 */
export const localLastModified = (index: number): number => LOCAL_BASE_TIME + (LOCAL_SONG_COUNT + 1 - index) * 1000;

/** 四種排序在 All Songs 裡的期望順序（歌曲序號）。 */
export const LOCAL_SORT_ORDERS = {
    fileNameAsc: [1, 2, 3, 4, 5, 6, 7, 8],
    modifiedAsc: [8, 7, 6, 5, 4, 3, 2, 1],
    modifiedDesc: [1, 2, 3, 4, 5, 6, 7, 8],
    albumTrackDesc: [5, 6, 7, 8, 1, 2, 3, 4],
    albumTrackAsc: [4, 3, 2, 1, 8, 7, 6, 5],
} as const;

// ---- Navidrome ----

export const NAVIDROME_PROBE_SERVER = 'http://navidrome.probe';
export const NAVIDROME_ALBUM_ID = 'navi-al-1';
export const NAVIDROME_PLAYLIST_ID = 'navi-pl-1';
export const NAVIDROME_ALBUM_SONGS = range(6, 1).map(index => `navi-song-${index}`);
export const NAVIDROME_PLAYLIST_SONGS = range(5, 11).map(index => `navi-song-${index}`);
/** 含重複條目的 Navidrome 歌單：navi-song-21 出現兩次（原始下標 0 與 2）。 */
export const NAVIDROME_DUPES_PLAYLIST_ID = 'navi-pl-2';
export const NAVIDROME_DUPES_PLAYLIST_SONGS = ['navi-song-21', 'navi-song-22', 'navi-song-21', 'navi-song-23'];

// ---- 首頁（homeBehavior 探針）的線上資料 ----
// 兩個假 provider 在首頁上各有一個已登入賬戶：歌單列表、雲盤、收藏專輯（分頁）、電臺 feed（私人 FM、每日推薦、
// 推薦歌單）。集合詳情探針不註冊這些介面（它的 provider 走 'collection' 檔），這裡的規則只給首頁用。

export const homeUserId = (providerId: string): string => `${providerId}-user`;
export const homeUserName = (providerId: string): string => `User ${providerId}`;

/** 首頁歌單頁籤裡每個 provider 的歌單（按上游順序，雲盤由賬戶 store 放到第二位）。 */
export const HOME_PLAYLIST_FIXTURES: Readonly<Record<string, OnlineFixtureId[]>> = {
    [PROBE_PROVIDER_A]: ['online-public', 'online-owned', 'online-big', 'collide-a'],
    [PROBE_PROVIDER_B]: ['collide-b'],
};

/**
 * 首頁歌單列表裡 provider 標成「我喜歡的音樂」（isLiked）的那一張：probe-a 的 public。只在首頁的賬戶歌單列表上標
 * （集合詳情探針直接開啟 public 時照舊不帶），bravais 首頁的特殊卡片與直達入口靠它。
 */
export const HOME_LIKED_PLAYLIST: { providerId: string; fixture: OnlineFixtureId } = { providerId: PROBE_PROVIDER_A, fixture: 'online-public' };

/** 只有 probe-a 有云盤。 */
export const HOME_CLOUD = { providerId: PROBE_PROVIDER_A, id: 'cloud', name: 'Probe Cloud', prefix: 'cloud', count: 4 } as const;

/** 收藏專輯：probe-a 有 120 張（omni 每頁 50，要翻三頁），probe-b 有 7 張。 */
export const HOME_FAVORITE_ALBUM_COUNTS: Readonly<Record<string, number>> = {
    [PROBE_PROVIDER_A]: 120,
    [PROBE_PROVIDER_B]: 7,
};
export const HOME_ALBUM_PAGE_SIZE = 50;
export const homeFavoriteAlbumId = (providerId: string, index: number): string => `fav-${providerId}-${index}`;
export const homeFavoriteAlbumName = (providerId: string, index: number): string => `Favorite ${providerId} ${index}`;
export const homeFavoriteAlbumIds = (providerId: string): string[] => (
    range(HOME_FAVORITE_ALBUM_COUNTS[providerId] ?? 0).map(index => homeFavoriteAlbumId(providerId, index))
);

/** 電臺頁籤：推薦歌單與私人 FM 的歌。 */
export const HOME_RECOMMENDED_COUNTS: Readonly<Record<string, number>> = {
    [PROBE_PROVIDER_A]: 3,
    [PROBE_PROVIDER_B]: 2,
};
export const homeRecommendedId = (providerId: string, index: number): string => `rec-${providerId}-${index}`;
export const homeRecommendedName = (providerId: string, index: number): string => `Recommended ${providerId} ${index}`;
export const HOME_FM_PREFIX = 'fm';
export const HOME_FM_COUNT = 3;

// ---- 首頁（homeBehavior 探針）的 Navidrome 概覽資料 ----

/** 專輯列表（字母序即這個順序）；第一張就是集合詳情探針用的 navi-al-1。 */
export const NAVIDROME_HOME_ALBUMS = [
    { id: NAVIDROME_ALBUM_ID, name: 'Navi Album', songCount: NAVIDROME_ALBUM_SONGS.length },
    { id: 'navi-al-3', name: 'Navi Beta Album', songCount: 4 },
    { id: 'navi-al-4', name: 'Navi Gamma Album', songCount: 2 },
] as const;
/** 「最近新增」與「最近播放」各自的伺服器順序。 */
export const NAVIDROME_NEWEST_ALBUM_IDS = ['navi-al-4', 'navi-al-3'];
export const NAVIDROME_RECENT_ALBUM_IDS = ['navi-al-3'];
export const NAVIDROME_HOME_ARTISTS = [
    { id: 'navi-ar-1', name: 'Navi Artist', albumCount: 2 },
    { id: 'navi-ar-2', name: 'Navi Second Artist', albumCount: 1 },
] as const;
export const NAVIDROME_RANDOM_SONGS = ['navi-song-31', 'navi-song-32', 'navi-song-33'];
export const NAVIDROME_STARRED_SONGS = ['navi-song-41', 'navi-song-42'];

// ---- 歌手頁（P4.0 起；artistBehavior 用例） ----
// 線上歌手走 omni 的 getArtistDetail / getArtistSongs / getArtistAlbums（假 provider 的 catalog 上同名介面），
// Navidrome 歌手走墊片的 getArtist / getAlbum，本地歌手就是本地 fixture 裡的「Local Artist」實體。

export type OnlineArtistFixtureId = 'artist-main' | 'artist-guest';
export type ArtistFixtureId = OnlineArtistFixtureId | 'navi-artist' | 'navi-artist-2' | 'local-artist';

export type OnlineArtistRule = {
    providerId: string;
    artistId: string;
    name: string;
    description: string;
    /** data: URL：封面不出網（<img> 不經過任何墊片）。 */
    coverUrl: string;
    /** 熱門歌曲：id = `${topSongPrefix}-${index}`，與 makeOnlineSong 同一條規則（index % 50 === 25 不可播放）。 */
    topSongPrefix: string;
    topSongIndexes: number[];
    /** 專輯：id = `${albumPrefix}-${index}`，名字見 artistAlbumName。 */
    albumPrefix: string;
    albumCount: number;
};

/**
 * 手動點檢用的引數（用例不帶，照舊）：?realCovers=<目錄地址> 時歌手照片也換成那個目錄裡的一張真圖（與 fakeProviders 的
 * 專輯封面同一個目錄）；?artistName=… 給主歌手換個名字（看長名字在海報上放不放得下）。
 */
const PROBE_MANUAL = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;

const probeArtistCover = (fill: string, realIndex: number): string => {
    const real = PROBE_MANUAL?.get('realCovers');
    if (real) return `${real.endsWith('/') ? real : `${real}/`}a${String(realIndex).padStart(2, '0')}.jpg`;
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${fill}"/></svg>`)}`;
};

/** omni 拉歌手專輯的頁大小（ArtistGridView 寫死 50）。 */
export const ARTIST_ALBUM_PAGE_SIZE = 50;
/** omni 拉熱門歌曲的條數（ArtistGridView 寫死 10）。 */
export const ARTIST_TOP_SONG_LIMIT = 10;

export const ONLINE_ARTISTS: Readonly<Record<OnlineArtistFixtureId, OnlineArtistRule>> = {
    // 主歌手：10 首熱門（20..29，其中 25 不可播放；21、28 帶客座歌手 ar-2），130 張專輯 = 三頁（0 / 50 / 100）。
    'artist-main': {
        providerId: PROBE_PROVIDER_A,
        artistId: 'ar-1',
        name: PROBE_MANUAL?.get('artistName') || 'Probe Artist',
        description: 'Probe Artist biography.',
        coverUrl: probeArtistCover('#7c3aed', 1),
        topSongPrefix: 'artop',
        topSongIndexes: range(10, 20),
        albumPrefix: 'ar1-al',
        albumCount: 130,
    },
    // 客座歌手（曲目卡片上的歌手鍊接指向它）：3 首熱門、4 張專輯（一頁）。
    'artist-guest': {
        providerId: PROBE_PROVIDER_A,
        artistId: 'ar-2',
        name: 'Guest Singer',
        description: 'Guest Singer biography.',
        coverUrl: probeArtistCover('#0891b2', 5),
        topSongPrefix: 'gtop',
        topSongIndexes: range(3),
        albumPrefix: 'ar2-al',
        albumCount: 4,
    },
};

export const artistAlbumId = (prefix: string, index: number): string => `${prefix}-${index}`;
export const artistAlbumName = (index: number): string => `Artist Album ${index} ${PROBE_WORDS[index % PROBE_WORDS.length]}`;
export const artistAlbumIds = (rule: OnlineArtistRule): string[] => (
    range(rule.albumCount).map(index => artistAlbumId(rule.albumPrefix, index))
);
/** 按專輯名篩選（ArtistGridView 只篩專輯名，大小寫不敏感）之後剩下的專輯 id。 */
export const artistAlbumIdsMatching = (rule: OnlineArtistRule, query: string): string[] => {
    const needle = query.trim().toLowerCase();
    return range(rule.albumCount)
        .filter(index => artistAlbumName(index).toLowerCase().includes(needle))
        .map(index => artistAlbumId(rule.albumPrefix, index));
};
/** 歌手頁在請求賬裡的 target（詳情、熱門歌曲、專輯三種請求共用）。 */
export const onlineArtistTarget = (rule: OnlineArtistRule): string => `${rule.providerId}:artist:${rule.artistId}`;

/** Navidrome 歌手 → 專輯（伺服器順序）；專輯 → 曲目。歌手頁取前 5 張專輯的曲目，前 10 首當熱門歌曲。 */
export const NAVIDROME_ARTIST_ALBUMS: Readonly<Record<string, string[]>> = {
    'navi-ar-1': [NAVIDROME_ALBUM_ID, 'navi-al-3'],
    'navi-ar-2': ['navi-al-4'],
};
export const NAVIDROME_ALBUM_TRACKS: Readonly<Record<string, string[]>> = {
    [NAVIDROME_ALBUM_ID]: NAVIDROME_ALBUM_SONGS,
    'navi-al-3': range(4, 51).map(index => `navi-song-${index}`),
    'navi-al-4': range(2, 61).map(index => `navi-song-${index}`),
};
/** 本地歌手：本地 fixture 的每首歌都是這個歌手，分在兩張專輯裡。 */
export const LOCAL_ARTIST_NAME = 'Local Artist';
export const LOCAL_ALBUM_NAMES = ['Alpha Album', 'Beta Album'] as const;
