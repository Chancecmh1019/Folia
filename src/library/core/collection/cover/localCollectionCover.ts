import type { LocalLibraryGroup, LocalSong } from '../../../../types';

// src/library/core/collection/cover/localCollectionCover.ts
// 本地集合（資料夾、專輯、歌單）自定義封面的純規則：用哪個鍵記、什麼時候蓋過自動封面、poster.png 去哪個資料夾找。
// 自定義封面只是曲庫裡這個集合自己的圖，不寫進歌曲檔案，也不隨集合裡的歌變化；圖片的位元組在設定那一刻存下來
// （localCollectionCovers.service），這裡只認鍵與 URL。
// 功能的其它部分：儲存與執行時 URL 在同目錄的 localCollectionCovers.service，取圖與縮放（畫布、目錄控制程式碼）在
// services/localCollectionCoverSources，對話方塊在 components/local-collection-cover/；接入點是
// core/home/useLibraryHomeLocal（首頁卡片）、core/artist/useArtistView（本地歌手頁的專輯）與
// library/app/GridViewOverlayHost（集合層）。

/** 封面從哪裡來的（只作記錄，顯示時不區分）。 */
export type LocalCollectionCoverOrigin = 'poster' | 'upload' | 'song';

/** 判定一個本地集合身份需要的欄位：首頁分組（LocalLibraryGroup）與集合描述都滿足。 */
export type LocalCollectionCoverTarget = {
    type: string;
    id: string | number;
    entityId?: string;
    playlistId?: string;
};

const stripPrefix = (value: string, prefix: string) => (value.startsWith(prefix) ? value.slice(prefix.length) : value);

/**
 * 自定義封面的鍵；不能設的集合（歌手、線上 / Navidrome 的型別）為 null。選的都是重掃、重啟後不變的身份：
 * - 資料夾：分組 id `folder-<相對根的路徑>` 去掉字首，就是資料夾路徑本身（「全部歌曲」是固定的 `__all-songs__`）；
 *   資料夾名不能改，重新匯入同一個資料夾還是同一個路徑。不用描述的 name：「全部歌曲」的 name 隨介面語言變。
 * - 專輯：曲庫實體 id（local_library_entities 裡存著，重掃按別名歸回同一個實體）；catalog 還沒讀好時的舊分組
 *   （`album-<標籤>`）沒有實體 id，退回分組 id。
 * - 歌單：本地歌單 id（建立時生成，改名不變）。
 */
export const localCollectionCoverKey = (target: LocalCollectionCoverTarget | null | undefined): string | null => {
    if (!target) return null;
    const id = String(target.id);
    if (target.type === 'folder') return `folder:${stripPrefix(id, 'folder-')}`;
    if (target.type === 'album') return `album:${target.entityId || id}`;
    if (target.type === 'playlist') return `playlist:${target.playlistId || stripPrefix(id, 'playlist-')}`;
    return null;
};

/** 這個集合能不能設自定義封面。 */
export const supportsLocalCollectionCover = (target: LocalCollectionCoverTarget | null | undefined): boolean => (
    localCollectionCoverKey(target) !== null
);

/** 集合實際顯示的封面：設了自定義封面就是它，否則是自動封面（由集合裡的歌推出來的那張）。 */
export const resolveLocalCollectionCover = (
    target: LocalCollectionCoverTarget | null | undefined,
    automaticCoverUrl: string | undefined,
    overrides: ReadonlyMap<string, string>,
): string | undefined => {
    const key = localCollectionCoverKey(target);
    return (key ? overrides.get(key) : undefined) ?? automaticCoverUrl;
};

/**
 * 画集合里的曲目时，自己没封面的歌用的那张（集合描述的 automaticCoverUrl，Bravais 的专辑墙用它）。本地专辑是专辑借给
 * 歌的封面（#1507）：设了自定义专辑封面就是它，否则是按播放器规则推出来的自动封面——和播放器、列表行是同一张查表
 * （collection/cover/localAlbumCoverFallback，经 catalog 的 albumCoverOf 交来）。专辑什么都借不出时（比如歌只有没启用的
 * 在线匹配封面），退回集合的自动封面，墙上照旧拼它，不留一面空墙。catalog 还不能借（没读好）时，以及文件夹、歌单
 * （不借），也是集合的自动封面。自带封面的歌照旧画自己的，不经这里。
 */
