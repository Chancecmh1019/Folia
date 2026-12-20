import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAllSongNotes } from '../../song-notes/useSongNotesStore';
import { songNoteChipLine } from './commentCards';

// src/components/app/scratchpad/useSongNoteChipLines.ts
// 速記簿、播放歷史、播放佇列三頁的卡片和行上那一小行（這首的標籤與評論數，只是顯示）：歌的 key → 那一行字。
// 沒寫過評論、沒打標籤的歌不在表裡。資料和「時刻」頁、首頁標籤頁籤同一份（useAllSongNotes，同一個版本只讀一次庫）。

export const useSongNoteChipLines = (enabled = true): ReadonlyMap<string, string> => {
    const { t } = useTranslation();
    const { rows, tags } = useAllSongNotes(enabled);
    return useMemo(() => {
        const tagMap = new Map(tags.map(tag => [tag.key, tag]));
        const lines = new Map<string, string>();
        for (const row of rows) {
            const line = songNoteChipLine(row, tagMap, t);
            if (line) lines.set(row.key, line);
        }
        return lines;
    }, [rows, t, tags]);
};
