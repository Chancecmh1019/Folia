import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/bravaisSettingsGroup.spec.ts
// 介面設定的「Bravais 牆面」分組（2026-10-09，使用者要求 bravais 獨有的設定都整理到這裡）：
// - bravais 生效時，分組緊跟在「資料庫介面」後面，裡面是透光三檔、部分透明時的每塊窗數與集合疊頁邊開關；
//   「資料庫介面」那一節只剩 suite 的選擇；
// - 切換都寫進 useLibraryWallLookStore 並持久化，疊頁邊開關立刻作用到牆（stage 根節點的 has-stack-edges）；
// - grid 生效時整組不出現，切到 bravais 後立刻出現。

test.use({ screenshot: 'only-on-failure' });

const bootHome = async (page: Page, suite: 'bravais' | 'grid') => {
    // 保留真實的 matchMedia：設定彈窗的寬版佈局（側欄 + 內容列）按 (min-width: 768px) 分支，樁會把它算成窄版。
    await installBaseState(page, { kugouMode: 'guest', preserveNativeMediaQueries: true });
    await page.addInitScript((suiteId) => {
        localStorage.setItem('library_suite', suiteId);
        // 開啟設定彈窗要這兩個橋接方法（與 bravaisVisualizerMount 同一份最小橋）。
        Object.assign((window as Window & { electron?: Record<string, unknown> }).electron ?? {}, {
            getSettings: async () => ({}),
            getCacheDirectory: async () => ({ path: '', isDefault: true }),
        });
    }, suite);
    await mockKugouApi(page);
    await openApp(page);
};

const openGeneralSettings = (page: Page, anchorId?: string) => page.evaluate(async (anchor) => {
    const path = '/src/stores/useSettingsModalStore.ts';
    const { useSettingsModalStore } = await import(/* @vite-ignore */ path);
    useSettingsModalStore.getState().openSettings('options', 'general', null, anchor ?? null);
}, anchorId);

const group = (page: Page) => page.locator('[data-bravais-settings]');

