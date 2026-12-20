import { describe, expect, it, vi } from 'vitest';
import { filterViewSurface } from '../../../src/components/command-palette/surfaces/filterViewSurface';
import type { CommandPaletteContext } from '../../../src/components/command-palette/types';
import type { CommandSurfaceArgs } from '../../../src/components/command-palette/surfaces/types';
import type { GridSurfaceState } from '../../../src/types/gridCommandSurface';

// test/unit/command-palette/filterViewSurface.test.ts
// 篩選框接的是「誰註冊了 filter」，而 --play / --add 打的是「曲目網格的那兩個按鈕」——
// 這兩者不是同一批介面。三個網格都註冊篩選，只有 GridView 有那兩個按鈕，所以「flag 在沒有
// 網格的地方該不存在」不是邊角情況，是這條方言的作用域本身。

const gridState = (): GridSurfaceState => ({
    availableActions: ['play-filtered', 'enqueue-filtered'],
    filteredTrackCount: 4,
    isFilterActive: true,
    sortField: 'fileName',
    sortDirection: 'asc',
    isInfoPanelOpen: false,
    isTrackListOpen: false,
    isEditMode: false,
});

const createArgs = (query: string, { withGrid }: { withGrid: boolean }) => {
    const setFilterQuery = vi.fn();
    const run = vi.fn();
    const setQuery = vi.fn();
    const context = {
        scope: {
            view: 'home',
            filter: { getQuery: () => query, setQuery: setFilterQuery, getAnchor: () => null },
            grid: withGrid ? { getState: gridState, run } : null,
        },
    } as unknown as CommandPaletteContext;

    return { args: { context, query, setQuery } as unknown as CommandSurfaceArgs, setFilterQuery, run, setQuery };
};

describe('filter view surface', () => {
    it('keeps the flag out of the grid it is filtering', () => {
        const { args, setFilterQuery } = createArgs('midnight --play', { withGrid: true });

        filterViewSurface.onQueryChange?.(args);

        expect(setFilterQuery).toHaveBeenCalledWith('midnight');
    });

    it('runs the matching action on Enter and then drops the flag', () => {
        const { args, run, setQuery } = createArgs('midnight --add', { withGrid: true });

        filterViewSurface.onSubmit?.(args);

        expect(run).toHaveBeenCalledWith('enqueue-filtered');
        expect(setQuery).toHaveBeenCalledWith('midnight');
    });

    it('swallows Enter without a flag, as the grids own box did', () => {
        const { args, run, setQuery } = createArgs('midnight', { withGrid: true });

        expect(filterViewSurface.onSubmit?.(args)).toBe(true);
        expect(run).not.toHaveBeenCalled();
        expect(setQuery).not.toHaveBeenCalled();
    });

    it('treats the flag as plain text where no grid can act on it', () => {
        const { args, setFilterQuery, setQuery } = createArgs('midnight --play', { withGrid: false });

        filterViewSurface.onQueryChange?.(args);
        filterViewSurface.onSubmit?.(args);

        // 不剝、不動作：那些介面上根本沒有這條方言，悄悄吃掉幾個字元只會讓篩選結果對不上框裡寫的。
        expect(setFilterQuery).toHaveBeenCalledWith('midnight --play');
        expect(setQuery).not.toHaveBeenCalled();
    });
});

// B7：bravais 的過濾框裡按 ↓，把鍵盤焦點交給牆上的 rank 0（過濾詞保留）；處理了才吞掉這次按鍵並停止冒泡，
// 否則同一次按鍵還會落到牆的方向鍵上多走一格。沒提供 focusResults 的 surface（網格）保持原樣。
describe('filter view surface: arrow down into the results', () => {
    const keyEvent = (key: string, modifiers: Partial<KeyboardEvent> = {}) => ({
        key,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        stopPropagation: vi.fn(),
        ...modifiers,
    }) as unknown as KeyboardEvent;
    const argsWith = (focusResults?: () => boolean) => ({
        context: { scope: { view: 'home', filter: { getQuery: () => 'a', setQuery: vi.fn(), getAnchor: () => null, focusResults }, grid: null } },
    }) as unknown as CommandSurfaceArgs;

    it('hands ↓ to the surface and stops it there when the surface took it', () => {
        const focusResults = vi.fn(() => true);
        const event = keyEvent('ArrowDown');
        expect(filterViewSurface.onKeyDown?.(event, argsWith(focusResults))).toBe(true);
        expect(focusResults).toHaveBeenCalledTimes(1);
        expect(event.stopPropagation).toHaveBeenCalled();
    });

    it('leaves other keys, modified arrows and surfaces without focusResults alone', () => {
        const focusResults = vi.fn(() => true);
        expect(filterViewSurface.onKeyDown?.(keyEvent('ArrowUp'), argsWith(focusResults))).toBe(false);
        expect(filterViewSurface.onKeyDown?.(keyEvent('ArrowDown', { shiftKey: true }), argsWith(focusResults))).toBe(false);
        expect(focusResults).not.toHaveBeenCalled();
        expect(filterViewSurface.onKeyDown?.(keyEvent('ArrowDown'), argsWith())).toBe(false);
        expect(filterViewSurface.onKeyDown?.(keyEvent('ArrowDown'), argsWith(() => false))).toBe(false);
    });
});
