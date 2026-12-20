import type { LocalSong, SongResult } from '../../../types';
import type { SubsonicAlbum, SubsonicArtist, SubsonicSong } from '../../../types/navidrome';
import type { ProviderCollection, ProviderPage } from '../../../types/onlineMusic';
import type {
    LibraryArtistAlbumSync,
    LibraryArtistLocalLibrary,
    LibraryArtistResource,
    LibraryArtistSnapshot,
    LibraryArtistSource,
    LibraryArtistUpdateHint,
} from './artist.contract';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import {
    appendArtistAlbums,
    ARTIST_ALBUM_OFFSET_CAP,
    ARTIST_ALBUM_PAGE_GAP_MS,
    ARTIST_ALBUM_PAGE_SIZE,
    ARTIST_TOP_SONG_LIMIT,
    deriveLocalArtist,
    localArtistEntityId,
    mapNavidromeArtist,
    mapOnlineArtistDetail,
    toOnlineArtistAlbum,
} from './artistModel';

// src/library/core/artist/artistResource.service.ts
// 歌手資源：原先 ArtistGridView 自己的載入（線上詳情 + 熱門歌曲 + 專輯分頁、Navidrome getArtist + 前幾張專輯的歌、
// 本地按 catalog 派生），挪進 core，由宿主按 collectionKey 持有。
//
// - generation 歸屬：每次載入 / 續頁領一張票，每個 await 之後先驗票；reload、pause、dispose 都讓舊票作廢，
//   被取代的載入從不寫快照。（原先 Navidrome 分支在 getArtist 回來之後不驗 generation，晚到的舊應答會把
//   舊詳情寫回來。）
// - 專輯分頁：每頁 50 張、頁間隔 60ms、offset 上限 10000；某頁失敗記為 interrupted(failed) + 失敗的 offset，
//   retryAlbums 從那裡續，詳情與熱門歌曲不重新請求。pause 時正在分頁記為 interrupted(paused)，複用時 ensure 續上。
// - 本地歌手：由宿主交來的 catalog 快照與歌曲同步派生；catalog 未就緒時保持 loading（原先歌手頁自己的
//   catalog 未就緒時直接返回，頁面先閃一下空態）。
// - 載入失敗（線上詳情 / 熱門歌曲拋錯、Navidrome 拿不到歌手或沒有配置）記為 status 'error'（原先只打 console，
//   頁面落到空態）。
// 上游呼叫全部經注入的 deps（預設裝配在 artistResourceDeps，單測不經過它）。

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Navidrome 的一個已連線的來源（配置在 deps 裡閉包好，資源不碰配置）。 */
export type NavidromeArtistSource = {
    getArtist(artistId: string): Promise<(SubsonicArtist & { album?: SubsonicAlbum[] }) | null>;
    getAlbum(albumId: string): Promise<SubsonicAlbum | null>;
    coverArtUrl(coverArtId: string): string;
    toSong(song: SubsonicSong): SongResult;
};

export type ArtistResourceDeps = {
    getArtistDetail(descriptor: LibraryCollectionDescriptor): Promise<ProviderCollection | null>;
    getArtistSongs(descriptor: LibraryCollectionDescriptor, page: { limit: number; offset: number }): Promise<ProviderPage<SongResult>>;
    getArtistAlbums(descriptor: LibraryCollectionDescriptor, page: { limit: number; offset: number }): Promise<ProviderPage<ProviderCollection>>;
    /** 沒有 Navidrome 配置時為 null。 */
    connectNavidrome(): NavidromeArtistSource | null;
    local: {
        resolveCoverUrl(song: LocalSong): string | undefined;
        toTracks(songs: LocalSong[], catalog: LibraryArtistLocalLibrary['catalog']): SongResult[];
        applyCover(track: SongResult, coverUrl: string): SongResult;
    };
    /** 在呼叫時讀當前語言（詳情裡的「歌手」「本地歌手」與未知專輯名）。 */
    t: Translate;
    /** 專輯頁之間的間隔。 */
    wait(ms: number): Promise<void>;
    reportError?(message: string, error: unknown): void;
};

const EMPTY: Omit<LibraryArtistSnapshot, 'key'> = {
    status: 'idle',
    detail: null,
    topSongs: [],
    hasMoreSongs: false,
    albums: [],
    albumSync: { state: 'none' },
    error: null,
    hint: 'urgent',
};

