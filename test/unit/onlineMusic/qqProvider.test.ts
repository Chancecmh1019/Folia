// @vitest-environment jsdom
// @builtin-sources
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qqProvider.test.ts
// QQ 音樂音源模組經註冊著的音源跑（helpers/qqSource.ts）：測試拿到的是宿主的 provider（適配層組裝的那一個），
// transport 的幾個出口用替身。原始條目經模組歸一、再經宿主換成宿主的歌與集合（hostQqSong / hostQqCollection）。

const requestMock = vi.hoisted(() => vi.fn());
const musicuMock = vi.hoisted(() => vi.fn());
const clearSessionMock = vi.hoisted(() => vi.fn());
const searchQQSongsMock = vi.hoisted(() => vi.fn());
const fetchQQLyricsMock = vi.hoisted(() => vi.fn());
const transportState = vi.hoisted(() => ({ hasSession: true, parked: false, remoteBase: 'https://qq.example.test' as string | null }));

vi.mock('../../../sources/qq/core/qqTransport', async importOriginal => ({
    ...await importOriginal<object>(),
    getQqTransportAvailability: () => ({ configured: true }),
    getQqRemoteApiBase: () => transportState.remoteBase,
    hasQqSession: () => transportState.hasSession,
    hasUsableQqSession: () => transportState.hasSession,
    isQqSessionParked: async () => transportState.parked,
    clearQqSession: clearSessionMock,
    requestQq: requestMock,
    requestQqMusicu: musicuMock,
}));

// 登入確認後的續期在後臺接著問後端（qqSessionRefresh.ts，有它自己的測試）；這裡不讓它佔 requestMock 排好的回答。
vi.mock('../../../sources/qq/core/qqSessionRefresh', async importOriginal => ({
    ...await importOriginal<object>(),
    keepQqSessionFresh: () => { },
    stopQqSessionRefresh: () => { },
    resetQqSessionRefresh: () => { },
}));

vi.mock('../../../sources/qq/core/qqLyricProvider', async importOriginal => ({
    ...await importOriginal<object>(),
    searchQQSongs: searchQQSongsMock,
    fetchQQLyrics: fetchQQLyricsMock,
}));

import { getQqGuessYouLikeCard, getQqGuessYouLikeCatalog, getQqGuessYouLikeBatch } from '../../../sources/qq/core/qqGuessYouLike';
import { resetQqProviderRuntimeCache } from '../../../sources/qq/core/qqProvider';
import {
    normalizeQqCollection as normalizeQqCollectionDto,
    normalizeQqSong as normalizeQqSongDto,
    normalizeQqUser as normalizeQqUserDto,
} from '../../../sources/qq/core/qqNormalize';
import { toHostUser } from '@/mods/folium/registries/sourceDtos';
import { answerQqBackend, hostQqCollection as normalizeQqCollection, hostQqSong as normalizeQqSong, lazyQq } from '../helpers/qqSource';
import { describeQqFailure } from '../../../sources/qq/core/qqFailure';
import { getQqArtistAliases } from '../../../sources/qq/core/qqArtistAliases';
import { QQ_API_BASE_MISSING, QQ_ONLINE_REQUEST_LIMIT_MS } from '../../../sources/qq/core/qqTransport';
import { autoRetryDelaysMs, onlineFailureOf } from '@/services/onlineMusic/failure/onlineFailureCase';
import { OnlineProviderError } from '@/types/onlineMusic';
import type { UnifiedSong } from '@/types';

const qqProvider = lazyQq();
/** 遷之前 normalizeQqUser 的宿主形狀。 */
const normalizeQqUser = (raw: unknown) => toHostUser(normalizeQqUserDto(raw));

// Field shape of the verified `music.search.SearchCgiService` item consumed by the existing QQ search;
// the identifiers are the public ones documented by the qq-music-api routes.
const SEARCH_ITEM = {
    id: 5105918,
    mid: '003rJSwm3TechU',
    title: '海阔天空',
    singer: [{ id: 4558, mid: '0025NhlN2yWrP4', name: 'Beyond' }],
    album: { id: 8112, mid: '0016l2F430zMux', name: '乐与怒' },
    file: { media_mid: '001MediaMidFixture' },
    interval: 326,
};

// Sanitized GetPlaylistByUin shape captured during account acceptance testing.
const PLAYLIST_ITEM = {
    tid: 7,
    dirId: 201,
    dirName: '我喜欢',
    songNum: 2,
    picUrl: 'https://img.example.test/small.jpg',
    bigpicUrl: 'https://img.example.test/big.jpg',
};

// 脫敏後的 `/login/status`（`GetLoginUserInfo`）響應，形狀取自真實賬號：
// 賬號欄位全在 `data.profile.info` 裡，頂層只有 errMsg 與幾個運營位（掛件、橫幅、動態頭像入口）。
// 🔴 整個響應裡**沒有 musicid / uin**，所以 `id` 只能是空串 —— 那不是對映漏了，是上游這條路由不給。
const LOGIN_STATUS_RESPONSE = {
    code: 200,
    data: {
        profile: {
            errMsg: 'OK',
            identify: 0,
            info: {
                nick: '多多绿🍵',
                logo: 'https://pic6.y.qq.com/qqmusic/avatar/6f4b366b-1739203735/140',
                hasUnuditLogo: 0,
                gender: 0,
                birthday: 0,
                city: '',
                singerID: 0,
                logos: null,
                isAiLogo: false,
                bgPic: '',
            },
            celebrityInfo: { uin: 0, name: '', pic: '', singerid: 0 },
            pendantInfo: {
                staticImg: 'http://y.gtimg.cn/music/common/upload/t_music_pendant_conf/6535071.png',
                dynamicImg: 'http://y.gtimg.cn/music/common/upload/t_music_pendant_conf/6535071.png',
                status: 1,
                id: 478,
            },
            aiLogoPortal: { isShow: true, icon: 'https://music-file6.y.qq.com/ocs/ai.png', text: '设置魔法百变头像' },
            banner: { isShow: true, picOfBanner: 'https://music-file6.y.qq.com/ocs/banner.png' },
        },
    },
};

// 脫敏後的 `/getAlbumInfo`（`fcg_v8_album_info_cp.fcg`）響應：一次同時給出專輯詳情與完整曲目表。
const ALBUM_INFO_RESPONSE = {
    response: {
        code: 0,
        data: {
            mid: '0016l2F430zMux',
            id: 8112,
            name: '乐与怒',
            aDate: '1993-05-01',
            company: '华纳音乐',
            desc: '专辑简介',
            singerid: 4558,
            singermid: '0025NhlN2yWrP4',
            singername: 'Beyond',
            total: 3,
            total_song_num: 3,
            list: [
                { songid: 1, songmid: 'album-song-1', songname: '海阔天空', albummid: '0016l2F430zMux', interval: 326 },
                { songid: 2, songmid: 'album-song-2', songname: '爸爸妈妈', albummid: '0016l2F430zMux', interval: 245 },
                { songid: 3, songmid: 'album-song-3', songname: '情人', albummid: '0016l2F430zMux', interval: 289 },
            ],
        },
        message: 'succ',
        subcode: 0,
    },
};

// `music.musichallAlbum.AlbumListServer / GetAlbumList` 條目的寬鬆寫法：
// 同一批 musicu 模組裡 mid 欄位有 `albumMID` / `albumMid` 兩種拼法，正規化兩種都要認。
const SINGER_ALBUM_ITEM = {
    albumID: 8112,
    albumMID: '0016l2F430zMux',
    albumName: '乐与怒',
    publishDate: '1993-05-01',
    singerID: 4558,
    singerMID: '0025NhlN2yWrP4',
    singerName: 'Beyond',
    songNum: 10,
};

// 實測 `/getSingerAlbum` 真實返回的條目形狀（已脫敏）：mid 是小駝峰、曲目數字段叫
// `totalNum` 且恆為 0，而且**條目里根本沒有歌手 mid**，只有 `singerName` 一個字串。
const SINGER_ALBUM_ITEM_UPSTREAM = {
    albumMid: '0016l2F430zMux',
    albumName: '乐与怒',
    albumTranName: '',
    publishDate: '1993-05-01',
    totalNum: 0,
    albumType: '录音室专辑',
    albumID: 8112,
    singerName: 'Beyond',
    tags: null,
};

// 脫敏後的 `music.web_singer_info_svr / get_singer_detail_info` singer_info 區塊。
const SINGER_INFO_BLOCK = {
    id: 4558,
    mid: '0025NhlN2yWrP4',
    name: 'Beyond',
};

// 簡介與兩個總數在上游是 singer_info 的兄弟欄位，getArtistDetail 攤平後才交給正規化。
const SINGER_INFO_ITEM = {
    ...SINGER_INFO_BLOCK,
    total_song: 810,
    total_album: 31,
    singer_brief: '香港摇滚乐队。',
};

