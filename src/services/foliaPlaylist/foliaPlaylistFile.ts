import type { LocalSong, SongResult, UnifiedSong } from '../../types';
import type { FoliaPlaylist, FoliaPlaylistEntry, FoliaPlaylistOrigin } from '../../types/foliaPlaylist';
import type { JsonValue } from '../../types/onlineMusic';
import type { FoliaEntryAvailability, FoliaEntryAvailabilityDeps } from '../../library/core/foliaPlaylist/foliaPlaylist.contract';
import { resolveFoliaEntryAvailability } from '../../library/core/foliaPlaylist/foliaPlaylistAvailability';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { getFoliaEntryLocalSongId } from '../../utils/foliaPlaylistEntries';
import { buildLocalEntry, buildLocalEntrySong } from './foliaPlaylistRows';
import { normalizeM3uPath } from './foliaPlaylistM3u';

// src/services/foliaPlaylist/foliaPlaylistFile.ts
// Folia 聚合歌單的 JSON 檔案（一張歌單一個檔案）：寫出去的形狀、讀回來時的校驗、本地歌怎麼重新認、讀入前的預覽。
// 全是純函式，不碰資料庫、不碰 DOM；下載與讀檔案在 foliaPlaylistFileIo.ts。格式的說明在 docs/folia-playlist-file.md。
//
// 檔案是不可信的資料。讀的時候：
// - 先看大小、條目數的上限，再逐欄位校驗；歌的快照是照白名單重新拼出來的，檔案裡多出來的欄位一律不要；
// - 條目的 key 不信檔案寫的，從拼出來的歌重新算；線上歌的 id 和它的來源說的不是同一首的，這一條不收；
// - 出處（原來是哪家的哪張歌單）是檔案說的：讀進來的出處帶著 fromFile 記號，第一次「從原歌單更新」前要使用者確認；
// - 地址只認公開的 http / https 封面（查詢串裡像憑據的、指向本機或內網的不要）；別的地址、帶憑據的東西既不寫出去也不讀進來；
// - 本地歌只憑路徑、檔名、大小、時長去曲庫裡找同一個檔案，找不到就不匯入（不按歌名歌手猜）。

export const FOLIA_PLAYLIST_FILE_FORMAT = 'folia-playlist';
export const FOLIA_PLAYLIST_FILE_VERSION = 1;
export const FOLIA_PLAYLIST_FILE_EXTENSION = '.folia-playlist.json';
/** 讀入的上限：檔案大小與條目數。 */
export const FOLIA_PLAYLIST_FILE_MAX_BYTES = 32 * 1024 * 1024;
export const FOLIA_PLAYLIST_FILE_MAX_ENTRIES = 20_000;
/** 音源自己的資料（sourceRef.providerData）序列化後最多這麼長；數值跟音源契約裡的上限（sourceDtos.ts）一樣，那邊改了這裡跟著改。 */
const SOURCE_DATA_MAX_CHARS = 16_384;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
// 控制字元與改變顯示方向的字元不要：它們進了歌名、歌單名只會把介面弄亂。
const UNPRINTABLE = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;
const HAS_UNPRINTABLE = /[\p{Cc}‪-‮⁦-⁩]/u;
const clip = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(UNPRINTABLE, '').slice(0, max) : '');
const finite = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const timestamp = (value: unknown): number => {
    const number = finite(value);
    // Date 裝得下的最大值以外的不是時間。
    return number !== undefined && number > 0 && number <= 8.64e15 ? Math.floor(number) : 0;
};
/** 時長的上限（七天）：再長的不是一首歌的時長。 */
const MAX_DURATION_MS = 7 * 24 * 3600 * 1000;
const mediaIdOf = (value: unknown): string | number | undefined => {
    if (typeof value === 'string') return value.length > 0 && value.length <= 256 && !HAS_UNPRINTABLE.test(value) ? value : undefined;
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
};
// 鍵名是憑據的：音源自己的資料裡整項不要，封面地址的查詢串裡有它就不要這個地址。
// 不按「鍵名裡含某幾個字母」猜（那樣 designId、signal、author 這類也會中）：鍵名先按寫法拆成詞
// （駝峰、下劃線、連字元、點），再對著下面幾張明確的表認。規則寫在 docs/folia-playlist-file.md。
// 十家內建音源的歌附帶資料裡實際用到的鍵逐個對過（test/unit/services/foliaPlaylist/foliaPlaylistFile.test.ts
// 裡有清單）：除了一家的 freeSign（上游發的簽名，是不是跟賬號繫結不清楚，按簽名處理、不帶），沒有一個會被刪。
// 拆出來的詞等於其中一個就算。
const CREDENTIAL_WORDS = new Set([
    'password', 'passwd', 'pwd', 'passphrase', 'passcode', 'credential', 'credentials', 'auth', 'authkey',
    'authorization', 'authorisation', 'bearer', 'jwt', 'apikey', 'apikeys', 'csrf', 'xsrf', 'fsig', 'signature',
]);
// 詞裡含有其中一個就算（musictokenv2、usercookies、clientsecrets、PHPSESSID 這類連寫的也認得出）。
const CREDENTIAL_PARTS = ['token', 'cookie', 'secret', 'sessionid', 'sessid', 'password', 'passwd', 'credential', 'apikey', 'authorization', 'authorisation', 'signature'];
// 相鄰兩個詞合起來才算的（passWord、api_keys、privateKey、accessKey）。
const CREDENTIAL_PAIRS: ReadonlyArray<[string, ReadonlySet<string>]> = [
    ['pass', new Set(['word', 'phrase', 'code'])],
    ['api', new Set(['key', 'keys'])],
    ['private', new Set(['key', 'keys'])],
    ['access', new Set(['key', 'keys'])],
    ['secret', new Set(['key', 'keys'])],
];
// 以 session 開頭或結尾的詞算；這兩個英文詞只是碰巧以它結尾。
const NOT_SESSION = new Set(['obsession', 'possession']);
// sign、sig 只在是鍵名的最後一個詞時算（freeSign、md5Sign、sign）：signIn、signUpDate、signType 不是簽名。
const SIGN_WORDS = new Set(['sign', 'sig']);
const keyWords = (key: string): string[] => key
    // OAuth 是一個詞，不拆成 O + Auth。
    .replace(/OAuth/g, 'Oauth')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(word => word.toLowerCase());
