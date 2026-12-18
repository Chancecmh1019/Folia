import { expect, test, type Page } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

async function openLanguageSetting(page: Page) {
    await page.evaluate(async () => {
        const path = '/src/stores/useSettingsModalStore.ts';
        const { useSettingsModalStore } = await import(/* @vite-ignore */ path);
        useSettingsModalStore.getState().openSettings('options', 'general', null, 'appLanguage');
    });
}

test.use({ locale: 'en-US' });

test('Settings switches to Japanese and Korean and preserves the language after restarting the page', async ({ page }) => {
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.hostname === '127.0.0.1' || !/^https?:$/.test(url.protocol)
            ? route.continue() : route.abort();
    });
    await page.addInitScript(({ version, guideKey }) => {
        // Do not reseed app language on reload: Folia must restore its stored selection.
        if (!localStorage.getItem('folia_app_language')) localStorage.setItem('folia_app_language', 'en');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
        localStorage.setItem('library_suite_prompt_seen', 'true');
    }, { version: APP_VERSION, guideKey: GUIDE_VERSION_STORAGE_KEY });

    await page.goto('/');
    await waitForAppMounted(page);
    const row = page.locator('[data-settings-row="appLanguage"]');
    const select = row.getByRole('combobox');
    for (const [code, label, rowName] of [['ja', '日本語', '表示言語'], ['ko', '한국어', '인터페이스 언어']] as const) {
        await openLanguageSetting(page);
        await select.click();
        for (const name of ['繁體中文', 'English', '日本語', '한국어']) {
            await expect(page.getByRole('option', { name, exact: true })).toBeEnabled();
        }
        await page.getByRole('option', { name: label, exact: true }).click();
        await expect(page.locator('html')).toHaveAttribute('lang', code);
        await expect(select).toHaveText(label);
        await expect(row).toContainText(rowName);
        await page.reload();
        await waitForAppMounted(page);
        await openLanguageSetting(page);
        await expect(page.locator('html')).toHaveAttribute('lang', code);
        await expect(select).toHaveText(label);
        await expect(row).toContainText(rowName);
    }
});