test('the Bravais group holds the transparency, the windows per block and the stack edges', async ({ page }) => {
    await bootHome(page, 'bravais');
    const stage = page.locator('[data-library-stage="bravais"]');
    await expect(stage).toHaveClass(/\bhas-stack-edges\b/);
    await openGeneralSettings(page, 'bravaisSettings');

    await expect(page.getByRole('heading', { name: 'Bravais wall', exact: true })).toBeVisible();
    await expect(group(page)).toBeVisible();
    // 透光與窗數搬進了分組；「資料庫介面」只剩 suite 的選擇。
    await expect(group(page).locator('[data-library-wall-look-settings]')).toHaveCount(1);
    await expect(page.locator('[data-library-wall-look-settings]')).toHaveCount(1);
    await expect(page.locator('[data-library-suite-option="bravais"]')).toHaveAttribute('aria-checked', 'true');
    await expect(group(page).locator('[data-library-suite-option]')).toHaveCount(0);
    // 分組在「資料庫介面」那一節之後。
    const order = await page.evaluate(() => {
        const suite = document.querySelector('[data-library-suite-option]')!;
        const bravais = document.querySelector('[data-bravais-settings]')!;
        return Boolean(suite.compareDocumentPosition(bravais) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(order).toBe(true);

    // 透光：部分透明時才有每塊窗數。
    await group(page).locator('[data-library-wall-look="solid"]').click();
    await expect(group(page).locator('[data-library-wall-windows]')).toHaveCount(0);
    await group(page).locator('[data-library-wall-look="partial"]').click();
    await expect(group(page).locator('[data-library-wall-windows]')).toHaveCount(6);
    await group(page).locator('[data-library-wall-windows="4"]').click();
    expect(await page.evaluate(() => [localStorage.getItem('library_wall_look'), localStorage.getItem('library_wall_windows_per_block')])).toEqual(['partial', '4']);
    await expect(stage).toHaveAttribute('data-bravais-look', 'partial');

    // 集合疊頁邊：預設開，關掉後牆上立刻不畫，儲存裡記成 false。
    const toggle = page.getByRole('switch', { name: 'Collection stack edges' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(stage).not.toHaveClass(/\bhas-stack-edges\b/);
    expect(await page.evaluate(() => localStorage.getItem('library_wall_stack_edges'))).toBe('false');
    await toggle.click();
    await expect(stage).toHaveClass(/\bhas-stack-edges\b/);
});

test('the Bravais group stays out of the grid interface and appears once bravais is chosen', async ({ page }) => {
    await bootHome(page, 'grid');
    await openGeneralSettings(page, 'librarySuite');
    await expect(page.locator('[data-library-suite-option="grid"]')).toHaveAttribute('aria-checked', 'true');
    await expect(group(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Bravais wall', exact: true })).toHaveCount(0);

    await page.locator('[data-library-suite-option="bravais"]').click();
    await expect(group(page)).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Collection stack edges' })).toBeVisible();
});

// 2026-10-09：資訊條的材質（始終透明 / 實色預設，互斥）與牆後畫面的兩個開關也在分組裡。
test('the Bravais group switches the info strip material and the backdrop', async ({ page }) => {
    await bootHome(page, 'bravais');
    const stage = page.locator('[data-library-stage="bravais"]');
    await openGeneralSettings(page, 'bravaisSettings');
    await expect(group(page)).toBeVisible();

    // 資訊條始終透明預設開（2026-10-09）：先關掉，下面的實色預設才作用到縫。
    const clear = page.getByRole('switch', { name: 'See-through info strip' });
    await expect(clear).toHaveAttribute('aria-checked', 'true');
    await expect(stage).toHaveClass(/\bhas-clear-seam\b/);
    await clear.click();
    await expect(clear).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate(() => localStorage.getItem('library_wall_seam_clear'))).toBe('false');

    // 預設：8 個色樣，預設主題紙色；點「純白印刷」寫進儲存，牆上的縫換樣式。
    const options = group(page).locator('[data-bravais-seam-style-option]');
    await expect(options).toHaveCount(8);
    await expect(group(page).locator('[data-bravais-seam-style-option="paper"]')).toHaveAttribute('aria-checked', 'true');
    await group(page).locator('[data-bravais-seam-style-option="white"]').click();
    await expect(group(page).locator('[data-bravais-seam-style-option="white"]')).toHaveAttribute('aria-checked', 'true');
    await expect(stage).toHaveAttribute('data-bravais-seam-style', 'white');
    expect(await page.evaluate(() => localStorage.getItem('library_wall_seam_style'))).toBe('white');

    // 再開啟始終透明：開著時預設整組停用（值保留），縫換成透明的紗。
    await expect(clear).toHaveAttribute('aria-checked', 'false');
    await clear.click();
    await expect(clear).toHaveAttribute('aria-checked', 'true');
    await expect(stage).toHaveClass(/\bhas-clear-seam\b/);
    await expect(stage).toHaveAttribute('data-bravais-seam-style', 'clear');
    await expect(group(page).locator('[data-bravais-seam-style-option="dots"]')).toBeDisabled();
    expect(await page.evaluate(() => [localStorage.getItem('library_wall_seam_clear'), localStorage.getItem('library_wall_seam_style')])).toEqual(['true', 'white']);
    await clear.click();
    await expect(stage).toHaveAttribute('data-bravais-seam-style', 'white');
    await expect(group(page).locator('[data-bravais-seam-style-option="dots"]')).toBeEnabled();

    // 牆後畫面：兩個開關預設關，切換寫進儲存。
    for (const [name, key] of [['Lyrics behind the wall', 'library_wall_backdrop_lyrics'], ['Blur behind the wall', 'library_wall_backdrop_blur']] as const) {
        const toggle = page.getByRole('switch', { name });
        await expect(toggle).toHaveAttribute('aria-checked', 'false');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-checked', 'true');
        expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe('true');
    }
});
