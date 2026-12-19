import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

const { foliaDistribution: { repository: { owner, repo } } } = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
);
const FOLIA_PROJECT_URL = 'https://github.com/' + owner + '/' + repo;


const openHelp = async (page: Page) => {
    await page.addInitScript(([version, guideKey]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'en');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
        // 记下 window.open 打开的地址，不真的开新页。
        const opened: string[] = [];
        (window as unknown as { __opened: string[] }).__opened = opened;
        window.open = ((url?: string | URL) => {
            opened.push(String(url));
            return null;
        }) as typeof window.open;
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY] as const);
    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('/');
    await waitForAppMounted(page);
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useSettingsModalStore.ts';
        const { useSettingsModalStore } = await import(storeModulePath);
        useSettingsModalStore.getState().openSettings('help');
    });
};


test('opens Folia’s actual repository from the app-branded project button', async ({ page }) => {
    await openHelp(page);
    await page.getByRole('button', { name: 'Folia Player', exact: true }).click();
    await expect(page.getByRole('button', { name: /Chancecmh1019|chthollyphile/i })).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([FOLIA_PROJECT_URL]);
});

test('help and the support dialog do not advertise upstream chat groups', async ({ page }) => {
    await openHelp(page);
    await expect(page.getByRole('button', { name: /Discord|Join the community/i })).toHaveCount(0);
    await expect(page.getByText('372521584')).toHaveCount(0);
    await page.getByText('Need help?', { exact: true }).last().click();
    const modal = page.getByRole('dialog', { name: 'Need help?' });
    await expect(modal).toBeVisible();
    await expect(modal.getByText(/Discord|372521584/)).toHaveCount(0);
    await expect(modal.getByText(FOLIA_PROJECT_URL, { exact: false })).toBeVisible();
});
