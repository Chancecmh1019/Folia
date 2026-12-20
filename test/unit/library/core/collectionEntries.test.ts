import { describe, expect, it } from 'vitest';
import {
    buildDuplicateOccurrences,
    entryKeyAt,
    findEntryIndex,
    formatEntryKey,
    resolveRowAfterRemoval,
} from '@/library/core/collection/collectionEntries';
import { createLazyGridItems } from '@/library/suites/grid/collection/lazyGridItems';
import { getPlaybackSongKey } from '@/utils/appPlaybackGuards';
import type { SongResult } from '@/types';

// test/unit/library/core/collectionEntries.test.ts
// 條目鍵必須與網格卡片 id 完全一致：焦點、恢復記錄和刪除動畫都按這個鍵對上號，
// 換一個 renderer 也要能認出同一個條目。

const online = (id: string): SongResult => ({
    id,
    name: id,
    artists: [],
    album: { id: 0, name: '' },
    durationMs: 1,
    sourceRef: { kind: 'online', providerId: 'netease', mediaId: id },
} as SongResult);

const TRACKS = [online('a'), online('b'), online('a'), online('c'), online('a')];

describe('collection entries', () => {
    const { occurrences } = buildDuplicateOccurrences(TRACKS, null);

    it('numbers repeated songs by occurrence', () => {
        expect(TRACKS.map((_, index) => entryKeyAt(TRACKS, occurrences, index))).toEqual([
            formatEntryKey(getPlaybackSongKey(TRACKS[0]), 0),
            formatEntryKey(getPlaybackSongKey(TRACKS[1]), 0),
            formatEntryKey(getPlaybackSongKey(TRACKS[0]), 1),
            formatEntryKey(getPlaybackSongKey(TRACKS[3]), 0),
            formatEntryKey(getPlaybackSongKey(TRACKS[0]), 2),
        ]);
        expect(entryKeyAt(TRACKS, occurrences, 99)).toBeNull();
    });

    it('produces exactly the grid card ids', () => {
        const items = createLazyGridItems(TRACKS, occurrences);
        TRACKS.forEach((_, index) => {
            expect(entryKeyAt(TRACKS, occurrences, index)).toBe(items[index].id);
        });
    });

    it('finds an entry by key, including a later duplicate, and misses cleanly', () => {
        expect(findEntryIndex(TRACKS, occurrences, formatEntryKey(getPlaybackSongKey(TRACKS[0]), 2))).toBe(4);
        expect(findEntryIndex(TRACKS, occurrences, 'online:netease:zzz-0')).toBe(-1);
    });
});

describe('focus after removing the focused entry', () => {
    it('lands on the next row, or on the new last row when the last one went', () => {
        const before = ['a-0', 'b-0', 'c-0', 'd-0'];
        expect(resolveRowAfterRemoval(before, 1, ['a-0', 'c-0', 'd-0'])).toBe(1);
        expect(resolveRowAfterRemoval(before, 0, ['b-0', 'c-0', 'd-0'])).toBe(0);
        expect(resolveRowAfterRemoval(before, 3, ['a-0', 'b-0', 'c-0'])).toBe(2);
        expect(resolveRowAfterRemoval(['a-0'], 0, [])).toBe(-1);
    });

    it('counts the rows before it that survived, so removing every copy of a song still lands on the next row', () => {
        // 線上 / 本地歌單按歌刪：焦點在 a 的第二個條目上，a 的兩個條目都沒了。
        const before = ['a-0', 'b-0', 'a-1', 'c-0', 'd-0'];
        expect(resolveRowAfterRemoval(before, 2, ['b-0', 'c-0', 'd-0'])).toBe(1);
        // 刪的是最後一個同歌條目，後面沒有了：落到上一行。
        expect(resolveRowAfterRemoval(['b-0', 'a-0', 'c-0', 'a-1'], 3, ['b-0', 'c-0'])).toBe(1);
    });

    it('is not fooled by later duplicates whose occurrence shifts down', () => {
        // Navidrome 只刪一個下標：a 的第二個條目（a-1）沒了，原來的 a-2 變成 a-1，正是下一行。
        const before = ['a-0', 'b-0', 'a-1', 'a-2'];
        const after = ['a-0', 'b-0', 'a-1'];
        expect(after[resolveRowAfterRemoval(before, 2, after)]).toBe('a-1');
        expect(resolveRowAfterRemoval(before, 2, after)).toBe(2);
    });

    it('keeps the position when the entry was replaced in place', () => {
        // 每日推薦的「不喜歡」：原位換上新歌。
        expect(resolveRowAfterRemoval(['a-0', 'b-0', 'c-0'], 1, ['a-0', 'x-0', 'c-0'])).toBe(1);
    });
});
