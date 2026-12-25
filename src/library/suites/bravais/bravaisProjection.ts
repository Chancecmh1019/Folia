import { traditionalMusicText } from '../../../utils/traditionalMusicDisplay';
import type { SongResult, UnifiedSong } from '../../../types';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import type { BravaisItem, BravaisItemKind } from './bravaisLayer';
import { formatCollectionBadge, resolveBravaisTileForm, resolveCollectionTrackCount } from './bravaisTileForm';

// src/library/suites/bravais/bravaisProjection.ts
// core 資料 → 磁貼條目（BravaisItem）的純投影，surface 用它們拼層描述。曲目的展示欄位（歌手、封面、時長、
// 可播放性）由呼叫方經 describeTrack 注入：surface 用 services/onlineMusic 的後設資料 helper，單測給假的。

/** 首頁卡片的條目 key（與集合的條目鍵分開名稱空間：同一面牆上兩種 key 不會撞）。 */
export const homeCardItemKey = (card: Pick<LibraryHomeCard, 'id' | 'type'>) => `card:${card.type ?? 'item'}:${card.id}`;

/** 卡片型別 → 磁貼種類。電臺與每日推薦是 feed；未知型別當歌單（首頁的線上集合大多是歌單）。 */
export const homeCardKind = (type: string | undefined): BravaisItemKind => {
    switch (type) {
        case 'album': return 'album';
        case 'artist': return 'artist';
        case 'folder': return 'folder';
        case 'tag': return 'tag';
        case 'radio':
        case 'daily_recommendations': return 'feed';
        default: return 'playlist';
    }
};

export type HomeCardLabels = {
    /** 種類徽標（歌單 / 專輯 / 電臺…）。 */
    kindLabel: (kind: BravaisItemKind) => string;
    /** 「N 首」。 */
    trackCount: (count: number) => string;
};

/**
 * 一張首頁卡片 → 磁貼條目（首頁 surface 與效能探針共用）。集合（resolveBravaisTileForm 判為 stack）的曲目數並進型別標籤
 * （「歌單 · 124」），可訪問名裡另有「N 首」（trackCountLabel），副標題只留描述；其餘的曲目數仍拼在副標題前面。
 * direct：點了直接播放（私人 FM），不是集合。
 */
export const projectHomeCardItem = (
    card: LibraryHomeCard,
    labels: HomeCardLabels,
    { key = homeCardItemKey(card), direct = false }: { key?: string; direct?: boolean } = {},
): BravaisItem => {
    const kind = homeCardKind(card.type);
    const collectionCount = resolveCollectionTrackCount(resolveBravaisTileForm({ kind, direct }), card.trackCount);
    const count = collectionCount === undefined && typeof card.trackCount === 'number' && card.trackCount > 0 ? labels.trackCount(card.trackCount) : '';
    const item: BravaisItem = {
        key,
        kind,
        title: traditionalMusicText(card.name),
        subtitle: [count, card.description].filter(Boolean).join(' · '),
        coverUrl: card.coverUrl,
        badge: formatCollectionBadge(labels.kindLabel(kind), collectionCount),
    };
    if (collectionCount !== undefined) item.trackCountLabel = labels.trackCount(collectionCount);
    return item;
};

export const projectHomeCards = (cards: readonly LibraryHomeCard[], labels: HomeCardLabels): BravaisItem[] => (
    cards.map(card => projectHomeCardItem(card, labels))
);

/** 一首歌在磁貼與聚焦卡上要的展示欄位。 */
export type TrackDescription = {
    artists: readonly string[];
    album: string;
    coverUrl?: string;
    /** coverUrl 是专辑借给这首的（它自己没封面，#1507），不是它自己的。 */
    albumCoverLent?: boolean;
    durationMs: number;
    playbackKey: string;
    unavailable: boolean;
    /** 副標題後面接的一句（混合來源的歌單裡這首來自哪裡、來源不在時的原因）；沒有就不接。 */
    note?: string;
    /** 副標題的懸停說明（換過來源的行：原來是哪個來源的歌）；沒有就不給。 */
    hint?: string;
};

export const formatDuration = (durationMs: number) => {
    if (!Number.isFinite(durationMs) || durationMs <= 0) return '';
    const totalSeconds = Math.floor(durationMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

/** 徽標上的序號：兩位起，條目多時跟著位數走。 */
export const formatEntryBadge = (index: number, total: number) => (
    String(index + 1).padStart(Math.max(2, String(total).length), '0')
);

/**
 * 集合的曲目 → 條目。key 是 core 的條目鍵（entryKeyAt，重複的歌帶序號），與瀏覽會話的 focusedEntryKey 同一套；
 * 拿不到條目鍵的（理論上不會）跳過。聽歌排行裡的歌帶著平臺給的播放次數（listenCount），副標題後面接上 listenCountLabel 給的那句。
 */
export const projectCollectionTracks = (
    tracks: readonly SongResult[],
    entryKeyAt: (index: number) => string | null,
    describeTrack: (track: SongResult) => TrackDescription,
    unknownArtist: string,
    listenCountLabel?: (count: number) => string,
): BravaisItem[] => {
    const items: BravaisItem[] = [];
    tracks.forEach((track, index) => {
        const key = entryKeyAt(index);
        if (!key) return;
        const description = describeTrack(track);
        const listenCount = (track as UnifiedSong).listenCount;
        const named = traditionalMusicText(description.artists.join(', ') || description.album || unknownArtist, track);
        const who = description.note ? `${named} · ${description.note}` : named;
        items.push({
            key,
            kind: 'track',
            title: traditionalMusicText(track.name, track),
            subtitle: typeof listenCount === 'number' && listenCountLabel ? `${who} · ${listenCountLabel(listenCount)}` : who,
            coverUrl: description.coverUrl,
            ...(description.albumCoverLent ? { albumCoverLent: true } : {}),
            badge: formatEntryBadge(index, tracks.length),
            badgeIsIndex: true,
            playbackKey: description.playbackKey,
            album: traditionalMusicText(description.album || '', track) || undefined,
            artists: description.artists.map(name => traditionalMusicText(name, track)),
            durationLabel: formatDuration(description.durationMs),
            unavailable: description.unavailable || undefined,
            ...(description.hint ? { subtitleHint: description.hint } : {}),
        });
    });
    return items;
};

/** 正在播放的那首在這一層裡的條目 key（同一首出現多次時取第一次）。 */
export const findNowPlayingKey = (items: readonly BravaisItem[], playbackKey: string | null): string | null => {
    if (!playbackKey) return null;
    return items.find(item => item.playbackKey === playbackKey)?.key ?? null;
};

/** 已在播放佇列裡的條目 key。 */
export const collectQueuedKeys = (items: readonly BravaisItem[], queuedPlaybackKeys: ReadonlySet<string>): Set<string> => {
    const keys = new Set<string>();
    if (queuedPlaybackKeys.size === 0) return keys;
    for (const item of items) {
        if (item.playbackKey && queuedPlaybackKeys.has(item.playbackKey)) keys.add(item.key);
    }
    return keys;
};
