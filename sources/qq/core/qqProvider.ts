import type {
    FoliumSourceAudio,
    FoliumSourceAudioQuality,
    FoliumSourceCollection,
    FoliumSourceDef,
    FoliumSourceFailureDetail,
    FoliumSourceLoginMethod,
    FoliumSourceLoginState,
    FoliumSourcePage,
    FoliumSourceSong,
    FoliumSourceUser,
} from '@folia/folium';
import { errorFields, errorMessage } from '@folia/folium-source-kit';
import { isQqDesktop, isQqError, qqEnv, qqError, qqTextKey } from './qqEnv';
import { fetchQQLyrics } from './qqLyricProvider';
import { getQqLyricSearchAlias, normalizeQqCollection, normalizeQqSong, normalizeQqUser, qqSongIdNumberOf, qqSongMidOf } from './qqNormalize';
import {
    clearQqSession,
    getQqTransportAvailability,
    hasQqSession,
    hasUsableQqSession,
    isQqSessionParked,
    isQqTimeout,
    requestQq,
} from './qqTransport';
import { collectQqLoginDiagnostics } from './qqLoginDiagnostics';
import { canRunQqSelfCheck, runQqSelfCheck } from './qqSelfCheck';
import { getQqSongDetailById, getQqSongDetails, QQ_SONG_DETAILS_PER_REQUEST, requestQqSongDetail } from './qqSongDetail';
import { getQqArtistAliases } from './qqArtistAliases';
import { qqRecommendations, resetQqPersonalFmPage } from './qqRecommendations';
import { clearQqGuessYouLikeCatalog } from './qqGuessYouLike';
import { resetQqSearchFallbackMemory, searchQqCollections, searchQqSongs } from './qqSearch';
import { getQqSubscriptionStatus, qqMutations } from './qqMutations';
import { describeQqLoginFailure, qqAccountHintNote, qqCheckFailure, qqHintFailure } from './qqLoginFailure';
import { describeQqFailure } from './qqFailure';
import { getQqCloudCollection, getQqCloudTracks, getQqListTracks, qqListKindOf } from './qqLists';
import { readQqMusicuPlaylistPage } from './qqMusicuPlaylist';
import { createQqExplore } from './qqExplore';
import { getQqListeningRankCollections, getQqListeningRankTracks } from './qqListeningRank';
import { areQqSongsLiked, resetQqVipMemory, withQqVipType } from './qqAccount';
import { qqPlaybackUrl, requestQqPreviewSource } from './qqPreview';
import { getQqSongReplacement, qqSongAvailability } from './qqAvailability';
import { noteQqBackendDeclaration, QQ_WEB_SIGN_IN_UNCONFIGURED, qqBackendSessionMode, qqWebSignInUnconfigured, resetQqBackendDeclaration } from './qqBackendDeclaration';
import { keepQqSessionFresh, resetQqSessionRefresh, stopQqSessionRefresh } from './qqSessionRefresh';
import { qqCovers } from './qqCovers';
import { QQ_ICON, QQ_MUSIC_ICON, WECHAT_ICON } from './qqLoginIcons';

// sources/qq/core/qqProvider.ts
// QQ 音樂的音源定義（folium.sources.register 收的那份）：每個能力族一組成員，形狀是公開契約的。宿主的開關由實現了
// 哪些能力推導（適配層 parts.ts），和遷之前手寫的開關表一致。歌的 id 是 songmid（沒有 mid 的才是數字 songid），
// 數字 songid、專輯 mid、媒體 mid 記在歌的 data 上（qqNormalize.ts）。

/** 跟著賬號的電臺記憶：猜您喜歡的模式目錄與封面那一批、私人 FM 的頁碼。換賬號、登出、重新建立音源時一起丟掉。 */
const forgetQqAccountRadio = (): void => {
    clearQqGuessYouLikeCatalog();
    resetQqPersonalFmPage();
};

type QqApiQuality = '128' | '320' | 'flac';

const QQ_QUALITY_FALLBACKS: Record<
    FoliumSourceAudioQuality,
    Array<{ apiQuality: QqApiQuality; resolvedQuality: FoliumSourceAudioQuality }>
> = {
    standard: [{ apiQuality: '128', resolvedQuality: 'standard' }],
    high: [
        { apiQuality: '320', resolvedQuality: 'high' },
        { apiQuality: '128', resolvedQuality: 'standard' },
    ],
    // For the type: QQ is never asked at 'ultra' (it does not list the level; the host asks at 'high' in its place).
    ultra: [
        { apiQuality: '320', resolvedQuality: 'high' },
        { apiQuality: '128', resolvedQuality: 'standard' },
    ],
    lossless: [
        { apiQuality: 'flac', resolvedQuality: 'lossless' },
        { apiQuality: '320', resolvedQuality: 'high' },
        { apiQuality: '128', resolvedQuality: 'standard' },
    ],
    // The current backend protocol exposes FLAC but no distinct Hi-Res tier.
    hires: [
        { apiQuality: 'flac', resolvedQuality: 'lossless' },
        { apiQuality: '320', resolvedQuality: 'high' },
        { apiQuality: '128', resolvedQuality: 'standard' },
    ],
};

// `/user/playlist` 的回答：這裡只讀這三項。
type QqPlaylistAnswer = { playlist?: unknown; total?: unknown; more?: unknown } | null | undefined;

// music_play 的回答裡一首歌那一條的連結；不是字串當沒給。
const playUrlOf = (entry: unknown): string => {
    const url = (entry as { url?: unknown } | null | undefined)?.url;
    return typeof url === 'string' ? url : '';
};

// 內嵌後端快照裡的 qq-auth.* 事件（main/qqBackend.cjs）：這裡只看掃碼換憑據那一步的結果。
interface QqAuthEventRecord {
    at?: number;
    event?: string;
    details?: { phase?: unknown; upstreamCode?: unknown } | null;
}

const dataText = (data: FoliumSourceCollection['data'], name: string): string => {
    const value = data?.[name];
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
};

/**
 * 讀一次歌單詳情，並把「上游沒讀到這個歌單」和「歌單確實是空的」分開。
 *
 * 上游這條是匿名 CGI：歌單不公開時它**照樣回 `code: 0`**，只是 `cdlist[0]` 退化成一個空殼 ——
 * 沒有 `dissname`，songlist 為空陣列。2026-09-11 用真實賬號對一個 `dirShow: 2` 的自建歌單抓到的是
 * `{ code: 0, disstid: '9777066643', dissname: undefined, songlist: [] }`：`disstid` 照樣回聲，
 * 所以判據是 `dissname` 在不在，而不是 `disstid`，也不是 `cdlist` 或 songlist 的長度 —— 真的空歌單
 * 會帶著完整的 `dissname` 回來。兩者混成同一個空結果，就是使用者看到的那個沒有報錯的「暫無內容」。
 */
const getPublicPlaylistTracks = async (
    id: string,
    limit: number,
    offset: number,
    collection?: FoliumSourceCollection,
): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const answer = await requestQq<{ response?: {
        code?: number;
        subcode?: number;
        cdlist?: { dissname?: string; songlist?: unknown[]; total_song_num?: number; songnum?: number }[];
    } } | null>('song_list_detail', { disstid: id });
    const response = answer?.response;
    const cdlist = response?.cdlist;
    const detail = Array.isArray(cdlist) ? cdlist[0] : undefined;
    const dissname = typeof detail?.dissname === 'string' && detail.dissname.trim();

    if (!detail || !dissname) {
        // 已知不公開時報 `not-public` 而不是 `invalid-response`：這不是協議壞了，是這條匿名
        // 路由沒資格讀它 —— 後端補上帶憑據的歌單路由之後，自建歌單就不會再走到這裡。呼叫方據此
        // 給使用者一句能看懂的解釋，而不是把協議細節甩到介面上。
        const dirShow = Number(collection?.data?.dirShow);
        const notPublic = Number.isFinite(dirShow) && dirShow !== 1;
        // 部分公開推薦歌單在舊 CGI 上只回 0/4000、沒有詳情；musicu 可以按頁讀到同一張歌單。
        const dissId = Number(id);
        if (!notPublic && response?.code === 0 && response.subcode === 4000
            && Number.isSafeInteger(dissId) && dissId > 0 && String(dissId) === id) {
            return readQqMusicuPlaylistPage(dissId, limit, offset);
        }
        throw qqError(
            notPublic ? 'not-public' : 'invalid-response',
            `QQMusicApi song_list_detail could not read playlist ${id}`
            + `${notPublic ? ' (not a public playlist; this anonymous endpoint cannot read it)' : ''}`,
            response,
        );
    }

    const tracks: unknown[] = Array.isArray(detail.songlist) ? detail.songlist : [];
    const total = Number(detail.total_song_num ?? detail.songnum);
    const items = tracks.slice(offset, offset + Math.max(0, limit)).map(normalizeQqSong);
    const nextOffset = offset + items.length;
    return {
        items,
        nextOffset,
        hasMore: nextOffset < tracks.length,
        ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
    };
};