describe('qqProvider', () => {
    beforeEach(() => {
        requestMock.mockReset();
        musicuMock.mockReset();
        clearSessionMock.mockReset();
        searchQQSongsMock.mockReset();
        fetchQQLyricsMock.mockReset();
        transportState.hasSession = true;
        transportState.remoteBase = 'https://qq.example.test';
        resetQqProviderRuntimeCache();
        // 註冊著的模組是桌面版：到 main 入口的 diagnostics 這些呼叫由替身答（快照預設是沒有）。
        answerQqBackend();
    });

    it.each(['logout', 'login'])('drops the catalog and late cover batch through %s', async action => {
        let release!: (value: unknown) => void;
        let catalogReads = 0;
        let batchReads = 0;
        requestMock.mockImplementation((operation: string) => {
            if (operation === 'user_guess_you_like_modes') {
                catalogReads += 1;
                return Promise.resolve({ scenes: [{ name: `场景${catalogReads}`, poolId: String(7000 + catalogReads) }] });
            }
            if (operation === 'user_guess_you_like') {
                batchReads += 1;
                if (batchReads === 1) return new Promise(resolve => { release = resolve; });
                return Promise.resolve({ songs: [{ mid: 'new', id: 2, name: 'new', singer: [], album: {} }] });
            }
            if (operation === 'login_qr_check') return Promise.resolve({ code: 803, cookie: 'new-session' });
            return Promise.resolve({});
        });
        await getQqGuessYouLikeCatalog();
        const card = getQqGuessYouLikeCard();
        await vi.waitFor(() => expect(release).toBeDefined());
        if (action === 'logout') await qqProvider.auth!.logout();
        else await qqProvider.auth!.checkLogin!('new-account');
        release({ songs: [{ mid: 'old', id: 1, name: 'old', singer: [], album: {} }] });
        await card;
        expect((await getQqGuessYouLikeCatalog()).scenes[0].label).toBe('场景2');
        expect((await getQqGuessYouLikeBatch({ mode: 'DEFAULT', submode: null })).map(song => song.id)).toEqual(['new']);
    });

    it('drops the catalog when a status read discovers a different account', async () => {
        let account = '1';
        let catalogReads = 0;
        requestMock.mockImplementation(async (operation: string) => {
            if (operation === 'login_status') return { data: { profile: { str_musicid: account } } };
            if (operation === 'user_guess_you_like_modes') return { scenes: [{ name: `场景${++catalogReads}`, poolId: '7001' }] };
            return {};
        });
        await qqProvider.auth!.getLoginStatus!();
        await getQqGuessYouLikeCatalog();
        account = '2';
        await qqProvider.auth!.getLoginStatus!();
        expect((await getQqGuessYouLikeCatalog()).scenes[0].label).toBe('场景2');
    });

    // 3.3.0 開放了推薦、歌單增刪與收藏歌單，3.3.1 補上紅心與收藏專輯，3.3.6 補上歷史日推與歌曲不喜歡；後端沒有的不能冒出來。
    it('declares the recommendations and mutations the backend has, without the ones it lacks', () => {
        expect(qqProvider.capabilities).toMatchObject({
            userLibrary: true,
            playlists: true,
            userAlbums: true,
            likes: true,
            recommendations: true,
            mutations: true,
            playlistTrackMutations: true,
            playlistSubscription: true,
        });
        expect(qqProvider.capabilities.personalFmModes).toBeFalsy();
        expect(qqProvider.capabilities.historyRecommendations).toBe(true);
        // 一行一項：各功能加自己的成員時互不挨著。
        expect(Object.keys(qqProvider.recommendations ?? {}).sort()).toEqual([
            'dislikeSong',
            'getDailySongs',
            'getHistoryDates',
            'getHistorySongs',
            'getPersonalFm',
            'getPersonalFmCatalog',
            'getRecommendedCollections',
            'getRecommendationPreferences',
            'preferenceEntries',
            'saveRecommendationPreferences',
        ].sort());
        // 賬號的音樂偏好同時影響私人 FM 和每日 30 首：三處入口都開。
        expect(qqProvider.capabilities.recommendationPreferences).toBe(true);
        expect(qqProvider.recommendations?.preferenceEntries).toEqual(['explore', 'personal-fm', 'daily']);
        expect(Object.keys(qqProvider.mutations ?? {}).sort()).toEqual([
            'canAddToPlaylist', 'canEditPlaylistTracks', 'canSubscribe', 'createPlaylist', 'likeSong', 'subscribeAlbum', 'subscribePlaylist',
            'updatePlaylistTracks',
        ]);
        expect(qqProvider.catalog?.getSubscriptionStatus).toBeTypeOf('function');
    });

    it('normalizes a song onto songmid identity and keeps the numeric id as its id and in provider data', () => {
        const song = normalizeQqSong(SEARCH_ITEM);

        // The host song's id is the numeric songid (what mods get as FoliumSong.id); its mediaId is the songmid.
        expect(song).toMatchObject({
            id: '5105918',
            name: '海阔天空',
            qqMid: '003rJSwm3TechU',
            durationMs: 326_000,
        });
        expect(song.sourceRef).toEqual({
            kind: 'online',
            providerId: 'qq',
            mediaId: '003rJSwm3TechU',
            providerData: {
                songId: 5105918,
                songMid: '003rJSwm3TechU',
                albumMid: '0016l2F430zMux',
                mediaMid: '001MediaMidFixture',
                // 宿主把模組給的 lyricIds 記在這裡（songmid 也是 QQ 歌詞的 id）。
                '@lyricIds': { qq: '003rJSwm3TechU' },
            },
        });
    });

    // 上游同一條目裡數字 id 與 mid 並存，選錯一個的代價是專輯頁 / 歌手頁整片空白：
    // `/getAlbumInfo?albummid=8112` 回的是 HTTP 200 加 `code: 1101 para error!`。
    it('picks the album and singer mid over the numeric ids that sit beside them', () => {
        const song = normalizeQqSong(SEARCH_ITEM);

        expect(song.album).toEqual({
            id: '0016l2F430zMux',
            name: '乐与怒',
            coverUrl: 'https://y.gtimg.cn/music/photo_new/T002M0000016l2F430zMux.jpg?max_age=2592000',
            catalogRef: { providerId: 'qq', kind: 'album', id: '0016l2F430zMux' },
        });
        expect(song.artists).toEqual([{
            id: '0025NhlN2yWrP4',
            name: 'Beyond',
            catalogRef: { providerId: 'qq', kind: 'artist', id: '0025NhlN2yWrP4' },
        }]);

        // 數字 id 一個都不該出現在身份位上。
        expect(song.album.id).not.toBe(SEARCH_ITEM.album.id);
        expect(song.artists[0]?.id).not.toBe(SEARCH_ITEM.singer[0]?.id);
    });

    // `/getAlbumInfo` 的曲目條目沒有巢狀 album 節點，albummid 平鋪在頂層。
    it('reads a flat albummid from an album track entry', () => {
        const song = normalizeQqSong({
            songmid: '000B3Ekk1I79hc',
            songid: 449195,
            songname: '稻香',
            albumid: 36062,
            albummid: '002Neh8l0uciQZ',
            albumname: '魔杰座',
            singer: [{ id: 4558, mid: '0025NhlN2yWrP4', name: '周杰伦' }],
        });

        expect(song.album).toMatchObject({
            id: '002Neh8l0uciQZ',
            catalogRef: { providerId: 'qq', kind: 'album', id: '002Neh8l0uciQZ' },
        });
        expect(song.artists[0]).toMatchObject({ id: '0025NhlN2yWrP4' });
    });

    // 上游一個 mid 都不給時，數字 id 只能留作顯示用的鍵，且不得偽裝成可導航的集合。
    it('keeps a mid-less entry unnavigable instead of falling back to the numeric id', () => {
        const song = normalizeQqSong({
            songmid: '003rJSwm3TechU',
            songname: '海阔天空',
            album: { id: 8112, name: '乐与怒' },
            singer: [{ id: 4558, name: 'Beyond' }],
        });

        expect(song.album.id).toBe('8112');
        expect(song.album.catalogRef).toBeUndefined();
        // 歌手連顯示用的數字 id 都不保留（宿主給沒有 id 的歌手空 id）：數字 id 會被誤當成 singermid。
        expect(song.artists).toEqual([{ id: '', name: 'Beyond' }]);
    });

    // 快取水合會把正規化結果再喂回來（宿主把存著的歌換回模組的歌再交給模組），mid 必須原樣活下來。
    it('keeps album and artist mids across a normalize round trip', () => {
        const once = normalizeQqSongDto(SEARCH_ITEM);
        expect(normalizeQqSongDto(once)).toEqual(once);
    });

    // 搜尋條目的 `title` 帶括號譯名，`name` 是原名（2026-11-04 DoSearchForQQMusicLite 實測）。
    it('keeps the original name beside a bracketed title and offers it as the lyric search alias', async () => {
        const item = {
            ...SEARCH_ITEM,
            name: '夜に駆ける',
            title: '夜に駆ける (向夜晚奔去)',
            subtitle: '某剧插曲',
            singer: [{ mid: '001ABC', name: 'YOASOBI' }],
        };
        const song = normalizeQqSong(item);

        expect(song.name).toBe('夜に駆ける (向夜晚奔去)');
        expect(song.sourceRef).toMatchObject({ providerData: { originalName: '夜に駆ける' } });
        const dto = normalizeQqSongDto(item);
        expect(normalizeQqSongDto(dto)).toEqual(dto);
        await expect(qqProvider.lyrics!.getSearchAlias!(song)).resolves.toEqual({
            song, title: '夜に駆ける', artist: 'YOASOBI', album: '乐与怒',
        });
    });

    it('offers no alias when the title is already the original name', async () => {
        const song = normalizeQqSong({ ...SEARCH_ITEM, name: '海阔天空' });

        expect(song.sourceRef).not.toHaveProperty('providerData.originalName');
        await expect(qqProvider.lyrics!.getSearchAlias!(song)).resolves.toBeNull();
    });

    // GetSingerDetail as musicu answered it on 2026-12-13 (photos, wiki and other ex_info fields dropped). The singers'
    // own records only: a cover's `desc` ("原唱: 愛繆") names another singer and is never read.
    describe('lyrics@1.getArtistAliases', () => {
        const singer = (mid: string, name: string, foreignName: string) => ({
            basic_info: { singer_mid: mid, name, type: 1, singer_id: 1 },
            ex_info: { area: 2, desc: '1995年出生，在兵库县西宫市出身以及居住的女歌手。', foreign_name: foreignName, birthday: '1995-03-06' },
        });
        const SINGER_DETAIL = {
            singer_list: [
                singer('001YpeWE18tFes', '爱缪 (あいみょん)', 'あいみょん'),
                singer('000wG7Zt1SVDBX', '天门 (てんもん)', 'てんもん'),
                singer('001bsZns078Teb', '中岛美雪 (中島みゆき)', '中島みゆき'),
                singer('003QfYq14D5G4J', '浅葱喵asagiinyo', ''),
            ],
        };
        const songBy = (mid: string, name: string, extra: Record<string, unknown> = {}) => normalizeQqSong({
            ...SEARCH_ITEM, mid: `song-${mid}`, singer: [{ id: 1, mid, name }], ...extra,
        });

        it('reads the foreign name and the bracketed name of each singer, in one request', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: SINGER_DETAIL } });
            const songs = [
                songBy('001YpeWE18tFes', '爱缪'),
                songBy('000wG7Zt1SVDBX', '天门'),
                songBy('001bsZns078Teb', '中岛美雪'),
                songBy('003QfYq14D5G4J', '浅葱喵asagiinyo', { desc: '原唱: 爱缪' }),
            ];
            await expect(qqProvider.lyrics!.getArtistAliases!(songs)).resolves.toEqual({
                '001YpeWE18tFes': ['あいみょん'],
                '000wG7Zt1SVDBX': ['てんもん'],
                '001bsZns078Teb': ['中島みゆき'],
            });
            expect(musicuMock).toHaveBeenCalledTimes(1);
            expect(musicuMock.mock.calls[0][0]).toEqual({
                singers: {
                    module: 'music.musichallSinger.SingerInfoInter',
                    method: 'GetSingerDetail',
                    param: expect.objectContaining({
                        singer_mids: ['001YpeWE18tFes', '000wG7Zt1SVDBX', '001bsZns078Teb', '003QfYq14D5G4J'],
                        ex_singer: 1,
                    }),
                },
            });
        });

        it('splits a foreign name that lists several, and leaves out the singer\'s own name', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('002JptyK0sIn6P', '宇多田光', '宇多田ヒカル、Utada Hikaru；宇多田光')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('002JptyK0sIn6P', '宇多田光')]))
                .resolves.toEqual({ '002JptyK0sIn6P': ['宇多田ヒカル', 'Utada Hikaru'] });
        });

        it('keeps a foreign name with a slash in it whole', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('acdc', 'AC/DC乐队', 'AC/DC')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('acdc', 'AC/DC乐队')])).resolves.toEqual({ acdc: ['AC/DC'] });
        });

        it('reads the name in brackets after the singer\'s name when the foreign name is empty', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('003ThDIz2eiWUl', '曹英沃 (조영욱)', '')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('003ThDIz2eiWUl', '曹英沃')])).resolves.toEqual({ '003ThDIz2eiWUl': ['조영욱'] });
        });

        it.each(['台湾男歌手', '日本女歌手', '乐队', '組合', '原唱'])('reads no bracket that describes the singer (%s)', async (note) => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('some', `某人 (${note})`, '')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('some', '某人')])).resolves.toEqual({});
        });

        it('reads no bracket longer than a name', async () => {
            const long = 'A'.repeat(41);
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('some', `某人 (${long})`, '')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('some', '某人')])).resolves.toEqual({});
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('some', `某人 (${'A'.repeat(40)})`, '')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('some', '某人')])).resolves.toEqual({ some: ['A'.repeat(40)] });
        });

        it('lists only the singers it was asked for', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('001YpeWE18tFes', '爱缪 (あいみょん)', 'あいみょん'), singer('not-asked', '别人', 'Someone')] } } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('001YpeWE18tFes', '爱缪')])).resolves.toEqual({ '001YpeWE18tFes': ['あいみょん'] });
        });

        // The source's own answer, before the host's adapter (which keeps only the songs' artists anyway).
        it('answers, by itself, only for the singers it asked about', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 0, data: { singer_list: [singer('001YpeWE18tFes', '爱缪 (あいみょん)', 'あいみょん'), singer('not-asked', '别人', 'Someone')] } } });
            const song = normalizeQqSongDto({ ...SEARCH_ITEM, singer: [{ id: 1, mid: '001YpeWE18tFes', name: '爱缪' }] });
            await expect(getQqArtistAliases([song])).resolves.toEqual({ '001YpeWE18tFes': ['あいみょん'] });
        });

        it('reads nothing of a refused request that still carries data', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 500001, data: SINGER_DETAIL } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('001YpeWE18tFes', '爱缪')])).resolves.toEqual({});
        });

        it('asks nothing for singers with no mid', async () => {
            await expect(qqProvider.lyrics!.getArtistAliases!([normalizeQqSong({ ...SEARCH_ITEM, singer: [{ id: 4558, name: 'Beyond' }] })])).resolves.toEqual({});
            expect(musicuMock).not.toHaveBeenCalled();
        });

        it('answers nothing for a refused request', async () => {
            musicuMock.mockResolvedValue({ singers: { code: 500001, data: null } });
            await expect(qqProvider.lyrics!.getArtistAliases!([songBy('001YpeWE18tFes', '爱缪')])).resolves.toEqual({});
        });
    });

    it('keeps a normalized song stable when it is normalized again from cache', () => {
        const song = normalizeQqSongDto(SEARCH_ITEM);

        expect(normalizeQqSongDto(song)).toEqual(song);
    });

    // 「我喜歡」= 自建目錄 201：首頁特殊集合靠 isLiked 認它。收藏條目也帶 dirId（建立者的目錄號），不算。
    it('marks only the owned dirId 201 playlist as the liked collection', () => {
        expect(normalizeQqCollection(PLAYLIST_ITEM).isLiked).toBe(true);
        expect(normalizeQqCollection({ tid: 8, dirId: 202, dirName: '自建歌单', songNum: 1 }).isLiked).toBeUndefined();
        expect(normalizeQqCollection({ dissid: 9, dirId: 201, name: '别人的我喜欢', songnum: 1 }).isLiked).toBeUndefined();
    });

    it('keeps the owned playlist update time in milliseconds across account cache hydration', () => {
        const collection = normalizeQqCollection({ ...PLAYLIST_ITEM, updateTime: 1792948021 });
        expect(collection.updatedAt).toBe(1792948021000);
        const dto = normalizeQqCollectionDto({ ...PLAYLIST_ITEM, updateTime: 1792948021 });
        expect(normalizeQqCollectionDto(dto)).toEqual(dto);
        expect(normalizeQqCollection({ ...PLAYLIST_ITEM, updatedAt: 1792948021000, updateTime: 1 }).updatedAt)
            .toBe(1792948021000);
        expect(normalizeQqCollection({ tid: 8, dirId: 1, dirName: '自建歌单', songNum: 0, updateTime: '1792948025' }).updatedAt)
            .toBe(1792948025000);
    });

    it('does not treat an empty liked folder or a favourite ordering time as a collection version', () => {
        expect(normalizeQqCollection({ ...PLAYLIST_ITEM, songNum: 0, updateTime: 1792948021 }).updatedAt).toBeUndefined();
        expect(normalizeQqCollection({ ...PLAYLIST_ITEM, songNum: 0, updatedAt: 1792948021000 }).updatedAt).toBeUndefined();
        expect(normalizeQqCollection({ tid: 9, name: '收藏歌单', songnum: 3, orderTime: 1792948021 }).updatedAt).toBeUndefined();
        for (const updateTime of [undefined, null, '', 0, -1, 'invalid', Infinity]) {
            expect(normalizeQqCollection({ ...PLAYLIST_ITEM, updateTime }).updatedAt).toBeUndefined();
        }
    });

    it('normalizes the playlist and profile payloads, including a profile without a display name', () => {
        // 集合的 id 在宿主一律是字符串。
        expect(normalizeQqCollection(PLAYLIST_ITEM)).toEqual({
            providerId: 'qq',
            id: '7',
            name: '我喜欢',
            type: 'playlist',
            coverUrl: 'https://img.example.test/big.jpg',
            trackCount: 2,
            isOwned: true,
            providerData: { tid: 7, dirId: 201, owned: true },
            isLiked: true,
        });
        expect(normalizeQqCollectionDto(normalizeQqCollectionDto(PLAYLIST_ITEM))).toEqual(normalizeQqCollectionDto(PLAYLIST_ITEM));
        expect(normalizeQqCollection({ id: 8, title: '收藏歌单', picurl: 'https://img.example.test/fav.jpg', songnum: 3 })).toEqual({
            providerId: 'qq',
            id: '8',
            name: '收藏歌单',
            type: 'playlist',
            coverUrl: 'https://img.example.test/fav.jpg',
            trackCount: 3,
            providerData: { dissid: 8 },
        });

        expect(normalizeQqUser({ data: { profile: { musicid: 123, nickname: '我的 QQ 账号' } } })).toEqual({
            id: '123',
            nickname: '我的 QQ 账号',
        });
        // The acceptance test account answered with a profile that carries no display name at all.
        expect(normalizeQqUser({ info: {}, banner: {}, errMsg: '' })).toEqual({ id: '', nickname: '' });
    });

    // 🔴 微信憑據的 `musicid` 是佔位的 0，真正的賬號 ID 只在 `str_musicid` 裡。
    it('ignores the placeholder account id a WeChat credential carries', () => {
        expect(normalizeQqUser({ data: { profile: { musicid: 0, str_musicid: '456' } } }))
            .toMatchObject({ id: '456' });
        // 佔位值是「這個欄位沒給」，不是一個可用的賬號 ID。
        expect(normalizeQqUser({ data: { profile: { musicid: 0, str_musicid: '0' } } }))
            .toMatchObject({ id: '' });
    });

    it('reads the display name and avatar out of the nested GetLoginUserInfo profile', () => {
        // 真實 `/login/status` 的形狀：賬號欄位全在 `data.profile.info` 裡，
        // 頂層只有 errMsg / banner / 各種運營位；整個響應沒有 `avatarUrl` 這個名字。
        const user = normalizeQqUser(LOGIN_STATUS_RESPONSE);

        expect(user).toEqual({
            id: '',
            nickname: '多多绿🍵',
            avatarUrl: 'https://pic6.y.qq.com/qqmusic/avatar/6f4b366b-1739203735/140',
        });
        // 快取水合會把正規化結果再喂回來，那一份用的是 `avatarUrl`，不能因為只認 `info.logo` 而洗掉。
        expect(normalizeQqUser(user)).toEqual(user);
        // 運營位裡也有圖片 URL（掛件、橫幅），一個都不該被當成頭像。
        expect(user.avatarUrl).not.toContain('pendant');
        expect(user.avatarUrl).not.toContain('music-file6');
    });

    it('maps every QR state translated by the backend', async () => {
        requestMock
            .mockResolvedValueOnce({ code: 801, message: 'Waiting for QR scan' })
            .mockResolvedValueOnce({ code: 802, message: 'QR code scanned' })
            .mockResolvedValueOnce({
                code: 803,
                message: 'Authorization login successful',
                cookie: 'qqmusic_session=opaque-token',
            })
            .mockResolvedValueOnce({ code: 800, message: 'QR code expired' })
            .mockResolvedValueOnce({ code: 800, message: 'QR code expired', failureStage: 'qr-event', failureReason: 'qr-timeout', retryAfterMs: 30000 })
            .mockResolvedValueOnce({
                code: 800,
                message: 'QR login failed',
                upstreamCode: 50006,
                retryAfterMs: 31000,
            });

        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'waiting' });
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'scanned' });
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'confirmed' });
        // 自然過期：不帶失敗欄位的 800，或 failureReason=qr-timeout；後端要等多久再給碼一併交出。
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'expired' });
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'expired', failure: { retryAfterMs: 30000 } });
        // An upstream rejection is not an expired code. The safety number is handed on as a fact for
        // the sign-in dialog, still unnamed, with the wait the upstream asked for.
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({
            state: 'error',
            message: 'code 800: QR login failed',
            failure: { case: 'retry-later', code: '800', message: 'QR login failed', upstreamCode: '50006', retryAfterMs: 31000 },
        });

        // 803 帶回的會話由 transport 存下（requestQq 裡，qqTransport.test.ts 測它），這裡 requestQq 是替身。
        expect(requestMock).toHaveBeenCalledWith('login_qr_check', { key: 'qr-key' });
    });

    // 3.1.3 起後端用 failureReason 說停在哪裡：手機上取消、在那裡拒絕，都是這一邊結束了這個碼。
    it('reads a login canceled or turned down on the phone as the code ending, with the backend\'s wait', async () => {
        requestMock
            .mockResolvedValueOnce({ code: 800, message: 'QR code expired', failureStage: 'qr-event', failureReason: 'user-canceled', retryAfterMs: 30000 })
            .mockResolvedValueOnce({ code: 800, message: 'QR code expired', failureStage: 'qr-event', failureReason: 'login-rejected', retryAfterMs: 30000 });

        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'expired', failure: { retryAfterMs: 30000 } });
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({ state: 'expired', failure: { retryAfterMs: 30000 } });
    });

    describe('device limit (upstream 20279)', () => {
        const validationFailure = {
            code: 800,
            message: 'QR login failed',
            failureStage: 'credential-validation',
            failureReason: 'upstream-rejected',
            upstreamCode: 1000,
        };
        const exchangeResult = (at: number, upstreamCode: number) => ({
            at, level: 'info', event: 'qq-auth.upstream-result',
            details: { phase: 'credential-exchange', httpStatus: 200, globalCode: 0, upstreamCode },
        });
        // 桌面版的診斷快照：main 入口的 rpc `diagnostics`。
        const stubDesktop = (authEvents: unknown[]) => {
            const { diagnostics } = answerQqBackend();
            diagnostics.mockReturnValue({ authEvents });
            return diagnostics;
        };
        const requestKey = async () => {
            requestMock.mockResolvedValueOnce({ data: { unikey: 'qr-key' } });
            await qqProvider.auth!.startLogin!();
        };
        // The case the check hands the sign-in window.
        const caseOfCheck = async () => {
            const checked = await qqProvider.auth!.checkLogin!('qr-key');
            return checked.state === 'error' ? checked.failure?.case : undefined;
        };

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        // 微信通道的憑據交換沒有回退：20279 直接在響應上。
        it('reads the device limit straight off the response', async () => {
            requestMock.mockResolvedValueOnce({ ...validationFailure, failureStage: 'credential-exchange', upstreamCode: 20279 });
            expect(await caseOfCheck()).toBe('device-limit');
        });

        // QQ 通道：響應裡只剩驗證那一步的 1000，20279 在主程序記下的本輪憑據交換裡。
        it('finds the device limit in this round\'s credential exchange on desktop', async () => {
            await requestKey();
            const getLoginDiagnostics = stubDesktop([exchangeResult(Date.now() + 1000, 20279)]);
            requestMock.mockResolvedValueOnce(validationFailure);

            expect(await caseOfCheck()).toBe('device-limit');
            expect(getLoginDiagnostics).toHaveBeenCalled();
        });

        it('ignores an exchange from an earlier round and a different exchange code', async () => {
            await requestKey();
            stubDesktop([exchangeResult(1, 20279)]);
            requestMock.mockResolvedValueOnce(validationFailure);
            expect(await caseOfCheck()).not.toBe('device-limit');

            stubDesktop([exchangeResult(Date.now() + 1000, 20279), exchangeResult(Date.now() + 2000, 50006)]);
            requestMock.mockResolvedValueOnce(validationFailure);
            expect(await caseOfCheck()).not.toBe('device-limit');
        });

        // 3.3.0：QQ 通道被再驗證蓋掉的換憑證結果在 primaryFailure 裡，網頁版也認得出來，不必問主程序。
        it('reads the device limit out of primaryFailure without asking the desktop', async () => {
            const getLoginDiagnostics = stubDesktop([]);
            requestMock.mockResolvedValueOnce({
                ...validationFailure,
                fallbackAttempted: true,
                primaryFailure: { failureStage: 'credential-exchange', failureReason: 'upstream-rejected', upstreamCode: 20279, upstreamErrorKey: 'auth.device-limit' },
            });

            expect(await caseOfCheck()).toBe('device-limit');
            expect(getLoginDiagnostics).not.toHaveBeenCalled();
        });

        // 登記過的錯誤鍵與上游碼等價：後端只在通道、步驟、碼都對得上時才給。
        it('takes the registered error key as the device limit', async () => {
            requestMock.mockResolvedValueOnce({ ...validationFailure, failureStage: 'credential-exchange', upstreamCode: undefined, upstreamErrorKey: 'auth.device-limit' });
            expect(await caseOfCheck()).toBe('device-limit');

            requestMock.mockResolvedValueOnce({
                ...validationFailure,
                primaryFailure: { failureStage: 'credential-exchange', upstreamCode: 50006 },
                failureHint: { key: 'login.wrong-scan-app', message: 'Use mobile QQ to scan' },
            });
            expect(await caseOfCheck()).not.toBe('device-limit');
        });

        // 網頁版沒有主程序可問；取快照失敗也只是少了這條提示。
        it('falls back to a plain failure without a desktop snapshot', async () => {
            requestMock.mockResolvedValueOnce(validationFailure);
            expect(await caseOfCheck()).not.toBe('device-limit');

            vi.stubGlobal('window', { electron: { getLoginDiagnostics: vi.fn().mockRejectedValue(new Error('ipc closed')) } });
            requestMock.mockResolvedValueOnce(validationFailure);
            expect(await caseOfCheck()).not.toBe('device-limit');
        });
    });

    it('says where the backend stopped in the line it logs, also for stages and reasons it does not know yet', async () => {
        requestMock.mockResolvedValueOnce({
            code: 800,
            message: 'QR login failed',
            failureStage: 'some-future-stage',
            failureReason: 'some-future-reason',
            upstreamHttpStatus: 503,
            retryAfterMs: 30000,
            failureHint: { key: 'login.some-future-hint', message: 'Something new' },
        });

        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toMatchObject({
            state: 'error',
            message: 'code 800: QR login failed (stage some-future-stage, reason some-future-reason)',
            failure: { code: '800', message: 'QR login failed', retryAfterMs: 30000 },
        });
    });

    it('reports a failed session without a cooldown, and an unexpected code, as errors rather than expiry', async () => {
        requestMock
            .mockResolvedValueOnce({ code: 800, message: 'QR login failed', failureStage: 'credential-exchange' })
            .mockResolvedValueOnce({ code: 500, message: 'Internal Server Error' });

        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toMatchObject({
            state: 'error',
            message: 'code 800: QR login failed (stage credential-exchange, reason unknown)',
        });
        await expect(qqProvider.auth!.checkLogin!('qr-key')).resolves.toEqual({
            state: 'error',
            message: 'code 500: Internal Server Error',
            failure: { code: '500', message: 'Internal Server Error' },
        });
    });

    it('asks for the QR with the chosen channel and fails instead of handing out an empty key or image', async () => {
        requestMock.mockResolvedValueOnce({ code: 200, data: { unikey: 'qr-key' } });
        await expect(qqProvider.auth!.startLogin!('wechat')).resolves.toBe('qr-key');
        expect(requestMock).toHaveBeenLastCalledWith('login_qr_key', { channel: 'wechat' });

        requestMock.mockResolvedValueOnce({ code: 200, data: {} });
        await expect(qqProvider.auth!.startLogin!('qq')).rejects.toMatchObject({
            code: 'invalid-response',
            message: 'QQMusicApi login_qr_key returned no key',
            cause: { code: 200, data: {} },
        });

        requestMock.mockResolvedValueOnce({ code: 200, data: {} });
        await expect(qqProvider.auth!.createQr!('qr-key')).rejects.toMatchObject({
            code: 'invalid-response',
            message: 'QQMusicApi login_qr_create returned no image',
        });
    });

    it('hands a transport failure of the QR requests on unchanged, with its HTTP status, body and cooldown', async () => {
        const body = { code: 429, message: 'QR login is temporarily backed off', failureStage: 'qr-key', failureReason: 'local-backoff', retryAfterMs: 30000 };
        const error = new OnlineProviderError('network', 'QQMusicApi request failed: 429', 'qq', body, 429, 30000);
        requestMock.mockRejectedValueOnce(error);

        await expect(qqProvider.auth!.startLogin!('qq')).rejects.toBe(error);
    });

    it('keeps the QR code for the lifetime QQ gives it', () => {
        expect(qqProvider.auth!.getLoginTtlMs!()).toBe(175_000);
    });

    it('describes its side of the session and the last account check for the report', async () => {
        const texts = async () => (await qqProvider.auth!.getLoginDiagnostics!()).map(line => line.text);
        expect(await texts()).toEqual([
            'session: backend session stored=yes',
            'login channels: not declared by the backend',
            'last account check: none',
            'login methods shown: qq, wechat',
        ]);

        transportState.hasSession = false;
        await expect(qqProvider.auth!.getLoginStatus()).resolves.toBeNull();
        expect((await texts())[2]).toMatch(/^last account check: \d\d:\d\d:\d\d\.\d{3} no backend session stored$/);
    });

    it.each([
        ['anonymous', 'login_status: the backend does not recognize the stored session'],
        ['auth-required', 'login_status failed: QQMusicApi login required'],
        ['network', 'login_status failed: QQMusicApi login_status failed: HTTP 502'],
        ['signed-in', 'signed in (user id present, nickname present)'],
    ] as const)('records the account check result %s', async (outcome, expected) => {
        if (outcome === 'anonymous') requestMock.mockResolvedValueOnce({ code: 200, data: {} });
        else if (outcome === 'signed-in') requestMock.mockResolvedValueOnce({ code: 200, data: { profile: { musicid: 42, info: { nick: 'Lia' } } } });
        else if (outcome === 'auth-required') requestMock.mockRejectedValueOnce(new OnlineProviderError('auth-required', 'QQMusicApi login required', 'qq', undefined, 401));
        else requestMock.mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi login_status failed: HTTP 502', 'qq', undefined, 502));

        const info = vi.spyOn(console, 'info').mockImplementation(() => { });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
        await qqProvider.auth!.getLoginStatus().catch(() => undefined);
        info.mockRestore();
        warn.mockRestore();

        expect((await qqProvider.auth!.getLoginDiagnostics!())[2].text).toContain(expected);
    });

    it('cancels one QR session by key and never lets the failure reach the caller', async () => {
        requestMock.mockResolvedValueOnce({ code: 200 });
        await expect(qqProvider.auth!.cancelLogin!('qr-key')).resolves.toBeUndefined();
        expect(requestMock).toHaveBeenCalledExactlyOnceWith('login_qr_cancel', { key: 'qr-key' });

        // 呼叫方在關窗時 fire-and-forget，丟擲去只會讓 UI 卡在一個使用者無從處理的錯誤上。
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
        requestMock.mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 503', 'qq'));
        await expect(qqProvider.auth!.cancelLogin!('qr-key')).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
    });

    it('pages the unpaginated user playlist response locally', async () => {
        const playlist = [PLAYLIST_ITEM, { tid: 8, dirName: '收藏歌单' }, { tid: 9, dirName: '试听列表' }];
        requestMock.mockResolvedValue({ code: 200, playlist, total: 3, more: false });

        const firstPage = await qqProvider.library!.getUserPlaylists(123, 2, 0);
        expect(requestMock).toHaveBeenCalledWith('user_playlist', {});
        expect(firstPage.items.map(item => item.name)).toEqual(['我喜欢', '收藏歌单']);
        expect(firstPage).toMatchObject({ total: 3, hasMore: true, nextOffset: 2 });

        const secondPage = await qqProvider.library!.getUserPlaylists(123, 2, 2);
        expect(secondPage.items.map(item => item.id)).toEqual(['9']);
        expect(secondPage).toMatchObject({ total: 3, hasMore: false, nextOffset: 3 });

        const pastEnd = await qqProvider.library!.getUserPlaylists(123, 2, 4);
        expect(pastEnd).toMatchObject({ items: [], hasMore: false, nextOffset: 4 });
    });

    // 條目形狀取自 2026-08-08 對真實賬號的實測：收藏專輯走的是 profile-asset CGI，
    // 欄位名與 `/getAlbumInfo` 那條不同（pic / songnum / pubtime 都是這條獨有的拼寫）。
    const FAVORITE_ALBUM = {
        albumid: 88971,
        albummid: '000MkMni19ClKG',
        albumname: '范特西',
        pic: 'https://y.qq.com/music/photo_new/T002R300x300M000000MkMni19ClKG.jpg',
        songnum: 12,
        pubtime: 1419609600,
        ordertime: 1754600000,
        singerid: 4286,
        singermid: '0025NhlN2yWrP4',
        singername: '周杰伦',
        singer: [{ mid: '0025NhlN2yWrP4', name: '周杰伦' }],
        status: 0,
    };

    it('maps a favourite album onto the collection shape without inventing an id', async () => {
        requestMock.mockResolvedValue({ code: 200, albums: [FAVORITE_ALBUM], total: 1, more: false });

        const page = await qqProvider.library!.getUserAlbums!(123, 20, 0);

        expect(requestMock).toHaveBeenCalledWith('user_albums', { offset: 0, limit: 20 });
        // 身份一律用 mid：數字 albumid 傳給上游只會換來 1101，頁面表現成一片空白。
        expect(page.items[0]).toMatchObject({
            providerId: 'qq',
            id: '000MkMni19ClKG',
            type: 'album',
            name: '范特西',
            coverUrl: 'https://y.qq.com/music/photo_new/T002M000000MkMni19ClKG.jpg',
            trackCount: 12,
            publishedAt: 1419609600000,
        });
        expect(page.items[0].artists?.[0]).toMatchObject({ id: '0025NhlN2yWrP4', name: '周杰伦' });
        expect(page).toMatchObject({ total: 1, hasMore: false, nextOffset: 1 });
    });

    it('keeps the favourite album shape stable when a cached collection is fed back in', async () => {
        // 收藏專輯的條目照 getUserAlbums 的樣子歸一（模組的集合）。
        const normalized = normalizeQqCollectionDto(FAVORITE_ALBUM, 'album');

        // 快取水合會把已正規化的結果再喂回來一次，不冪等就會把封面與發行時間洗掉。
        expect(normalizeQqCollectionDto(normalized, 'album')).toEqual(normalized);
    });

    it('pages the favourite albums through the backend and stops on an empty page', async () => {
        requestMock
            .mockResolvedValueOnce({ code: 200, albums: [FAVORITE_ALBUM], total: 2, more: true })
            .mockResolvedValueOnce({ code: 200, albums: [], total: 2, more: true });

        const firstPage = await qqProvider.library!.getUserAlbums!(123, 1, 0);
        expect(requestMock).toHaveBeenLastCalledWith('user_albums', { offset: 0, limit: 1 });
        expect(firstPage).toMatchObject({ total: 2, hasMore: true, nextOffset: 1 });

        // 後端說還有下一頁卻一條都沒給：繼續翻就是死迴圈，必須就地停住。
        const emptyPage = await qqProvider.library!.getUserAlbums!(123, 1, 1);
        expect(requestMock).toHaveBeenLastCalledWith('user_albums', { offset: 1, limit: 1 });
        expect(emptyPage).toMatchObject({ items: [], hasMore: false, nextOffset: 1 });
    });

    it('reports an empty favourite album collection as an empty page', async () => {
        requestMock.mockResolvedValue({ code: 200, albums: [], total: 0, more: false });

        await expect(qqProvider.library!.getUserAlbums!(123, 20, 0)).resolves.toMatchObject({
            items: [],
            total: 0,
            hasMore: false,
            nextOffset: 0,
        });
    });

    // 🔴 迴歸：微信憑據的 `musicid` 是佔位的 0，把它當賬號 ID 送上去，後端就會拿 `uin=0` 去查
    // GetPlaylistByUin，自建歌單整段消失，只剩走 encryptUin 的收藏歌單。
    // 會話賬號本來就是這條 route 唯一讀得到的賬號，任何賬號 ID 都不該由前端來選。
    it('never lets a client-side account id select the playlist account', async () => {
        requestMock.mockResolvedValue({ code: 200, playlist: [PLAYLIST_ITEM], total: 1, more: false });

        for (const userId of ['', 0, '0', 123]) {
            await qqProvider.library!.getUserPlaylists(userId, 50, 0);
            expect(requestMock).toHaveBeenLastCalledWith('user_playlist', {});
        }
    });

    it('short-circuits the login status without a stored session', async () => {
        transportState.hasSession = false;

        await expect(qqProvider.auth!.getLoginStatus()).resolves.toBeNull();
        expect(requestMock).not.toHaveBeenCalled();
    });

    it('reads the login status and treats an expired backend session as anonymous', async () => {
        requestMock
            .mockResolvedValueOnce({ code: 200, data: { profile: { musicid: 123, nickname: '我的 QQ 账号' } } })
            .mockResolvedValueOnce({ code: 200, data: {} })
            .mockRejectedValueOnce(new OnlineProviderError('auth-required', 'QQMusicApi login required', 'qq'));

        await expect(qqProvider.auth!.getLoginStatus()).resolves.toEqual({ id: '123', nickname: '我的 QQ 账号' });
        await expect(qqProvider.auth!.getLoginStatus()).resolves.toBeNull();
        await expect(qqProvider.auth!.getLoginStatus()).resolves.toBeNull();
        expect(requestMock).toHaveBeenCalledWith('login_status');
    });

    // 主程序這次沒讀出加密的登入儲存庫：後端裡沒有會話，不認這個 session 不等於登出，session 要留著。
    it('reports the login status as unavailable, not anonymous, while the sign-in store could not be read', async () => {
        transportState.parked = true;
        try {
            requestMock
                .mockResolvedValueOnce({ code: 200, data: {} })
                .mockRejectedValueOnce(new OnlineProviderError('auth-required', 'QQMusicApi login required', 'qq'));

            await expect(qqProvider.auth!.getLoginStatus()).rejects.toMatchObject({ code: 'unavailable' });
            await expect(qqProvider.auth!.getLoginStatus()).rejects.toMatchObject({ code: 'unavailable' });
            expect(clearSessionMock).not.toHaveBeenCalled();
        } finally {
            transportState.parked = false;
        }
    });

    it('propagates non-auth login status failures', async () => {
        requestMock.mockRejectedValue(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq'));

        await expect(qqProvider.auth!.getLoginStatus()).rejects.toMatchObject({ code: 'network' });
    });

    it('clears the local session on logout even when the backend call fails', async () => {
        requestMock.mockRejectedValue(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq'));

        await qqProvider.auth!.logout();

        expect(requestMock).toHaveBeenCalledWith('logout');
        expect(clearSessionMock).toHaveBeenCalledTimes(1);

        transportState.hasSession = false;
        requestMock.mockClear();
        await qqProvider.auth!.logout();
        expect(requestMock).not.toHaveBeenCalled();
        expect(clearSessionMock).toHaveBeenCalledTimes(2);
    });

    // 網頁上的單曲頁按 songmid 定位，與網易雲的 `getSongPageUrl` 同一份契約：拿不到 songmid 就不給連結。
    it('links a song to its QQ Music web page by songmid', () => {
        expect(qqProvider.getSongPageUrl?.(normalizeQqSong(SEARCH_ITEM))).toBe('https://y.qq.com/n/ryqq/songDetail/003rJSwm3TechU');
        expect(qqProvider.getSongPageUrl?.(normalizeQqSong({ ...SEARCH_ITEM, mid: '' }))).toBeNull();
    });

    it('routes unconfigured guest search and lyrics through the existing QQ modules', async () => {
        transportState.remoteBase = null;
        // 沒有會話時搜尋走匿名直連；帶會話的路徑見 qqSearch.test.ts。
        transportState.hasSession = false;
        // 匿名搜歌交回的已經是模組的歌：songmid 作 id，數字 songid 在 data 裡。
        searchQQSongsMock.mockResolvedValue([{
            id: '003rJSwm3TechU',
            title: '海阔天空',
            artists: [{ name: 'Beyond' }],
            album: { name: '乐与怒' },
            durationMs: 326_000,
            data: { songId: 5105918 },
        }]);
        fetchQQLyricsMock.mockResolvedValue({ isPureMusic: true });

        const page = await qqProvider.search!.searchSongs('海阔天空', 20, 20);
        expect(searchQQSongsMock).toHaveBeenCalledWith('海阔天空', 2, 20);
        expect(requestMock).not.toHaveBeenCalled();
        expect(page).toMatchObject({ hasMore: false, nextOffset: 40 });
        expect(page.items[0]?.sourceRef).toMatchObject({ providerId: 'qq', mediaId: '003rJSwm3TechU' });

        // The lyric module needs the numeric song id, which only lives in the song's data after normalization.
        const result = await qqProvider.lyrics!.getLyrics(page.items[0]);
        expect(fetchQQLyricsMock).toHaveBeenCalledWith(expect.objectContaining({
            id: '003rJSwm3TechU',
            data: expect.objectContaining({ songId: 5105918 }),
        }));
        expect(result).toMatchObject({ isPureMusic: true });
    });

    it('keeps provider lyric failures visible through the host adapter', async () => {
        fetchQQLyricsMock.mockRejectedValueOnce(new OnlineProviderError('network', 'Test transport failure', 'qq'));
        await expect(qqProvider.lyrics!.getLyrics(normalizeQqSong(SEARCH_ITEM)))
            .rejects.toMatchObject({ code: 'network' });

        fetchQQLyricsMock.mockClear();
        const missingIdentity = normalizeQqSong({ ...SEARCH_ITEM, id: undefined, songid: undefined, songId: undefined });
        await expect(qqProvider.lyrics!.getLyrics(missingIdentity)).resolves.toMatchObject({ lyrics: null });
        expect(fetchQQLyricsMock).not.toHaveBeenCalled();
    });

    it('resolves song detail and degrades authenticated playback quality until a URL exists', async () => {
        requestMock
            .mockResolvedValueOnce({ response: { songinfo: { data: { track_info: SEARCH_ITEM } } } })
            .mockResolvedValueOnce({ data: { playUrl: { '003rJSwm3TechU': { url: '' } } } })
            .mockResolvedValueOnce({ data: { playUrl: { '003rJSwm3TechU': { url: 'https://audio.example.test/song.mp3' } } } });

        await expect(qqProvider.playback!.getSongDetail('003rJSwm3TechU')).resolves.toMatchObject({
            qqMid: '003rJSwm3TechU',
        });
        await expect(qqProvider.playback!.getAudioSource(normalizeQqSong(SEARCH_ITEM), 'lossless')).resolves.toEqual({
            url: 'https://audio.example.test/song.mp3',
            fetchedAt: expect.any(Number),
            quality: 'high',
        });
        expect(requestMock.mock.calls).toEqual([
            ['song_info', { songmid: '003rJSwm3TechU' }],
            ['music_play', { songmid: '003rJSwm3TechU', mediaId: '001MediaMidFixture', quality: 'flac' }],
            ['music_play', { songmid: '003rJSwm3TechU', mediaId: '001MediaMidFixture', quality: '320' }],
        ]);
    });

    // A song's UnifiedSong.id is its numeric songid (normalizeQqSong), which `/getSongInfo` on upstream 3.3.3
    // cannot look up: it hands QQ the songid as a string and gets an empty shell back. So a numeric songid goes
    // to musicu directly (`requestQqMusicu`), as a JSON number; a single songmid still goes through the backend.
    describe('song detail by id', () => {
        const SUNNY_TRACK = {
            id: 97773,
            mid: '0039MnYb0qxYhV',
            name: '晴天',
            title: '晴天',
            singer: [{ id: 4558, mid: '0025NhlN2yWrP4', name: '周杰伦' }],
            album: { id: 8220, mid: '000MkMni19ClKG', name: '叶惠美' },
            file: { media_mid: '0039MnYb0qxYhV' },
            interval: 269,
        };
        const EMPTY_TRACK = { id: 0, mid: '', name: '' };
        type Param = { song_type: number; song_id?: unknown; song_mid?: unknown };
        type Requests = Record<string, { module: string; method: string; param: Param }>;
        const TRACKS_BY_ID = new Map<unknown, unknown>([[97773, SUNNY_TRACK], [5105918, SEARCH_ITEM], [2147483647, SUNNY_TRACK]]);
        const TRACKS_BY_MID = new Map<unknown, unknown>([['0039MnYb0qxYhV', SUNNY_TRACK], ['003rJSwm3TechU', SEARCH_ITEM]]);
        // musicu as QQ answers it: a known song, an empty shell for a songid it has no song by (code 0) and for a
        // songmid it does not know (code 404).
        const answerOf = ({ song_id: songId, song_mid: songMid }: Param) => {
            if (songMid !== undefined) {
                const track = TRACKS_BY_MID.get(songMid);
                return track ? { code: 0, data: { track_info: track } } : { code: 404, data: { track_info: EMPTY_TRACK } };
            }
            return { code: 0, data: { track_info: TRACKS_BY_ID.get(songId) ?? EMPTY_TRACK } };
        };
        const answersOf = (requests: Requests) => Object.fromEntries(
            Object.entries(requests).map(([key, request]) => [key, answerOf(request.param)]),
        );
        const sentRequests = (call: number): Requests[string][] => Object.values(musicuMock.mock.calls[call][0] as Requests);
        const flush = () => new Promise(resolve => setTimeout(resolve, 0));

        beforeEach(() => {
            musicuMock.mockImplementation(async (requests: Requests) => answersOf(requests));
        });

        it('looks a numeric songid up at musicu as a JSON number, not through the backend', async () => {
            for (const id of ['97773', 97773, ' 5105918 ']) {
                musicuMock.mockClear();
                const song = await qqProvider.playback!.getSongDetail(id);
                expect(musicuMock).toHaveBeenCalledTimes(1);
                const [request] = sentRequests(0);
                expect(sentRequests(0)).toHaveLength(1);
                expect(request).toMatchObject({ module: 'music.pf_song_detail_svr', method: 'get_song_detail_yqq', param: { song_type: 0 } });
                expect(typeof request.param.song_id).toBe('number');
                expect(request.param.song_id).toBe(Number(String(id).trim()));
                expect(request.param).not.toHaveProperty('song_mid');
                expect(song).toMatchObject(String(id).trim() === '97773'
                    ? { id: '97773', name: '晴天', sourceRef: { mediaId: '0039MnYb0qxYhV', providerData: { songId: 97773 } } }
                    : { id: '5105918', sourceRef: { mediaId: '003rJSwm3TechU', providerData: { songId: 5105918 } } });
            }
            expect(requestMock).not.toHaveBeenCalled();
        });

        it('still looks a single songmid up through the backend', async () => {
            requestMock.mockResolvedValueOnce({ response: { songinfo: { data: { track_info: SEARCH_ITEM } } } });
            await expect(qqProvider.playback!.getSongDetail('003rJSwm3TechU')).resolves.toMatchObject({ qqMid: '003rJSwm3TechU' });
            // A songmid QQ answers with an empty shell is still none.
            requestMock.mockResolvedValueOnce({ response: { songinfo: { data: { track_info: { mid: '', id: 0, name: '' } } } } });
            await expect(qqProvider.playback!.getSongDetail('0039MnYb0qxYhX')).resolves.toBeNull();
            expect(requestMock.mock.calls).toEqual([
                ['song_info', { songmid: '003rJSwm3TechU' }],
                ['song_info', { songmid: '0039MnYb0qxYhX' }],
            ]);
            expect(musicuMock).not.toHaveBeenCalled();
        });

        it('normalizes the same track the same, by songmid through the backend and by songid at musicu', async () => {
            requestMock.mockResolvedValueOnce({ response: { songinfo: { data: { track_info: SEARCH_ITEM } } } });
            const bySongmid = await qqProvider.playback!.getSongDetail('003rJSwm3TechU');
            const bySongid = await qqProvider.playback!.getSongDetail(5105918);

            expect(bySongid).toEqual(bySongmid);
            expect(bySongid).toEqual(normalizeQqSong(SEARCH_ITEM));
        });

        it('answers null for an empty shell with code 0 or 404, and rejects any other code', async () => {
            musicuMock.mockResolvedValueOnce({ q0: { code: 0, data: { track_info: EMPTY_TRACK } } });
            await expect(qqProvider.playback!.getSongDetail(2000000000)).resolves.toBeNull();
            musicuMock.mockResolvedValueOnce({ q0: { code: 404, data: { track_info: EMPTY_TRACK } } });
            await expect(qqProvider.playback!.getSongDetail(2000000001)).resolves.toBeNull();
            musicuMock.mockResolvedValueOnce({ q0: { code: 500, data: undefined } });
            await expect(qqProvider.playback!.getSongDetail(97773)).rejects.toMatchObject({
                code: 'invalid-response',
                providerId: 'qq',
                cause: { id: '97773', code: 500 },
            });
            musicuMock.mockResolvedValueOnce({ q0: { code: undefined, data: undefined } });
            await expect(qqProvider.playback!.getSongDetail(97773)).rejects.toMatchObject({ code: 'invalid-response' });
        });

        it('sends an id that is no int32 songid to the backend as a songmid on the single path', async () => {
            requestMock.mockResolvedValue({ response: { songinfo: { data: { track_info: { mid: '', id: 0, name: '' } } } } });
            for (const id of ['2147483648', '0123', '0039MnYb0qxYhV']) {
                await expect(qqProvider.playback!.getSongDetail(id)).resolves.toBeNull();
            }
            expect(requestMock.mock.calls).toEqual([
                ['song_info', { songmid: '2147483648' }],
                ['song_info', { songmid: '0123' }],
                ['song_info', { songmid: '0039MnYb0qxYhV' }],
            ]);
            expect(musicuMock).not.toHaveBeenCalled();

            await expect(qqProvider.playback!.getSongDetail('2147483647')).resolves.toMatchObject({ qqMid: '0039MnYb0qxYhV' });
            expect(sentRequests(0)[0].param.song_id).toBe(2147483647);
            expect(requestMock).toHaveBeenCalledTimes(3);
        });

        it('declares songs by id in groups of 25', () => {
            expect(qqProvider.playback?.getSongDetails).toBeTypeOf('function');
            expect(qqProvider.playback?.songDetailsPerRequest).toBe(25);
        });

        it('looks 25 mixed ids up in one musicu request, songids as numbers and songmids by song_mid', async () => {
            const ids = Array.from({ length: 25 }, (_, index) => (
                index % 5 === 0 ? '0039MnYb0qxYhV' : index % 5 === 1 ? '003rJSwm3TechU' : index % 5 === 2 ? 97773 : index % 5 === 3 ? '5105918' : 2000000000 + index
            ));
            const songs = await qqProvider.playback!.getSongDetails!(ids);

            expect(musicuMock).toHaveBeenCalledTimes(1);
            const requests = sentRequests(0);
            expect(requests).toHaveLength(25);
            requests.forEach((request, index) => {
                expect(request).toMatchObject({ module: 'music.pf_song_detail_svr', method: 'get_song_detail_yqq' });
                const id = ids[index];
                if (typeof id === 'string' && id.startsWith('0')) {
                    expect(request.param).toEqual({ song_type: 0, song_mid: id });
                } else {
                    expect(request.param).toEqual({ song_type: 0, song_id: Number(id) });
                    expect(typeof request.param.song_id).toBe('number');
                }
            });
            expect(requestMock).not.toHaveBeenCalled();
            expect(songs.map(song => song?.qqMid ?? null)).toEqual(ids.map(id => (
                id === '0039MnYb0qxYhV' || id === 97773 ? '0039MnYb0qxYhV'
                    : id === '003rJSwm3TechU' || id === '5105918' ? '003rJSwm3TechU'
                        : null
            )));
        });

        it('asks more than 25 ids in groups of 25, one request after the other', async () => {
            const ids = Array.from({ length: 60 }, (_, index) => 1000 + index);
            const answers: (() => void)[] = [];
            musicuMock.mockImplementation((requests: Requests) => new Promise(resolve => {
                answers.push(() => resolve(answersOf(requests)));
            }));

            const songs = qqProvider.playback!.getSongDetails!(ids);
            await flush();
            expect(musicuMock).toHaveBeenCalledTimes(1);
            answers[0]();
            await flush();
            expect(musicuMock).toHaveBeenCalledTimes(2);
            answers[1]();
            await flush();
            expect(musicuMock).toHaveBeenCalledTimes(3);
            answers[2]();

            await expect(songs).resolves.toEqual(ids.map(() => null));
            expect([0, 1, 2].map(call => sentRequests(call).length)).toEqual([25, 25, 10]);
            expect([0, 1, 2].flatMap(call => sentRequests(call).map(request => request.param.song_id))).toEqual(ids);
        });

        it('rejects the whole call when a group or one of its requests is refused, instead of answering nulls', async () => {
            const ids = Array.from({ length: 30 }, (_, index) => 1000 + index);
            const refused = new OnlineProviderError('network', 'QQ musicu request failed: 429', 'qq', undefined, 429);
            musicuMock
                .mockImplementationOnce(async (requests: Requests) => answersOf(requests))
                .mockRejectedValueOnce(refused);
            await expect(qqProvider.playback!.getSongDetails!(ids)).rejects.toBe(refused);

            musicuMock.mockImplementationOnce(async (requests: Requests) => ({
                ...answersOf(requests),
                q3: { code: 2001, data: undefined },
            }));
            await expect(qqProvider.playback!.getSongDetails!([97773, 1, 2, 3, 4])).rejects.toMatchObject({
                code: 'invalid-response',
                cause: { id: '3', code: 2001 },
            });
        });

        it('asks nothing for no ids', async () => {
            await expect(qqProvider.playback!.getSongDetails!([])).resolves.toEqual([]);
            expect(musicuMock).not.toHaveBeenCalled();
            expect(requestMock).not.toHaveBeenCalled();
        });
    });

    // Which error getAudioSource throws when no level gives a URL; what it means is said in qqFailure.ts.
    describe('audio source failures', () => {
        // 宿主的歌要註冊著的 provider 來做（setup 的 beforeAll 裡才註冊）。
        let SONG: UnifiedSong;
        beforeAll(() => {
            SONG = normalizeQqSong(SEARCH_ITEM);
        });
        // 後端把每個檔案的原因都換成了這一句固定文案（qrLogin.js:482-495），它證明不了會員、地區或下架。
        const EMPTY_PLAY_LINK = { data: { playUrl: { '003rJSwm3TechU': { url: '', error: '暂无播放链接' } } } };
        const PLAYABLE = { data: { playUrl: { '003rJSwm3TechU': { url: 'https://audio.example.test/song.mp3' } } } };

        const rejectionOf = async (promise: Promise<unknown>): Promise<unknown> => (
            promise.then(() => { throw new Error('the request did not fail'); }, (failure: unknown) => failure)
        );
        const caseOf = async (promise: Promise<unknown>) => describeQqFailure('audio', await rejectionOf(promise));

        beforeEach(() => {
            vi.spyOn(console, 'warn').mockImplementation(() => { });
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        // 有會話時三檔都沒連結，再要一次試聽；試聽也沒有，才說沒有音訊。
        it('says no audio after three empty play links and no preview clip, one request per level', async () => {
            requestMock.mockResolvedValue(EMPTY_PLAY_LINK);

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'lossless'))).toEqual({ case: 'no-audio' });
            expect(requestMock).toHaveBeenCalledTimes(4);
            expect(requestMock).toHaveBeenLastCalledWith('music_play', { songmid: '003rJSwm3TechU', mediaId: '001MediaMidFixture', preview: 1 });
        });

        it('hands out the preview clip, marked as one, where no level gave a link', async () => {
            requestMock
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce({ data: { playUrl: { '003rJSwm3TechU': { url: 'https://audio.example.test/clip.mp3', preview: true } } } });

            await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).resolves.toEqual({
                url: 'https://audio.example.test/clip.mp3',
                fetchedAt: expect.any(Number),
                quality: 'standard',
                preview: true,
            });
        });

        // 後端沒在這一條上標 `preview`：那是整首的連結，不當成試聽。
        it('does not mark a link as a preview where the backend did not', async () => {
            requestMock
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce({ data: { playUrl: { '003rJSwm3TechU': { url: 'https://audio.example.test/full.mp3', error: false } } } });

            const source = await qqProvider.playback!.getAudioSource(SONG, 'lossless');
            expect(source).toMatchObject({ url: 'https://audio.example.test/full.mp3', quality: 'standard' });
            expect(source).not.toHaveProperty('preview');
        });

        // 試聽那一次失敗只是沒有試聽：照原來的說法說沒有音訊，不把試聽的錯交出去。
        it('says no audio where the preview request itself failed', async () => {
            requestMock
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 500', 'qq', { error: 'get-music-play failed' }, 500));

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'lossless'))).toEqual({ case: 'no-audio' });
        });

        // Only a hint: no session, and the backend issued empty links. Never a sign-in that ended.
        it('says signing in may help only when there is no session and the backend issued empty links', async () => {
            transportState.hasSession = false;
            requestMock.mockResolvedValue(EMPTY_PLAY_LINK);
            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'high'))).toEqual({ case: 'no-audio', likelyCause: 'sign-in' });

            // 形態壞掉的應答不是「沒給連結」，登入提示無從談起。
            requestMock.mockReset();
            requestMock
                .mockResolvedValueOnce({ data: {} })
                .mockResolvedValueOnce({ data: { playUrl: 'https://audio.example.test/song.mp3' } });
            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'high'))).toEqual({ case: 'no-audio' });
            expect(requestMock).toHaveBeenCalledTimes(2);
        });

        it('rejects a song without a songmid as an invalid response before issuing any request', async () => {
            // 歌的 id 就是 songmid：沒有它的歌 id 是空的。
            const song = {
                ...SONG,
                id: '',
                qqMid: undefined,
                sourceRef: { kind: 'online' as const, providerId: 'qq', mediaId: '' },
            };

            await expect(qqProvider.playback!.getAudioSource(song, 'lossless')).rejects.toMatchObject({
                code: 'invalid-response',
                message: 'QQ song has no songmid',
                providerId: 'qq',
            });
            expect(requestMock).not.toHaveBeenCalled();
        });

        it.each([
            ['the backend asks to wait', () => new OnlineProviderError('network', 'QQMusicApi request failed: 429', 'qq', { retryAfterMs: 25_000 }, 429, 25_000)],
            ['the web build has no backend address', () => new OnlineProviderError('unavailable', QQ_API_BASE_MISSING, 'qq')],
            // QQ has no other endpoint, and the next level would wait as long again.
            // transport 的超時：network，cause 上記著 timedOut（qqTransport.ts）。
            ['the request was not answered in time', () => new OnlineProviderError('network', `The request was not answered in ${QQ_ONLINE_REQUEST_LIMIT_MS / 1000} s`, 'qq', { timedOut: true })],
        ])('stops at the first request where %s', async (_label, thrown) => {
            const error = thrown();
            requestMock.mockRejectedValue(error);

            await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).rejects.toBe(error);
            expect(requestMock).toHaveBeenCalledTimes(1);
        });

        it('degrades past a network failure and returns the next quality that has a URL', async () => {
            requestMock
                .mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi music_play unreachable: Failed to fetch', 'qq'))
                .mockResolvedValueOnce(PLAYABLE);

            await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).resolves.toEqual({
                url: 'https://audio.example.test/song.mp3',
                fetchedAt: expect.any(Number),
                quality: 'high',
            });
            expect(requestMock).toHaveBeenCalledTimes(2);
        });

        it('rethrows the very same auth-required instance from a lower quality', async () => {
            const authError = new OnlineProviderError('auth-required', 'QQMusicApi login required', 'qq', undefined, 401);
            requestMock
                .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                .mockRejectedValueOnce(authError);

            const error = await qqProvider.playback!.getAudioSource(SONG, 'lossless').catch((thrown: unknown) => thrown);

            expect(error).toBe(authError);
            expect(requestMock).toHaveBeenCalledTimes(2);
        });

        // The backend's answer says more than a request that failed beside it.
        it('says no audio where a level answered with an empty link after another failed with 500', async () => {
            requestMock
                .mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 500', 'qq', { error: 'get-music-play failed' }, 500))
                .mockResolvedValue(EMPTY_PLAY_LINK);

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'lossless'))).toEqual({ case: 'no-audio' });
            // 三檔，加上一次試聽。
            expect(requestMock).toHaveBeenCalledTimes(4);
        });

        // 有檔連不上時只有標準音質回了空連結才要試聽；不然照連不上報，播放那邊按 autoRetryDelaysMs 再要。
        describe('a level that could not be reached beside an empty link', () => {
            const PREVIEW_CLIP = { data: { playUrl: { '003rJSwm3TechU': { url: 'https://audio.example.test/clip.mp3', preview: true } } } };
            const unreachable = () => new OnlineProviderError('network', 'QQMusicApi music_play unreachable: Failed to fetch', 'qq');
            const levelsAsked = () => requestMock.mock.calls.map(([, params]) => (
                (params as { preview?: number; quality?: string }).preview ? 'preview' : (params as { quality?: string }).quality
            ));
            const playerRetries = (failure: unknown) => autoRetryDelaysMs(onlineFailureOf({ operation: 'audio', providerId: 'qq' }, { error: failure }));

            // 會員碰上網路抖動：flac 回空，另兩檔連不上。交出試聽的話播放那邊就當成功了，會員只聽到一分鐘。
            it('throws the level that could not be reached instead of a preview where the standard tier did not answer', async () => {
                const first = unreachable();
                requestMock
                    .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                    .mockRejectedValueOnce(first)
                    .mockRejectedValueOnce(unreachable())
                    .mockResolvedValueOnce(PREVIEW_CLIP);

                const failure = await rejectionOf(qqProvider.playback!.getAudioSource(SONG, 'lossless'));
                expect(failure).toBe(first);
                expect(playerRetries(failure)).toEqual([1000, 3000]);
                expect(levelsAsked()).toEqual(['flac', '320', '128']);
            });

            // 標準音質回了空連結：這個賬號拿不到整首，更高的檔連不上也不用再要。
            it('asks for the preview where the standard tier answered with an empty link, whatever failed above it', async () => {
                requestMock
                    .mockRejectedValueOnce(unreachable())
                    .mockRejectedValueOnce(unreachable())
                    .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                    .mockResolvedValueOnce(PREVIEW_CLIP);

                await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).resolves.toMatchObject({
                    url: 'https://audio.example.test/clip.mp3',
                    preview: true,
                });
                expect(levelsAsked()).toEqual(['flac', '320', '128', 'preview']);
            });

            it('neither asks for a preview nor says no audio where no level answered at all', async () => {
                const first = unreachable();
                requestMock.mockRejectedValueOnce(first).mockRejectedValue(unreachable());

                await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).rejects.toBe(first);
                expect(levelsAsked()).toEqual(['flac', '320', '128']);
            });

            // 和播放那邊用同一條規則算「連不上」。3.3.3 調 QQ 超時（25 秒）回的是不帶拒絕碼的 500。
            it.each([
                ['a 500 without a refusal code', () => new OnlineProviderError(
                    'network', 'QQMusicApi request failed: 500', 'qq', { error: 'get-music-play failed' }, 500,
                )],
                ['a 502 the backend sorted as not reaching QQ', () => new OnlineProviderError(
                    'network', 'QQMusicApi request failed: 502', 'qq', { errorKey: 'network.timeout' }, 502,
                )],
            ])('counts %s on the standard tier as not reached', async (_label, thrown) => {
                const failure = thrown();
                requestMock
                    .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                    .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                    .mockRejectedValueOnce(failure);

                await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).rejects.toBe(failure);
                expect(levelsAsked()).toEqual(['flac', '320', '128']);
            });

            // 不是「連不上」的失敗再要也一樣：旁邊有檔回了空連結，照舊要試聽。
            it.each([
                ['an upstream refusal the backend wrapped in a 500', () => new OnlineProviderError(
                    'network', 'QQMusicApi request failed: 500', 'qq', { error: 'get-music-play failed (HTTP 200, global=0, code=104003)' }, 500,
                )],
                ['a 502 the backend sorted as a refusal', () => new OnlineProviderError(
                    'network', 'QQMusicApi request failed: 502', 'qq', { errorKey: 'upstream.business', kind: 'upstream-business', upstreamCode: 104003 }, 502,
                )],
                ['a 403', () => new OnlineProviderError('network', 'QQMusicApi request failed: 403', 'qq', undefined, 403)],
                ['an answer that could not be read', () => new OnlineProviderError('invalid-response', 'QQMusicApi music_play body unreadable', 'qq')],
            ])('still asks for the preview where the standard tier fails with %s', async (_label, thrown) => {
                requestMock
                    .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                    .mockResolvedValueOnce(EMPTY_PLAY_LINK)
                    .mockRejectedValueOnce(thrown())
                    .mockResolvedValueOnce(PREVIEW_CLIP);

                await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).resolves.toMatchObject({ preview: true });
                expect(levelsAsked()).toEqual(['flac', '320', '128', 'preview']);
            });

            // 先碰到平臺拒絕、後面的檔連不上：報的是連不上的那個錯，播放那邊才會再要。
            it('throws the level that could not be reached, not an earlier refusal', async () => {
                const reachFailure = unreachable();
                requestMock
                    .mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 403', 'qq', undefined, 403))
                    .mockRejectedValueOnce(reachFailure)
                    .mockRejectedValueOnce(unreachable());

                await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).rejects.toBe(reachFailure);
            });

            it('stops at a request the backend asked to wait on', async () => {
                const wait = new OnlineProviderError('network', 'QQMusicApi request failed: 429', 'qq', { retryAfterMs: 25_000 }, 429, 25_000);
                requestMock.mockResolvedValueOnce(EMPTY_PLAY_LINK).mockRejectedValueOnce(wait);

                await expect(qqProvider.playback!.getAudioSource(SONG, 'lossless')).rejects.toBe(wait);
                expect(levelsAsked()).toEqual(['flac', '320']);
            });
        });

        // 後端把上游業務拒絕（QqProtocolError）包成 500：QQ 音樂其實答了話，是拒絕，不是服務異常。
        it('reads an upstream business refusal on every quality as a refusal, with its code', async () => {
            requestMock.mockImplementation(async () => {
                throw new OnlineProviderError(
                    'network', 'QQMusicApi request failed: 500', 'qq', { error: 'get-music-play failed (HTTP 200, global=0, code=104003)' }, 500,
                );
            });

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'lossless'))).toMatchObject({ case: 'refused', code: '104003', httpStatus: 500 });
            expect(requestMock).toHaveBeenCalledTimes(3);
        });

        // 3.3.0 的 restriction：數字碼只進日誌，hint.key 只有 maybe-* 兩種算「可能」原因，而且只認最後一檔（標準音質）的。
        const restricted = (hintKey: string, codes: Record<string, number> = { result: 104003, subcode: 1 }) => ({
            data: { playUrl: { '003rJSwm3TechU': {
                url: '',
                error: '暂无播放链接',
                restriction: { key: 'url_unavailable', evidence: 'observed-response', codes, hint: { key: hintKey, message: 'Preset English text' } },
            } } },
        });

        it('gives no possible cause for a restriction whose hint confirms nothing', async () => {
            requestMock.mockResolvedValue(restricted('playback.reason-unconfirmed'));
            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'high'))).toEqual({ case: 'no-audio' });
        });

        it.each([
            ['playback.maybe-membership', 'subscription'],
            ['playback.maybe-region-restricted', 'region'],
        ] as const)('turns %s on the standard tier into a possible cause, never a definite reason', async (hintKey, cause) => {
            requestMock
                .mockResolvedValueOnce(restricted('playback.reason-unconfirmed'))
                .mockResolvedValueOnce(restricted(hintKey));

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'high'))).toEqual({ case: 'no-audio', likelyCause: cause });
        });

        // 可能原因只看最後一檔：最後一檔失敗了，前面檔位的提示不能代表這次失敗。
        it.each([
            ['throws', () => requestMock.mockRejectedValueOnce(new OnlineProviderError('invalid-response', 'QQMusicApi music_play body unreadable', 'qq'))],
            ['answers without an entry', () => requestMock.mockResolvedValueOnce({ data: { playUrl: {} } })],
        ])('drops a possible cause when the last tier %s', async (_label, failLastTier) => {
            requestMock.mockResolvedValueOnce(restricted('playback.maybe-membership'));
            failLastTier();

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'high'))).toEqual({ case: 'no-audio' });
        });

        it('never turns an empty play link into a takedown, a refusal of this song or a preview', async () => {
            transportState.hasSession = false;
            requestMock.mockResolvedValue(EMPTY_PLAY_LINK);

            expect((await caseOf(qqProvider.playback!.getAudioSource(SONG, 'hires')))?.case).toBe('no-audio');
            // 歌曲級的靜態可用性只看條目自帶的下架位，執行時失敗不會回寫到那裡。
            expect(qqProvider.playback!.getAvailability!(SONG)).toEqual({ state: 'unknown' });
        });

        // 後端 3.3.7 起一定給請求的那首（拿不到時是空連結）；回包裡別的條目是別首歌，不拿來頂替。
        it('never plays the link of another song in the answer', async () => {
            const OTHER_SONG_ONLY = { data: { playUrl: { '000OtherSongMid': { url: 'https://audio.example.test/other.mp3' } } } };
            requestMock.mockResolvedValue(OTHER_SONG_ONLY);

            expect(await caseOf(qqProvider.playback!.getAudioSource(SONG, 'high'))).toEqual({ case: 'no-audio' });
            for (const [operation, params] of requestMock.mock.calls) {
                expect(operation).toBe('music_play');
                expect(params).toMatchObject({ songmid: '003rJSwm3TechU' });
            }
        });
    });

    it('loads regular playlists normally but uses the encrypted-UIN endpoint for liked songs', async () => {
        requestMock
            .mockResolvedValueOnce({
                // 上游成功時一定帶 `dissname`；不公開歌單給的空殼正是少了它（`disstid` 兩種情況都會回聲）。
                response: { cdlist: [{ disstid: '7', dissname: '公开歌单', songnum: 1, total_song_num: 1, songlist: [SEARCH_ITEM] }] },
            })
            .mockResolvedValue({ code: 200, songs: [SEARCH_ITEM], total: 1, more: false });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0)).resolves.toMatchObject({
            total: 1,
            hasMore: false,
            nextOffset: 1,
            items: [expect.objectContaining({ qqMid: '003rJSwm3TechU' })],
        });
        await expect(qqProvider.library!.getLikedSongIds!(123)).resolves.toEqual({ ids: ['003rJSwm3TechU'], whole: true });
        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0, normalizeQqCollection(PLAYLIST_ITEM))).resolves.toMatchObject({
            total: 1,
            hasMore: false,
            nextOffset: 1,
            items: [expect.objectContaining({ qqMid: '003rJSwm3TechU' })],
        });
        expect(requestMock.mock.calls).toEqual([
            ['song_list_detail', { disstid: '7' }],
            ['user_liked_songs', { offset: 0, limit: 100 }],
            ['user_liked_songs', { offset: 0, limit: 50 }],
        ]);
    });

    // 讀不出來的一頁不能當成“沒有喜歡的歌”，沒讀到底的列表不能當成整份。
    it('fails the liked-song read on an answer without the list, and says a list that stops short is not whole', async () => {
        requestMock.mockResolvedValueOnce({ code: 200 });
        await expect(qqProvider.library!.getLikedSongIds!(123)).rejects.toMatchObject({ code: 'invalid-response' });

        // QQ counts three songs and gives one, then nothing.
        requestMock
            .mockResolvedValueOnce({ code: 200, songs: [SEARCH_ITEM], total: 3, more: false })
            .mockResolvedValueOnce({ code: 200, songs: [], total: 3, more: false });
        await expect(qqProvider.library!.getLikedSongIds!(123)).resolves.toEqual({ ids: ['003rJSwm3TechU'], whole: false });

        // A full page with no count and no word of more: the list may go on.
        requestMock.mockResolvedValueOnce({ code: 200, songs: Array.from({ length: 100 }, () => SEARCH_ITEM) });
        await expect(qqProvider.library!.getLikedSongIds!(123)).resolves.toMatchObject({ whole: false });

        // A short page with no count ends the list.
        requestMock.mockResolvedValueOnce({ code: 200, songs: [SEARCH_ITEM] });
        await expect(qqProvider.library!.getLikedSongIds!(123)).resolves.toEqual({ ids: ['003rJSwm3TechU'], whole: true });
    });

    it('counts the liked songs by the count the first page of the list gives, and gives none where QQ names none', async () => {
        requestMock.mockResolvedValueOnce({ code: 200, songs: [SEARCH_ITEM], total: 37, more: false });
        await expect(qqProvider.library!.getLikedSongCount!(123)).resolves.toBe(37);
        expect(requestMock.mock.calls).toEqual([['user_liked_songs', { offset: 0, limit: 100 }]]);

        requestMock.mockResolvedValueOnce({ code: 200, songs: [SEARCH_ITEM] });
        await expect(qqProvider.library!.getLikedSongCount!(123)).resolves.toBeNull();
    });

    // 「歌單讀不到」和「歌單是空的」必須分開，判據是 `dissname` 在不在。
    it('fails loudly when the playlist detail carries no cdlist entry', async () => {
        requestMock.mockResolvedValue({ response: { code: 0, cdlist: [] } });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0)).rejects.toMatchObject({
            code: 'invalid-response',
            message: expect.stringContaining('7'),
        });
    });

    it('reads a public playlist page from musicu when the legacy detail returns subcode 4000', async () => {
        const id = 8322594955;
        requestMock.mockResolvedValue({ response: { code: 0, subcode: 4000 } });
        const data = { code: 0, subcode: 0, dirinfo: { id }, total_song_num: 609, songlist: [SEARCH_ITEM] };
        musicuMock
            .mockResolvedValueOnce({ playlist: { code: 0, data: { ...data, hasmore: 1 } } })
            .mockResolvedValueOnce({ playlist: { code: 0, data: { ...data, hasmore: 0 } } });

        await expect(qqProvider.catalog!.getPlaylistTracks!(id, 1, 3)).resolves.toMatchObject({
            items: [expect.objectContaining({ qqMid: '003rJSwm3TechU' })], nextOffset: 4, hasMore: true, total: 609,
        });
        expect(musicuMock).toHaveBeenCalledWith({ playlist: {
            module: 'music.srfDissInfo.aiDissInfo', method: 'uniform_get_Dissinfo',
            param: expect.objectContaining({ disstid: id, song_begin: 3, song_num: 1 }),
        } });
        await expect(qqProvider.catalog!.getPlaylistTracks!(id, 1, 608)).resolves.toMatchObject({
            nextOffset: 609, hasMore: false, total: 609,
        });
    });

    it('keeps an unreadable musicu playlist page distinct from an empty page', async () => {
        requestMock.mockResolvedValue({ response: { code: 0, subcode: 4000 } });
        for (const playlist of [
            { code: 10006 },
            { code: 0, data: { code: 0, subcode: 4000, dirinfo: { id: 7 }, songlist: [] } },
            { code: 0, data: { code: 0, subcode: 0, dirinfo: { id: 8 }, songlist: [] } },
            { code: 0, data: { code: 0, subcode: 0, dirinfo: { id: 7 } } },
        ]) {
            musicuMock.mockResolvedValueOnce({ playlist });
            await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0)).rejects.toMatchObject({ code: 'invalid-response' });
        }
        musicuMock.mockResolvedValueOnce({ playlist: {
            code: 0, data: { code: 0, subcode: 0, dirinfo: { id: 7 }, songlist: [], total_song_num: 9, hasmore: 1 },
        } });
        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 9)).resolves.toMatchObject({
            items: [], nextOffset: 9, hasMore: false,
        });
    });

    // 🔴 舊後端 + 不公開的自建歌單，也就是這個 bug 被報上來時的處境：沒有帶憑據的路由可用，
    // 匿名 CGI 回 `code: 0` 加一個空殼，按長度判斷完全看不出問題。空殼是 2026-09-11 用真實賬號抓的：
    // `disstid` 照樣回聲，缺的是 `dissname`。
    it.each([undefined, 4000])('keeps a non-public playlist private on a stub with subcode %s', async subcode => {
        requestMock
            .mockRejectedValueOnce(new OnlineProviderError('unsupported', 'QQMusicApi has no route', 'qq'))
            .mockResolvedValue({ response: { code: 0, subcode, cdlist: [{ disstid: '9777066643', songlist: [] }] } });
        const collection = normalizeQqCollection({ tid: 9777066643, dirId: 1, dirName: '新建歌单1', songNum: 3, dirShow: 2 });

        // `not-public` 而不是 `invalid-response`：協議沒壞，是這條路由沒資格讀它。
        await expect(qqProvider.catalog!.getPlaylistTracks!(9777066643, 50, 0, collection)).rejects.toMatchObject({
            code: 'not-public',
            message: expect.stringContaining('not a public playlist'),
        });
        expect(musicuMock).not.toHaveBeenCalled();
    });

    it('still reports a genuinely empty playlist as an empty page', async () => {
        requestMock.mockResolvedValue({
            response: { code: 0, cdlist: [{ disstid: '7', dissname: '空歌单', songnum: 0, songlist: [] }] },
        });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0)).resolves.toMatchObject({
            items: [],
            total: 0,
            hasMore: false,
        });
    });

    // 自建歌單只有帶憑據的路由讀得到（匿名 CGI 對不公開歌單回空殼），且它支援真正的分頁。
    it('reads an owned playlist through the authenticated route and forwards the real page window', async () => {
        requestMock.mockResolvedValue({ code: 200, songs: [SEARCH_ITEM], total: 8, more: true });
        const collection = normalizeQqCollection({ tid: 7, dirId: 2, dirName: '新建歌单', dirShow: 2 });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 100, collection)).resolves.toMatchObject({
            total: 8,
            hasMore: true,
            nextOffset: 101,
            items: [expect.objectContaining({ qqMid: '003rJSwm3TechU' })],
        });
        expect(requestMock).toHaveBeenCalledWith(
            'user_playlist_detail',
            { tid: '7', dirid: 2, offset: 100, limit: 50 },
        );
    });

    // 使用者可以自行部署任意版本的後端，新路由在舊後端上必然 404。
    it('falls back to the anonymous route when the backend has no authenticated playlist route', async () => {
        requestMock
            .mockRejectedValueOnce(new OnlineProviderError('unsupported', 'QQMusicApi has no route', 'qq'))
            .mockResolvedValue({
                response: { code: 0, cdlist: [{ disstid: '7', dissname: '新建歌单', total_song_num: 1, songlist: [SEARCH_ITEM] }] },
            });
        const collection = normalizeQqCollection({ tid: 7, dirId: 2, dirName: '新建歌单' });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0, collection)).resolves.toMatchObject({
            total: 1,
            items: [expect.objectContaining({ qqMid: '003rJSwm3TechU' })],
        });
        expect(requestMock.mock.calls.map(call => call[0]))
            .toEqual(['user_playlist_detail', 'song_list_detail']);

        // 探到一次 404 就記住，後續頁不再重試新路由。
        requestMock.mockClear();
        await qqProvider.catalog!.getPlaylistTracks!(7, 50, 0, collection);
        expect(requestMock.mock.calls.map(call => call[0])).toEqual(['song_list_detail']);
    });

    // 網路抖動不能被當成「後端不支援」，否則整個會話都會粘在匿名路徑上。
    it('does not treat a transient failure as a missing route', async () => {
        requestMock.mockRejectedValue(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq'));
        const collection = normalizeQqCollection({ tid: 7, dirId: 2, dirName: '新建歌单' });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0, collection))
            .rejects.toMatchObject({ code: 'network' });
        expect(requestMock.mock.calls.map(call => call[0])).toEqual(['user_playlist_detail']);
    });

    // 🔴 收藏的他人歌單在 `/user/playlist` 裡也帶 `dirId`（建立者賬號裡的目錄號），欄位形狀取自
    // 2026-09-11 的真實賬號。帶憑據的路由讀它會少歌：37 首隻回 36 首，total 也變成 36。
    it('keeps a favourited playlist on the anonymous route even though it carries a dirId', async () => {
        requestMock.mockResolvedValue({
            response: { code: 0, cdlist: [{ disstid: '7009600126', dissname: '毕业季：不为青春画句号', total_song_num: 37, songlist: [SEARCH_ITEM] }] },
        });
        const favourite = normalizeQqCollection({
            tid: 7009600126, dirId: 36, name: '毕业季：不为青春画句号', songnum: 37, dirShow: 1, orderTime: 1789128000, dirType: 0,
        });

        expect(favourite.providerData).not.toHaveProperty('owned');
        await qqProvider.catalog!.getPlaylistTracks!(7009600126, 50, 0, favourite);
        expect(requestMock.mock.calls.map(call => call[0])).toEqual(['song_list_detail']);
    });

    // 3.1.4 起，後端帶會話時用憑據重讀匿名 CGI 回 `code: 10` 的官方演算法歌單，改寫成同樣的 `cdlist[0]`；
    // `/user/playlist` 的收藏條目也補上了 `bigpicUrl`（官方歌單是第一首歌的專輯圖）。
    it('reads an official algorithmic playlist through the credential-backed song_list_detail', async () => {
        const cover = 'https://y.gtimg.cn/music/photo_new/T002R300x300M0000016l2F430zMux.jpg?max_age=2592000';
        requestMock.mockResolvedValue({
            response: {
                code: 0, subcode: 0, cdnum: 1, realcdnum: 1,
                cdlist: [{ disstid: '211111', dissname: '百万收藏', logo: cover, songnum: 50, total_song_num: 50, songlist: [SEARCH_ITEM] }],
            },
        });
        const official = normalizeQqCollection({
            tid: 211111, dirId: 0, name: '百万收藏', songnum: 50, dirShow: 1, dirType: 3, logo: '', bigpicUrl: cover, picUrl: cover,
        });

        expect(official.coverUrl).toBeTruthy();
        expect(official.providerData).not.toHaveProperty('owned');
        await expect(qqProvider.catalog!.getPlaylistTracks!(211111, 50, 0, official)).resolves.toMatchObject({
            items: [expect.objectContaining({ qqMid: '003rJSwm3TechU' })],
            total: 50,
        });
        expect(requestMock.mock.calls.map(call => call[0])).toEqual(['song_list_detail']);
    });

    it('remembers that a playlist is owned when the cached collection is normalized again', () => {
        const owned = normalizeQqCollectionDto({ tid: 7, dirId: 2, dirName: '新建歌单', songNum: 3 });
        expect(normalizeQqCollectionDto(owned).data).toMatchObject({ tid: 7, dirId: 2, owned: true });
    });

    // 上游的 total 可能比實際讀得到的多（被過濾掉的歌）：只看 total 的話會一直翻空頁。
    it('stops paging an owned playlist on an empty page even when the total promises more', async () => {
        requestMock.mockResolvedValue({ code: 200, songs: [], total: 37, more: false });
        const collection = normalizeQqCollection({ tid: 7, dirId: 2, dirName: '新建歌单' });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 36, collection)).resolves.toMatchObject({
            items: [],
            hasMore: false,
            nextOffset: 36,
        });
    });

    // 404 只說明後端沒有這條路由，不說明歌單不公開：「不是公開歌單」這句解釋只能留給真正的空殼。
    it('does not blame playlist visibility for a missing anonymous route', async () => {
        requestMock.mockRejectedValue(new OnlineProviderError('unsupported', 'QQMusicApi has no song_list_detail route', 'qq'));
        const favourite = normalizeQqCollection({ tid: 7, dirId: 36, name: '收藏', dirShow: 2 });

        await expect(qqProvider.catalog!.getPlaylistTracks!(7, 50, 0, favourite)).rejects.toMatchObject({ code: 'unsupported' });
    });

    it('normalizes album and artist collections onto mid identity and derives the cover from it', () => {
        expect(normalizeQqCollection(SINGER_ALBUM_ITEM, 'album')).toEqual({
            providerId: 'qq',
            id: '0016l2F430zMux',
            name: '乐与怒',
            type: 'album',
            coverUrl: 'https://y.gtimg.cn/music/photo_new/T002M0000016l2F430zMux.jpg?max_age=2592000',
            trackCount: 10,
            artists: [{
                id: '0025NhlN2yWrP4',
                name: 'Beyond',
                catalogRef: { providerId: 'qq', kind: 'artist', id: '0025NhlN2yWrP4' },
            }],
            publishedAt: Date.parse('1993-05-01'),
            providerData: { albumMid: '0016l2F430zMux' },
        });
        expect(normalizeQqCollection(SINGER_INFO_ITEM, 'artist')).toEqual({
            providerId: 'qq',
            id: '0025NhlN2yWrP4',
            name: 'Beyond',
            type: 'artist',
            // 歌手頭像與專輯封面同一套規則，只差 T001 / T002 字首。
            coverUrl: 'https://y.gtimg.cn/music/photo_new/T001M0000025NhlN2yWrP4.jpg?max_age=2592000',
            description: '香港摇滚乐队。',
            trackCount: 810,
            albumCount: 31,
            providerData: { singerMid: '0025NhlN2yWrP4' },
        });
    });

    // 歌手專輯頁的條目不帶歌手 mid，只有名字；這裡把該端點的真實產出釘住，
    // 免得後來的人以為專輯卡片上的 artists[].id 是個可以拿去查詢的 mid。
    it('normalizes a real getSingerAlbum entry even though it carries no singer mid', () => {
        expect(normalizeQqCollection(SINGER_ALBUM_ITEM_UPSTREAM, 'album')).toEqual({
            providerId: 'qq',
            id: '0016l2F430zMux',
            name: '乐与怒',
            type: 'album',
            coverUrl: 'https://y.gtimg.cn/music/photo_new/T002M0000016l2F430zMux.jpg?max_age=2592000',
            // `totalNum` 恆為 0，不在 trackCount 的取值清單裡；寧可缺欄位也不要寫入一個假的 0，
            // 開啟專輯頁時 getAlbumDetail 會用 total_song_num 補齊。
            artists: [{ id: '', name: 'Beyond' }],
            publishedAt: Date.parse('1993-05-01'),
            providerData: { albumMid: '0016l2F430zMux' },
        });

        // 缺了歌手 mid 也必須冪等，否則專輯卡片水合一次就掉名字。
        const album = normalizeQqCollectionDto(SINGER_ALBUM_ITEM_UPSTREAM, 'album');
        expect(normalizeQqCollectionDto(album, album.type)).toEqual(album);
    });

    // 讀賬號的地方（`account/accountRead.ts` 的 `keptAccount`）會把已正規化的快取再喂回來，第二遍若有損耗，
    // 曲庫水合出來的就是被洗空的專輯而不是快取裡的那份。
    it('keeps album and artist collections stable when the cached copy is normalized again', () => {
        const album = normalizeQqCollectionDto(SINGER_ALBUM_ITEM, 'album');
        const artist = normalizeQqCollectionDto(SINGER_INFO_ITEM, 'artist');

        expect(normalizeQqCollectionDto(album, 'album')).toEqual(album);
        expect(normalizeQqCollectionDto(artist, 'artist')).toEqual(artist);
        // 讀賬號時（account/accountRead.ts）用 `collection.type` 再正規化一次，走的是同一個分支。
        expect(normalizeQqCollectionDto(album, album.type)).toEqual(album);
        expect(normalizeQqCollectionDto(artist, artist.type)).toEqual(artist);
        // 快取條目也要能扛住預設的 `playlist` 型別引數。
        expect(normalizeQqCollectionDto(album)).toEqual(album);
        expect(normalizeQqCollectionDto(artist)).toEqual(artist);
    });

    it('merges the album detail response over the collection the caller already had', async () => {
        requestMock.mockResolvedValue(ALBUM_INFO_RESPONSE);

        await expect(qqProvider.catalog!.getAlbumDetail!('0016l2F430zMux', {
            providerId: 'qq',
            id: '0016l2F430zMux',
            name: '缓存专辑名',
            type: 'album',
            description: '缓存简介',
            trackCount: 99,
        })).resolves.toMatchObject({
            id: '0016l2F430zMux',
            name: '乐与怒',
            type: 'album',
            coverUrl: 'https://y.gtimg.cn/music/photo_new/T002M0000016l2F430zMux.jpg?max_age=2592000',
            description: '专辑简介',
            trackCount: 3,
            publisher: '华纳音乐',
            publishedAt: Date.parse('1993-05-01'),
            artists: [{ id: '0025NhlN2yWrP4', name: 'Beyond' }],
            providerData: { albumMid: '0016l2F430zMux' },
        });
        expect(requestMock).toHaveBeenCalledWith('album_info', { albummid: '0016l2F430zMux' });

        // 上游給空響應時不能把呼叫方已經顯示的內容洗掉。
        requestMock.mockResolvedValue({ response: { code: 0 } });
        await expect(qqProvider.catalog!.getAlbumDetail!('0016l2F430zMux', {
            providerId: 'qq',
            id: '0016l2F430zMux',
            name: '缓存专辑名',
            type: 'album',
        })).resolves.toMatchObject({ name: '缓存专辑名' });
        await expect(qqProvider.catalog!.getAlbumDetail!('0016l2F430zMux')).resolves.toBeNull();
    });

    it('pages the album track list locally because the upstream returns every track at once', async () => {
        requestMock.mockResolvedValue(ALBUM_INFO_RESPONSE);

        const firstPage = await qqProvider.catalog!.getAlbumTracks!('0016l2F430zMux', 2, 0);
        expect(firstPage.items.map(song => song.name)).toEqual(['海阔天空', '爸爸妈妈']);
        expect(firstPage).toMatchObject({ total: 3, hasMore: true, nextOffset: 2 });

        const secondPage = await qqProvider.catalog!.getAlbumTracks!('0016l2F430zMux', 2, 2);
        expect(secondPage.items.map(song => song.name)).toEqual(['情人']);
        expect(secondPage).toMatchObject({ total: 3, hasMore: false, nextOffset: 3 });
        // 曲目條目不帶專輯名，由專輯本身補齊。
        expect(secondPage.items[0]?.album.name).toBe('乐与怒');

        const pastEnd = await qqProvider.catalog!.getAlbumTracks!('0016l2F430zMux', 2, 4);
        expect(pastEnd).toMatchObject({ items: [], hasMore: false, nextOffset: 4 });
        expect(requestMock.mock.calls).toEqual([
            ['album_info', { albummid: '0016l2F430zMux' }],
            ['album_info', { albummid: '0016l2F430zMux' }],
            ['album_info', { albummid: '0016l2F430zMux' }],
        ]);
    });

    // `/getSingerHotsong` 把 `page` 讀成從 1 起算的頁碼，再換算成 `sin = (page - 1) * num`。
    it('converts the artist song offset into a 1-based page number', async () => {
        requestMock.mockResolvedValue({
            response: {
                code: 0,
                singer: { code: 0, data: { songlist: [SEARCH_ITEM], singer_info: SINGER_INFO_BLOCK, total_song: 810 } },
            },
        });

        const page = await qqProvider.catalog!.getArtistSongs!('0025NhlN2yWrP4', 20, 0);
        expect(page.items[0]).toMatchObject({ qqMid: '003rJSwm3TechU' });
        expect(page).toMatchObject({ total: 810, hasMore: true, nextOffset: 1 });

        await qqProvider.catalog!.getArtistSongs!('0025NhlN2yWrP4', 20, 40);
        await qqProvider.catalog!.getArtistSongs!('0025NhlN2yWrP4', 20, 55);
        expect(requestMock.mock.calls).toEqual([
            ['artist_songs', { singermid: '0025NhlN2yWrP4', limit: 20, page: 1 }],
            ['artist_songs', { singermid: '0025NhlN2yWrP4', limit: 20, page: 3 }],
            ['artist_songs', { singermid: '0025NhlN2yWrP4', limit: 20, page: 3 }],
        ]);
    });

    // `/getSingerAlbum` 的引數同樣叫 `page`，但它是原樣當 `begin` 交給上游的，
    // 所以同名引數這裡必須傳行偏移量而不是頁碼。
    it('forwards the artist album offset unchanged because `page` is really a begin offset', async () => {
        requestMock.mockResolvedValue({
            response: {
                code: 0,
                singer: { code: 0, data: { albumList: [SINGER_ALBUM_ITEM, { albumName: '无 mid 的条目' }], total: 31 } },
            },
        });

        const page = await qqProvider.catalog!.getArtistAlbums!('0025NhlN2yWrP4', 20, 0);
        // 沒有 mid 的專輯沒有可用的識別鍵，直接丟棄而不是渲染出來。
        expect(page.items).toEqual([normalizeQqCollection(SINGER_ALBUM_ITEM, 'album')]);
        expect(page).toMatchObject({ total: 31, hasMore: true, nextOffset: 2 });

        await qqProvider.catalog!.getArtistAlbums!('0025NhlN2yWrP4', 20, 40);
        await qqProvider.catalog!.getArtistAlbums!('0025NhlN2yWrP4', 20, 55);
        expect(requestMock.mock.calls).toEqual([
            ['artist_albums', { singermid: '0025NhlN2yWrP4', limit: 20, page: 0 }],
            ['artist_albums', { singermid: '0025NhlN2yWrP4', limit: 20, page: 40 }],
            ['artist_albums', { singermid: '0025NhlN2yWrP4', limit: 20, page: 55 }],
        ]);
    });

    it('reuses the singer detail route for artist metadata and derives the avatar from the mid', async () => {
        requestMock.mockResolvedValue({
            response: {
                singer: {
                    code: 0,
                    data: {
                        songlist: [SEARCH_ITEM],
                        singer_info: SINGER_INFO_BLOCK,
                        singer_brief: '香港摇滚乐队。',
                        total_song: 810,
                        total_album: 31,
                    },
                },
            },
        });

        await expect(qqProvider.catalog!.getArtistDetail!('0025NhlN2yWrP4')).resolves.toEqual({
            providerId: 'qq',
            id: '0025NhlN2yWrP4',
            name: 'Beyond',
            type: 'artist',
            coverUrl: 'https://y.gtimg.cn/music/photo_new/T001M0000025NhlN2yWrP4.jpg?max_age=2592000',
            description: '香港摇滚乐队。',
            trackCount: 810,
            albumCount: 31,
            providerData: { singerMid: '0025NhlN2yWrP4' },
        });
        // 詳情不需要曲目，所以只取一首把響應壓到最小；page 與 getArtistSongs 一樣是從 1 起算。
        expect(requestMock).toHaveBeenCalledWith('artist_songs', { singermid: '0025NhlN2yWrP4', limit: 1, page: 1 });

        // 沒有 mid 就沒有可以向後端查詢的物件。
        requestMock.mockClear();
        await expect(qqProvider.catalog!.getArtistDetail!('')).resolves.toBeNull();
        expect(requestMock).not.toHaveBeenCalled();
    });

    // 人工驗收時專輯頁與歌手頁都是空的：請求發的是 `albummid=88971` / `singermid=4286`，
    // 那是數字 album id 與 singer id。搜尋複用的歌詞搜尋介面只帶出數字 id，mid 在那一層就丟了，
    // 所以點選時必須先補一次 `/getSongInfo` 才拿得到 mid。
    describe('catalog id resolution', () => {
        // 真實 `searchQQLyrics` 的產出形狀：數字 id 齊全，一個 mid 都沒有。
        const SEARCH_RESULT_WITHOUT_MIDS = {
            id: 5105918,
            name: '海阔天空',
            artists: [{ id: 4286, name: 'Beyond' }],
            album: { id: 88971, name: '乐与怒' },
            durationMs: 326_000,
            qqMid: '003rJSwm3TechU',
        };

        const trackInfoResponse = {
            response: { songinfo: { data: { track_info: SEARCH_ITEM } } },
        };

        it('trades the numeric album and singer ids for mids before navigation', async () => {
            requestMock.mockResolvedValue(trackInfoResponse);

            const song = normalizeQqSong(SEARCH_RESULT_WITHOUT_MIDS);
            // 正規化救不回丟掉的 mid，只能保證數字 id 不會被當成可導航的身份。
            expect(song.album.catalogRef).toBeUndefined();
            expect(song.artists[0]?.catalogRef).toBeUndefined();

            const resolved = await qqProvider.catalog!.resolveSongCatalogRefs!(song);

            expect(requestMock).toHaveBeenCalledWith('song_info', { songmid: '003rJSwm3TechU' });
            expect(resolved.album).toMatchObject({
                id: '0016l2F430zMux',
                catalogRef: { providerId: 'qq', kind: 'album', id: '0016l2F430zMux' },
            });
            expect(resolved.artists).toEqual([{
                id: '0025NhlN2yWrP4',
                name: 'Beyond',
                catalogRef: { providerId: 'qq', kind: 'artist', id: '0025NhlN2yWrP4' },
            }]);
            // 數字 id 一個都不許留在身份位上——它們正是 1101 para error 的來源。
            expect(resolved.album.id).not.toBe(88971);
            expect(resolved.artists[0]?.id).not.toBe(4286);
        });

        it('sends the mid, never the numeric id, to every catalog endpoint', async () => {
            requestMock.mockResolvedValue(trackInfoResponse);
            const resolved = await qqProvider.catalog!.resolveSongCatalogRefs!(
                normalizeQqSong(SEARCH_RESULT_WITHOUT_MIDS),
            );
            const albumId = resolved.album.catalogRef!.id;
            const artistId = resolved.artists[0]!.catalogRef!.id;

            requestMock.mockReset();
            requestMock.mockResolvedValue({
                response: {
                    code: 0,
                    data: { mid: '0016l2F430zMux', name: '乐与怒', list: [] },
                    singer: { data: { songlist: [], albumList: [], singer_info: SINGER_INFO_BLOCK } },
                },
            });

            await qqProvider.catalog!.getAlbumDetail!(albumId);
            await qqProvider.catalog!.getAlbumTracks!(albumId, 10, 0);
            await qqProvider.catalog!.getArtistDetail!(artistId);
            await qqProvider.catalog!.getArtistSongs!(artistId, 20, 0);
            await qqProvider.catalog!.getArtistAlbums!(artistId, 20, 0);

            expect(requestMock.mock.calls).toEqual([
                ['album_info', { albummid: '0016l2F430zMux' }],
                ['album_info', { albummid: '0016l2F430zMux' }],
                ['artist_songs', { singermid: '0025NhlN2yWrP4', limit: 1, page: 1 }],
                ['artist_songs', { singermid: '0025NhlN2yWrP4', limit: 20, page: 1 }],
                ['artist_albums', { singermid: '0025NhlN2yWrP4', limit: 20, page: 0 }],
            ]);
            requestMock.mock.calls.forEach(([, params]) => {
                const sent = String((params as any).albummid ?? (params as any).singermid);
                expect(sent).not.toMatch(/^\d+$/);
            });
        });

        it('skips the extra request when the mids already survived normalization', async () => {
            const song = normalizeQqSong(SEARCH_ITEM);
            // 經適配層交回的是另一個物件，內容不變。
            await expect(qqProvider.catalog!.resolveSongCatalogRefs!(song)).resolves.toEqual(song);
            expect(requestMock).not.toHaveBeenCalled();
        });

        it('resolves album and artist through a single shared song_info request', async () => {
            requestMock.mockResolvedValue(trackInfoResponse);
            const song = normalizeQqSong(SEARCH_RESULT_WITHOUT_MIDS);

            await Promise.all([
                qqProvider.catalog!.resolveSongCatalogRefs!(song),
                qqProvider.catalog!.resolveSongCatalogRefs!(song),
            ]);

            expect(requestMock).toHaveBeenCalledTimes(1);
        });

        it('leaves the song untouched when the detail lookup yields nothing', async () => {
            requestMock.mockResolvedValue({ response: { songinfo: { data: {} } } });
            const song = normalizeQqSong(SEARCH_RESULT_WITHOUT_MIDS);

            await expect(qqProvider.catalog!.resolveSongCatalogRefs!(song)).resolves.toEqual(song);
        });

        // 拿不到 QQ 的歌曲標識就沒有可查的物件，UI 據此不把專輯 / 歌手顯示成可點選的。
        it('reports whether a song carries a QQ identity to resolve from', () => {
            expect(qqProvider.catalog!.canResolveSongCatalogRefs!(normalizeQqSong(SEARCH_ITEM))).toBe(true);

            // 歌的 id 就是 songmid：沒有它的歌無從查起。
            const localSong = {
                ...normalizeQqSong(SEARCH_ITEM),
                id: '',
                qqMid: undefined,
                sourceRef: { kind: 'online' as const, providerId: 'qq', mediaId: '' },
            };
            expect(qqProvider.catalog!.canResolveSongCatalogRefs!(localSong)).toBe(false);
        });
    });

    it('declares the playback, catalog, and likes capabilities for the QQ provider', () => {
        expect(qqProvider.capabilities).toMatchObject({
            search: true,
            lyrics: true,
            auth: true,
            userLibrary: true,
            playlists: true,
            albums: true,
            artists: true,
            wordByWordLyrics: true,
            playback: true,
            likes: true,
            mutations: true,
        });
        expect(qqProvider.playback).toBeDefined();
        expect(qqProvider.catalog?.getPlaylistTracks).toBeTypeOf('function');
        expect(qqProvider.catalog?.getAlbumDetail).toBeTypeOf('function');
        expect(qqProvider.catalog?.getAlbumTracks).toBeTypeOf('function');
        expect(qqProvider.catalog?.getArtistDetail).toBeTypeOf('function');
        expect(qqProvider.catalog?.getArtistSongs).toBeTypeOf('function');
        expect(qqProvider.catalog?.getArtistAlbums).toBeTypeOf('function');
        expect(qqProvider.library?.getLikedSongIds).toBeTypeOf('function');
        // 後端 2.2.0 起有 `/user/albums`，收藏專輯不再是空頁。
        expect(qqProvider.library?.getUserAlbums).toBeTypeOf('function');
        expect(qqProvider.getAvailability?.()).toEqual({ configured: true });
    });
});

