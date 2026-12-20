import { expect, test, type Page } from '@playwright/test';
import { installBaseState, localImportFixture, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/bravaisPanelFold.spec.ts
// bravais 列表面板的 history 記錄與 N1 摺疊緊鄰往返在真實 App 裡共存（真實 useAppNavigation、瀏覽器歷史與歷史日誌）：
// 面板開著時在聚焦卡上點上一層（歌手）——要連面板記錄一起退回歌手那一層，而不是隻關掉面板、留在專輯；瀏覽器歷史
// 不變長，之後的瀏覽器後退沿完整路徑退回。元件探針的假宿主沒有歷史記錄，這一條只能在完整應用裡驗。
// B8 起歌手頁也由 bravais 渲染：專輯從歌手牆上的專輯磁貼開啟，折回落在 bravais 的歌手頁上。

const rendererSwitch = (page: Page) => page.getByTestId('dev-library-renderer-switch');
const bravaisCollection = (page: Page) => page.locator('[data-library-surface="collection"][data-library-renderer="bravais"]');
const bravaisArtist = (page: Page) => page.locator('[data-library-surface="artist"][data-library-renderer="bravais"]');
const historyState = (page: Page) => page.evaluate(() => {
    const state = window.history.state as {
        view?: string;
        bravaisPanel?: string;
        collection?: { stack: Array<{ name: string }> } | null;
    } | null;
    return {
        view: state?.view ?? null,
        panel: state?.bravaisPanel ?? null,
        stack: (state?.collection?.stack ?? []).map(entry => entry.name),
        length: window.history.length,
    };
});

/** 匯入本地曲庫、開啟「全部歌曲」，用開發浮層換到 bravais（之後開啟的集合與歌手頁也由 bravais 渲染）。 */
const openAllSongsInBravais = async (page: Page) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    await mockKugouApi(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(page.getByText('Midnight Train').first()).toBeVisible();
    await rendererSwitch(page).locator('[data-renderer="bravais"]').click();
    await expect(bravaisCollection(page)).toHaveCount(1);
    await expect(page.locator('.bravais-tile[data-library-entry]').first()).toBeAttached();
};

/** 等牆上的翻牌放完（翻牌期間聚焦卡會被收起）。 */
const waitForWall = (page: Page) => expect(page.locator('[data-library-stage="bravais"][data-bravais-settling]')).toHaveCount(0);

test('with the list panel open, opening the layer right below folds back past the panel record', async ({ page }) => {
    await openAllSongsInBravais(page);
    await waitForWall(page);

    // 全部歌曲：方向鍵落到離縫最近的一張，Enter 展開聚焦卡，點上面的歌手（bravais 的歌手頁）。
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.locator('[data-bravais-focus-card]').getByRole('button', { name: 'Test Artist', exact: true }).click();
    await expect(bravaisArtist(page)).toHaveCount(1);
    await expect(page.locator('[data-library-stage="bravais"] [data-bravais-seam-title]')).toHaveText('Test Artist');
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist']);

    // 歌手牆上點專輯磁貼：bravais 的專輯頁。
    await waitForWall(page);
    await page.locator('.bravais-tile[data-bravais-kind="album"]').filter({ hasText: 'Fixture Album' }).first()
        .locator('article').dispatchEvent('click');
    await expect(bravaisCollection(page)).toHaveCount(1);
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist', 'Fixture Album']);
    await waitForWall(page);

    // 開啟列表面板：壓一條帶標記的記錄。
    await page.locator('[data-bravais-seam-action="list"]').click();
    await expect(page.locator('[data-bravais-list]')).toBeVisible();
    const withPanel = await historyState(page);
    expect(withPanel.panel).not.toBeNull();
    expect(withPanel.stack).toEqual(['All Songs', 'Test Artist', 'Fixture Album']);

    // 列表定位到那首歌，聚焦卡上點歌手（正好是上一層）：折成一次返回，連面板記錄一起退。
    await page.locator('[data-bravais-list-row]').first().click();
    const card = page.locator('[data-bravais-focus-card]');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Test Artist', exact: true }).click();

    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist']);
    await expect(bravaisArtist(page)).toHaveCount(1);
    await expect(page.locator('[data-bravais-list]')).toHaveCount(0);
    const folded = await historyState(page);
    expect(folded).toMatchObject({ view: 'home', panel: null });
    // 沒有壓新記錄：退回去的是已有的那條。
    expect(folded.length).toBe(withPanel.length);

    // 瀏覽器後退沿完整路徑：歌手之前是全部歌曲。
    await page.waitForTimeout(600);
    await page.goBack();
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs']);
    await expect(bravaisCollection(page)).toHaveCount(1);
});
