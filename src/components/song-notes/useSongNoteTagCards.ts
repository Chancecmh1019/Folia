import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryHomeCard } from '../../library/core/home/homeModel.contract';
import { getSongCoverUrl } from '../../services/onlineMusic/songMetadata';
import { getSizedCoverUrl } from '../../utils/coverUrl';
import { useAllSongNotes } from './useSongNotesStore';

// src/components/song-notes/useSongNoteTagCards.ts
// 首頁 Folia 組「標籤」頁籤的卡片：一個標籤一張（按標籤的先後），封面取這個標籤下最早打上的那首，寫「#標籤」和幾首。
// 點開去速記簿「時刻」展開整頁的那一組（songNoteNavigation 的 openSongNoteTag，呼叫方接）。網格與 Bravais 共用。

/** 卡片 raw 裡帶著標籤的 key（開啟時用）。 */
export type SongNoteTagCardRaw = { songNoteTag: string };

export const songNoteTagOfCard = (card: Pick<LibraryHomeCard, 'raw'>): string | null => {
    const raw = card.raw as Partial<SongNoteTagCardRaw> | undefined;
    return typeof raw?.songNoteTag === 'string' ? raw.songNoteTag : null;
};

/** 卡片封面的邊長（px，取最近的一檔縮圖）。 */
const COVER_PX = 512;

export const useSongNoteTagCards = (enabled = true): LibraryHomeCard[] => {
    const { t } = useTranslation();
    const { rows, tags } = useAllSongNotes(enabled);
    return useMemo(() => tags.flatMap(tag => {
        const tagged = rows.filter(row => row.tags.includes(tag.key));
        if (tagged.length === 0) return [];
        const first = [...tagged].sort((a, b) => (a.tagAddedAt[tag.key] ?? a.updatedAt) - (b.tagAddedAt[tag.key] ?? b.updatedAt))
            .find(row => getSongCoverUrl(row.song)) ?? tagged[0];
        const cover = getSongCoverUrl(first.song);
        const raw: SongNoteTagCardRaw = { songNoteTag: tag.key };
        return [{
            id: `song-note-tag:${tag.key}`,
            name: `#${tag.name}`,
            type: 'tag',
            coverUrl: cover ? getSizedCoverUrl(cover, COVER_PX) || cover : undefined,
            description: t('home.foliaTagDescription'),
            trackCount: tagged.length,
            raw,
        }];
    }), [rows, t, tags]);
};