/** 這個鍵名（或查詢串裡的引數名）是不是憑據。 */
export const isCredentialKeyName = (key: string): boolean => {
    const words = keyWords(key);
    return words.some((word, index) => (
        CREDENTIAL_WORDS.has(word)
        || CREDENTIAL_PARTS.some(part => word.includes(part))
        || ((word.startsWith('session') || word.endsWith('session')) && !NOT_SESSION.has(word))
        || (SIGN_WORDS.has(word) && index === words.length - 1)
        || CREDENTIAL_PAIRS.some(([first, seconds]) => word === first && seconds.has(words[index + 1] ?? ''))
    ));
};
const PRIVATE_HOST = /^(localhost|.*\.(local|lan|internal|home\.arpa)|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|169\.254\..*|0\.0\.0\.0|\[.*\])$/i;
/**
 * 能進檔案、也能從檔案裡讀進來的封面地址：http / https，主機不是本機或內網（讀進來的地址介面會自動去取圖），
 * 查詢串裡沒有像憑據的鍵（自建伺服器的封面常帶 api_key，Subsonic 一類帶 u + t / p）。
 */
const coverUrlOf = (value: unknown): string | undefined => {
    const text = typeof value === 'string' && value.length <= 2048 ? value : '';
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(text)) return undefined;
    try {
        const url = new URL(text);
        if (url.username || url.password || PRIVATE_HOST.test(url.hostname)) return undefined;
        const keys = [...url.searchParams.keys()];
        if (keys.some(isCredentialKeyName)) return undefined;
        if (keys.includes('u') && (keys.includes('t') || keys.includes('p'))) return undefined;
        return text;
    } catch {
        return undefined;
    }
};
const SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const ITEM_KIND = /^[A-Za-z0-9._-]{1,64}$/;
const ENTRY_KEY = /^(online|navidrome|local):.{1,640}$/s;
const CATALOG_KINDS = new Set(['album', 'artist', 'playlist']);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// ---- 寫出去 ----

/** 檔案裡一條本地歌帶的、用來在另一臺機器的曲庫裡重新找到同一個檔案的東西。 */
export type FoliaFileLocalHint = {
    /** 匯入時的相對路徑（含匯入的那個資料夾的名字），用 `/` 分隔。 */
    path?: string;
    fileName?: string;
    fileSize?: number;
    durationMs?: number;
};

