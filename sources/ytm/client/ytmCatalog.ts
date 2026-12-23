import type { FoliumSourceCatalog, FoliumSourceCollection, FoliumSourceSong } from '@folia/folium';
import { createYtmPager, normalizeYtmCollection, normalizeYtmSong, ytmMixOf, ytmSlicePage } from './ytmNormalize';
import { requestYtm, ytmError } from './ytmTransport';
import type { YtmWireAlbum, YtmWireArtistPage, YtmWirePage, YtmWireSong, YtmWireUploadAlbumPage } from './ytmTransport';

// sources/ytm/client/ytmCatalog.ts
// Albums, artists, playlists and mixes (`catalog@1`), and the album and playlist ids a save goes by.

const PAGE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED_PAGES = 32;

// An album or artist page arrives whole and answers several catalog calls; keep it briefly.
const createPageCache = <T>(load: (id: string) => Promise<T>) => {
    const pages = new Map<string, { at: number; value: Promise<T> }>();
    return {
        // `whateverItsAge` is for a caller in the middle of a list that must stay the same list.
        get(id: string, whateverItsAge = false): Promise<T> {
            const cached = pages.get(id);
            if (cached && (whateverItsAge || Date.now() - cached.at < PAGE_TTL_MS)) return cached.value;
            const value = load(id);
            pages.set(id, { at: Date.now(), value });
            value.catch(() => { if (pages.get(id)?.value === value) pages.delete(id); });
            while (pages.size > MAX_CACHED_PAGES) pages.delete(pages.keys().next().value as string);
            return value;
        },
        clear(): void { pages.clear(); },
    };
};

const albumPages = createPageCache(id => requestYtm<YtmWireAlbum>('album', { id }));
const artistPages = createPageCache(id => requestYtm<YtmWireArtistPage>('artist', { id }));
const songDetails = createPageCache(id => requestYtm<YtmWireSong | null>('song_detail', { id }));
// YouTube makes a mix up anew for every request; one answer is kept so that the pages of a mix
// are pages of the same list. Only a read from the top may replace an answer that has aged.
const mixPages = createPageCache(key => {
    const { id, videoId, accountMixScope } = JSON.parse(key) as { id: string; videoId?: string; accountMixScope?: string };
    return requestYtm<YtmWirePage<YtmWireSong>>('mix', {
        id, ...(videoId ? { videoId } : {}), ...(accountMixScope === undefined ? {} : { accountMixScope }),
    });
});
const trackPager = createYtmPager<FoliumSourceSong>();

export const clearYtmCatalogCache = (): void => {
    albumPages.clear();
    artistPages.clear();
    songDetails.clear();
    mixPages.clear();
    trackPager.clear();
};

// What marks a page token of the guest read below; the pager hands a token back as it got it.
const PUBLIC_PAGE = 'public ';

// The songs of a playlist, of the liked list or of a library album without a catalog id.
// Library cards use the signed-in account. Public cards may use public pagination.
export const ytmPlaylistTracks = (id: string, limit: number, offset: number, asAccount = false, owner?: string) => trackPager.page(
    JSON.stringify(['playlist', asAccount ? 'account' : 'guest', owner, id]), offset, limit,
    async continuation => {
        if (continuation === undefined ? !asAccount && id !== 'LM' : continuation.startsWith(PUBLIC_PAGE)) {
            // The first page falls back to the account's read; a further page has no such read to fall back to.
            const page = await requestYtm<YtmWirePage<YtmWireSong>>('public_playlist', { id, continuation: continuation?.slice(PUBLIC_PAGE.length) })
                .catch(error => {
                    if (continuation !== undefined) throw error;
                    console.warn(`[Ytm] Playlist ${id} could not be read as a guest (${error instanceof Error ? error.message : String(error)}); it is read as the account`);
                    return null;
                });
            if (page && (continuation !== undefined || page.items.length > 0)) {
                return { items: page.items.map(normalizeYtmSong), continuation: page.continuation ? `${PUBLIC_PAGE}${page.continuation}` : undefined };
            }
        }
        const page = await requestYtm<YtmWirePage<YtmWireSong>>('playlist', { id, continuation, ...(owner === undefined ? {} : { owner }) });
        return { items: page.items.map(normalizeYtmSong), continuation: page.continuation };
    },
);

const isCatalogAlbum = (id: string) => id.startsWith('MPRE');
const isPrivateUploadAlbum = (id: string) => /^FEmusic_library_privately_owned_release_detailb_po_[\w-]{1,80}$/.test(id);
const needsCatalogRefs = (song: FoliumSourceSong) => !song.album?.id || song.artists.some(artist => !artist.id);

// A playlist the account is offered to save to its library: one with a page of its own (a mix
// has none) that is not the liked-music list and not marked as the account's own. Only a library
// card carries that mark; for any other card the playlist's page settles it when the save is
// sent. A playlist is saved by its own id.
export const isSavableYtmPlaylist = (collection: FoliumSourceCollection): boolean => (
    collection.type === 'playlist' && collection.id !== 'LM' && collection.isOwned !== true && ytmMixOf(collection) === null
);

// An album is saved, and its saved state read, by the id of its list (OLAK5uy_…): the one its
// catalogue page names, or the album's own id where that is a list id already. An album has more
// than one list id (a library card carries another than its page names, 2026-10-07); the same one
// is used for the read and the write, and the page's is the one both were measured with.
// The id of the album's own page goes along as `albumId` where the album has one: the desktop
// side reads the save button off that page, because the page of the album's list has none
// (2026-10-09).
export const ytmAlbumSaveParams = async (id: string): Promise<{ id: string; albumId?: string }> => {
    if (isPrivateUploadAlbum(id)) throw ytmError('unsupported', 'An uploaded album is already in the personal library');
    if (!isCatalogAlbum(id)) return { id };
    const listId = (await albumPages.get(id)).collection.playlistId;
    if (!listId) throw ytmError('invalid-response', 'YouTube Music album page names no list');
    return { id: listId, albumId: id };
};

