import { expect, test, type Page } from '@playwright/test';
import { installBaseState, localImportFixture, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/bravaisCollectionFilter.spec.ts
// bravais 的當前頁過濾在真實 App 裡的接縫（設計稿 §7.6「過濾：縫裡的輸入位」）：牆上直接打字由命令面板的分發交給縫裡
// 自己的輸入位（命令面板的 ownInput 那一支，元件探針裡沒有命令面板，只能在完整應用裡驗）——不是命令面板的內聯框；
// 過濾讓牆退化為有限拼貼、輸入位裡按 ↓ 把鍵盤焦點交給牆上的 rank 0（過濾詞保留）、牆上的 Esc 階梯先清鍵盤焦點再清
// 過濾詞。命令面板的路徑仍在：filter-view（Ctrl/Cmd+F）在 bravais 上是浮層，讀寫同一個 query，`--play` 照常可用。
// 首頁也一樣：`s` 不再開啟命令面板（它是過濾字元），`/` 是搜尋線上平臺，Ctrl/Cmd+K 照常開啟命令面板。

const paletteFilterBox = (page: Page) => page.getByTestId('command-palette-filter');
const palettePanel = (page: Page) => page.getByTestId('command-palette-panel');
const rendererSwitch = (page: Page) => page.getByTestId('dev-library-renderer-switch');
const collection = (page: Page) => page.locator('[data-library-surface="collection"][data-library-renderer="bravais"]');
const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seamInput = (page: Page) => stage(page).locator('[data-bravais-seam] [data-bravais-filter-input]');

/** 網格首頁匯入本地曲庫。 */
const importLocal = async (page: Page) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    await mockKugouApi(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();
};

/** 開啟「全部歌曲」，再用開發浮層把開啟著的集合換到 bravais。 */
const openAllSongsInBravais = async (page: Page) => {
    await importLocal(page);
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(page.getByText('Midnight Train').first()).toBeVisible();
    await rendererSwitch(page).locator('[data-renderer="bravais"]').click();
    await expect(collection(page)).toHaveCount(1);
    await expect(page.locator('.bravais-tile[data-library-entry]').first()).toBeAttached();
};

/** 註冊比首屏晚一拍：反覆敲到縫裡的輸入位真的拿到焦點（沒被接住的按鍵什麼都不做）。 */
const typeUntilSeamInputFocused = async (page: Page, key: string) => {
    await expect.poll(async () => {
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press(key);
        return seamInput(page).evaluate(element => element === document.activeElement).catch(() => false);
    }).toBe(true);
};

const playbackSongName = (page: Page) => page.evaluate(async () => {
    const storeModulePath = '/src/stores/usePlaybackStore.ts';
    const { usePlaybackStore } = await import(/* @vite-ignore */ storeModulePath);
    return (usePlaybackStore.getState().currentSong?.name ?? null) as string | null;
});

test('typing on the wall goes into the seam input, narrows the wall to a finite collage, and arrow down hands the keyboard to rank 0', async ({ page }) => {
    await openAllSongsInBravais(page);
    await expect(collection(page)).toHaveAttribute('data-bravais-mode', 'infinite');

    await typeUntilSeamInputFocused(page, 'm');
    await page.keyboard.type('idnight');
    await expect(seamInput(page)).toHaveValue('midnight');
    // 縫自己的輸入位，不是命令面板的框。
    await expect(paletteFilterBox(page)).toHaveCount(0);
    await expect(palettePanel(page)).toHaveCount(0);
    await expect(collection(page)).toHaveAttribute('data-bravais-mode', 'finite');
    // 有限拼貼不重複：全部歌曲裡只有一首 Midnight Train。
    await expect.poll(() => page.locator('.bravais-tile[data-library-entry]').count()).toBe(1);

    await page.keyboard.press('ArrowDown');
    await expect(seamInput(page)).not.toBeFocused();
    const focused = page.locator('.bravais-tile[data-bravais-focused]');
    await expect(focused).toHaveCount(1);
    await expect(focused.locator('strong')).toHaveAttribute('aria-label', 'Midnight Train');
    await expect(collection(page)).toHaveAttribute('data-bravais-mode', 'finite');
    await expect(seamInput(page)).toHaveValue('midnight');

    // 牆上的 Esc 階梯：先清鍵盤焦點，再清過濾詞（翻回無限拼貼），不離開集合。
    await page.keyboard.press('Escape');
    await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(collection(page)).toHaveAttribute('data-bravais-mode', 'infinite');
    await expect(seamInput(page)).toHaveValue('');
    await expect(collection(page)).toHaveCount(1);
});

test('the command palette filter still acts on the same query, with --play', async ({ page }) => {
    await openAllSongsInBravais(page);
    // 列表裡的 filter-view / Ctrl+F：bravais 沒給錨點，命令面板用自己的浮層；寫的是同一個瀏覽會話 query。
    const openPaletteFilter = () => expect.poll(async () => {
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('Control+f');
        return palettePanel(page).count();
    }).toBeGreaterThan(0);
    await openPaletteFilter();
    const paletteInput = palettePanel(page).getByRole('combobox');
    await paletteInput.fill('train');
    await expect(seamInput(page)).toHaveValue('train');
    await expect(collection(page)).toHaveAttribute('data-bravais-mode', 'finite');
    // 命令面板裡的 Esc：清空過濾詞並關上。
    await paletteInput.press('Escape');
    await expect(seamInput(page)).toHaveValue('');
    await expect(collection(page)).toHaveAttribute('data-bravais-mode', 'infinite');
    // `--play` 只在命令面板的過濾裡有：播放過濾出來的那些，過濾詞本身留著。
    await openPaletteFilter();
    await paletteInput.fill('train --play');
    await paletteInput.press('Enter');
    await expect.poll(() => playbackSongName(page)).toBe('Midnight Train');
    await expect(seamInput(page)).toHaveValue('train');
});

test('on the bravais home `s` is a filter character, `/` searches online, and Ctrl+K still opens the palette', async ({ page }) => {
    await importLocal(page);
    await rendererSwitch(page).locator('[data-renderer="bravais"]').click();
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', /^home:/);

    await typeUntilSeamInputFocused(page, 's');
    await expect(seamInput(page)).toHaveValue('s');
    await expect(palettePanel(page)).toHaveCount(0);
    await expect(paletteFilterBox(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(seamInput(page)).toHaveCount(0);

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('/');
    await expect(stage(page).locator('[data-bravais-seam]')).toHaveAttribute('data-bravais-seam', 'search');
    await expect(stage(page).locator('[data-bravais-input-kind="search"] input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(stage(page).locator('[data-bravais-seam]')).toHaveAttribute('data-bravais-seam', 'home');

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Control+k');
    await expect(palettePanel(page)).toBeVisible();
});
