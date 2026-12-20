// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { CommandPaletteContext } from '@/components/command-palette/types';

// test/unit/settings/libraryGridOnlySettings.test.ts
// 設定裡只對一種資料庫介面起作用的項，在別的介面下不出現：首頁卡片樣式、記住首頁卡片位置、「網格卡片」整組、
// 海報牆按鈕的滑動去向只在網格生效時出現；正在播放卡片的「在首頁顯示」在 bravais（牆）下不出現（卡片在牆上常在）。
// 這裡釘住設定搜尋與對應命令的可用性，頁面本身與它們讀同一個謂詞。

const echo = (key: string) => key;

afterEach(async () => {
    const { useLibrarySuiteStore } = await import('@/library/core/suite/useLibrarySuiteStore');
    useLibrarySuiteStore.setState({ suite: 'grid' });
});

const useSuite = async (suite: 'grid' | 'bravais') => {
    const { useLibrarySuiteStore } = await import('@/library/core/suite/useLibrarySuiteStore');
    useLibrarySuiteStore.setState({ suite });
};

const searchTargets = async () => {
    const { SETTINGS_PAGE_OPTIONS } = await import('@/components/modal/settings/pages');
    const { buildSettingsNavGroups } = await import('@/components/modal/settings/navigation/settingsNavModel');
    const { buildSettingsSearchEntries } = await import('@/components/modal/settings/navigation/settingsNavSearch');
    return new Set(buildSettingsSearchEntries(
        buildSettingsNavGroups(echo, { isElectron: false }),
        SETTINGS_PAGE_OPTIONS,
        echo,
        { isElectron: false },
    ).map(entry => entry.targetId));
};

const GRID_ONLY_TARGETS = ['grid3dCardStyle', 'rememberHomeCardPosition', 'gridViewCardSettings', 'gridViewFullBleedCover', 'gridSlideTarget'];

describe('settings that only one library UI reads', () => {
    it('are found by the search only under the UI that reads them', async () => {
        await useSuite('grid');
        const underGrid = await searchTargets();
        for (const target of GRID_ONLY_TARGETS) expect(underGrid.has(target), target).toBe(true);
        expect(underGrid.has('stageTrackPillOnHome')).toBe(true);

        await useSuite('bravais');
        const underBravais = await searchTargets();
        for (const target of GRID_ONLY_TARGETS) expect(underBravais.has(target), target).toBe(false);
        expect(underBravais.has('stageTrackPillOnHome')).toBe(false);
        // What every UI reads stays: the home entries, and the S key on a filtering surface.
        expect(underBravais.has('homeTabsVisibility')).toBe(true);
        expect(underBravais.has('gridPaletteHotkey')).toBe(true);
        // The search module loads the whole command registry the first time.
    }, 30000);

    it('offer their commands only while the grid is the effective suite', async () => {
        const { settingsCommands } = await import('@/components/command-palette/commands/settingsCommands');
        const ids = [
            'settings-grid-card-style',
            'home-card-position-toggle',
            'settings-grid-action-button',
            'settings-gridview-cards',
            'settings-toggle-gridview-full-bleed-cover',
            'settings-toggle-gridview-square-cards',
        ];
        const commands = ids.map(id => settingsCommands.find(command => command.id === id)!);
        expect(commands.every(Boolean)).toBe(true);
        const contextFor = (isGridLibraryActive: boolean) => ({
            settings: { isGridLibraryActive: () => isGridLibraryActive, canUseGridViewSquareCards: () => true },
        }) as unknown as CommandPaletteContext;

        for (const command of commands) {
            expect(command.isAvailable?.(contextFor(true)), command.id).toBe(true);
            expect(command.isAvailable?.(contextFor(false)), command.id).toBe(false);
        }
    }, 30000);
});