export const resolveLocalCollectionTrackCover = (
    target: LocalCollectionCoverTarget,
    automaticCoverUrl: string | undefined,
    albumCoverOf: ((albumEntityId: string, size?: number) => string | undefined) | undefined,
    size: number,
): string | undefined => {
    if (target.type !== 'album' || !target.entityId || !albumCoverOf) return automaticCoverUrl;
    return albumCoverOf(target.entityId, size) ?? automaticCoverUrl;
};

/** 一组带封面的条目按各自的键换上自定义封面；没有一个要换时返回原数组（memo 的下游不白算）。 */
const applyCoverOverrides = <T extends { readonly coverUrl?: unknown }>(
    items: readonly T[],
    keyOf: (item: T) => string | null,
    overrides: ReadonlyMap<string, string>,
): readonly T[] => {
    if (overrides.size === 0) return items;
    let changed = false;
    const next = items.map(item => {
        const key = keyOf(item);
        const override = key ? overrides.get(key) : undefined;
        if (!override || override === item.coverUrl) return item;
        changed = true;
        return { ...item, coverUrl: override };
    });
    return changed ? next : items;
};

/** 首頁分組換上自定義封面；沒有一個要換時返回原陣列。 */
export const applyLocalCollectionCoverOverrides = <T extends LocalLibraryGroup>(
    groups: T[],
    overrides: ReadonlyMap<string, string>,
): T[] => applyCoverOverrides(groups, localCollectionCoverKey, overrides) as T[];

/**
 * 本地歌手頁的專輯換上自定義封面：專輯條目的 id 就是曲庫裡專輯實體的 id（core/artist/artistModel 按跟隨重定向後的
 * 實體分組），與首頁專輯分組、由它開啟的專輯頁是同一個鍵，所以三處顯示同一張圖。「未知專輯」那一項沒有實體，鍵裡
 * 也不會有它的封面。沒有一個要換時返回原陣列。
 */
export const applyLocalArtistAlbumCoverOverrides = <T extends { readonly id: string | number; readonly coverUrl?: string }>(
    albums: readonly T[],
    overrides: ReadonlyMap<string, string>,
): readonly T[] => applyCoverOverrides(
    albums,
    album => localCollectionCoverKey({ type: 'album', id: album.id, entityId: String(album.id) }),
    overrides,
);

/**
 * poster.png 去哪個資料夾找（曲庫裡的資料夾路徑，含根資料夾名）；沒有對應資料夾時為 null。
 * 資料夾就是它自己（「全部歌曲」沒有資料夾）；專輯只有在它的歌全都在同一個資料夾裡時才算有資料夾；
 * 歌單是使用者自己排的一組歌，沒有資料夾。
 */
export const resolveLocalCollectionPosterFolder = (
    target: LocalCollectionCoverTarget & { name?: string; isVirtual?: boolean },
    songs: ReadonlyArray<Pick<LocalSong, 'folderName'>>,
): string | null => {
    if (target.type === 'folder') {
        if (target.isVirtual) return null;
        const folder = stripPrefix(String(target.id), 'folder-');
        return folder || target.name || null;
    }
    if (target.type !== 'album' || songs.length === 0) return null;
    const folder = songs[0].folderName;
    if (!folder) return null;
    return songs.every(song => song.folderName === folder) ? folder : null;
};

/** 用歌曲封面時，一首歌拿哪張圖：與自動封面同一條偏好（選了線上封面的先線上，否則先本地）。 */
export const resolveLocalSongCoverCandidates = (
    song: Pick<LocalSong, 'useOnlineCover' | 'localCoverAssetId' | 'onlineMetadata' | 'libraryCover'>,
    coverAssetUrl: (assetId: string | undefined, size?: number) => string | null,
    size?: number,
): string[] => {
    const local = coverAssetUrl(song.localCoverAssetId, size) || undefined;
    const online = song.onlineMetadata?.coverUrl || undefined;
    const saved = song.libraryCover ? coverAssetUrl(song.libraryCover.assetId, size) : null;
    const ordered = song.useOnlineCover ? [saved, online, local] : [saved, local, online];
    return ordered.filter((url): url is string => Boolean(url));
};

