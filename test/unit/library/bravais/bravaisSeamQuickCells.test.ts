import { describe, expect, it } from 'vitest';
import { pickQuickCells, planQuickCells, quickPriority, quickSlotsForWidth } from '@/library/suites/bravais/bravaisSeamQuickCells';

// test/unit/library/bravais/bravaisSeamQuickCells.test.ts
// 資訊條動作格（方案 C）：固定格之後按優先順序從「⋯」裡補，「⋯」佔一格；刪除這類不給優先順序的永遠在「⋯」裡；
// 全都放得下、「⋯」裡也不剩別的時不畫「⋯」。格數按寬度量。

const item = (id: string) => ({ id, priority: quickPriority(id) });

describe('planQuickCells', () => {
    const playlist = ['rename', 'add-to-playlist', 'collect-scratchpad', 'export-playlist', 'set-cover', 'delete-collection'].map(item);

    it('fills the free cells by priority and keeps the rest in the menu, in their menu order', () => {
        // 豎條 6 格：星標、列表兩個固定格，「⋯」一格，剩三格給加入歌單、速記簿、改名。
        const plan = planQuickCells(playlist, 6, 2, true);
        expect(plan.promoted.map(entry => entry.id)).toEqual(['add-to-playlist', 'collect-scratchpad', 'rename']);
        expect(plan.rest.map(entry => entry.id)).toEqual(['export-playlist', 'set-cover', 'delete-collection']);
        expect(plan.more).toBe(true);
    });

    it('never promotes an item without a priority, so the menu stays for it', () => {
        const plan = planQuickCells(playlist, 20, 0, false);
        expect(plan.promoted.map(entry => entry.id)).not.toContain('delete-collection');
        expect(plan.rest.map(entry => entry.id)).toEqual(['delete-collection']);
        expect(plan.more).toBe(true);
    });

    it('drops the menu when everything fits and nothing else lives there', () => {
        const plan = planQuickCells([item('reload'), item('edit-entity')], 3, 1, false);
        expect(plan.promoted.map(entry => entry.id)).toEqual(['reload', 'edit-entity']);
        expect(plan.more).toBe(false);
        // 有「摺疊資訊條」時「⋯」照樣要佔一格。
        expect(planQuickCells([item('reload'), item('edit-entity')], 3, 1, true).promoted.map(entry => entry.id)).toEqual(['reload']);
    });

    it('promotes everything before the first measurement, and nothing when there is no room', () => {
        expect(planQuickCells(playlist, null, 2, true).promoted).toHaveLength(5);
        expect(planQuickCells(playlist, 2, 2, true)).toMatchObject({ promoted: [], more: true });
    });
});

describe('pickQuickCells', () => {
    it('takes at most the given count by priority', () => {
        const home = ['home-import-playlist', 'home-refresh-folders', 'manage-hidden', 'home-import-folder', 'directory'].map(item);
        const { promoted, rest } = pickQuickCells(home, 2);
        expect(promoted.map(entry => entry.id)).toEqual(['directory', 'home-import-folder']);
        expect(rest.map(entry => entry.id)).toEqual(['home-import-playlist', 'home-refresh-folders', 'manage-hidden']);
    });
});

describe('quickSlotsForWidth', () => {
    it('counts how many cells and gaps fit', () => {
        // 豎條內容寬 256：36px 格、6px 間距正好六格。
        expect(quickSlotsForWidth(256, 36, 6)).toBe(6);
        expect(quickSlotsForWidth(245, 36, 6)).toBe(5);
        expect(quickSlotsForWidth(0, 36, 6)).toBe(0);
        expect(quickSlotsForWidth(100, 0, 6)).toBe(0);
    });
});