// 後端有沒有 `/user/playlist-detail` 只取決於它的版本，一個會話裡不會變，所以探到一次 404
// 就記下來，不再為每一頁重試。重新建立音源（換視窗、重啟模組）自然會重新探測。
let ownedPlaylistRouteMissing = false;
let lastQqAccountId: string | null = null;

/**
 * 帶憑據地讀使用者自己的歌單，響應形狀與 `/user/liked-songs` 一致。
 *
 * 返回 `null` 表示這個後端沒有這條路由（舊版本），呼叫方據此回落到匿名路徑 —— 與
 * `login_channels` 的處理方式相同：404 是「沒有宣告這個能力」，不是錯誤。其餘失敗照常丟擲，
 * 否則一次網路抖動會被誤判成「後端不支援」並在整個會話裡粘住。
 */
const loadRawOwnedPlaylistTracks = async (
    tid: string,
    dirId: number,
    limit: number,
    offset: number,
): Promise<{ tracks: unknown[]; total?: number; more: boolean } | null> => {
    if (ownedPlaylistRouteMissing) return null;
    try {
        const response = await requestQq<any>('user_playlist_detail', {
            tid: String(tid),
            dirid: dirId,
            offset,
            limit,
        });
        const tracks = Array.isArray(response?.songs) ? response.songs : [];
        const total = Number(response?.total);
        return {
            tracks,
            ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
            more: response?.more === true,
        };
    } catch (error) {
        if (isQqError(error, 'unsupported')) {
            ownedPlaylistRouteMissing = true;
            return null;
        }
        throw error;
    }
};

const loadRawLikedTracks = async (
    limit: number,
    offset: number,
): Promise<{ tracks: unknown[]; listed: boolean; total?: number; more: boolean }> => {
    const response = await requestQq<any>('user_liked_songs', { offset, limit });
    // `listed`: the answer carries a list of songs. Without one, `tracks` is empty.
    const listed = Array.isArray(response?.songs);
    const tracks = listed ? response.songs : [];
    const total = Number(response?.total);
    return {
        tracks,
        listed,
        ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
        more: response?.more === true,
    };
};

const QQ_LIKED_DIR_ID = 201;

const getPlaylistTracks = async (
    id: string,
    limit: number,
    offset: number,
    collection?: FoliumSourceCollection,
): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    // 排行榜和電臺的卡片（探索頁）不是歌單，改走它們自己的路由。
    if (collection && qqListKindOf(collection)) return getQqListTracks(collection, limit, offset);
    const safeLimit = Math.max(1, limit);
    const safeOffset = Math.max(0, offset);
    const dirId = Number(collection?.data?.dirId);
    const owned = collection?.data?.owned === true;

    // 我喜歡留在它自己那條早就可用的路由上：換到新路由只會讓一個本來就正常的功能去承擔
    // 新後端的風險，而它要解決的問題（讀不到不公開的自建歌單）在這裡根本不存在。
    if (dirId === QQ_LIKED_DIR_ID) {
        const { tracks, total, more } = await loadRawLikedTracks(safeLimit, safeOffset);
        const items = tracks.map(normalizeQqSong);
        const nextOffset = offset + items.length;
        return {
            items,
            ...(total === undefined ? {} : { total }),
            hasMore: more || (total !== undefined && nextOffset < total),
            nextOffset,
        };
    }

    // 其餘自建歌單優先走帶憑據的路由：只有它讀得到不公開的歌單，而且支援真正的分頁，不必像匿名
    // 路徑那樣每翻一頁重拉整張歌單。判據是 `owned` 而不是 dirId —— 收藏的歌單也帶 dirId，而帶憑據的
    // 路由讀收藏歌單會少歌：實測一張 37 首的收藏歌單隻回 36 首（缺一首付費歌），連 total 也跟著變成 36，
    // 介面上完全看不出來。收藏歌單留在匿名路由上是完整的。
    if (owned && Number.isFinite(dirId) && dirId > 0) {
        const page = await loadRawOwnedPlaylistTracks(id, dirId, safeLimit, safeOffset);
        if (page) {
            const items = page.tracks.map(normalizeQqSong);
            const nextOffset = safeOffset + items.length;
            return {
                items,
                ...(page.total === undefined ? {} : { total: page.total }),
                // 空頁必須停：上游的 total 可能比實際能讀到的多（被過濾的歌），只看 total 會一直翻空頁。
                hasMore: items.length > 0 && (page.more || (page.total !== undefined && nextOffset < page.total)),
                nextOffset,
            };
        }
    }

    // 收藏的、分享連結進來的歌單本來就只能走匿名路由；後端太舊時也回落到這裡。
    return getPublicPlaylistTracks(id, limit, offset, collection);
};

const playCountOf = (value: unknown): number | undefined => {
    // `Number(null)`、`Number('')` 都是 0：上游沒給數時不能顯示成播放 0 次。
    if (value === null || value === undefined || value === '') return undefined;
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 ? count : undefined;
};

/**
 * 歌單頁上方的資料（播放數）。自建歌單帶 `playCount=1` 讀一首歌，播放數和這次回包一起來；收藏的、推薦的歌單
 * 已經帶著播放數就不再請求，沒帶才讀一次匿名的歌單詳情。「我喜歡」、排行榜和電臺沒有播放數可補。
 * 讀不到時照原樣交回集合：這只是補資料，不該擋住歌單本身。
 */
const getPlaylistDetail = async (id: string, collection?: FoliumSourceCollection): Promise<FoliumSourceCollection | null> => {
    if (!collection) return null;
    const dirId = Number(collection.data?.dirId);
    const owned = collection.data?.owned === true;
    if (qqListKindOf(collection) || collection.isLiked || (owned && dirId === QQ_LIKED_DIR_ID)) return collection;
    const ownedRoute = owned && Number.isFinite(dirId) && dirId > 0;
    try {
        if (ownedRoute) {
            if (ownedPlaylistRouteMissing) return collection;
            const response = await requestQq<any>('user_playlist_detail', {
                tid: dataText(collection.data, 'tid') || id,
                dirid: dirId,
                offset: 0,
                limit: 1,
                playCount: 1,
            });
            const playCount = playCountOf(response?.play_cnt);
            return playCount === undefined ? collection : { ...collection, playCount };
        }
        if (collection.playCount !== undefined) return collection;
        const response = await requestQq<any>('song_list_detail', { disstid: String(id) });
        const detail = Array.isArray(response?.response?.cdlist) ? response.response.cdlist[0] : undefined;
        const playCount = playCountOf(detail?.visitnum);
        const description = typeof detail?.desc === 'string' ? detail.desc.trim() : '';
        return {
            ...collection,
            ...(playCount === undefined ? {} : { playCount }),
            ...(!collection.description && description ? { description } : {}),
        };
    } catch (error) {
        // 只有 `/user/playlist-detail` 的 404 說明後端沒有這條路由；匿名歌單詳情的 404 不能連帶關掉自建歌單的讀取。
        if (ownedRoute && isQqError(error, 'unsupported')) ownedPlaylistRouteMissing = true;
        console.warn('[QQProvider] playlist-detail:failed', error);
        return collection;
    }
};

