import { expect, test } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/foliumHomeTabs.spec.ts
// Exercise the real App palette listener across host navigation and owned ShadowRoot input.
// 另外：開啟頁面時焦點交給頁面的頁籤；命令面板裡執行模組命令開啟的頁面，等面板關掉之後再拿焦點。

for (const suite of ['grid', 'bravais'] as const) {
    test(`${suite}: the global command palette remains reachable from an owned home page`, async ({ page }) => {
        await installBaseState(page, { kugouMode: 'guest' });
        await mockKugouApi(page);
        await openApp(page);
        await page.evaluate(async value => {
            const suitePath = '/src/library/core/suite/useLibrarySuiteStore.ts';
            const registryPath = '/src/mods/folium/registries/homeTabs.ts';
            const { useLibrarySuiteStore } = await import(suitePath);
            const { homeTabsRegistry } = await import(registryPath);
            useLibrarySuiteStore.getState().setSuite(value);
            homeTabsRegistry.register('home-test', {
                id: 'messages', label: { en: 'Home Messages' },
                mount(container: HTMLElement) {
                    const input = document.createElement('textarea'); input.setAttribute('aria-label', 'Message draft');
                    container.append(input);
                },
            });
        }, suite);
        const entry = suite === 'grid' ? page.getByRole('button', { name: 'Home Messages', exact: true })
            : page.locator('[data-bravais-tab="home-test:messages"]');
        await entry.click();
        const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
        // 真實 App 裡沒有常駐的接管鍵盤的視窗擋著：開啟時焦點照常交給頁面的頁籤。
        await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
        const palette = page.getByTestId('command-palette-panel');
        await homePage.getByRole('button', { name: 'Back to library' }).press('ControlOrMeta+k');
        await expect(palette).toBeVisible();
        await palette.getByRole('combobox').press('Escape');
        await expect(palette).toHaveCount(0);
        const draft = homePage.getByRole('textbox', { name: 'Message draft' });
        await draft.fill('Hello');
        await draft.press('End');
        await draft.press('Enter');
        await page.keyboard.type('Second line');
        await draft.press('Control+Enter');
        await expect(draft).toHaveValue('Hello\nSecond line');
        await expect(palette).toHaveCount(0);
        await draft.press('ControlOrMeta+k');
        await expect(palette).toBeVisible();
        await expect(homePage).toBeVisible();
    });
}

// 命令面板裡執行一個開啟首頁頁面的模組命令：頁面開啟的那一刻焦點還在面板的輸入框裡（面板是接管鍵盤的視窗），
// 頁面不搶；面板關掉、淡出之後焦點空出來，再交給頁面的頁籤。
for (const suite of ['grid', 'bravais'] as const) {
    test(`${suite}: a page opened by a mod command from the palette gets focus once the palette is gone`, async ({ page }) => {
        await installBaseState(page, { kugouMode: 'guest' });
        await mockKugouApi(page);
        await openApp(page);
        await page.evaluate(async value => {
            const suitePath = '/src/library/core/suite/useLibrarySuiteStore.ts';
            const desktopPath = '/src/stores/useDesktopSettingsStore.ts';
            const homeTabsPath = '/src/mods/folium/registries/homeTabs.ts';
            const commandsPath = '/src/mods/folium/registries/commands.ts';
            const { useLibrarySuiteStore } = await import(suitePath);
            const { useDesktopSettingsStore } = await import(desktopPath);
            const { homeTabsRegistry, selectFoliumHomeTab } = await import(homeTabsPath);
            const { commandsRegistry } = await import(commandsPath);
            useLibrarySuiteStore.getState().setSuite(value);
            // 模組命令只在模組系統開著時進命令面板。
            useDesktopSettingsStore.setState({ modSystemEnabled: true });
            homeTabsRegistry.register('home-test', {
                id: 'messages', label: { en: 'Home Messages' },
                mount(container: HTMLElement) {
                    const input = document.createElement('textarea'); input.setAttribute('aria-label', 'Message draft');
                    container.append(input);
                },
            });
            commandsRegistry.register('home-test', {
                id: 'open-messages', label: { en: 'Open the messages page' },
                run: () => { selectFoliumHomeTab('home-test:messages'); },
            });
        }, suite);
        const palette = page.getByTestId('command-palette-panel');
        await expect.poll(async () => {
            await page.keyboard.press('ControlOrMeta+k');
            return palette.count();
        }).toBeGreaterThan(0);
        await palette.getByRole('combobox').fill('Open the messages page');
        const row = palette.getByText('Open the messages page', { exact: true }).first();
        await expect(row).toBeVisible();
        await row.click();
        const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
        await expect(homePage).toBeVisible();
        await expect(palette).toHaveCount(0);
        await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
    });
}