// qq-music-api 3.3.3 接上的能力：會員等級、歌單唯讀一次、逐首確認紅心、歌單頁的播放數、雲盤與探索頁的開關。
// 回應形狀取自 3.3.3 的使用文件（「登入後的資料與歌單」「選對歌單詳情介面」「收藏與查詢收藏狀態」）；數字與名字是虛構示例。
describe('qqProvider (3.3.3 library)', () => {
    beforeEach(async () => {
        requestMock.mockReset();
        transportState.hasSession = true;
        resetQqProviderRuntimeCache();
        answerQqBackend();
        vi.spyOn(console, 'info').mockImplementation(() => { });
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        // 通道探測（login_channels）先問完（舊後端的 404，之後 30 秒不再問）：讀到登入狀態後它在後臺接著問，
        // 經適配層多等幾拍時會趕在用例的斷言之前，佔掉用例排好的回答。
        requestMock.mockRejectedValueOnce(new OnlineProviderError('unsupported', 'QQMusicApi has no login_channels route', 'qq', undefined, 404));
        // getAvailability no longer probes on the desktop (it would start the deferred backend): the login methods do.
        qqProvider.auth?.getLoginMethods?.();
        await vi.waitFor(() => expect(requestMock).toHaveBeenCalledWith('login_channels'));
        requestMock.mockReset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('does not probe the login channels for the availability on the desktop, which would start the deferred backend', async () => {
        resetQqProviderRuntimeCache();
        requestMock.mockReset();
        expect(qqProvider.getAvailability?.()).toEqual({ configured: true });
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(requestMock).not.toHaveBeenCalledWith('login_channels');
    });

    it('declares the cloud and the explore page with their members', () => {
        // 雲盤不另外宣告：宿主看有沒有 library.getCloudCollection。
        expect(qqProvider.capabilities).toMatchObject({ explore: true });
        expect(qqProvider.library?.getCloudCollection).toBeTypeOf('function');
        expect(qqProvider.catalog?.getCloudTracks).toBeTypeOf('function');
        expect(qqProvider.explore?.getFeed).toBeTypeOf('function');
    });

    it.each([
        ['free', 0],
        ['green', 1],
        ['super', 2],
    ])('reads the %s membership into vipType %i', async (vipLevel, vipType) => {
        requestMock
            .mockResolvedValueOnce({ code: 200, data: { profile: { str_musicid: '10001', nick: '示例用户' } } })
            .mockResolvedValueOnce({ code: 200, isVip: vipType > 0, vipLevel });

        await expect(qqProvider.auth!.getLoginStatus!()).resolves.toMatchObject({ id: '10001', vipType });
        expect(requestMock.mock.calls.map(call => call[0])).toEqual(['login_status', 'user_vip']);
    });

    // 判斷不出來不當成免費；會員等級讀不到也不影響登入。等級一個賬號只讀一次，所以讀不到的那次換一個賬號。
    it('leaves vipType out where the level is unknown or could not be read', async () => {
        const profileOf = (id: string) => ({ code: 200, data: { profile: { str_musicid: id, nick: '示例用户' } } });
        requestMock
            .mockResolvedValueOnce(profileOf('10001'))
            .mockResolvedValueOnce({ code: 200, isVip: false, vipLevel: 'unknown' })
            .mockResolvedValueOnce(profileOf('10002'))
            .mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq', { errorKey: 'upstream.unknown' }, 502));

        const unknown = await qqProvider.auth!.getLoginStatus!();
        const failed = await qqProvider.auth!.getLoginStatus!();

        expect(unknown).toMatchObject({ id: '10001' });
        expect(unknown).not.toHaveProperty('vipType');
        expect(failed).toMatchObject({ id: '10002' });
        expect(failed).not.toHaveProperty('vipType');
        expect(requestMock.mock.calls.map(call => call[0])).toEqual(['login_status', 'user_vip', 'login_status', 'user_vip']);
    });

    it('keeps vipType through a round trip of the cached user', () => {
        expect(normalizeQqUser({ id: '10001', nickname: '示例用户', vipType: 2 })).toMatchObject({ vipType: 2 });
    });

    // 賬號層每 50 張要一頁；後端一次給整份，所以一輪只請求一次。
    it('asks for the playlists once a round and pages the rest out of that answer', async () => {
        const playlist = Array.from({ length: 120 }, (_, index) => ({ tid: 1000 + index, dirId: index + 1, dirName: `歌单 ${index}` }));
        requestMock.mockResolvedValueOnce({ code: 200, playlist, total: 120, more: false });

        const pages = [];
        for (let offset = 0; offset < 120; offset += 50) pages.push(await qqProvider.library!.getUserPlaylists(123, 50, offset));

        expect(requestMock).toHaveBeenCalledTimes(1);
        expect(pages.map(page => page.items.length)).toEqual([50, 50, 20]);
        expect(pages[2]).toMatchObject({ hasMore: false, nextOffset: 120 });

        // 下一輪從第一頁開始，重新讀。
        requestMock.mockResolvedValueOnce({ code: 200, playlist: playlist.slice(0, 1), total: 1, more: false });
        await expect(qqProvider.library!.getUserPlaylists(123, 50, 0)).resolves.toMatchObject({ total: 1, hasMore: false });
        expect(requestMock).toHaveBeenCalledTimes(2);
    });

    // 一輪讀到的整份歌單只給讀它的那個賬號切：換了賬號，後面的頁也重新讀。
    it('never pages one account\'s playlists out of another account\'s round', async () => {
        const listOf = (prefix: number) => Array.from({ length: 60 }, (_, index) => ({ tid: prefix + index, dirId: index + 1, dirName: `歌单 ${index}` }));
        requestMock
            .mockResolvedValueOnce({ code: 200, playlist: listOf(1000), total: 60, more: false })
            .mockResolvedValueOnce({ code: 200, playlist: listOf(5000), total: 60, more: false });

        await qqProvider.library!.getUserPlaylists('10001', 50, 0);
        const other = await qqProvider.library!.getUserPlaylists('20002', 50, 50);

        expect(requestMock).toHaveBeenCalledTimes(2);
        expect(other.items.map(item => item.id)).toEqual(Array.from({ length: 10 }, (_, index) => String(5050 + index)));
    });

    it('asks whether songs are liked by songmid and answers only what the backend is sure of', async () => {
        requestMock.mockResolvedValueOnce({
            code: 200,
            type: 'song',
            items: [
                { id: 'mid-a', status: 'subscribed' },
                { id: 'mid-b', status: 'not-subscribed' },
                { id: 'mid-c', status: 'unknown' },
            ],
        });

        // 數字 id 是沒有 songmid 的歌，不拿去問。
        await expect(qqProvider.library!.areSongsLiked!(['mid-a', 'mid-b', 'mid-c', 12345, 'mid-a']))
            .resolves.toEqual({ 'mid-a': true, 'mid-b': false });
        expect(requestMock).toHaveBeenCalledWith('user_subscription_status', { type: 'song', ids: 'mid-a,mid-b,mid-c' });

        requestMock.mockClear();
        await expect(qqProvider.library!.areSongsLiked!([12345])).resolves.toEqual({});
        expect(requestMock).not.toHaveBeenCalled();
    });

    describe('playlist detail', () => {
        const ownPlaylist = normalizeQqCollection({ tid: 70001, dirId: 5, dirName: '自建歌单', songNum: 3 });

        it('reads an own playlist\'s play count with one song of it', async () => {
            requestMock.mockResolvedValueOnce({ code: 200, songs: [], total: 3, more: true, play_cnt: 42 });

            await expect(qqProvider.catalog!.getPlaylistDetail!(ownPlaylist.id, ownPlaylist)).resolves.toMatchObject({ id: '70001', playCount: 42 });
            expect(requestMock).toHaveBeenCalledWith('user_playlist_detail', { tid: '70001', dirid: 5, offset: 0, limit: 1, playCount: 1 });
        });

        it('reads another\'s playlist from the anonymous detail only where it has no play count yet', async () => {
            const favourite = normalizeQqCollection({ tid: 80001, dirId: 36, name: '收藏的歌单', songnum: 9 });
            requestMock.mockResolvedValueOnce({ response: { code: 0, cdlist: [{ dissname: '收藏的歌单', visitnum: 777, desc: '示例简介', songlist: [] }] } });

            await expect(qqProvider.catalog!.getPlaylistDetail!(favourite.id, favourite))
                .resolves.toMatchObject({ playCount: 777, description: '示例简介' });
            expect(requestMock).toHaveBeenCalledWith('song_list_detail', { disstid: '80001' });

            requestMock.mockClear();
            const recommended = normalizeQqCollection({ tid: 90001, title: '推荐歌单', play_cnt: 4321 });
            await expect(qqProvider.catalog!.getPlaylistDetail!(recommended.id, recommended)).resolves.toEqual(recommended);
            expect(requestMock).not.toHaveBeenCalled();
        });

        it('asks nothing for the liked list, and hands the playlist back where the detail fails', async () => {
            const liked = normalizeQqCollection(PLAYLIST_ITEM);
            await expect(qqProvider.catalog!.getPlaylistDetail!(liked.id, liked)).resolves.toEqual(liked);
            expect(requestMock).not.toHaveBeenCalled();

            requestMock.mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq', undefined, 502));
            await expect(qqProvider.catalog!.getPlaylistDetail!(ownPlaylist.id, ownPlaylist)).resolves.toEqual(ownPlaylist);
        });

        it('leaves the play count out where the upstream gives null', async () => {
            requestMock.mockResolvedValueOnce({ code: 200, songs: [], total: 3, more: true, play_cnt: null });
            const detail = await qqProvider.catalog!.getPlaylistDetail!(ownPlaylist.id, ownPlaylist);
            expect(detail).not.toHaveProperty('playCount');
        });

        it('keeps reading own playlists with credentials after the anonymous detail answers 404', async () => {
            const favourite = normalizeQqCollection({ tid: 80001, dirId: 36, name: '收藏的歌单', songnum: 9 });
            requestMock.mockRejectedValueOnce(new OnlineProviderError('unsupported', 'QQMusicApi has no route', 'qq'));
            await expect(qqProvider.catalog!.getPlaylistDetail!(favourite.id, favourite)).resolves.toEqual(favourite);

            requestMock.mockResolvedValueOnce({ code: 200, songs: [], total: 3, more: true, play_cnt: 42 });
            await expect(qqProvider.catalog!.getPlaylistDetail!(ownPlaylist.id, ownPlaylist)).resolves.toMatchObject({ playCount: 42 });
            expect(requestMock).toHaveBeenLastCalledWith('user_playlist_detail', expect.objectContaining({ tid: '70001', dirid: 5 }));
        });
    });
});

describe('taken-down QQ songs', () => {
    // 歌曲條目 action.switch 的 bit 27（0x8000000）：官方各端都放不了（下架，多數只剩 MV）。
    const TAKEN_DOWN_ITEM = { ...SEARCH_ITEM, action: { switch: 141671807, msgid: 0, alert: 0 } };
    const PLAYABLE_ITEM = { ...SEARCH_ITEM, action: { switch: 7421823, msgid: 0, alert: 16 } };
    const VERSION_ITEM = {
        id: 439482,
        mid: '003oOVln0os6Jo',
        title: '海阔天空',
        singer: [{ id: 4558, mid: '0025NhlN2yWrP4', name: 'Beyond' }],
        album: { id: 9001, mid: '000FixtureAlbum', name: '另一张专辑' },
        action: { switch: 7421823, msgid: 0, alert: 16 },
    };

    beforeEach(() => {
        requestMock.mockReset();
        transportState.hasSession = true;
        vi.spyOn(console, 'info').mockImplementation(() => { });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('marks a song carrying the taken-down bit, and only that one', () => {
        expect(qqProvider.playback!.getAvailability!(normalizeQqSong(TAKEN_DOWN_ITEM))).toEqual({ state: 'unavailable', reason: 'taken-down' });
        expect(qqProvider.playback!.getAvailability!(normalizeQqSong(PLAYABLE_ITEM))).toEqual({ state: 'unknown' });
        expect(qqProvider.playback!.getAvailability!(normalizeQqSong(SEARCH_ITEM))).toEqual({ state: 'unknown' });
        for (const value of [0x10001, '134283265x', -1, 1.5, null]) {
            const song = normalizeQqSong({ ...SEARCH_ITEM, action: { switch: value } });
            expect(qqProvider.playback!.getAvailability!(song)).toEqual({ state: 'unknown' });
        }
    });

    it('keeps the mark through a round trip of the song it made', () => {
        const made = normalizeQqSongDto(TAKEN_DOWN_ITEM);
        expect(made.data).toMatchObject({ takenDown: true });
        expect(normalizeQqSongDto(made).data).toMatchObject({ takenDown: true });
        expect(normalizeQqSongDto(PLAYABLE_ITEM).data).not.toHaveProperty('takenDown');
    });

    it('asks the backend for a playable version and hands it over with its label', async () => {
        requestMock.mockResolvedValueOnce({ code: 200, original: { mid: '003rJSwm3TechU', playable: false }, song: VERSION_ITEM, label: '现场版' });

        const found = await qqProvider.playback!.getReplacement!(normalizeQqSong(TAKEN_DOWN_ITEM));

        expect(requestMock).toHaveBeenCalledWith('song_replacement', { mid: '003rJSwm3TechU' });
        expect(found?.label).toBe('现场版');
        expect(found?.song).toMatchObject({ name: '海阔天空' });
        expect((found?.song as UnifiedSong).sourceRef).toMatchObject({ providerData: { songMid: '003oOVln0os6Jo' } });
    });

    it.each([
        ['no playable version', () => requestMock.mockResolvedValueOnce({ code: 200, song: null, reason: 'no-playable-version' })],
        ['the same song back', () => requestMock.mockResolvedValueOnce({ code: 200, song: { ...VERSION_ITEM, mid: '003rJSwm3TechU' } })],
        ['an older backend without the route', () => requestMock.mockRejectedValueOnce(new OnlineProviderError('unsupported', 'QQMusicApi song_replacement 404', 'qq', undefined, 404))],
    ])('has no replacement where the backend gives %s', async (_label, answer) => {
        answer();
        await expect(qqProvider.playback!.getReplacement!(normalizeQqSong(TAKEN_DOWN_ITEM))).resolves.toBeNull();
    });

    it('does not ask without a session, and lets other failures through', async () => {
        transportState.hasSession = false;
        await expect(qqProvider.playback!.getReplacement!(normalizeQqSong(TAKEN_DOWN_ITEM))).resolves.toBeNull();
        expect(requestMock).not.toHaveBeenCalled();

        transportState.hasSession = true;
        requestMock.mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 503', 'qq'));
        await expect(qqProvider.playback!.getReplacement!(normalizeQqSong(TAKEN_DOWN_ITEM))).rejects.toThrow();
    });
});
