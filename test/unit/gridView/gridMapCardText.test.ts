import { describe, expect, it } from 'vitest';
import { resolveGridMapCardTitle, resolveGridMapFolderLabel } from '../../../src/library/suites/grid/directory/gridMapCardText';

// test/unit/gridView/gridMapCardText.test.ts
// 釘住 GridMap 卡片上的資料夾文字：虛擬的「全部歌曲」沒有 path，但卡片照舊把名稱放在路徑的位置
// （標題、兩行描述、「本目錄 N 首」都按它判斷）——P3.1 丟過一次。

describe('GridMap card folder text', () => {
    it('uses the path of a real folder and compacts deep paths in the title', () => {
        const folder = { type: 'folder', name: 'Astros/Classics/Cello', path: 'Astros/Classics/Cello' };
        expect(resolveGridMapFolderLabel(folder)).toBe('Astros/Classics/Cello');
        expect(resolveGridMapCardTitle(folder)).toBe('Astros/…/Cello');
    });

    it('puts the virtual All Songs name where a folder path goes, although it has no path', () => {
        for (const name of ['All Songs', '全部歌曲']) {
            const allSongs = { type: 'folder', name, isVirtual: true };
            expect(resolveGridMapFolderLabel(allSongs)).toBe(name);
            expect(resolveGridMapCardTitle(allSongs)).toBe(name);
        }
    });

    it('has no folder label for other cards', () => {
        expect(resolveGridMapFolderLabel({ type: 'playlist', name: 'Mix', isVirtual: true })).toBe('');
        expect(resolveGridMapFolderLabel({ type: 'album', name: 'Unknown Album', isVirtual: true })).toBe('');
        expect(resolveGridMapCardTitle({ type: 'album', name: 'A/B/C' })).toBe('A/B/C');
    });
});