// 專輯和每個歌手都打得開（ref 沒有標成 false：normalizeQqSong 只給有 mid 的標 ref）。
const hasQqCatalogRefs = (song: FoliumSourceSong): boolean => Boolean(
    song.album && song.album.ref !== false && song.album.id
    && song.artists.length > 0
    && song.artists.every(artist => artist.ref !== false && Boolean(artist.id)),
);

// 匿名搜尋（musicu）只把數字 `album.id` / `singer.id` 帶出來，albummid 與 singermid 在那一層就被丟掉了。點專輯 / 歌手時
// 補一次 `/getSongInfo` 取回 mid —— 與 kugou 補 KRM 後設資料是同一套契約，只在真的要導航時才發請求。
export const resolveQqSongCatalogRefs = async (song: FoliumSourceSong): Promise<FoliumSourceSong> => {
    if (hasQqCatalogRefs(song)) return song;

    const songmid = qqSongMidOf(song);
    if (!songmid) return song;

    const detail = await requestQqSongDetail(songmid);
    if (!detail) return song;

    const detailAlbum = detail.album && detail.album.ref !== false && detail.album.id ? detail.album : undefined;
    const name = song.album?.name || detail.album?.name || '';
    const coverUrl = song.album?.coverUrl || detail.album?.coverUrl;
    return {
        ...song,
        // 歌手整組替換：解析後的每一項都帶 mid，混用兩份會讓 catalogRefs 的按名匹配對上沒有 mid 的那個。
        artists: detail.artists.length > 0 ? detail.artists : song.artists,
        album: {
            ...(song.album ?? { id: '', ref: false }),
            ...(detailAlbum ? { id: detailAlbum.id, ref: true } : {}),
            name,
            ...(coverUrl ? { coverUrl } : {}),
        },
    };
};

// 3.3.0 起拿不到連結的條目帶 `restriction`：`codes` 是條目裡的安全整數（含義未確認，只進診斷），
// `hint.key` 是後端給人看的原因。只有 maybe-* 兩種是按受控實測特徵認出的「可能」原因，其餘一律按未確認處理。
const QQ_LIKELY_CAUSE_BY_HINT: Readonly<Record<string, 'subscription' | 'region'>> = {
    'playback.maybe-membership': 'subscription',
    'playback.maybe-region-restricted': 'region',
};

type QqPlayRestriction = { upstreamCode?: number; codes: string; hintKey?: string };

const readPlayRestriction = (entry: any): QqPlayRestriction | null => {
    const restriction = entry?.restriction;
    if (!restriction || typeof restriction !== 'object') return null;
    const codes = restriction.codes && typeof restriction.codes === 'object' ? restriction.codes : {};
    const pairs = Object.entries(codes).filter((pair): pair is [string, number] => Number.isSafeInteger(pair[1]));
    const primary = pairs.find(([key]) => key === 'result') ?? pairs[0];
    const hintKey = typeof restriction.hint?.key === 'string' ? restriction.hint.key : undefined;
    return {
        ...(primary ? { upstreamCode: primary[1] } : {}),
        codes: pairs.map(([key, value]) => `${key}=${value}`).join(' '),
        ...(hintKey ? { hintKey } : {}),
    };
};

// 共用的拒絕碼：不管狀態如何都是平臺拒絕（宿主 failure/onlineFailureCase.ts 的 REFUSAL_CASES）。
const REFUSAL_CODES: ReadonlySet<string> = new Set(['auth-required', 'subscription-required', 'preview-only', 'region-restricted', 'not-public']);

// 和播放那邊自動重來用的是同一條規則（宿主 failure/onlineFailureCase.ts 的 caseIdOf，照抄了與「連不上」有關的幾步）：
// 只有「連不上」（斷網、沒帶拒絕碼的 5xx）才值得再要一次。
const isQqUnreachable = (error: unknown, said: FoliumSourceFailureDetail | null): boolean => {
    const thrown = isQqError(error) ? error : undefined;
    if (thrown && REFUSAL_CODES.has(thrown.code)) return false;
    if (said?.case) return said.case === 'unreachable';
    const status = said?.httpStatus ?? thrown?.httpStatus;
    if ((said?.retryAfterMs ?? thrown?.retryAfterMs) !== undefined || status === 429) return false;
    if (status !== undefined) return status >= 500;
    return thrown?.code === 'network';
};

/**
 * 按音質降檔請求 music_play，任意一檔拿到 URL 就返回。登入失效、到了時限、要求稍後再試，和後端沒在跑或沒配好的
 * 失敗馬上丟擲：再要下一檔只會得到同樣的回答。network 和別的 5xx 繼續降檔。都沒拿到時：標準音質回了空連結，
 * 才要試聽片段；有檔連不上、標準音質又沒回空連結，拋連不上的錯，由播放那邊再要。
 */
const getAudioSource = async (song: FoliumSourceSong, quality: FoliumSourceAudioQuality): Promise<FoliumSourceAudio> => {
    const songmid = qqSongMidOf(song);
    if (!songmid) {
        // 拼不出 music_play 的路徑：這是歌曲資料不完整，不是「沒有音源」，不發請求。
        throw qqError('invalid-response', 'QQ song has no songmid');
    }
    const mediaId = dataText(song.data, 'mediaMid');

    // The backend answers HTTP 200 with an empty `url` plus an `error` string when the account may
    // not stream the song. The local package writes only a fixed sentence there ('暫無播放連結'), so
    // QQ's own reason (membership, region, takedown) never reaches us: the song has no audio, and
    // nothing finer. Without keeping that apart from a request failure, an unplayable song looks
    // exactly like a transient error worth retrying.
    // 3.3.0：條目多了 `restriction.hint`。後端只在帶會話的 m4a / 128 上、特徵完整吻合時才說「可能是會員 / 地區」，
    // 所以只認最後一檔（標準音質）給的可能原因：情況仍是沒有音訊，介面只多說一句帶「可能」的話。
    let sawEmptyPlayLink = false;
    let likelyCause: 'subscription' | 'region' | undefined;
    // The first request that failed: what is said when no level was answered at all.
    let firstFailure: unknown;
    const tiers = QQ_QUALITY_FALLBACKS[quality] ?? QQ_QUALITY_FALLBACKS.high;
    const standardTier = tiers[tiers.length - 1];
    // 標準音質（最後一檔）回了空連結：這個賬號拿不到整首，更高的檔連不上也一樣。後端 3.3.3 在原因沒確認時
    // 已經替這一檔再要過一次（qq-music-api 的 services/auth/playback.js）。
    let standardTierEmpty = false;
    // 第一個連不上的檔（斷網、沒帶拒絕碼的 5xx）的錯。
    let firstUnreachable: unknown;

    for (const candidate of tiers) {
        try {
            const response = await requestQq<any>('music_play', {
                songmid,
                ...(mediaId ? { mediaId } : {}),
                quality: candidate.apiQuality,
            });
            const playUrl = response?.data?.playUrl;
            const playUrlMap = playUrl && typeof playUrl === 'object' ? playUrl : {};
            // 只認這首自己的條目：後端 3.3.7 起一定給請求的 mid（拿不到時是空連結），別的條目是別首歌。
            const entry = playUrlMap[songmid];
            const url = qqPlaybackUrl(playUrlOf(entry));
            if (url) return { url, quality: candidate.resolvedQuality };
            if (entry && typeof entry === 'object') {
                sawEmptyPlayLink = true;
                if (candidate === standardTier) standardTierEmpty = true;
                const restriction = readPlayRestriction(entry);
                likelyCause = restriction?.hintKey ? QQ_LIKELY_CAUSE_BY_HINT[restriction.hintKey] : undefined;
                console.warn('[QQProvider] playback:no-play-link', {
                    candidateQuality: candidate.resolvedQuality,
                    upstreamCode: restriction?.upstreamCode,
                    codes: restriction?.codes || undefined,
                    hint: restriction?.hintKey,
                });
            } else {
                likelyCause = undefined;
            }
        } catch (error) {
            likelyCause = undefined;
            if (isQqError(error, 'auth-required')) throw error;
            // Not answered in time: the next level would wait as long again, on the same network.
            if (isQqTimeout(error)) throw error;
            firstFailure ??= error;
            const said = describeQqFailure('audio', error);
            const unreachable = isQqUnreachable(error, said);
            console.warn('[QQProvider] playback:quality-failed', {
                requestedQuality: quality,
                candidateQuality: candidate.resolvedQuality,
                unreachable,
                ...errorFields(error),
            });
            if (said?.case === 'local-service-stopped' || said?.case === 'not-configured' || said?.httpStatus === 429
                || (isQqError(error) && error.retryAfterMs !== undefined)) throw error;
            if (unreachable) firstUnreachable ??= error;
        }
    }

    console.warn('[QQProvider] playback:no-source', {
        requestedQuality: quality,
        hasMediaMid: Boolean(mediaId),
        // `true` means the upstream answered normally but issued no stream for this account.
        upstreamRefusedPlayLink: sawEmptyPlayLink,
        standardTierEmpty,
        unreachable: firstUnreachable !== undefined,
    });
    // 有檔連不上、標準音質又沒回空連結：說不準這個賬號能不能放整首，不拿試聽頂上。試聽一交出去，播放那邊就當成功、
    // 不再要了，預取還會把它存下來照放；會員碰上一次網路抖動就只聽到一分鐘。拋連不上的錯，播放那邊隔一會兒再要，
    // 再要之前還會看這首歌是不是仍要放。先碰到平臺拒絕、後面的檔連不上時，也報連不上的那個錯。
    if (firstUnreachable !== undefined && !standardTierEmpty) throw firstUnreachable;
    // 沒有一檔回過空連結：照第一次的失敗報，和以前一樣。
    if (firstFailure !== undefined && !sawEmptyPlayLink) throw firstFailure;
    // 有會話、所有音質都沒給連結：這個賬號可能只能聽試聽片段，不限後端說的可能原因。沒會話時後端不給試聽，停用的會話也不帶
    // （hasUsableQqSession）。
    if (sawEmptyPlayLink && hasUsableQqSession()) {
        const preview = await requestQqPreviewSource(songmid, mediaId);
        if (preview) return preview;
    }
    // 沒有會話、而後端只是沒給連結：登入後可能能放（只是可能，不能當成登入失效）。形態壞掉的回答不是沒給連結。
    const cause = likelyCause ?? (sawEmptyPlayLink && !hasUsableQqSession() ? 'sign-in' : undefined);
    throw qqError('not-playable', 'QQMusicApi gave no play link for this song', cause ? { likelyCause: cause } : {});
};

