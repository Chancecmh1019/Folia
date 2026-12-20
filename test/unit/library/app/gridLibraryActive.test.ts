import { afterEach, describe, expect, it } from 'vitest';
import '@/library/registry';
import { GRID_LIBRARY_SUITE_ID, isGridLibraryActive, isGridLibrarySuite } from '@/library/app/gridLibraryActive';
import { useLibrarySuiteStore } from '@/library/core/suite/useLibrarySuiteStore';

// test/unit/library/app/gridLibraryActive.test.ts
// 「當前是網格」的共享謂詞：只有網格介面讀的設定（首頁卡片樣式、記住卡片位置、網格卡片、海報牆按鈕滑動去向）
// 在設定頁、設定搜尋、命令面板與思索裡的門控都用它。和 bravaisLibraryActive 一樣比較生效 suite：
// 存著一個不存在的 id 時生效的是網格，謂詞為真。

afterEach(() => {
    useLibrarySuiteStore.setState({ suite: 'grid' });
});

describe('isGridLibrarySuite', () => {
    it('matches only the grid id', () => {
        expect(GRID_LIBRARY_SUITE_ID).toBe('grid');
        expect(isGridLibrarySuite('grid')).toBe(true);
        expect(isGridLibrarySuite('bravais')).toBe(false);
        expect(isGridLibrarySuite('tui')).toBe(false);
    });
});

describe('isGridLibraryActive', () => {
    it('follows the effective suite, not the stored id', () => {
        useLibrarySuiteStore.setState({ suite: 'grid' });
        expect(isGridLibraryActive()).toBe(true);
        useLibrarySuiteStore.setState({ suite: 'bravais' });
        expect(isGridLibraryActive()).toBe(false);
        // An id the registry does not know resolves to the default suite, the grid.
        useLibrarySuiteStore.setState({ suite: 'retired' });
        expect(isGridLibraryActive()).toBe(true);
    });
});
