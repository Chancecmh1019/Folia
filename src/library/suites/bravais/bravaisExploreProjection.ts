import type { LatticeTile, WallEntryKind } from '../../../components/app/lattice/latticeModel';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { summaryOfSection } from '../../../components/app/lattice/exploreWall';
import type { WallSection } from '../../../components/app/lattice/wallLayout';
import type { BravaisItem, BravaisItemKind } from './bravaisLayer';
import { formatDuration } from './bravaisProjection';

// src/library/suites/bravais/bravaisExploreProjection.ts
// 探索頁籤的純投影：網格探索牆的條目（lattice/exploreWall 的 buildExploreTiles，經 useExploreWall 交來，同一份資料、同一個
// 去重與順序）→ 牆上的磁貼；每個有條目的 section → 一張標題磁貼（序號「01 / 12」、標題、「12 · 專輯 · 歌曲」，與網格的
// 標題磁貼 LatticeHeading 同樣的字）。排法不在這裡：層帶上 sections，牆按探索形狀鋪（bravaisWallShape）。

const KIND_OF_ENTRY: Record<WallEntryKind, BravaisItemKind> = {
    album: 'album',
    playlist: 'playlist',
    mix: 'playlist',
    artist: 'artist',
    song: 'track',
};

/**
 * 探索條目 → 磁貼。key 是條目的 id（歌曲是播放鍵，集合是 `collection:<型別>:<id>`，本機兩組裡的歌是 `<組 id>:<播放鍵>`，
 * 見 buildExploreTiles）；playbackKey 總是歌曲自己的播放鍵；徽標是種類（探索頁的詞）。
 */
export const projectExploreItems = (tiles: readonly LatticeTile[]): BravaisItem[] => tiles.map((tile) => {
    const item: BravaisItem = {
        key: tile.id,
        kind: tile.kind === 'song' ? 'track' : KIND_OF_ENTRY[tile.entryKind ?? 'playlist'],
        title: tile.title,
        subtitle: tile.artist,
        coverUrl: tile.coverUrl,
        badge: tile.label ?? '',
    };
    if (tile.kind !== 'song') return item;
    const { song } = tile;
    return {
        ...item,
        playbackKey: getPlaybackSongKey(song),
        album: song.album?.name,
        artists: song.artists?.map(artist => artist.name) ?? [],
        durationLabel: formatDuration(song.durationMs),
    };
});

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** 每個 section 的標題磁貼（按 section 的序號，與探索形狀的 headingAt 對上）。 */
export const projectExploreHeadings = (sections: readonly WallSection[], t: (key: string) => string): BravaisItem[] => (
    sections.map((section, index) => ({
        key: `heading:${section.key}`,
        kind: 'feed',
        title: section.heading,
        subtitle: summaryOfSection(section, t),
        badge: `${twoDigits(index + 1)} / ${twoDigits(sections.length)}`,
    }))
);
