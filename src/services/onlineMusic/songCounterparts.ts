import type { SongResult, UnifiedSong } from '../../types';
import type { ForeignSongQuery, OnlineMusicProvider } from '../../types/onlineMusic';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { getOnlineMusicProvider, listOnlineMusicProviders } from './providerRegistry';
import { getSourceState } from './sourceStates';

// src/services/onlineMusic/songCounterparts.ts
// 「對應歌曲」：問一個音源「別家的這些歌，您有沒有同一首」（songs@1.counterpartSources / getCounterparts）。
// 用在把平臺歌單轉存成 Folia 歌單、其中能精確對應的歌改由另一個音源播放。這裡不認識任何具體的音源：
// 誰能答哪些來源由音源自己宣告。
// - 被問的音源只拿到公開的東西：來源 id、歌在來源那邊的 id 和公開 id、歌名、歌手名、專輯名、時長、封面。
//   原音源自己的資料（sourceRef.providerData）、賬號、憑據都不給。
// - 只讀、不聯網的約定在音源那邊；這裡管批次、每次呼叫的時限和總時限。拋錯、答得不成樣子的那一批算「沒有」；
//   有一批超時了就不再問（剩下的都算「沒有」），不讓一個不答的音源把人晾滿總時限。
// - 雲盤歌（sourceRef.variant）和歌以外的條目（itemKind）不問：它們的 id 不一定是平臺上公開的那首歌。
// - 目標音源沒註冊（模組沒裝或沒載入）、被停用或只用於匹配、沒配好、或根本不答這件事時，
//   一首都不問，`unavailable` 寫明是哪一種；歌全部算「沒有」，呼叫方照原樣保留。

/** 一次呼叫最多問多少首。 */
export const SONG_COUNTERPARTS_PER_CALL = 200;
/** 一次呼叫最多等多久（毫秒）。 */
export const SONG_COUNTERPARTS_CALL_TIMEOUT_MS = 10_000;
/** 一整批最多等多久（毫秒）；到點之後剩下的都算「沒有」。 */
export const SONG_COUNTERPARTS_TOTAL_TIMEOUT_MS = 60_000;

export type SongCounterpartsUnavailable =
    /** 沒有這個音源：模組沒裝、沒啟用，或還沒載入完。 */
    | 'not-registered'
    /** 音源被停用，或只用於匹配：它的歌現在不能播，換過去沒有意義。 */
    | 'switched-off'
    /** 音源說自己還沒配好。 */
    | 'not-configured'
    /** 音源不答這件事（沒有 getCounterparts，或沒宣告任何來源）。 */
    | 'unsupported';

export interface SongCounterpartsAnswer {
    /** 和傳入的歌一一對應：目標音源自己的那首，沒有就是 null。 */
    songs: (UnifiedSong | null)[];
    /** 一首都沒問的原因；問了就沒有這一項。 */
    unavailable?: SongCounterpartsUnavailable;
    /** 實際拿去問的歌數（來源在目標音源宣告的範圍裡的）。 */
    asked: number;
    /** 因為超時、拋錯而整批算「沒有」的歌數。 */
    failed: number;
}

export interface SongCounterpartsDeps {
    getProvider(sourceId: string): Pick<OnlineMusicProvider, 'id' | 'getAvailability' | 'playback'> | null | undefined;
    isSwitchedOn(sourceId: string): boolean;
    now(): number;
    perCall: number;
    callTimeoutMs: number;
    totalTimeoutMs: number;
}

const defaultDeps: SongCounterpartsDeps = {
    getProvider: sourceId => getOnlineMusicProvider(sourceId),
    isSwitchedOn: sourceId => getSourceState(sourceId) === 'enabled',
    now: () => Date.now(),
    perCall: SONG_COUNTERPARTS_PER_CALL,
    callTimeoutMs: SONG_COUNTERPARTS_CALL_TIMEOUT_MS,
    totalTimeoutMs: SONG_COUNTERPARTS_TOTAL_TIMEOUT_MS,
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** 一首線上歌給別的音源看的樣子；不是線上歌（本地、Navidrome、舞臺）回 null。 */
export const toForeignSongQuery = (song: SongResult): ForeignSongQuery | null => {
    const ref = getPlaybackSourceRef(song);
    if (ref.kind !== 'online' || !ref.mediaId || ref.variant || song.itemKind) return null;
    const id = ref.mediaId;
    const publicId = String(song.id);
    // 存下來的舊歌可能缺欄位：缺了就當空的，不讓一首壞的擋住一整張歌單。
    const loose = song as { album?: { name?: unknown; coverUrl?: unknown } | null; artists?: unknown };
    const album = text(loose.album?.name);
    const coverUrl = text(loose.album?.coverUrl);
    const durationMs = Number.isFinite(song.durationMs) && song.durationMs > 0 ? song.durationMs : 0;
    const artists: unknown[] = Array.isArray(loose.artists) ? loose.artists : [];
    return {
        sourceId: ref.providerId,
        id,
        ...(publicId && publicId !== id ? { publicId } : {}),
        title: text(song.name),
        artists: artists.map(artist => text((artist as { name?: unknown } | null)?.name)).filter(Boolean),
        ...(album ? { album } : {}),
        ...(durationMs ? { durationMs } : {}),
        ...(coverUrl ? { coverUrl } : {}),
    };
};

class CounterpartsTimeout extends Error {}

const withTimeout = <T>(work: Promise<T>, ms: number): Promise<T> => new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new CounterpartsTimeout('timed out')), ms);
    work.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (error: unknown) => { clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))); },
    );
});

