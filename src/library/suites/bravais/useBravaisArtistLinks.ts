import { useMemo, useRef } from 'react';
import type { SongResult } from '../../../types';
import type { LibraryArtistAlbum } from '../../core/artist/artist.contract';
import type { LibraryArtistSurfaceProps } from '../../core/suite/suite.contract';
import type { ArtistView } from '../../core/artist/useArtistView';
import { resolveTrackAlbumLink, resolveTrackArtistLinks } from '../../core/shared/trackLinks';
import { canResolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import type { useBravaisSessionFocus } from './useBravaisSessionFocus';

// src/library/suites/bravais/useBravaisArtistLinks.ts
// 歌手頁層描述上的回撥（身份穩定，執行時讀最新的對映與動作）：單擊專輯磁貼進入專輯；熱門歌曲的播放 / 入隊；聚焦卡上的
// 專輯連結與其他歌手的連結（推入下一層，core 的 trackLinks 規則）。歌手頁自己的名字不給連結——點了宿主也不壓棧
// （同一個歌手），留著只會是個死連結。開啟巢狀層、播放之前把這一項寫回瀏覽會話（返回時焦點回到它）。

type Focus = ReturnType<typeof useBravaisSessionFocus>;

export type BravaisArtistLinksInput = {
    collection: LibraryArtistSurfaceProps['collection'];
    view: ArtistView;
    /** 層內條目 key → 熱門歌曲 / 專輯。 */
    songByKey: ReadonlyMap<string, SongResult>;
    albumByKey: ReadonlyMap<string, LibraryArtistAlbum>;
    focus: Focus;
    onOpenAlbum: LibraryArtistSurfaceProps['onOpenAlbum'];
    onOpenArtist: LibraryArtistSurfaceProps['onOpenArtist'];
    onBack: () => void;
    onDone: () => void;
};

/** 這一頁歌手自己的身份（線上 / Navidrome 是描述 id，本地還認實體 id）。 */
const ownArtistIds = (collection: LibraryArtistSurfaceProps['collection']) => {
    const ids = new Set<string>([String(collection.id)]);
    if (collection.source === 'local' && collection.entityId) ids.add(String(collection.entityId));
    return ids;
};

export const useBravaisArtistLinks = (input: BravaisArtistLinksInput) => {
    const latest = useRef(input);
    latest.current = input;

    return useMemo(() => {
        const songOf = (key: string) => latest.current.songByKey.get(key);
        const offers = (action: Parameters<ArtistView['offers']>[0]) => latest.current.view.offers(action);
        const albumLink = (key: string) => {
            const song = songOf(key);
            return song && offers('open-album') ? resolveTrackAlbumLink(song, canResolveSongCatalogRef) : null;
        };
        const artistLink = (key: string, index: number) => {
            const song = songOf(key);
            if (!song || !offers('open-artist')) return null;
            const link = resolveTrackArtistLinks(song, canResolveSongCatalogRef)[index];
            if (!link || link.targetId === undefined) return null;
            return ownArtistIds(latest.current.collection).has(String(link.targetId)) ? null : link;
        };
        return {
            /** 單擊專輯磁貼：進入專輯（stage 已把被點的 slot 記成起點）。 */
            onOpenItem: (key: string) => {
                const album = latest.current.albumByKey.get(key);
                if (!album || !offers('open-album')) return;
                latest.current.focus.persistFocus(key);
                latest.current.view.actions.openAlbum(album);
            },
            onPlayItem: (key: string) => {
                const song = songOf(key);
                if (!song || !offers('play')) return;
                latest.current.focus.persistFocus(key);
                latest.current.view.actions.playSong(song);
            },
            onEnqueueItem: (key: string) => {
                const song = songOf(key);
                if (song && offers('enqueue')) latest.current.view.actions.enqueueSong(song);
            },
            canOpenAlbum: (key: string) => Boolean(albumLink(key)),
            onOpenAlbum: (key: string) => {
                const song = songOf(key);
                const link = albumLink(key);
                if (!song || !link) return;
                latest.current.focus.persistFocus(key);
                latest.current.onOpenAlbum(link.targetId, { ...link.album }, song);
            },
            canOpenArtist: (key: string, index: number) => Boolean(artistLink(key, index)),
            onOpenArtist: (key: string, index: number) => {
                const song = songOf(key);
                const link = artistLink(key, index);
                if (!song || !link || link.targetId === undefined) return;
                latest.current.focus.persistFocus(key);
                latest.current.onOpenArtist(link.targetId, { ...link.artist }, song);
            },
            onFocusEntry: (key: string | null) => latest.current.focus.noteFocus(key),
            onBack: () => latest.current.onBack(),
            onDone: () => latest.current.onDone(),
            onPlayScope: () => latest.current.view.actions.playScope(),
            onShuffleScope: () => latest.current.view.actions.shuffleScope(),
            onEnqueueScope: () => {
                latest.current.view.actions.enqueueScope();
            },
        };
    }, []);
};