// QQ 自己的歌詞服務（musicu 的 PlayLyricInfo）：要數字 songid 和 songmid，原樣交回 QRC 或 LRC 和翻譯、羅馬音，
// 解析與副歌由宿主做。
const getLyrics = async (song: FoliumSourceSong) => {
    // Missing metadata is not a request failure, and should not make a request at all.
    if (!qqSongMidOf(song) || !qqSongIdNumberOf(song)) return null;
    return fetchQQLyrics(song);
};

// 最近一次登入態檢查的結論。掃碼確認後賬戶沒載入出來（account-refresh-failed）時，報告靠它說明卡在哪：
// 沒存下 session、後端不認這個 session、還是請求本身失敗。
let lastLoginStatusCheck: string | null = null;
const noteLoginStatusCheck = (summary: string): void => {
    lastLoginStatusCheck = `${new Date().toISOString().slice(11, 23)} ${summary}`;
};

// 後端不認這個 session 就是登入沒了，只有一種例外：main 入口這次啟動沒能讀出加密的登入儲存庫，這次執行裡也還沒有新登入替掉它，
// 存著的 session 就是停用的（isQqSessionParked），請求沒帶它。那時是「查不到」：報 unavailable，宿主只記這次讀失敗、留著
// session；回 null 會讓它刪掉 session，下次能讀出儲存庫時也找不回來。這次執行裡掃碼登入過，後端不認了就照常是登入沒了。
const signedOutUnlessStoreUnreadable = async (): Promise<null> => {
    if (!await isQqSessionParked()) return null;
    noteLoginStatusCheck('login_status: the sign-in store could not be read at this start');
    console.warn('[QQProvider] login-status:store-unreadable');
    throw qqError('unavailable', 'QQ sign-in store could not be read at this start');
};

// 掃碼登入方式：`id` 就是後端 `?channel=` 的取值。
// `qq` 是 QQ 掃碼登入通道的 canonical 名字（舊名 `mobile`，後端仍在入口歸一，
// 所以新版 Folia 配舊後端也不會斷）。協議本身沒變：仍送 tmeLoginType 6、收回 loginType 2。
// `qqmusic` 是用 QQ 音樂 App 掃碼（App 登的是 QQ 還是微信賬號都行），後端在 /login/channels 裡說有才顯示：
// Serverless 沒配中繼時就沒有它。
const QQ_LOGIN_METHOD_IDS = ['qq', 'wechat', 'qqmusic'] as const;
const QQ_LOGIN_METHOD_ICONS: Readonly<Record<string, string>> = { qq: QQ_ICON, wechat: WECHAT_ICON, qqmusic: QQ_MUSIC_ICON };
const QQ_LOGIN_METHOD_LABELS: Readonly<Record<string, string>> = {
    qq: 'login.method.mobile',
    wechat: 'login.method.wechat',
    qqmusic: 'login.method.qqMusic',
};

const loginMethodsOf = (ids: readonly string[]): FoliumSourceLoginMethod[] => ids.map(id => ({
    id,
    label: qqTextKey(QQ_LOGIN_METHOD_LABELS[id]),
    icon: QQ_LOGIN_METHOD_ICONS[id],
}));

// 還沒問到後端（或舊後端沒有 /login/channels）時顯示的方式：和以前一樣只有這兩種，沒宣告的通道不顯示。
const QQ_UNDECLARED_LOGIN_METHOD_IDS: readonly string[] = ['qq', 'wechat'];

const DEFAULT_QQ_LOGIN_METHOD_ID = QQ_LOGIN_METHOD_IDS[0];

// 後端宣告的通道集合。初值 null 表示「還沒問到」，此時沿用上面的硬編碼陣列，
// 所以沒有 /login/channels 的舊後端行為完全不變。
let declaredChannels: string[] | null = null;
let channelProbe: Promise<void> | null = null;
let channelProbeRetryAt = 0;

const CHANNEL_PROBE_RETRY_DELAY_MS = 30_000;

/**
 * 後臺探測成功後快取結果；失敗或 404 都先保留硬編碼陣列，普通渲染按冷卻時間重試，登入動作可立即重試。
 * 包一層 `Promise.resolve()` 是因為呼叫方 `getAvailability` 是同步的、渲染期就會被讀到 ——
 * 探測無論如何都不該把異常拋回渲染路徑。
 */
const refreshDeclaredChannels = (forceRetry = false): Promise<void> => {
    if (channelProbe) return channelProbe;
    if (!forceRetry && Date.now() < channelProbeRetryAt) return Promise.resolve();
    channelProbe = Promise.resolve()
        .then(() => requestQq<any>('login_channels'))
        .then(response => {
            const channels = response?.data?.channels;
            const guestCatalogOnly = response?.data?.sessionMode === 'sealed' && response?.data?.configured === false;
            if (!Array.isArray(channels) || (channels.length === 0 && !guestCatalogOnly)) throw new Error('Invalid QQ login channels');
            declaredChannels = channels.map(String);
            noteQqBackendDeclaration(response?.data);
            channelProbeRetryAt = 0;
        })
        .catch(() => {
            // 舊後端或暫時性網路錯誤都先回落到硬編碼陣列；清掉 Promise 才能在稍後或開啟登入時重試。
            channelProbe = null;
            channelProbeRetryAt = Date.now() + CHANNEL_PROBE_RETRY_DELAY_MS;
        });
    return channelProbe;
};

// 桌面版、Docker、Node 的後端（會話存在後端，sessionMode 不是 sealed）宣告了 `qqmusic` 時只給這一種：
// 手機 QQ、微信、QQ 音樂 App 都能掃它的碼，用的人不用先選。Serverless（sealed）照舊按宣告給選項。
const scansWithAppOnly = (): boolean => (
    Boolean(declaredChannels?.includes('qqmusic')) && qqBackendSessionMode() !== 'sealed'
);