// 音源宣告的來源；它的 getter 拋錯當成沒宣告（不讓一個壞音源弄壞別人的列表）。
const declaredSources = (provider: Pick<OnlineMusicProvider, 'playback'>): readonly string[] => {
    try {
        return provider.playback?.counterpartSources ?? [];
    } catch (error) {
        console.warn('[SongCounterparts] Reading counterpartSources threw', error);
        return [];
    }
};

/** 目標音源現在能不能答、答哪些來源。 */
export const getSongCounterpartSources = (
    targetSourceId: string,
    deps: Pick<SongCounterpartsDeps, 'getProvider' | 'isSwitchedOn'> = defaultDeps,
): { sources: readonly string[]; unavailable?: SongCounterpartsUnavailable } => {
    const provider = deps.getProvider(targetSourceId);
    if (!provider) return { sources: [], unavailable: 'not-registered' };
    if (!deps.isSwitchedOn(targetSourceId)) return { sources: [], unavailable: 'switched-off' };
    if (!provider.playback?.getCounterparts) return { sources: [], unavailable: 'unsupported' };
    const sources = declaredSources(provider).filter(sourceId => sourceId !== targetSourceId);
    // 先看配沒配好：沒配好的音源往往也說不出能答哪些來源，原因該是「沒配好」。
    if (provider.getAvailability && !provider.getAvailability().configured) return { sources: [], unavailable: 'not-configured' };
    if (sources.length === 0) return { sources: [], unavailable: 'unsupported' };
    return { sources };
};

/**
 * 哪些音源能替 `originSourceId` 的歌答「對應歌曲」（介面上「改由某個音源播放」能選的）。停用、只用於匹配、
 * 不答這件事的不列；沒配好的列出來並寫明原因（介面可以提示去配）。
 */
export const listSongCounterpartTargets = (
    originSourceId: string,
    deps: Pick<SongCounterpartsDeps, 'getProvider' | 'isSwitchedOn'> & { listSourceIds(): string[] } = {
        ...defaultDeps,
        listSourceIds: () => listOnlineMusicProviders().map(provider => provider.id),
    },
): Array<{ sourceId: string; unavailable?: SongCounterpartsUnavailable }> => deps.listSourceIds().flatMap((sourceId) => {
    if (sourceId === originSourceId || !deps.isSwitchedOn(sourceId)) return [];
    const provider = deps.getProvider(sourceId);
    if (!provider?.playback?.getCounterparts || !declaredSources(provider).includes(originSourceId)) return [];
    const { unavailable } = getSongCounterpartSources(sourceId, deps);
    return [{ sourceId, ...(unavailable ? { unavailable } : {}) }];
});

/**
 * 問 `targetSourceId`：這些歌您有沒有對應的。答案和 `songs` 一一對應。
 * 一首歌只有在它是線上歌、來源在目標音源宣告的範圍裡、且不是目標音源自己的歌時才會被拿去問；答回來的必須是
 * 目標音源自己的歌（別的一律當成沒有）。
 */
export const resolveSongCounterparts = async (
    targetSourceId: string,
    songs: readonly SongResult[],
    overrides: Partial<SongCounterpartsDeps> = {},
): Promise<SongCounterpartsAnswer> => {
    const deps = { ...defaultDeps, ...overrides };
    const answer: (UnifiedSong | null)[] = songs.map(() => null);
    const { sources, unavailable } = getSongCounterpartSources(targetSourceId, deps);
    if (unavailable) return { songs: answer, unavailable, asked: 0, failed: 0 };
    const playback = deps.getProvider(targetSourceId)?.playback;
    if (!playback?.getCounterparts) return { songs: answer, unavailable: 'unsupported', asked: 0, failed: 0 };

    const allowed = new Set(sources);
    const pending: Array<{ index: number; query: ForeignSongQuery }> = [];
    songs.forEach((song, index) => {
        const query = toForeignSongQuery(song);
        if (query && allowed.has(query.sourceId)) pending.push({ index, query });
    });

    const perCall = Math.max(1, Math.floor(deps.perCall));
    const deadline = deps.now() + deps.totalTimeoutMs;
    let failed = 0;
    for (let start = 0; start < pending.length; start += perCall) {
        const batch = pending.slice(start, start + perCall);
        const remaining = deadline - deps.now();
        if (remaining <= 0) {
            failed += pending.length - start;
            break;
        }
        try {
            const found = await withTimeout(playback.getCounterparts(batch.map(item => item.query)), Math.min(deps.callTimeoutMs, remaining));
            batch.forEach((item, offset) => {
                const song = Array.isArray(found) ? found[offset] : null;
                const ref = song ? getPlaybackSourceRef(song) : null;
                // 只收目標音源自己的歌：別的來源的歌、沒有 id 的東西都不算。
                if (song && ref && ref.kind === 'online' && ref.providerId === targetSourceId && ref.mediaId) answer[item.index] = song;
            });
        } catch (error) {
            console.warn(`[SongCounterparts] "${targetSourceId}" did not answer a batch of ${batch.length}:`, error);
            if (error instanceof CounterpartsTimeout) {
                failed += pending.length - start;
                break;
            }
            failed += batch.length;
        }
    }
    return { songs: answer, asked: pending.length, failed };
};