export const ytmCatalog: FoliumSourceCatalog = {
    // The host asks this of YouTube Music's own songs only.
    canResolveSongCatalogRefs: () => true,
    // Rows from playlists carry display names only; the public watch page of the same video names
    // the artist and album by id and has the square cover.
    async resolveSongCatalogRefs(song) {
        if (song.kind === 'private-upload' || !needsCatalogRefs(song)) return song;
        const detail = await songDetails.get(song.id).catch(() => null);
        if (!detail) return song;
        const resolved = normalizeYtmSong(detail);
        const found = resolved.album;
        const album = found && (found.id || found.coverUrl)
            ? { ...found, name: found.name || song.album?.name || '', coverUrl: found.coverUrl || song.album?.coverUrl || '' }
            : song.album;
        return {
            ...song,
            artists: resolved.artists.length > 0 ? resolved.artists : song.artists,
            album,
            // The host hands the song back with the row's cover as its own too, and that one goes before the album's:
            // the watch page's cover replaces both.
            ...(album?.coverUrl ? { coverUrl: album.coverUrl } : {}),
            durationMs: song.durationMs || resolved.durationMs,
        };
    },
    async getCloudTracks(limit, offset, collection) {
        const owner = collection?.data?.uploadOwner;
        if (typeof owner !== 'string' || collection?.id !== `ytm-uploads:${owner}`) {
            throw ytmError('not-public', 'Open the current YouTube Music account’s uploads collection');
        }
        // A pager may answer from memory. Check the active owner after the
        // read as well, so a saved card cannot expose a previous account page.
        await requestYtm('verify_upload_owner', { owner });
        const page = await trackPager.page(`uploads:${owner}`, offset, limit, async continuation => {
            const wire = await requestYtm<YtmWirePage<YtmWireSong>>('user_upload_tracks', {
                owner, ...(continuation ? { continuation } : {}),
            });
            return { items: wire.items.map(normalizeYtmSong), continuation: wire.continuation };
        });
        await requestYtm('verify_upload_owner', { owner });
        return page;
    },
    // A mix (a card of the explore page) has no playlist page; it is read as a queue.
    async getPlaylistTracks(id, limit, offset, collection) {
        const mix = ytmMixOf(collection);
        if (!mix && id.startsWith('RD')) {
            // A card saved before scope tokens existed cannot safely share the guest page cache.
            const queue = await requestYtm<YtmWirePage<YtmWireSong>>('mix', { id, accountRoute: 'auto' });
            return ytmSlicePage(queue.items.map(normalizeYtmSong), offset, limit);
        }
        if (!mix) {
            const owner = collection?.data?.libraryOwner;
            if (typeof owner === 'string') {
                return ytmPlaylistTracks(id, limit, offset, true, owner);
            }
            return ytmPlaylistTracks(id, limit, offset, collection?.isOwned === true);
        }
        const scope = mix.accountMixScope;
        const verify = () => requestYtm('verify_account_mix', { id, accountMixScope: scope });
        if (scope !== undefined) await verify();
        const queue = await mixPages.get(JSON.stringify({ id, ...mix }), offset > 0);
        if (scope !== undefined) await verify();
        return ytmSlicePage(queue.items.map(normalizeYtmSong), offset, limit);
    },
    // The library card already holds everything a playlist page would add.
    getPlaylistDetail: async (_id, collection) => collection ?? null,
    async getAlbumTracks(id, limit = 50, offset = 0) {
        if (isPrivateUploadAlbum(id)) return trackPager.page(`private-album:${id}`, offset, limit, async continuation => {
            const page = await requestYtm<YtmWireUploadAlbumPage>('album', { id, ...(continuation ? { continuation } : {}) });
            return { items: page.items.map(normalizeYtmSong), continuation: page.continuation };
        });
        if (!isCatalogAlbum(id)) return ytmPlaylistTracks(id, limit, offset);
        const album = await albumPages.get(id);
        return ytmSlicePage(album.items.map(normalizeYtmSong), offset, limit);
    },
    async getAlbumDetail(id, collection) {
        if (isPrivateUploadAlbum(id)) {
            // Do not reuse a public catalog cache for private metadata.
            const page = await requestYtm<YtmWireUploadAlbumPage>('album', { id });
            return page.collection ? normalizeYtmCollection(page.collection, 'album') : null;
        }
        if (!isCatalogAlbum(id)) return collection ?? null;
        const album = await albumPages.get(id);
        return normalizeYtmCollection(album.collection, 'album');
    },
    async getSubscriptionStatus(type, id, collection) {
        if (type === 'album' && isPrivateUploadAlbum(id)) return false;
        if (type !== 'album' && !(collection && isSavableYtmPlaylist(collection))) return false;
        const state = await requestYtm<{ saved: boolean }>('list_saved', type === 'album' ? await ytmAlbumSaveParams(id) : { id });
        return state.saved === true;
    },
    async getArtistDetail(id) {
        const artist = await artistPages.get(id);
        return { ...normalizeYtmCollection(artist.collection, 'artist'), albumCount: artist.albums.length };
    },
    async getArtistSongs(id, limit, offset) {
        const artist = await artistPages.get(id);
        return ytmSlicePage(artist.songs.map(normalizeYtmSong), offset, limit);
    },
    async getArtistAlbums(id, limit, offset) {
        const artist = await artistPages.get(id);
        return ytmSlicePage(artist.albums.map(album => normalizeYtmCollection(album, 'album')), offset, limit);
    },
};