const declaredMethodIds = (): string[] => QQ_LOGIN_METHOD_IDS.filter(id => declaredChannels?.includes(id));

// 前端只顯示該 runtime 真正支援的通道：serverless 只有微信，不該顯示點進去必定失敗的 QQ。
// 後端只宣告一個通道、或者只給 QQ 音樂 App 掃碼時回空陣列 —— 登入視窗不顯示選擇器，直接取二維碼，
// 比多一次無意義的點選更好。
const getLoginMethods = (): FoliumSourceLoginMethod[] => {
    void refreshDeclaredChannels();
    if (qqWebSignInUnconfigured()) return [];
    if (!declaredChannels) return loginMethodsOf(QQ_UNDECLARED_LOGIN_METHOD_IDS);
    if (scansWithAppOnly()) return [];
    const supported = declaredMethodIds();
    return supported.length > 1 ? loginMethodsOf(supported) : [];
};

// 登入視窗此刻給的方式（診斷報告用）：沒有選擇器時就是直接取碼的那一種。
const shownLoginMethodIds = (): string[] => {
    if (qqWebSignInUnconfigured()) return [];
    if (!declaredChannels) return [...QQ_UNDECLARED_LOGIN_METHOD_IDS];
    if (scansWithAppOnly()) return ['qqmusic'];
    return declaredMethodIds();
};

// 登入視窗的標題、說明和掃錯 App 那一句要照的樣子：是不是隻給 QQ 音樂 App 掃碼、選擇器裡有沒有它。
type QqLoginShape = { appOnly: boolean; offersQqMusic: boolean };

const currentLoginShape = (): QqLoginShape => ({
    appOnly: scansWithAppOnly(),
    offersQqMusic: Boolean(declaredChannels?.includes('qqmusic')),
});

// 這一次登入解析出方式時（resolveLoginMethods）記下的樣子：之後後臺再探測改了通道，視窗上的碼和選擇器
// 還是這一次的，文字也照它說。還沒解析完時是 null，照此刻的通道說。
let resolvedLoginShape: QqLoginShape | null = null;

const loginShape = (): QqLoginShape => resolvedLoginShape ?? currentLoginShape();

/** 登入動作必須等能力發現完成，避免啟動的二維碼通道與彈窗顯示的選項來自兩個時刻。 */
const resolveLoginMethods = async (): Promise<FoliumSourceLoginMethod[]> => {
    resolvedLoginShape = null;
    await refreshDeclaredChannels(true);
    resolvedLoginShape = currentLoginShape();
    return getLoginMethods();
};

const resolveQrLoginMethodId = (methodId?: string): string => {
    if (methodId) return methodId;
    if (scansWithAppOnly()) return 'qqmusic';
    const supported = declaredChannels ? declaredMethodIds() : [];
    return supported.length === 1 ? supported[0] : DEFAULT_QQ_LOGIN_METHOD_ID;
};

// 後端的會話壽命是 180 秒（qq-music-api 的 `QR_TTL_MS`），前端早 5 秒收手：
// 二維碼失效時使用者看到的是可重試的「已過期」，而不是一個還在輪詢的死碼。
const QQ_QR_TTL_MS = 175_000;

// QQ 音樂賬號的登入裝置數已達上限時憑據交換返回的上游碼（與 .github/triage/login-playbook.json 的 qq-device-limit 同一條判定）。
const QQ_DEVICE_LIMIT_UPSTREAM_CODE = 20279;
// 3.3.0 給同一種失敗登記的錯誤鍵；上游碼與通道、步驟都對得上時才給。
const QQ_DEVICE_LIMIT_ERROR_KEY = 'auth.device-limit';

// 3.3.3 起後端另給 `failureHint.key`，裝置已滿是 `login.device-limit`（從同樣的碼推出來，多認一處只為保險）。
const QQ_DEVICE_LIMIT_HINT_KEY = 'login.device-limit';

const reportsDeviceLimit = (failure: any): boolean => (
    Number(failure?.upstreamCode) === QQ_DEVICE_LIMIT_UPSTREAM_CODE
    || failure?.upstreamErrorKey === QQ_DEVICE_LIMIT_ERROR_KEY
    || failure?.failureHint?.key === QQ_DEVICE_LIMIT_HINT_KEY
);

// 最近一次要碼的時刻：只認這之後的憑據交換記錄，後端環形記錄裡上一輪的結果不算。
let qrKeyRequestedAt = 0;

// 最近一次要到的碼走的是哪個通道：後端認出的原因有的只在某個通道上說得通（qqLoginFailure.ts 的 qqHintFailure）。
let lastQrLogin: { key: string; channel: string } | null = null;

// 這一輪登入最後一次檢查失敗時後端給的 hint key：賬號本身的問題（被封、受限、繫結）由 caseNotes 照它說。
// 要碼時清掉，所以別的步驟的拒絕不會帶上上一輪的話。
let lastAccountHintKey: string | null = null;

// 登入裝置超限的判定。微信通道的憑據交換沒有回退，20279 直接出現在響應的 upstreamCode 上。QQ 通道交換失敗後
// 後端會拿 MQTT 憑據再驗一次，驗證也被拒（code 1000）才失敗在 credential-validation，頂層只剩後一次的碼；
// 3.3.0 起被蓋掉的換憑證結果放在 primaryFailure 裡，網頁版也認得出來。更舊的後端沒有這個欄位，
// 20279 只在 main 入口的鉤子記下的 qq-auth.upstream-result 裡，桌面版再去診斷快照裡找本輪最後一次憑據交換。
const isQqDeviceLimit = async (response: any): Promise<boolean> => {
    if (reportsDeviceLimit(response) || reportsDeviceLimit(response?.primaryFailure)) return true;
    if (response?.failureStage !== 'credential-validation') return false;
    if (!isQqDesktop()) return false;
    try {
        // 桌面版的診斷快照：rpc `diagnostics`（main 入口的 api.diagnostics.snapshot）。
        const snapshot = await qqEnv().call<{ authEvents?: QqAuthEventRecord[] } | null>('diagnostics');
        const events = Array.isArray(snapshot?.authEvents) ? snapshot.authEvents : [];
        const exchanges = events.filter(event => (
            (event.at ?? 0) >= qrKeyRequestedAt
            && event.event === 'qq-auth.upstream-result'
            && event.details?.phase === 'credential-exchange'
        ));
        const last = exchanges[exchanges.length - 1]?.details;
        return Number(last?.upstreamCode) === QQ_DEVICE_LIMIT_UPSTREAM_CODE;
    } catch {
        // 取不到快照只是少了這條提示，失敗照常交給登入。
        return false;
    }
};

// 日誌裡的那一行：後端的碼和原話，帶著失敗停在哪一步、為什麼（3.1.3 起的結構化欄位）。
const describeCheckAnswer = (response: any): string => {
    const stage = typeof response?.failureStage === 'string'
        ? ` (stage ${response.failureStage}, reason ${typeof response?.failureReason === 'string' ? response.failureReason : 'unknown'})`
        : '';
    return `code ${response?.code ?? 'none'}: ${typeof response?.message === 'string' && response.message ? response.message : 'no message'}${stage}`;
};

// The key last answered 802: after a scan the backend's 'QR login failed' can also be the credential
// exchange failing, not the line (below).
let scannedKey: string | null = null;