const sourceOf = (descriptor: LibraryCollectionDescriptor): LibraryArtistSource => descriptor.source;

/** 為一個歌手（一個 collectionKey）建立資源。只建立物件，不發請求（請求由 ensure 觸發）。 */
export const createArtistResource = (
    key: string,
    initialDescriptor: LibraryCollectionDescriptor,
    deps: ArtistResourceDeps,
): LibraryArtistResource => {
    const source = sourceOf(initialDescriptor);
    let descriptor = initialDescriptor;
    let snapshot: LibraryArtistSnapshot = { key, ...EMPTY };
    let generation = 0;
    let paused = false;
    let disposed = false;
    let local: LibraryArtistLocalLibrary | undefined;
    /** 最近一次派生用的本地輸入（同一份 catalog 與歌曲不重複派生、不重複通知）。 */
    let derivedFrom: { catalog: unknown; songs: unknown } | null = null;
    const listeners = new Set<() => void>();
    const report = deps.reportError ?? ((message: string, error: unknown) => console.error(message, error));

    const commit = (patch: Partial<Omit<LibraryArtistSnapshot, 'key' | 'hint'>>, hint: LibraryArtistUpdateHint = 'urgent') => {
        snapshot = { ...snapshot, ...patch, hint };
        listeners.forEach(listener => listener());
    };

    /** 領一張新票；之前的票全部作廢。 */
    const take = () => ++generation;
    const isCurrent = (ticket: number) => !disposed && ticket === generation;

    // 線上專輯從 startOffset 往後翻頁；每頁之後驗票，失敗記下失敗的 offset。
    const syncAlbums = async (ticket: number, startOffset: number) => {
        commit({ albumSync: { state: 'syncing', offset: startOffset } });
        for (let offset = startOffset; offset < ARTIST_ALBUM_OFFSET_CAP; offset += ARTIST_ALBUM_PAGE_SIZE) {
            let page: ProviderPage<ProviderCollection>;
            try {
                page = await deps.getArtistAlbums(descriptor, { limit: ARTIST_ALBUM_PAGE_SIZE, offset });
            } catch (error) {
                if (!isCurrent(ticket)) return;
                report('[ArtistResource] Failed to progressively load albums', error);
                commit({ albumSync: { state: 'interrupted', offset, reason: 'failed' } });
                return;
            }
            if (!isCurrent(ticket)) return;
            const items = page?.items || [];
            const nextOffset = offset + ARTIST_ALBUM_PAGE_SIZE;
            const done = !page?.hasMore || items.length === 0 || nextOffset >= ARTIST_ALBUM_OFFSET_CAP;
            const albumSync: LibraryArtistAlbumSync = done ? { state: 'none' } : { state: 'syncing', offset: nextOffset };
            commit({ albums: appendArtistAlbums(snapshot.albums, items.map(toOnlineArtistAlbum)), albumSync }, 'background');
            if (done) return;
            await deps.wait(ARTIST_ALBUM_PAGE_GAP_MS);
            if (!isCurrent(ticket)) return;
        }
    };

    const loadOnline = async (ticket: number) => {
        let detail: ProviderCollection | null;
        let songsPage: ProviderPage<SongResult>;
        try {
            [detail, songsPage] = await Promise.all([
                deps.getArtistDetail(descriptor),
                deps.getArtistSongs(descriptor, { limit: ARTIST_TOP_SONG_LIMIT, offset: 0 }),
            ]);
        } catch (error) {
            if (!isCurrent(ticket)) return;
            report('[ArtistResource] Failed to load artist', error);
            commit({ status: 'error', error: 'load-failed' });
            return;
        }
        if (!isCurrent(ticket)) return;
        commit({
            status: 'ready',
            detail: detail ? mapOnlineArtistDetail(detail) : null,
            topSongs: (songsPage?.items || []).slice(0, ARTIST_TOP_SONG_LIMIT),
            hasMoreSongs: Boolean(songsPage?.hasMore) || (songsPage?.items?.length ?? 0) > ARTIST_TOP_SONG_LIMIT,
        });
        await syncAlbums(ticket, 0);
    };

    const loadNavidrome = async (ticket: number) => {
        const navidrome = deps.connectNavidrome();
        if (!navidrome) {
            commit({ status: 'error', error: 'source-unavailable' });
            return;
        }
        try {
            const artist = await navidrome.getArtist(String(descriptor.id));
            if (!isCurrent(ticket)) return;
            if (!artist) {
                commit({ status: 'error', error: 'load-failed' });
                return;
            }
            const mapped = mapNavidromeArtist(artist, {
                fallbackName: descriptor.name,
                coverArtUrl: navidrome.coverArtUrl,
                t: deps.t,
            });
            const albumDetails = await Promise.all(mapped.topSongAlbumIds.map(albumId => navidrome.getAlbum(albumId)));
            if (!isCurrent(ticket)) return;
            const topSongs = albumDetails
                .flatMap(album => album?.song || [])
                .map(song => navidrome.toSong(song))
                .slice(0, ARTIST_TOP_SONG_LIMIT);
            commit({ status: 'ready', detail: mapped.detail, albums: mapped.albums, topSongs });
        } catch (error) {
            if (!isCurrent(ticket)) return;
            report('[ArtistResource] Failed to load Navidrome artist', error);
            commit({ status: 'error', error: 'load-failed' });
        }
    };

    // 本地歌手：catalog 就緒才派生；未就緒時保持 loading（不是空態）。讀不出來的 catalog 不會再來：那時是讀失敗。
    const deriveLocal = (force = false) => {
        if (!local || !local.catalog.ready) {
            derivedFrom = null;
            if (local?.catalog.failed) {
                if (snapshot.status !== 'error') commit({ status: 'error', error: 'load-failed' });
                return;
            }
            if (snapshot.status !== 'loading') commit({ status: 'loading', error: null });
            return;
        }
        if (!force && derivedFrom && derivedFrom.catalog === local.catalog && derivedFrom.songs === local.songs) return;
        derivedFrom = { catalog: local.catalog, songs: local.songs };
        try {
            const derived = deriveLocalArtist(localArtistEntityId(descriptor), local, { ...deps.local, t: deps.t });
            commit({
                status: 'ready',
                detail: derived?.detail ?? null,
                topSongs: derived?.topSongs ?? [],
                albums: derived?.albums ?? [],
                albumSync: { state: 'none' },
                error: null,
            });
        } catch (error) {
            report('[ArtistResource] Failed to derive local artist', error);
            commit({ status: 'error', error: 'load-failed' });
        }
    };

    // 從頭載入：清空已有內容（與原來每次重新載入時一樣先回到載入中）。
    const start = () => {
        const ticket = take();
        paused = false;
        commit({ ...EMPTY, status: 'loading' });
        if (source === 'local') {
            deriveLocal(true);
            return;
        }
        void (source === 'online' ? loadOnline(ticket) : loadNavidrome(ticket));
    };

    return {
        key,
        source,
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        ensure: (nextDescriptor, nextLocal) => {
            if (disposed) return;
            descriptor = nextDescriptor;
            if (source === 'local') {
                local = nextLocal;
                paused = false;
                deriveLocal();
                return;
            }
            if (snapshot.status === 'idle') {
                start();
                return;
            }
            if (!paused) return;
            paused = false;
            // 暫停時還在首屏載入：那次載入已經作廢，從頭來。
            if (snapshot.status === 'loading') {
                start();
                return;
            }
            const sync = snapshot.albumSync;
            if (sync.state === 'interrupted' && sync.reason === 'paused') {
                void syncAlbums(take(), sync.offset);
            }
        },
        retryAlbums: () => {
            const sync = snapshot.albumSync;
            if (disposed || source !== 'online' || sync.state !== 'interrupted' || sync.reason !== 'failed') return;
            void syncAlbums(take(), sync.offset);
        },
        reload: () => {
            if (disposed) return;
            start();
        },
        pause: () => {
            if (disposed || paused) return;
            paused = true;
            take();
            const sync = snapshot.albumSync;
            if (sync.state === 'syncing') {
                commit({ albumSync: { state: 'interrupted', offset: sync.offset, reason: 'paused' } });
            }
        },
        dispose: () => {
            if (disposed) return;
            disposed = true;
            take();
            listeners.clear();
        },
        canReuse: () => {
            if (disposed || snapshot.status !== 'ready') return false;
            const sync = snapshot.albumSync;
            return sync.state !== 'interrupted' || sync.reason === 'paused';
        },
    };
};
