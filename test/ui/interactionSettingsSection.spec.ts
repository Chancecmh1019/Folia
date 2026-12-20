import { expect, test } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/interactionSettingsSection.spec.ts
// 確認這一分割槽在側欄裡、在「控制」這一組下、點得進去，三項設定都真的渲染出來，
// 以及按鍵錄製的四條規則：記下按鍵、拒絕並說明原因、不讓這一次按鍵漏進 app、可以清除。

// 按鍵框：「自定義快捷鍵」那一行裡的按鈕，名字是這一行的標題加上它顯示的鍵；
// 它的文字就是 Alt、加號和錄到的鍵（或「未設定」「按下一個鍵…」）。
const keyField = (page: import('@playwright/test').Page) => (
    page.locator('[data-settings-row="customShortcut"]').getByRole('button', { name: /^Custom shortcut/ })
);

const storedShortcut = (page: import('@playwright/test').Page) => page.evaluate(async () => {
    const storeModulePath = '/src/stores/useInteractionSettingsStore.ts';
    const { useInteractionSettingsStore } = await import(storeModulePath);
    return useInteractionSettingsStore.getState().customShortcutLetter;
});

const openInteractionSettings = async (page: import('@playwright/test').Page) => {
    await page.addInitScript(([version, guideKey]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'en');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY]);
    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('/');
    await waitForAppMounted(page);
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useSettingsModalStore.ts';
        const { useSettingsModalStore } = await import(storeModulePath);
        useSettingsModalStore.getState().openSettings('options');
    });

    await expect(page.getByText('App', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Shortcuts', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Shortcuts', exact: true })).toBeVisible();
};

test('lists Shortcuts under App and opens it', async ({ page }) => {
    await openInteractionSettings(page);

    await expect(page.getByRole('heading', { name: 'Shortcuts', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filter search' })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Open the command palette with S on a grid' })).toBeVisible();
    await expect(keyField(page)).toBeVisible();
    await expect(page.locator('[data-settings-row="customShortcut"]').getByRole('combobox', { name: /Runs/ })).toBeVisible();
});

test('records the shortcut key by capturing the next press', async ({ page }) => {
    await openInteractionSettings(page);
    // Alt 是畫出來的、不可編輯的那一半；只有右邊這個位子是錄的。
    await expect(keyField(page)).toHaveText('Alt+Not set');

    await keyField(page).click();
    await expect(keyField(page)).toHaveText('Alt+Press a key…');
    await page.keyboard.press('j');

    await expect(keyField(page)).toHaveText('Alt+J');
    expect(await storedShortcut(page)).toBe('j');
});

test('refuses a key it cannot bind, and says why', async ({ page }) => {
    await openInteractionSettings(page);
    await keyField(page).click();
    await page.keyboard.press('1');

    await expect(page.getByText('Letters A–Z only')).toBeVisible();
    // 還在等：拒絕一個鍵不該把錄製模式也一起關掉。
    await expect(keyField(page)).toHaveText('Alt+Press a key…');

    await page.keyboard.press('k');
    await expect(keyField(page)).toHaveText('Alt+K');
});

test('does not let the captured key reach the app', async ({ page }) => {
    await openInteractionSettings(page);
    await keyField(page).click();

    // S 是播放頁開啟命令面板的鍵。錄製期間它必須只被記下來，而不是同時把面板拉開。
    await page.keyboard.press('s');

    await expect(keyField(page)).toHaveText('Alt+S');
    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
});

test('clears the binding', async ({ page }) => {
    await openInteractionSettings(page);
    await keyField(page).click();
    await page.keyboard.press('j');
    await expect(keyField(page)).toHaveText('Alt+J');

    await page.getByRole('button', { name: 'Clear' }).click();

    await expect(keyField(page)).toHaveText('Alt+Not set');
    expect(await storedShortcut(page)).toBeNull();
});

test('lands on the section a command names, not the top of its page', async ({ page }) => {
    await page.addInitScript(([version, guideKey]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'en');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY]);
    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('/');
    await waitForAppMounted(page);

    const openPlayerPage = (anchorId: string | null) => page.evaluate(async (anchor) => {
        const storeModulePath = '/src/stores/useSettingsModalStore.ts';
        const { useSettingsModalStore } = await import(storeModulePath);
        useSettingsModalStore.getState().openSettings('options', 'player', null, anchor);
    }, anchorId);

    const contentsEntry = (label: string) => page.locator('header').getByRole('button', { name: label, exact: true });
    const lastGroup = page.locator('[data-settings-anchor="labPlayerUi"] [data-settings-fold]');

    // 播放頁足夠長，末尾那一組不滾是夠不著的——先確認這一點，否則下面那條斷言只是在
    // 陳述頁面本來就短。
    await openPlayerPage(null);
    await expect(page.getByRole('heading', { name: 'View', exact: true }).first()).toBeVisible();
    await expect(contentsEntry('Player Page UI')).not.toHaveAttribute('aria-current', 'true');
    await expect(lastGroup).not.toBeInViewport();

    // 這正是一條錨點級設定命令的呼叫形狀：頁 + 頁內分組。落點是一個摺疊的分組，落過去要把它開啟。
    await openPlayerPage('labPlayerUi');
    await expect(contentsEntry('Player Page UI')).toHaveAttribute('aria-current', 'true');
    await expect(lastGroup).toBeInViewport();
    await expect(lastGroup.locator('button[aria-expanded]').first()).toHaveAttribute('aria-expanded', 'true');

    // 有些錨點現在落在分組裡的某一行上，而不是一個分組上。
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useSettingsModalStore.ts';
        const { useSettingsModalStore } = await import(storeModulePath);
        useSettingsModalStore.getState().openSettings('options', 'home', null, 'grid3dCardStyle');
    });
    await expect(page.getByRole('heading', { name: 'Home & playlists', exact: true })).toBeVisible();
    await expect(page.locator('[data-settings-row="grid3dCardStyle"]')).toBeInViewport();
});