/** 「用一首歌的封面」列表裡的一項：同一張封面的歌只列一次（專輯裡的歌往往共用一張），記著有幾首。 */
export type LocalSongCoverPick = {
    /** 代表這張封面的那首歌（列表裡第一首用它的歌）。 */
    songId: string;
    title: string;
    /** 列表裡顯示的那張圖（縮圖尺寸）。 */
    coverUrl: string;
    songCount: number;
};

/**
 * 「用一首歌的封面」列表的一首候選歌：本地集合裡是曲庫的歌，Folia 聚合歌單裡還有別的來源的條目（封面是存著的快照裡的
 * 那張）。covers 是原圖的候選地址（按偏好排好，第一張是這首歌的封面身份），thumbnail 是列表裡顯示的那張。
 */
export type CollectionCoverSong = {
    id: string;
    title: string;
    covers: string[];
    thumbnail?: string;
};

/** 曲庫裡的一首歌 → 候選歌。 */
export const toLocalCoverSong = (
    song: Pick<LocalSong, 'id' | 'title' | 'useOnlineCover' | 'localCoverAssetId' | 'onlineMetadata' | 'libraryCover'>,
    coverAssetUrl: (assetId: string | undefined, size?: number) => string | null,
    thumbnailSize: number,
): CollectionCoverSong => ({
    id: song.id,
    title: song.title,
    covers: resolveLocalSongCoverCandidates(song, coverAssetUrl),
    thumbnail: resolveLocalSongCoverCandidates(song, coverAssetUrl, thumbnailSize)[0],
});

/**
 * Folia 聚合歌單的條目 → 候選歌，按歌單裡的順序：本地歌從曲庫取（曲庫裡已經沒有的跳過），別的來源的條目用
 * coverOf 給的那張（存著的快照裡的封面地址）。id 用條目的 key（本地歌的 key 帶 `local:` 字首，不會和別的來源撞）。
 */
export const buildFoliaPlaylistCoverSongs = <Song extends { name?: string }>(
    entries: ReadonlyArray<{ key: string; song: Song }>,
    localSongOf: (entry: { key: string }) => Pick<LocalSong, 'id' | 'title' | 'useOnlineCover' | 'localCoverAssetId' | 'onlineMetadata' | 'libraryCover'> | null | undefined,
    isLocalEntry: (entry: { key: string }) => boolean,
    coverOf: (song: Song) => string | undefined,
    coverAssetUrl: (assetId: string | undefined, size?: number) => string | null,
    thumbnailSize: number,
): CollectionCoverSong[] => entries.flatMap(entry => {
    if (isLocalEntry(entry)) {
        const local = localSongOf(entry);
        return local ? [{ ...toLocalCoverSong(local, coverAssetUrl, thumbnailSize), id: entry.key }] : [];
    }
    const cover = coverOf(entry.song);
    return [{ id: entry.key, title: entry.song.name ?? '', covers: cover ? [cover] : [] }];
});

/** 候選歌 → 可選的封面，按歌的順序；沒有封面的歌不列，首選的是同一張圖的歌合成一項。 */
export const buildCoverPicks = (songs: readonly CollectionCoverSong[]): LocalSongCoverPick[] => {
    const picks = new Map<string, LocalSongCoverPick>();
    songs.forEach(song => {
        const [identity] = song.covers;
        if (!identity) return;
        const existing = picks.get(identity);
        if (existing) {
            existing.songCount += 1;
            return;
        }
        picks.set(identity, { songId: song.id, title: song.title, coverUrl: song.thumbnail ?? identity, songCount: 1 });
    });
    return [...picks.values()];
};

/**
 * 集合裡的歌 → 可選的封面，按歌在集合裡的順序；沒有封面的歌不列。兩首歌首選的是同一張圖（同一個本地封面資源
 * ——資源按內容定址，內容相同就是同一個 id——或同一個線上地址）時合成一項。
 */
export const buildLocalSongCoverPicks = (
    songs: ReadonlyArray<Pick<LocalSong, 'id' | 'title' | 'useOnlineCover' | 'localCoverAssetId' | 'onlineMetadata' | 'libraryCover'>>,
    coverAssetUrl: (assetId: string | undefined, size?: number) => string | null,
    thumbnailSize: number,
): LocalSongCoverPick[] => buildCoverPicks(songs.map(song => toLocalCoverSong(song, coverAssetUrl, thumbnailSize)));