// 後端把 QQ / 微信的原生掃碼狀態翻譯成一套通用的碼值：801 等待、802 已掃、803 確認（帶 session）、800 過期或失敗。
// 803 的 session 已由 transport 在這次回答上存下（qqTransport.ts）。
const checkLogin = async (key: string): Promise<FoliumSourceLoginState> => {
    const response = await requestQq<any>('login_qr_check', { key });
    const code = Number(response?.code);
    if (code === 801) return { state: 'waiting' };
    if (code === 802) {
        scannedKey = key;
        return { state: 'scanned' };
    }
    if (code === 803) {
        forgetQqAccountRadio();
        lastQqAccountId = null;
        return { state: 'confirmed' };
    }
    if (code === 800) {
        // 800 also carries an upstream rejection; `upstreamCode` is the upstream safety number, left unnamed.
        // 登入裝置超限是賬號側的原因：登入視窗據此換成清理登入裝置的步驟。
        if (await isQqDeviceLimit(response)) {
            return { state: 'error', message: describeCheckAnswer(response), failure: { ...qqCheckFailure(response), case: 'device-limit' } };
        }
        // 後端認得出的原因（failureHint）比下面按欄位猜的準：太頻繁是稍後再試，賬號被拒是平臺拒絕。
        const hinted = qqHintFailure(response, lastQrLogin?.key === key ? lastQrLogin.channel : undefined);
        if (hinted) {
            lastAccountHintKey = hinted.case === 'refused' ? response?.failureHint?.key ?? null : null;
            return { state: 'error', message: describeCheckAnswer(response), failure: hinted };
        }
        if (response?.upstreamCode !== undefined) {
            console.warn('[QQProvider] qr-check:upstream-rejected', {
                upstreamCode: response?.upstreamCode,
                retryAfterMs: response?.retryAfterMs,
            });
            return { state: 'error', message: describeCheckAnswer(response), failure: qqCheckFailure(response, true) };
        }
        // 用的人在手機上取消了（3.1.3 起後端用 failureReason 說）：照過期算，後端要等多久再給碼一併交出。
        if (response?.failureReason === 'user-canceled') {
            return typeof response?.retryAfterMs === 'number'
                ? { state: 'expired', failure: { retryAfterMs: response.retryAfterMs } }
                : { state: 'expired' };
        }
        // A wait with no upstream code: the backend backs off after a give-up of its own kind, not a refusal
        // by QQ. 'QR code expired' is the listener's side ending the code (a cancel on the phone, a refusal
        // in WeChat). 'QR login failed' before a scan is its link to QQ breaking (the network going away);
        // after one it may as well be the credential exchange failing (qrLogin.js finalizeLogin), so it is
        // left unnamed and the wait makes it a retry later. The wait is kept so the refresh waits for the
        // backend's block instead of running into it.
        if (typeof response?.retryAfterMs === 'number') {
            if (response?.message === 'QR login failed') {
                const failure = qqCheckFailure(response);
                return { state: 'error', message: describeCheckAnswer(response), failure: scannedKey === key ? failure : { ...failure, case: 'unreachable' } };
            }
            return { state: 'expired', failure: { retryAfterMs: response.retryAfterMs } };
        }
        // 後端說了停在哪一步（3.1.3 起的結構化欄位），又不是自然過期：這是一次失敗，不是碼過期了。
        if (typeof response?.failureStage === 'string' && response?.failureReason !== 'qr-timeout') {
            return { state: 'error', message: describeCheckAnswer(response), failure: qqCheckFailure(response) };
        }
        return { state: 'expired' };
    }
    return { state: 'error', message: describeCheckAnswer(response), failure: qqCheckFailure(response) };
};

// 這一輪讀到的整份歌單。宿主的賬號層每 50 張要一頁，而後端一次就給整份：
// 只在第一頁（offset 0）請求，後面的頁從這份裡切，不再每頁重讀一遍。
// 記下是為哪個賬號讀的：換了賬號（或退出後換號登入）時，後面的頁不會切到上一個賬號的那份。
let playlistRound: { userId: string; response: QqPlaylistAnswer; playlists: unknown[] } | null = null;

