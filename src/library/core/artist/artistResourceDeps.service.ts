import { omni } from '../../../services/onlineMusic/omni';
import { getNavidromeConfig, navidromeApi } from '../../../services/navidromeService';
import { getLocalCoverAssetUrl } from '../../../services/localCoverAssetUrl';
import { LIST_ROW_COVER_SIZE, applyLocalSongCoverDisplay, buildLocalQueue } from '../../../services/playbackAdapters';
import type { ArtistResourceDeps } from './artistResource.service';

// src/library/core/artist/artistResourceDeps.service.ts
// 歌手資源的預設裝配：線上經 omni，Navidrome 讀 localStorage 的配置後經 navidromeApi，本地歌的封面與播放曲目
// 照原 ArtistGridView 的做法（512 的本地封面、優先線上後設資料封面；buildLocalQueue 帶 catalog 顯示名）。
// 翻譯由呼叫方給（宿主的繫結傳 i18n 的 t，呼叫時讀當前語言）。單測給 createArtistResource 注入假 deps，不經過這裡。

export const createArtistResourceDeps = (t: ArtistResourceDeps['t']): ArtistResourceDeps => ({
    getArtistDetail: descriptor => omni.getArtistDetail(descriptor as Parameters<typeof omni.getArtistDetail>[0]),
    getArtistSongs: (descriptor, page) => omni.getArtistSongs(descriptor as Parameters<typeof omni.getArtistSongs>[0], page),
    getArtistAlbums: (descriptor, page) => omni.getArtistAlbums(descriptor as Parameters<typeof omni.getArtistAlbums>[0], page),
    connectNavidrome: () => {
        const config = getNavidromeConfig();
        if (!config) return null;
        return {
            getArtist: artistId => navidromeApi.getArtist(config, artistId),
            getAlbum: albumId => navidromeApi.getAlbum(config, albumId),
            coverArtUrl: coverArtId => navidromeApi.getCoverArtUrl(config, coverArtId, 600),
            toSong: song => navidromeApi.toNavidromeSong(config, song),
        };
    },
    local: {
        resolveCoverUrl: (song) => {
            const localCoverUrl = getLocalCoverAssetUrl(song.localCoverAssetId, 512);
            return getLocalCoverAssetUrl(song.libraryCover?.assetId, 512) || (song.useOnlineCover ? (song.onlineMetadata?.coverUrl || localCoverUrl) : localCoverUrl) || undefined;
        },
        toTracks: (songs, catalog) => buildLocalQueue(songs, undefined, catalog, LIST_ROW_COVER_SIZE),
        applyCover: (track, coverUrl) => applyLocalSongCoverDisplay(track, coverUrl),
    },
    t,
    wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
});
