import type { TFunction } from 'i18next';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { formatNoteAt, type SongNoteRow, type SongNoteTag } from '../../song-notes/songNotesModel';

// src/components/app/scratchpad/commentCards.ts
// 速記簿「時刻」頁共用的小函式：目錄卡上寫什麼（總覽第四行、展開整頁）、標籤怎麼顯示、展開整頁怎麼按標籤分組，
// 以及另外三頁卡片上那一小行標籤。

/** 一個標籤顯示成什麼：有寫法用寫法，沒有（標籤表裡丟了）就用 key。 */
export const tagLabel = (key: string, tags: ReadonlyMap<string, SongNoteTag>): string => tags.get(key)?.name ?? key;

/** 計數：「3 條」，掛著時刻的另寫「· 2 處」。 */
export const commentCountsLabel = (row: Pick<SongNoteRow, 'commentCount' | 'timedCount'>, t: TFunction): string => {
    const parts = [t('songNotes.commentCount', { count: row.commentCount })];
    if (row.timedCount > 0) parts.push(t('songNotes.timedCount', { count: row.timedCount }));
    return parts.join(' · ');
};

/** 目錄卡上的字：歌手、前兩個標籤、最新一條評論（只是一道刻痕時寫「標記在 01:47」）、計數。 */
export const catalogCardFields = (row: SongNoteRow, tags: ReadonlyMap<string, SongNoteTag>, t: TFunction) => {
    const latest = row.latestComment;
    const quote = latest?.text || (latest?.at !== undefined ? t('songNotes.markOnly', { at: formatNoteAt(latest.at) }) : '');
    return {
        meta: getSongArtistLabel(row.song),
        tagLine: row.tags.slice(0, 2).map(key => `#${tagLabel(key, tags)}`).join('  '),
        quote,
        counts: row.commentCount > 0 ? commentCountsLabel(row, t) : t('songNotes.tagsOnly', { count: row.tags.length }),
    };
};

/** 「未加標籤」那一組的 key（標籤的 key 是規整後的小寫字，不會以 \u0000 開頭）。 */
export const UNTAGGED_GROUP_KEY = '\u0000untagged';

/** 展開整頁裡的一組：一個標籤（tagKey 為 null 的是「未加標籤」）和這組裡的歌。 */
export type SongNoteTagGroup = { key: string; tagKey: string | null; name: string; rows: SongNoteRow[] };

/**
 * 按標籤分組：標籤按先後（標籤表裡丟了的排在最後，用 key 當名字），組裡的歌按打上這個標籤的先後（使用者定：不能手動排）；
 * 一首歌有幾個標籤就出現在幾組裡。沒打標籤的歌放在最後一組，新評論過的在前。matches 給了就只留搜到的歌，空組不要。
 */
export const buildSongNoteTagGroups = (
    rows: readonly SongNoteRow[],
    tags: readonly SongNoteTag[],
    matches: ReadonlySet<string> | null,
    untaggedName: string,
): SongNoteTagGroup[] => {
    const kept = matches ? rows.filter(row => matches.has(row.key)) : [...rows];
    const byTag = new Map<string, SongNoteRow[]>();
    const untagged: SongNoteRow[] = [];
    for (const row of kept) {
        if (row.tags.length === 0) untagged.push(row);
        for (const key of row.tags) {
            const list = byTag.get(key);
            if (list) list.push(row);
            else byTag.set(key, [row]);
        }
    }
    const known = new Set(tags.map(tag => tag.key));
    const order = [...tags.map(tag => ({ key: tag.key, name: tag.name })), ...[...byTag.keys()].filter(key => !known.has(key)).map(key => ({ key, name: key }))];
    const groups: SongNoteTagGroup[] = [];
    for (const tag of order) {
        const list = byTag.get(tag.key);
        if (!list || list.length === 0) continue;
        const sorted = [...list].sort((a, b) => (a.tagAddedAt[tag.key] ?? a.updatedAt) - (b.tagAddedAt[tag.key] ?? b.updatedAt));
        groups.push({ key: tag.key, tagKey: tag.key, name: tag.name, rows: sorted });
    }
    if (untagged.length > 0) {
        groups.push({ key: UNTAGGED_GROUP_KEY, tagKey: null, name: untaggedName, rows: [...untagged].sort((a, b) => b.updatedAt - a.updatedAt) });
    }
    return groups;
};

/** 另外三頁卡片、行上的那一小行：前兩個標籤、評論數（「#夜車 #City Pop · 3 條」）。沒寫過評論、沒打標籤的歌是空的。 */
export const songNoteChipLine = (row: SongNoteRow | undefined, tags: ReadonlyMap<string, SongNoteTag>, t: TFunction): string => {
    if (!row) return '';
    const parts = row.tags.slice(0, 2).map(key => `#${tagLabel(key, tags)}`);
    if (row.tags.length > 2) parts.push(`+${row.tags.length - 2}`);
    const head = parts.join(' ');
    if (row.commentCount === 0) return head;
    const count = t('songNotes.commentCount', { count: row.commentCount });
    return head ? `${head} · ${count}` : count;
};