// `/user/playlist` returns the whole GetPlaylistByUin list and takes no upstream paging parameters,
// so the host's page window is applied locally instead of being forwarded.
const getUserPlaylists = async (userId: string, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceCollection>> => {
    if (offset === 0 || !playlistRound || playlistRound.userId !== userId) {
        // 不傳 `uid`：會話賬號是這條 route 唯一讀得到的賬號，而後端從憑據裡挑出來的賬號 ID 比前端
        // 手上這個展示用的可靠 —— 微信憑據的 `musicid` 是佔位的 0，回傳它只會讓自建歌單整段消失。
        const response = await requestQq<QqPlaylistAnswer>('user_playlist', {});
        playlistRound = { userId, response, playlists: Array.isArray(response?.playlist) ? response.playlist : [] };
    }
    const { response, playlists } = playlistRound;
    const items = playlists
        .slice(offset, offset + Math.max(0, limit))
        .map((item: unknown) => normalizeQqCollection(item));
    const nextOffset = offset + items.length;
    const total = Number(response?.total);
    if (offset === 0) {
        // `more` reports an upstream continuation this endpoint cannot request, so it is only observable here.
        console.info('[QQProvider] playlists:loaded', {
            count: playlists.length,
            ...(Number.isFinite(total) ? { total } : {}),
            more: Boolean(response?.more),
        });
    }

    return {
        items,
        ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
        hasMore: nextOffset < playlists.length,
        nextOffset,
    };
};

const LIKED_SONG_PAGE_SIZE = 100;

// The id of every liked song, read a page at a time, for 10000 songs at most.
const getLikedSongIds = async (): Promise<{ ids: string[]; whole: boolean }> => {
    const tracks: unknown[] = [];
    let offset = 0;
    let whole = false;
    while (offset < 10000) {
        const page = await loadRawLikedTracks(LIKED_SONG_PAGE_SIZE, offset);
        // An answer without the list is no empty list: the read fails.
        if (!page.listed) throw qqError('invalid-response', 'QQ liked songs are missing');
        tracks.push(...page.tracks);
        const nextOffset = offset + page.tracks.length;
        const ended = !page.more && (page.total === undefined || nextOffset >= page.total);
        // Whole where the list ends by QQ's own count of it or, where QQ gives no count, on a page
        // that is not full: a full page without a count may have songs after it.
        whole = ended && (page.total !== undefined || page.tracks.length < LIKED_SONG_PAGE_SIZE);
        if (page.tracks.length === 0 || ended) break;
        offset = nextOffset;
    }
    return {
        ids: tracks.map(normalizeQqSong).map(song => song.id).filter(id => id !== ''),
        whole,
    };
};

// QQ's own count of the liked list, from the first request of the read above; null where QQ gives none.
const getLikedSongCount = async (): Promise<number | null> => (
    (await loadRawLikedTracks(LIKED_SONG_PAGE_SIZE, 0)).total ?? null
);

const getUserAlbums = async (_userId: string, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceCollection>> => {
    // 這條 route 只讀會話賬號，沒有 uid 引數 —— 與 `/user/playlist` 的 uid 兜底不同。
    // 分頁也是後端做的，不像歌單那樣一次全取回來再本地切片。
    const safeOffset = Math.max(0, offset);
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const response = await requestQq<any>('user_albums', { offset: safeOffset, limit: safeLimit });
    const albums = Array.isArray(response?.albums) ? response.albums : [];
    const items = albums.map((item: unknown) => normalizeQqCollection(item, 'album'));
    const nextOffset = safeOffset + items.length;
    const total = Number(response?.total);

    return {
        items,
        ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
        // 空頁一律終止翻頁：後端說 more 但一條都沒給的話，繼續翻就是死迴圈。
        hasMore: Boolean(response?.more) && items.length > 0,
        nextOffset,
    };
};

// `/getAlbumInfo` 一次返回專輯詳情與全部曲目，專輯詳情與曲目兩個方法共用同一份響應形狀。
const loadRawAlbum = async (id: string): Promise<{ album: Record<string, unknown> | undefined; tracks: unknown[] }> => {
    const response = await requestQq<any>('album_info', { albummid: String(id ?? '').trim() });
    const data = response?.response?.data;
    const album = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : undefined;
    return { album, tracks: Array.isArray(album?.list) ? album.list : [] };
};

const getAlbumDetail = async (id: string, existingCollection?: FoliumSourceCollection): Promise<FoliumSourceCollection | null> => {
    const { album } = await loadRawAlbum(id);
    if (!album) return existingCollection || null;

    const normalized = normalizeQqCollection({ ...album, albummid: album.mid ?? id }, 'album');
    const coverUrl = normalized.coverUrl || existingCollection?.coverUrl;
    const description = normalized.description || existingCollection?.description;
    const trackCount = normalized.trackCount !== undefined && normalized.trackCount > 0 ? normalized.trackCount : existingCollection?.trackCount;
    const artists = normalized.artists?.length ? normalized.artists : existingCollection?.artists;
    const publishedAt = normalized.publishedAt ?? existingCollection?.publishedAt;
    const publisher = normalized.publisher || existingCollection?.publisher;
    return {
        ...normalized,
        name: normalized.name || existingCollection?.name || '',
        ...(coverUrl ? { coverUrl } : {}),
        ...(description ? { description } : {}),
        ...(trackCount !== undefined ? { trackCount } : {}),
        ...(artists ? { artists } : {}),
        ...(publishedAt !== undefined ? { publishedAt } : {}),
        ...(publisher ? { publisher } : {}),
    };
};

const getAlbumTracks = async (
    id: string,
    limit = 50,
    offset = 0,
    collection?: FoliumSourceCollection,
): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    // 上游一次返回整張專輯且不接受分頁引數，所以頁窗在本地切片，與歌單曲目的處理方式一致。
    const { album, tracks } = await loadRawAlbum(id);
    // 專輯曲目條目只帶 albumname 頂層欄位，正規化後專輯名為空，用專輯本身的名字補齊。
    const albumName = String(collection?.name || album?.name || '');
    const items = tracks
        .slice(offset, offset + Math.max(0, limit))
        .map((raw) => {
            const song = normalizeQqSong(raw);
            if (song.album?.name || !albumName) return song;
            return { ...song, album: { ...(song.album ?? { id: '', ref: false }), name: albumName } };
        });
    const total = Number(album?.total_song_num ?? album?.total ?? tracks.length);
    const nextOffset = offset + items.length;
    return {
        items,
        ...(Number.isFinite(total) && total >= 0 ? { total } : {}),
        hasMore: nextOffset < tracks.length,
        nextOffset,
    };
};

const getArtistDetail = async (id: string): Promise<FoliumSourceCollection | null> => {
    const singermid = String(id ?? '').trim();
    if (!singermid) return null;

    // `get_singer_detail_info` 與歌手曲目共用一條路由，順帶返回 singer_info、singer_brief 與兩個總數，
    // 所以詳情不另開端點，只取一首歌把響應壓到最小。簡介與總數是 singer_info 的兄弟欄位，需要攤平後再正規化。
    const response = await requestQq<any>('artist_songs', { singermid, limit: 1, page: 1 });
    const data = response?.response?.singer?.data;
    // 頭像上游不給，由 mid 按 photo_new 規則補齊。
    return normalizeQqCollection({
        singermid,
        ...(data && typeof data === 'object' ? data.singer_info : undefined),
        singer_brief: data?.singer_brief,
        total_song: data?.total_song,
        total_album: data?.total_album,
    }, 'artist');
};

const getArtistSongs = async (id: string, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const pageSize = Math.max(1, limit);
    // `/getSingerHotsong` 的 page 是從 1 起算的頁碼，上游會換算成 sin = (page - 1) * num。
    const response = await requestQq<any>('artist_songs', {
        singermid: String(id ?? '').trim(),
        limit: pageSize,
        page: Math.floor(Math.max(0, offset) / pageSize) + 1,
    });
    const data = response?.response?.singer?.data;
    const songs = Array.isArray(data?.songlist) ? data.songlist : [];
    const items = songs.map(normalizeQqSong);
    const total = Number(data?.total_song);
    const nextOffset = offset + items.length;
    const hasTotal = Number.isFinite(total) && total >= 0;
    return {
        items,
        ...(hasTotal ? { total } : {}),
        hasMore: hasTotal ? nextOffset < total : items.length >= pageSize,
        nextOffset,
    };
};

const getArtistAlbums = async (id: string, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceCollection>> => {
    const pageSize = Math.max(1, limit);
    // 同名引數在兩個端點語意相反：`/getSingerAlbum` 把 page 直接當 begin 偏移量用，所以原樣傳 offset。
    const response = await requestQq<any>('artist_albums', {
        singermid: String(id ?? '').trim(),
        limit: pageSize,
        page: Math.max(0, offset),
    });
    const data = response?.response?.singer?.data;
    const albums = Array.isArray(data?.albumList) ? data.albumList : [];
    const items = (albums as unknown[])
        .map((item: unknown) => normalizeQqCollection(item, 'album'))
        .filter((collection: FoliumSourceCollection) => collection.id !== '');
    const total = Number(data?.total);
    const nextOffset = offset + albums.length;
    const hasTotal = Number.isFinite(total) && total >= 0;
    return {
        items,
        ...(hasTotal ? { total } : {}),
        hasMore: hasTotal ? nextOffset < total : albums.length >= pageSize,
        nextOffset,
    };
};

/** 重新建立音源時丟掉上一個留下的：賬號、通道、讀到的整份歌單和各處的記憶。 */
export const resetQqProviderRuntimeCache = (): void => {
    ownedPlaylistRouteMissing = false;
    lastQqAccountId = null;
    lastLoginStatusCheck = null;
    playlistRound = null;
    declaredChannels = null;
    channelProbe = null;
    channelProbeRetryAt = 0;
    lastQrLogin = null;
    lastAccountHintKey = null;
    resolvedLoginShape = null;
    scannedKey = null;
    qrKeyRequestedAt = 0;
    resetQqBackendDeclaration();
    resetQqVipMemory();
    resetQqSessionRefresh();
    resetQqSearchFallbackMemory();
    forgetQqAccountRadio();
};

const getLoginStatus = async (): Promise<FoliumSourceUser | null> => {
    // No opaque backend session means the account cannot be authenticated, so the startup request is skipped.
    if (!hasQqSession()) {
        noteLoginStatusCheck('no backend session stored');
        return null;
    }

    try {
        const response = await requestQq<any>('login_status');
        const profile = response?.data?.profile;
        if (!profile) {
            noteLoginStatusCheck('login_status: the backend does not recognize the stored session');
            console.info('[QQProvider] login-status:anonymous');
            return signedOutUnlessStoreUnreadable();
        }
        const normalized = normalizeQqUser(profile);
        const accountId = normalized.id || '';
        if (lastQqAccountId && accountId && lastQqAccountId !== accountId) forgetQqAccountRadio();
        lastQqAccountId = accountId || null;
        const user = await withQqVipType(normalized);
        // 登入還在：會話要在到期前續（qqSessionRefresh.ts）；續期的請求排在通道探測之後。
        void refreshDeclaredChannels().then(keepQqSessionFresh);
        // The acceptance test account returned a profile without a display name, so the profile itself is the signal.
        noteLoginStatusCheck(`signed in (user id ${user.id ? 'present' : 'missing'}, nickname ${user.nickname ? 'present' : 'missing'})`);
        console.info('[QQProvider] login-status:profile', {
            hasUserId: Boolean(user.id),
            hasNickname: Boolean(user.nickname),
        });
        return user;
    } catch (error) {
        noteLoginStatusCheck(`login_status failed: ${errorMessage(error)}`);
        // Missing, expired, rejected, or non-persisted backend sessions all arrive as 401.
        if (isQqError(error, 'auth-required')) {
            console.info('[QQProvider] login-status:auth-required');
            return signedOutUnlessStoreUnreadable();
        }
        console.warn('[QQProvider] login-status:error', error);
        throw error;
    }
};

// The request takes the session as it is when it is made (`requestQq`); the session leaves the
// page at once, before the first wait and whatever the backend answers.
const logout = async (): Promise<void> => {
    forgetQqAccountRadio();
    lastQqAccountId = null;
    stopQqSessionRefresh();
    const told = hasQqSession()
        ? requestQq('logout').catch((error) => {
            console.warn('[QQProvider] logout:error', error);
        })
        : undefined;
    clearQqSession();
    await told;
};

// provider 摘要在應用啟動時就會被讀到，把探測掛在這裡，等使用者真的開啟登入彈窗時結果早已落地，
// UI 不會先顯示兩個通道再縮成一個。只在網頁版這樣做：桌面上探測要先拉起內嵌後端，只用於匹配時摘要也會被讀到
// （跨源匹配的參與者），在這裡探測就把用不著的後端拉起來了；桌面的登入視窗照舊先 resolveLoginMethods 等探測落地。
const getAvailability = () => {
    const availability = getQqTransportAvailability();
    if (availability.configured && !isQqDesktop()) void refreshDeclaredChannels();
    return availability;
};

// 網頁版的單曲頁按 songmid 定位。只認真的 songmid：沒有 mid 的條目 id 是數字 id，拿它拼出來的是錯的頁面。
const getPageUrl = (song: FoliumSourceSong): string | null => {
    const songmid = dataText(song.data, 'songMid') || song.lyricIds?.qq || '';
    return songmid ? `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(songmid)}` : null;
};

/** The source of the manifest's `sources[0]` (id `qq`). */
export const createQqSource = (): FoliumSourceDef => ({
    id: 'qq',
    // The full name stays as the built-in provider wrote it, in every language; the short one is the mod's own.
    displayName: 'QQ Music',
    shortName: qqTextKey('name.short'),
    mark: { letter: 'Q', color: '#16a34a' },
    getAvailability,
    describeFailure: describeQqFailure,
    capabilities: {
        // Searching needs no account, but the federated search lists a source with sign-in only once signed in,
        // as it did the built-in provider (crossSource.ts: a platform with auth and no declaration).
        'search@1': {
            access: 'account',
            searchSongs: (query, limit, offset) => searchQqSongs(query, limit, offset),
            searchAlbums: (query, limit, offset) => searchQqCollections('album', query, limit, offset),
            searchPlaylists: (query, limit, offset) => searchQqCollections('playlist', query, limit, offset),
        },
        'songs@1': {
            // Local songs get online details from QQ (the metadata match), as from the built-in provider.
            metadataMatch: true,
            getSong: id => getQqSongDetailById(id),
            getSongs: ids => getQqSongDetails(ids),
            songsPerRequest: QQ_SONG_DETAILS_PER_REQUEST,
            getAvailability: qqSongAvailability,
            getReplacement: getQqSongReplacement,
            getPageUrl,
        },
        'playback.audio@1': {
            getAudioSource,
        },
        'lyrics@1': {
            // A lyric source of other songs too (the match windows, the automatic pick), under its full name.
            crossSource: { name: qqTextKey('name.lyrics') },
            getLyrics,
            getSearchAlias: song => getQqLyricSearchAlias(song),
            getArtistAliases: songs => getQqArtistAliases(songs),
        },
        'auth@1': {
            getLoginTexts: () => ({
                // 和 caseNotes 一樣，到視窗真的要顯示時才看這一次登入解析出的方式：只給 QQ 音樂 App 掃碼時說三種 App 都能掃，
                // 選擇器裡有三種方式時說明也說三種。
                get title() {
                    return qqTextKey(loginShape().appOnly ? 'login.titleAppScan' : 'login.title');
                },
                get note() {
                    const shape = loginShape();
                    if (shape.appOnly) return qqTextKey('login.noteAppScan');
                    return qqTextKey(shape.offersQqMusic ? 'login.noteWithApp' : 'login.note');
                },
                // 視窗每次畫失敗時都來讀：掃錯 App 那一句照這一次登入解析出的方式說，賬號本身的問題照最後一次檢查失敗說。
                get caseNotes() {
                    const accountNote = qqWebSignInUnconfigured() ? 'login.case.webNotConfigured' : qqAccountHintNote(lastAccountHintKey);
                    return {
                        'local-service-unavailable': qqTextKey('login.case.restart'),
                        // 登入裝置滿了要去哪裡清：QQ 音樂 App 的設定最下面「裝置管理」。共用那一句只說在手機上退出。
                        'device-limit': qqTextKey('login.case.deviceLimit'),
                        // 掃錯 App 時說怎麼改：後端提供 QQ 音樂 App 掃碼就請用的人改選它，沒有就只能用手機 QQ 掃。
                        // 文字在登入開始、通道還沒問到時就拿走了，所以到視窗真的要顯示時才看。
                        'wrong-scan-app': qqTextKey(loginShape().offersQqMusic ? 'login.case.wrongScanApp' : 'login.case.wrongScanAppMobileOnly'),
                        // 賬號被封、受限、繫結有問題時說怎麼回事、該做什麼（qqLoginFailure.ts）；別的拒絕用共用那一句。
                        ...(accountNote ? { refused: qqTextKey(accountNote) } : {}),
                    };
                },
            }),
            getLoginStatus,
            logout,
            // The session this page keeps for the backend goes the same way.
            signInRanOut: logout,
            showsKeptAccountAtStart: true,
            getLoginMethods,
            resolveLoginMethods,
            // 沒拿到 key 或圖片就在那一步失敗：空 key 只會換來後端的 400，空圖片會讓登入視窗一直轉圈。
            async startLogin(methodId) {
                if (qqWebSignInUnconfigured()) throw qqError('unsupported', QQ_WEB_SIGN_IN_UNCONFIGURED);
                qrKeyRequestedAt = Date.now();
                lastAccountHintKey = null;
                const channel = resolveQrLoginMethodId(methodId);
                const response = await requestQq<any>('login_qr_key', { channel });
                const key = String(response?.data?.unikey || '');
                if (key.trim()) {
                    lastQrLogin = { key, channel };
                    return key;
                }
                throw qqError('invalid-response', 'QQMusicApi login_qr_key returned no key', response);
            },
            async createQr(key) {
                const response = await requestQq<any>('login_qr_create', { key });
                const image = String(response?.data?.qrimg || '');
                if (image.trim()) return image;
                throw qqError('invalid-response', 'QQMusicApi login_qr_create returned no image', response);
            },
            checkLogin,
            describeLoginFailure: describeQqLoginFailure,
            getLoginDiagnostics: () => collectQqLoginDiagnostics({
                hasSession: hasQqSession(),
                channels: declaredChannels,
                shownMethods: shownLoginMethodIds(),
                lastAccountCheck: lastLoginStatusCheck,
            }),
            canRunLoginSelfCheck: canRunQqSelfCheck,
            runLoginSelfCheck: runQqSelfCheck,
            getLoginTtlMs: () => QQ_QR_TTL_MS,
            async cancelLogin(key) {
                // 後端對未知 key 也回 200，所以失敗只可能是網路層。呼叫方在關窗時 fire-and-forget，
                // 丟擲去只會讓 UI 卡在一個使用者無從處理的錯誤上，而殘留會話最遲 3 分鐘後自己過期。
                await requestQq('login_qr_cancel', { key }).catch((error) => {
                    console.warn('[QQProvider] qr-cancel:failed', error);
                });
            },
        },
        'library@1': {
            getUserPlaylists,
            getUserAlbums,
            getLikedSongIds,
            getLikedSongCount,
            areSongsLiked: ids => areQqSongsLiked(ids),
            getCloudCollection: user => getQqCloudCollection(user),
            getListeningRankCollections: user => getQqListeningRankCollections(user),
        },
        'catalog@1': {
            // 只要拿得到 songmid 就補得回 mid，所以能否導航等同於這首歌是不是 QQ 的歌。
            canResolveSongCatalogRefs: song => Boolean(qqSongMidOf(song)),
            resolveSongCatalogRefs: resolveQqSongCatalogRefs,
            getPlaylistTracks,
            getPlaylistDetail,
            getCloudTracks: (limit, offset) => getQqCloudTracks(limit, offset),
            getListeningRankTracks: (range, limit, offset) => getQqListeningRankTracks(range, limit, offset),
            getAlbumDetail,
            getAlbumTracks,
            getArtistDetail,
            getArtistSongs,
            getArtistAlbums,
            getSubscriptionStatus: (type, id) => getQqSubscriptionStatus(type, id),
        },
        'recommendations@1': qqRecommendations,
        // 每個音源一份探索頁的記憶（交過什麼、輪到哪裡）。
        'explore@1': createQqExplore(),
        'mutations@1': qqMutations,
        'covers@1': qqCovers,
    },
});