// 地址裡可能帶著令牌（查詢串、片段；相對地址帶查詢串的也算），或者只在這臺機器上有意義（blob、data、file）：不寫出去。
const isCarryingUrl = (value: string): boolean => (
    /^(blob|data|file|filesystem):/i.test(value) || (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && /[?#]/.test(value)) || /\?[^\s?]*=/.test(value)
);

const cleanSourceData = (value: unknown, depth = 0): JsonValue | undefined => {
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value === 'string') return isCarryingUrl(value) ? undefined : value;
    if (depth >= 6) return undefined;
    if (Array.isArray(value)) {
        return value.slice(0, 256).flatMap((item) => {
            const cleaned = cleanSourceData(item, depth + 1);
            return cleaned === undefined ? [] : [cleaned];
        });
    }
    if (!isRecord(value)) return undefined;
    const out: Record<string, JsonValue> = {};
    for (const [key, item] of Object.entries(value)) {
        if (UNSAFE_KEYS.has(key) || key.length > 128 || isCredentialKeyName(key)) continue;
        const cleaned = cleanSourceData(item, depth + 1);
        if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
};

const sourceDataOf = (value: unknown): Record<string, JsonValue> | undefined => {
    const cleaned = cleanSourceData(value);
    if (!isRecord(cleaned) || Object.keys(cleaned).length === 0) return undefined;
    return JSON.stringify(cleaned).length <= SOURCE_DATA_MAX_CHARS ? cleaned : undefined;
};

const catalogRefOf = (value: unknown, sourceId: string): UnifiedSong['album']['catalogRef'] | undefined => {
    if (!isRecord(value) || value.providerId !== sourceId || typeof value.kind !== 'string' || !CATALOG_KINDS.has(value.kind)) return undefined;
    const id = mediaIdOf(value.id);
    return id === undefined ? undefined : { providerId: sourceId, kind: value.kind as 'album' | 'artist' | 'playlist', id };
};

const textList = (value: unknown): string[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const list = value.map(item => clip(item, 300)).filter(Boolean).slice(0, 16);
    return list.length > 0 ? list : undefined;
};

/**
 * 一首歌照白名單重新拼一遍：顯示用的欄位（歌名、歌手、專輯、封面、時長……）。寫出去和讀進來都過這一道。
 * `sourceId` 給了（線上歌）：專輯、歌手能開啟的頁面只認這個音源自己的。封面只留 http / https 的。
 */
const displayFieldsOf = (song: Json, sourceId: string | null, keepCover: boolean): Pick<SongResult, 'name' | 'artists' | 'album' | 'durationMs'> & Partial<SongResult> => {
    const album = isRecord(song.album) ? song.album : {};
    const coverUrl = keepCover ? coverUrlOf(album.coverUrl) : undefined;
    const albumRef = sourceId ? catalogRefOf(album.catalogRef, sourceId) : undefined;
    const artists = (Array.isArray(song.artists) ? song.artists : []).slice(0, 64).flatMap((artist: unknown) => {
        if (!isRecord(artist)) return [];
        const name = clip(artist.name, 300);
        if (!name) return [];
        const ref = sourceId ? catalogRefOf(artist.catalogRef, sourceId) : undefined;
        return [{ id: mediaIdOf(artist.id) ?? 0, name, ...(ref ? { catalogRef: ref } : {}) }];
    });
    const aliases = textList(song.aliases);
    const translatedNames = textList(song.translatedNames);
    const durationMs = finite(song.durationMs);
    return {
        name: clip(song.name, 500),
        artists,
        album: {
            id: mediaIdOf(album.id) ?? 0,
            name: clip(album.name, 500),
            ...(coverUrl ? { coverUrl } : {}),
            ...(albumRef ? { catalogRef: albumRef } : {}),
        },
        durationMs: durationMs !== undefined && durationMs > 0 && durationMs <= MAX_DURATION_MS ? Math.round(durationMs) : 0,
        ...(aliases ? { aliases } : {}),
        ...(translatedNames ? { translatedNames } : {}),
        ...(song.isPureMusic === true ? { isPureMusic: true } : {}),
        ...(song.isVideo === true ? { isVideo: true } : {}),
        ...(typeof song.itemKind === 'string' && ITEM_KIND.test(song.itemKind) ? { itemKind: song.itemKind } : {}),
    };
};

/** 線上歌：白名單欄位加上它的來源（音源 id、歌的 id、音源自己的資料）。不成樣子回 null。 */
const onlineSongOf = (song: Json): UnifiedSong | null => {
    const ref = isRecord(song.sourceRef) ? song.sourceRef : null;
    if (!ref || ref.kind !== 'online' || typeof ref.providerId !== 'string' || !SOURCE_ID.test(ref.providerId)) return null;
    const mediaId = typeof ref.mediaId === 'string' ? ref.mediaId : '';
    if (!mediaId || mediaId.length > 512 || HAS_UNPRINTABLE.test(mediaId)) return null;
    const fields = displayFieldsOf(song, ref.providerId, true);
    if (!fields.name) return null;
    const variant = clip(ref.variant, 64);
    const providerData = sourceDataOf(ref.providerData);
    return {
        id: mediaIdOf(song.id) ?? mediaId,
        ...fields,
        sourceRef: {
            kind: 'online',
            providerId: ref.providerId,
            mediaId,
            ...(variant ? { variant } : {}),
            ...(providerData ? { providerData } : {}),
        },
    };
};

/**
 * 讀進來的線上歌，它的 id 和來源（sourceRef.mediaId）說的是不是同一首。歌單按 mediaId 認歌、去重、播放，宿主裡別的
 * 地方（給別的模組看的 id 等）用的是歌的 id：兩樣對不上的條目，顯示的和實際拿去用的可以是兩首歌。
 * 對得上的只有兩種：id 就是 mediaId；或者 id 是音源自己的資料（providerData 最外層）裡寫著的另一個 id——
 * 有的音源給歌兩個 id（公開契約的 publicId：播放用的那個作 mediaId，另一個留作歌的 id，並且也放在它自己的資料裡）。
 * 檔案裡沒寫 id、或 id 不成樣子的，用 mediaId 當 id，不算對不上。
 * 這擋的是 id 指向一首附帶資料里根本沒提的歌（手改出來的、別的工具拼錯的）；附帶資料本身也是檔案寫的，
 * 有意連它一起改的檔案這裡分不出來，那要靠音源自己核對。
 */
const onlineIdAgrees = (rawId: unknown, song: UnifiedSong): boolean => {
    const id = mediaIdOf(rawId);
    const ref = song.sourceRef;
    if (id === undefined || ref.kind !== 'online' || String(id) === ref.mediaId) return true;
    return Object.values(ref.providerData ?? {}).some(value => (
        (typeof value === 'string' || typeof value === 'number') && String(value) === String(id)
    ));
};

/** Navidrome 的歌在檔案裡的樣子：沒有任何地址（它們帶著賬號的令牌），封面只留圖的 id。 */
export type FoliaFileNavidromeSong = {
    id: string;
    albumId?: string;
    artistId?: string;
    path?: string;
    suffix?: string;
    contentType?: string;
    bitRate?: number;
    bitDepth?: number;
    samplingRate?: number;
    channelCount?: number;
    coverArtId?: string;
};

const coverArtIdOf = (url: unknown): string | undefined => {
    if (typeof url !== 'string') return undefined;
    try {
        return clip(new URL(url).searchParams.get('id'), 256) || undefined;
    } catch {
        return undefined;
    }
};

const navidromeFieldsOf = (data: Json, id: string, coverArtId: string | undefined): FoliaFileNavidromeSong => {
    const text = (key: string, max = 256) => clip(data[key], max) || undefined;
    const number = (key: string) => {
        const value = finite(data[key]);
        return value !== undefined && value >= 0 ? value : undefined;
    };
    const fields: FoliaFileNavidromeSong = {
        id,
        albumId: text('albumId'),
        artistId: text('artistId'),
        path: text('path', 1024),
        suffix: text('suffix', 16),
        contentType: text('contentType', 64),
        bitRate: number('bitRate'),
        bitDepth: number('bitDepth'),
        samplingRate: number('samplingRate'),
        channelCount: number('channelCount'),
        coverArtId,
    };
    return Object.fromEntries(Object.entries(fields).filter((pair: [string, unknown]) => pair[1] !== undefined)) as FoliaFileNavidromeSong;
};

const localHintOf = (song: LocalSong): FoliaFileLocalHint => {
    const path = normalizeM3uPath(song.filePath) ?? undefined;
    return {
        ...(path ? { path: path.slice(0, 1024) } : {}),
        ...(song.fileName ? { fileName: song.fileName.slice(0, 512) } : {}),
        ...(Number.isFinite(song.fileSize) && song.fileSize > 0 ? { fileSize: song.fileSize } : {}),
        ...(Number.isFinite(song.duration) && song.duration > 0 ? { durationMs: Math.round(song.duration) } : {}),
    };
};

/**
 * 一首歌寫進 Folia 檔案的樣子（歌單檔案的條目、時刻檔案裡的歌共用）：`source` 加上 `song`，本地歌另帶 `local`（認迴文件的線索），
 * Navidrome 的另帶 `navidrome`。`key` 是它在歌單或時刻裡的 key（本地歌按它找曲庫裡的記錄）。
 * 寫不出來的回 null：曲庫裡找不到的本地歌（沒有能讓別處認回它的東西），認不出來源的歌。
 */
export const writeFoliaFileSong = (
    { key, song }: { key: string; song: SongResult },
    localSongsById: ReadonlyMap<string, LocalSong>,
): ({ source: 'online' | 'navidrome' | 'local' } & Json) | null => {
    const raw = song as unknown as Json;
    const localSongId = getFoliaEntryLocalSongId({ key });
    if (localSongId !== null) {
        const localSong = localSongsById.get(localSongId);
        if (!localSong) return null;
        // 顯示用的欄位取曲庫此刻的記錄（存著的快照只是引用）。
        const display = displayFieldsOf(buildLocalEntry(localSong, 0).song as unknown as Json, null, false);
        return { source: 'local', song: display, local: localHintOf(localSong) };
    }
    const ref = getPlaybackSourceRef(song);
    if (ref.kind === 'navidrome' && ref.mediaId) {
        const data = isRecord(raw.navidromeData) ? raw.navidromeData : {};
        const album = isRecord(raw.album) ? raw.album : {};
        const coverArtId = coverArtIdOf(data.coverArtUrl) ?? coverArtIdOf(album.coverUrl);
        return { source: 'navidrome', song: displayFieldsOf(raw, null, false), navidrome: navidromeFieldsOf(data, ref.mediaId, coverArtId) };
    }
    const online = ref.kind === 'online' ? onlineSongOf({ ...raw, sourceRef: ref }) : null;
    return online ? { source: 'online', song: online } : null;
};

export interface FoliaPlaylistFileExport {
    content: string;
    /** 寫進檔案的條目數。 */
    exportedCount: number;
    /** 沒寫進去的：曲庫裡找不到的本地歌（沒有能讓別處認回它的東西），和認不出來源的條目。 */
    skippedCount: number;
}

/**
 * 一張歌單寫成 JSON 檔案的內容。本地歌帶上重新認回它的線索（路徑、檔名、大小、時長）；線上歌帶快照和它的來源；
 * Navidrome 的歌不帶任何地址。自定義封面的圖片不進檔案。`name` 給了就用它（「我喜歡的音樂」存的名字不是給人看的）。
 */
export const serializeFoliaPlaylistFile = (
    playlist: FoliaPlaylist,
    localSongs: readonly LocalSong[],
    options: { name?: string; now?: number } = {},
): FoliaPlaylistFileExport => {
    const songsById = new Map(localSongs.map(song => [song.id, song]));
    let skippedCount = 0;
    const entries = playlist.entries.flatMap((entry): Json[] => {
        const common = {
            addedAt: timestamp(entry.addedAt),
            ...(typeof entry.originalKey === 'string' && ENTRY_KEY.test(entry.originalKey) ? { originalKey: entry.originalKey } : {}),
            ...(entry.fromOrigin === true ? { fromOrigin: true } : {}),
        };
        const written = writeFoliaFileSong(entry, songsById);
        if (!written) {
            skippedCount += 1;
            return [];
        }
        const { source, ...rest } = written;
        return [{ source, ...common, ...rest }];
    });
    const origin = playlist.origin;
    // 原歌單在音源那邊的附帶資料（origin.collectionData）不寫：裡面有只對匯出者的賬號有意義的目錄號、主人 id，
    // 而且音源讀歌單時會按它選走哪條路——讀的人確認的是「哪家的哪張歌單」，不該再被一份看不見的資料改道。
    const file = {
        format: FOLIA_PLAYLIST_FILE_FORMAT,
        version: FOLIA_PLAYLIST_FILE_VERSION,
        exportedAt: options.now ?? Date.now(),
        playlist: {
            name: (options.name ?? playlist.name).slice(0, 200),
            ...(playlist.isFavorite ? { favorite: true } : {}),
            createdAt: timestamp(playlist.createdAt),
            ...(origin ? {
                origin: {
                    sourceId: origin.sourceId,
                    collectionId: origin.collectionId,
                    name: origin.name,
                    savedAt: timestamp(origin.savedAt),
                    ...(origin.playVia ? { playVia: origin.playVia } : {}),
                    ...(origin.refreshedAt ? { refreshedAt: timestamp(origin.refreshedAt) } : {}),
                    ...(origin.collectionType === 'album' ? { collectionType: 'album' } : {}),
                },
            } : {}),
            entries,
        },
    };
    return { content: `${JSON.stringify(file, null, 1)}\n`, exportedCount: entries.length, skippedCount };
};

// ---- 讀回來 ----

/** 檔案裡讀出來的一首歌（歌單檔案的條目、時刻檔案裡的歌共用）。 */
export type FoliaFileSong =
    | { source: 'online'; song: UnifiedSong }
    | { source: 'navidrome'; song: SongResult; navidrome: FoliaFileNavidromeSong }
    | { source: 'local'; title: string; local: FoliaFileLocalHint };

type EntryCommon = { addedAt: number; fromOrigin?: true };
export type FoliaPlaylistFileEntry =
    | (Extract<FoliaFileSong, { source: 'online' }> & EntryCommon & { originalKey?: string })
    | (Extract<FoliaFileSong, { source: 'navidrome' }> & EntryCommon & { originalKey?: string })
    | (Extract<FoliaFileSong, { source: 'local' }> & EntryCommon);

export interface ParsedFoliaPlaylistFile {
    name: string;
    /** 匯出的是「我喜歡的音樂」。 */
    favorite: boolean;
    origin?: FoliaPlaylistOrigin;
    entries: FoliaPlaylistFileEntry[];
    /** 檔案裡不成樣子、被丟掉的條目數（不含下面那種）。 */
    invalidCount: number;
    /** 線上歌的 id 和它的來源說的不是同一首、因此沒收的條目數。 */
    mismatchedIdCount: number;
}

export type FoliaPlaylistFileError =
    /** 不是 JSON。 */
    | 'not-json'
    /** 是 JSON，但不是 Folia 歌單檔案。 */
    | 'not-folia-playlist'
    /** 更新的版本寫的，這一版讀不了。 */
    | 'newer-version'
    /** 標著是 Folia 歌單檔案，內容卻不對。 */
    | 'damaged'
    /** 檔案或條目數超過上限。 */
    | 'too-large';

export type FoliaPlaylistFileParse =
    | { ok: true; file: ParsedFoliaPlaylistFile }
    | { ok: false; error: FoliaPlaylistFileError };

const originOf = (value: unknown): FoliaPlaylistOrigin | undefined => {
    if (!isRecord(value)) return undefined;
    // Navidrome 的出處寫的是 'navidrome'，也過得了這個樣子。
    if (typeof value.sourceId !== 'string' || !SOURCE_ID.test(value.sourceId) || value.sourceId === 'local') return undefined;
    const collectionId = clip(value.collectionId, 512);
    if (!collectionId || collectionId !== value.collectionId) return undefined;
    const playVia = typeof value.playVia === 'string' && SOURCE_ID.test(value.playVia) ? value.playVia : undefined;
    const refreshedAt = timestamp(value.refreshedAt);
    // 檔案裡的 collectionData 不讀（見寫出去那一側的說明）：出處只有音源 id、歌單 id、是歌單還是專輯。
    return {
        sourceId: value.sourceId,
        collectionId,
        name: clip(value.name, 200),
        savedAt: timestamp(value.savedAt),
        ...(playVia ? { playVia } : {}),
        ...(refreshedAt ? { refreshedAt } : {}),
        ...(value.collectionType === 'album' ? { collectionType: 'album' as const } : {}),
        // 這個出處是檔案說的。記號在這裡加、不從檔案裡讀（檔案裡寫了 fromFile、confirmedAt 也不認），
        // 所以檔案沒法把自己說成「已經確認過」。
        fromFile: true,
    };
};

const localHintFrom = (value: unknown): FoliaFileLocalHint | null => {
    if (!isRecord(value)) return null;
    const path = typeof value.path === 'string' ? normalizeM3uPath(value.path.slice(0, 1024)) : null;
    const fileName = clip(value.fileName, 512);
    const fileSize = finite(value.fileSize);
    const durationMs = finite(value.durationMs);
    if (!path && !fileName) return null;
    return {
        ...(path ? { path } : {}),
        ...(fileName ? { fileName } : {}),
        ...(fileSize !== undefined && fileSize > 0 ? { fileSize } : {}),
        ...(durationMs !== undefined && durationMs > 0 ? { durationMs } : {}),
    };
};

/**
 * 讀檔案裡的一首歌（`source`、`song`，加上 `local` 或 `navidrome`）。不成樣子回 null；線上歌的 id 和它的來源說的
 * 不是同一首，回 'mismatched-id'。歌單檔案的條目、時刻檔案裡的歌都走這一道。
 */
export const readFoliaFileSong = (value: unknown): FoliaFileSong | 'mismatched-id' | null => {
    if (!isRecord(value) || !isRecord(value.song)) return null;
    if (value.source === 'online') {
        const song = onlineSongOf(value.song);
        if (!song) return null;
        if (!onlineIdAgrees(value.song.id, song)) return 'mismatched-id';
        return { source: 'online', song };
    }
    if (value.source === 'navidrome') {
        const data = isRecord(value.navidrome) ? value.navidrome : null;
        const id = data ? clip(data.id, 256) : '';
        if (!data || !id || id !== data.id) return null;
        const fields = displayFieldsOf(value.song, null, false);
        if (!fields.name) return null;
        const coverArtId = clip(data.coverArtId, 256) || undefined;
        return { source: 'navidrome', song: { id, ...fields }, navidrome: navidromeFieldsOf(data, id, coverArtId) };
    }
    if (value.source === 'local') {
        const local = localHintFrom(value.local);
        return local ? { source: 'local', title: clip(value.song.name, 500), local } : null;
    }
    return null;
};

const entryOf = (value: unknown): FoliaPlaylistFileEntry | 'mismatched-id' | null => {
    const song = readFoliaFileSong(value);
    if (!song || song === 'mismatched-id') return song;
    // 讀得出歌，value 就是一個物件。
    const record = value as Json;
    const common: EntryCommon = {
        addedAt: timestamp(record.addedAt),
        ...(record.fromOrigin === true ? { fromOrigin: true as const } : {}),
    };
    if (song.source === 'local') return { ...song, ...common };
    const originalKey = typeof record.originalKey === 'string' && ENTRY_KEY.test(record.originalKey) ? record.originalKey : undefined;
    return { ...song, ...common, ...(originalKey ? { originalKey } : {}) };
};

/** 讀一個 JSON 歌單檔案的內容。什麼都不寫；不對的地方照實說是哪一種。 */
export const parseFoliaPlaylistFile = (text: string): FoliaPlaylistFileParse => {
    if (text.length > FOLIA_PLAYLIST_FILE_MAX_BYTES) return { ok: false, error: 'too-large' };
    let data: unknown;
    try {
        data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
        return { ok: false, error: 'not-json' };
    }
    if (!isRecord(data) || data.format !== FOLIA_PLAYLIST_FILE_FORMAT) return { ok: false, error: 'not-folia-playlist' };
    const version = finite(data.version);
    if (version === undefined || version < 1 || !Number.isInteger(version)) return { ok: false, error: 'damaged' };
    if (version > FOLIA_PLAYLIST_FILE_VERSION) return { ok: false, error: 'newer-version' };
    const playlist = data.playlist;
    if (!isRecord(playlist) || !Array.isArray(playlist.entries)) return { ok: false, error: 'damaged' };
    if (playlist.entries.length > FOLIA_PLAYLIST_FILE_MAX_ENTRIES) return { ok: false, error: 'too-large' };

    const entries: FoliaPlaylistFileEntry[] = [];
    let invalidCount = 0;
    let mismatchedIdCount = 0;
    for (const raw of playlist.entries as unknown[]) {
        const entry = entryOf(raw);
        if (entry === 'mismatched-id') mismatchedIdCount += 1;
        else if (entry) entries.push(entry);
        else invalidCount += 1;
    }
    const origin = originOf(playlist.origin);
    return {
        ok: true,
        file: {
            name: clip(typeof playlist.name === 'string' ? playlist.name.trim() : '', 200),
            favorite: playlist.favorite === true,
            ...(origin ? { origin } : {}),
            entries,
            invalidCount,
            mismatchedIdCount,
        },
    };
};

/** 一個歌單檔案是哪種格式，只看內容：M3U 有它的標記行，或者每一行都像一條路徑；不是 M3U 而以 `{` 開頭的當 JSON。 */
export const detectPlaylistFileFormat = (text: string): 'json' | 'm3u' | 'unknown' => {
    const body = text.replace(/^\uFEFF/, '').trimStart();
    if (!body) return 'unknown';
    // 二進位制：不是歌單。
    if (body.slice(0, 4096).includes('\u0000')) return 'unknown';
    // 先按 M3U 認（資料夾名以 `{`、`[` 開頭的路徑也是路徑），認不成再看是不是 JSON。
    const lines = body.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.some(line => /^#(EXTM3U|EXTINF:|PLAYLIST:)/i.test(line))) return 'm3u';
    const paths = lines.filter(line => !line.startsWith('#'));
    if (paths.length > 0 && paths.every(line => line.length <= 2048 && /\.[A-Za-z0-9]{2,5}$/.test(line))) return 'm3u';
    return body.startsWith('{') ? 'json' : 'unknown';
};

// ---- 本地歌重新認 ----

export interface FoliaLocalMatchIndex {
    byPath: Map<string, LocalSong[]>;
    byRelativePath: Map<string, LocalSong[]>;
    byFileName: Map<string, LocalSong[]>;
}

const push = (map: Map<string, LocalSong[]>, key: string, song: LocalSong) => {
    const list = map.get(key);
    if (list) list.push(song);
    else map.set(key, [song]);
};
const withoutRoot = (path: string): string => {
    const at = path.indexOf('/');
    return at >= 0 ? path.slice(at + 1) : path;
};

export const buildFoliaLocalMatchIndex = (localSongs: readonly LocalSong[]): FoliaLocalMatchIndex => {
    const index: FoliaLocalMatchIndex = { byPath: new Map(), byRelativePath: new Map(), byFileName: new Map() };
    for (const song of localSongs) {
        const path = normalizeM3uPath(song.filePath)?.toLocaleLowerCase();
        if (path) {
            push(index.byPath, path, song);
            push(index.byRelativePath, withoutRoot(path), song);
        }
        const fileName = (song.fileName || path?.split('/').pop() || '').toLocaleLowerCase();
        if (fileName) push(index.byFileName, fileName, song);
    }
    return index;
};

/** 時長差在這以內算同一個檔案（不同的解碼器量出來的時長會差一點）。 */
const DURATION_TOLERANCE_MS = 1500;

// 候選裡只剩一首才算認出來。路徑對上的（requireEvidence 為 false）只有一首就認——除非線索裡大小和時長都有、
// 而這一首兩樣都對不上（同一個路徑上放的是另一個檔案）；不止一首、或只是檔名對上時，
// 要檔案大小或時長作證：兩樣都對得上的優先，否則對得上其中一樣的，唯一才認。
const single = (candidates: readonly LocalSong[] | undefined, hint: FoliaFileLocalHint, requireEvidence: boolean): LocalSong | null => {
    if (!candidates || candidates.length === 0) return null;
    const sizeOk = (song: LocalSong) => hint.fileSize !== undefined && song.fileSize === hint.fileSize;
    const durationOk = (song: LocalSong) => hint.durationMs !== undefined && Math.abs(song.duration - hint.durationMs) <= DURATION_TOLERANCE_MS;
    if (candidates.length === 1 && !requireEvidence) {
        const contradicted = hint.fileSize !== undefined && hint.durationMs !== undefined && !sizeOk(candidates[0]) && !durationOk(candidates[0]);
        return contradicted ? null : candidates[0];
    }
    const both = candidates.filter(song => sizeOk(song) && durationOk(song));
    if (both.length > 0) return both.length === 1 ? both[0] : null;
    const either = candidates.filter(song => sizeOk(song) || durationOk(song));
    return either.length === 1 ? either[0] : null;
};

/**
 * 檔案裡的一條本地歌在這臺機器的曲庫裡是哪一首；認不出來回 null。按順序：
 * 1. 整條路徑一樣（不分大小寫）；2. 去掉最前面那個匯入資料夾的名字後一樣（資料夾換了名字、換了位置）——
 * 去掉以後只剩檔名的（檔案就在匯入的資料夾底下）等於只比了檔名，照第 3 步要證據；
 * 3. 檔名一樣，並且檔案大小或時長對得上。每一步只在剩下唯一一首時才認。不按歌名、歌手找。
 */
export const matchFoliaLocalSong = (hint: FoliaFileLocalHint, index: FoliaLocalMatchIndex): LocalSong | null => {
    const path = hint.path?.toLocaleLowerCase();
    if (path) {
        const exact = single(index.byPath.get(path), hint, false);
        if (exact) return exact;
        const rest = withoutRoot(path);
        const relative = single(index.byRelativePath.get(rest), hint, !rest.includes('/'))
            ?? single(index.byRelativePath.get(path), hint, !path.includes('/'));
        if (relative) return relative;
    }
    const fileName = (hint.fileName || path?.split('/').pop() || '').toLocaleLowerCase();
    return fileName ? single(index.byFileName.get(fileName), hint, true) : null;
};

// ---- 預覽與落成條目 ----

/** Navidrome 的地址要用這臺機器上的賬號現拼；沒配置就沒有。 */
export interface FoliaFileNavidromeUrls {
    stream(songId: string): string;
    coverArt(coverArtId: string): string;
}

export type FoliaFileSourceUnavailable = Exclude<FoliaEntryAvailability['state'], 'available' | 'local-missing'>;

export interface FoliaPlaylistFilePreview {
    name: string;
    favorite: boolean;
    origin?: FoliaPlaylistOrigin;
    /** 檔案裡讀得出來的條目數（含認不回來的本地歌）。 */
    total: number;
    /** 各來源各幾首，按檔案裡第一次出現的先後。`key` 是 `online:<音源 id>`、`navidrome`、`local`。 */
    sources: Array<{ key: string; sourceId?: string; count: number; unavailable?: FoliaFileSourceUnavailable }>;
    /** 來源在這臺機器上現在不可用的條目數（照樣會匯入，只是播不了）。 */
    unavailableCount: number;
    local: { matched: number; unmatched: number; /** 認不回來的那些，給介面列幾個名字。 */ unmatchedTitles: string[] };
    /** 檔案裡不成樣子、被丟掉的條目數。 */
    invalidCount: number;
    /** 線上歌的 id 和它的來源說的不是同一首、因此沒收的條目數（預覽裡要寫明原因）。 */
    mismatchedIdCount: number;
    /** 檔案裡重複的（同一首隻留第一條）。 */
    duplicateCount: number;
    /** 會寫進歌單的條目，檔案裡的順序。 */
    entries: FoliaPlaylistEntry[];
}

const navidromeSongOf = (entry: Extract<FoliaFileSong, { source: 'navidrome' }>, urls: FoliaFileNavidromeUrls | null): SongResult => {
    const { coverArtId, ...data } = entry.navidrome;
    const coverArtUrl = urls && coverArtId ? urls.coverArt(coverArtId) : undefined;
    const song = {
        ...entry.song,
        // 和 navidromeApi.toNavidromeSong 一樣的 id 規則。
        id: -Math.abs(parseInt(data.id.replace(/\D/g, ''), 10) || 1),
        album: { ...entry.song.album, ...(coverArtUrl ? { coverUrl: coverArtUrl } : {}) },
        isNavidrome: true,
        sourceRef: { kind: 'navidrome', mediaId: data.id },
        navidromeData: {
            albumId: '',
            artistId: '',
            path: '',
            suffix: '',
            ...data,
            streamUrl: urls ? urls.stream(data.id) : '',
            ...(coverArtUrl ? { coverArtUrl } : {}),
        },
    };
    return song as unknown as SongResult;
};

/** 讀進來的一首歌在這臺裝置上的樣子：本地歌在曲庫裡認（認不出來回 null），Navidrome 的封面地址用這臺裝置上的賬號拼。 */
export const songOfFoliaFileSong = (
    item: FoliaFileSong,
    index: FoliaLocalMatchIndex,
    navidromeUrls: FoliaFileNavidromeUrls | null,
): SongResult | null => {
    if (item.source === 'local') {
        const match = matchFoliaLocalSong(item.local, index);
        return match ? buildLocalEntrySong(match) : null;
    }
    return item.source === 'online' ? item.song : navidromeSongOf(item, navidromeUrls);
};

/**
 * 讀入前的預覽：各來源各幾首、哪些來源在這臺機器上不可用、本地歌認回幾首，以及真要寫的話會寫哪些條目。
 * 來源不可用的條目照樣匯入（歌單裡本來就留得住它們，來源回來了就能播）；認不回來的本地歌不匯入。
 */
export const previewFoliaPlaylistFile = (
    file: ParsedFoliaPlaylistFile,
    localSongs: readonly LocalSong[],
    deps: FoliaEntryAvailabilityDeps,
    navidromeUrls: FoliaFileNavidromeUrls | null,
    now: number = Date.now(),
): FoliaPlaylistFilePreview => {
    const index = buildFoliaLocalMatchIndex(localSongs);
    const sources = new Map<string, FoliaPlaylistFilePreview['sources'][number]>();
    const entries: FoliaPlaylistEntry[] = [];
    const keys = new Set<string>();
    const local = { matched: 0, unmatched: 0, unmatchedTitles: [] as string[] };
    let unavailableCount = 0;
    let duplicateCount = 0;

    // 一個來源現在可不可用只問一次（看的是來源，不是哪一首歌）。
    const count = (song: SongResult | null) => {
        const ref = song ? getPlaybackSourceRef(song) : null;
        const sourceId = ref?.kind === 'online' ? ref.providerId : undefined;
        const key = sourceId ? `online:${sourceId}` : ref ? 'navidrome' : 'local';
        let row = sources.get(key);
        if (!row) {
            const availability = song ? resolveFoliaEntryAvailability({ song }, deps) : { state: 'available' as const };
            const unavailable = availability.state !== 'available' && availability.state !== 'local-missing' ? availability.state : undefined;
            row = { key, ...(sourceId ? { sourceId } : {}), count: 0, ...(unavailable ? { unavailable } : {}) };
            sources.set(key, row);
        }
        row.count += 1;
        if (row.unavailable) unavailableCount += 1;
    };

    for (const item of file.entries) {
        let entry: FoliaPlaylistEntry;
        if (item.source === 'local') {
            count(null);
            const match = matchFoliaLocalSong(item.local, index);
            if (!match) {
                local.unmatched += 1;
                if (local.unmatchedTitles.length < 5) local.unmatchedTitles.push(item.title || item.local.fileName || item.local.path || '');
                continue;
            }
            local.matched += 1;
            entry = buildLocalEntry(match, item.addedAt || now);
        } else {
            const song = item.source === 'online' ? item.song : navidromeSongOf(item, navidromeUrls);
            count(song);
            const key = getPlaybackSongKey(song);
            entry = {
                key,
                song,
                addedAt: item.addedAt || now,
                // 換過來源的記號只對轉存來的歌單有意義：檔案沒有出處就不帶。
                ...(file.origin && item.originalKey && item.originalKey !== key ? { originalKey: item.originalKey } : {}),
            };
        }
        if (keys.has(entry.key)) {
            duplicateCount += 1;
            continue;
        }
        keys.add(entry.key);
        entries.push(file.origin && item.fromOrigin ? { ...entry, fromOrigin: true } : entry);
    }

    return {
        name: file.name,
        favorite: file.favorite,
        ...(file.origin ? { origin: file.origin } : {}),
        total: file.entries.length,
        sources: [...sources.values()],
        unavailableCount,
        local,
        invalidCount: file.invalidCount,
        mismatchedIdCount: file.mismatchedIdCount,
        duplicateCount,
        entries,
    };
};
