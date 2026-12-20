import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';

// test/component/bravaisSeamRow.spec.ts
// 資訊條方向（設定「資訊條方向」，預設自動）的元件用例（homeBehavior 探針 + setSuite('bravais')）：豎著的視口自動開橫條、
// 轉屏時換方向；橫條的首頁窄縫按寬度退讓（data-bravais-home-fit），測量副本不和真控制元件撞定位器；集合頁的橫條、
// 「⋯ 更多」選單完整落在視口裡且離按鈕近的一側彈出；開啟列表面板換成豎的開口、關上換回橫條。
// 只斷言結構與幾何（方向、退讓級別、矩形），不比截圖。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seam = (page: Page) => page.locator('[data-bravais-seam]');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());

const setDirection = (page: Page, direction: 'auto' | 'vertical' | 'horizontal') => page.evaluate(async value => {
    const modulePath = '/src/stores/useLibraryWallLookStore.ts';
    const { useLibraryWallLookStore } = await import(/* @vite-ignore */ modulePath);
    useLibraryWallLookStore.getState().setSeamDirection(value);
}, direction);

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await settled(page);
};

/** 點開一張沒被縫蓋住的首頁卡片（派發點選：探針左下角的 DEV 浮層可能蓋住磁貼）。 */
const openCard = async (page: Page) => {
    const slot = await page.evaluate(() => {
        const seamRect = document.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
        const tiles = [...document.querySelectorAll<HTMLElement>('.bravais-tile[data-library-card]')];
        return tiles.find(element => {
            const rect = element.getBoundingClientRect();
            const clear = !seamRect || rect.bottom < seamRect.top - 4 || rect.top > seamRect.bottom + 4;
            return rect.left >= 0 && rect.top >= 0 && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight && clear;
        })?.dataset.bravaisSlot ?? null;
    });
    expect(slot).not.toBeNull();
    await page.locator(`[data-bravais-slot="${slot}"] article`).dispatchEvent('click');
    await expect.poll(() => stack(page)).toHaveLength(1);
    await settled(page);
};

/** 橫條此刻完整張開（開口落定、不裁內容）。 */
const rowSettled = (page: Page) => expect(seam(page)).toHaveAttribute('data-bravais-seam-settled', '', { timeout: 5_000 });

test.describe('[bravais-only] info strip direction', () => {
    test('auto opens a row on a portrait phone, gives way by width and turns with the screen', async ({ mount, page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await mountBravais(mount, page);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'y');
        await rowSettled(page);

        // 窄屏下預設是書脊（< 900px）：頁籤縮成一個字，賬戶只留頭像，工具與賬戶都在屏內。
        const home = seam(page).locator('[data-bravais-home-seam]');
        await expect(home).toHaveAttribute('data-bravais-home-fit', 'short');
        const tabs = seam(page).locator('[data-bravais-tab]');
        await expect(tabs.first()).toHaveAttribute('data-bravais-tab-short', 'true');
        const viewportWidth = 390;
        for (const action of ['search', 'settings']) {
            const box = await seam(page).locator(`[data-bravais-seam-action="${action}"]`).boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x + box!.width).toBeLessThanOrEqual(viewportWidth);
        }
        // 測量副本不帶真控制元件的 data 屬性：賬戶入口只有一個。
        await expect(page.locator('[data-bravais-account-toggle]')).toHaveCount(1);

        // 轉成橫屏：縫合上，換成豎的開口。
        await page.setViewportSize({ width: 844, height: 390 });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'x', { timeout: 5_000 });
        // 接近方形的視窗不算豎著。
        await page.setViewportSize({ width: 900, height: 950 });
        await page.waitForTimeout(600);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'x');
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'y', { timeout: 5_000 });
    });

    test('horizontal on a wide screen: full home row, collection row with its menu on screen, panel opens vertically', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'x');
        await setDirection(page, 'horizontal');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'y', { timeout: 5_000 });
        await rowSettled(page);
        await expect(seam(page).locator('[data-bravais-home-seam]')).toHaveAttribute('data-bravais-home-fit', 'titled');
        await expect(seam(page).locator('[data-bravais-home-title]')).toHaveAttribute('data-bravais-home-title', 'shown');
        await expect(page.locator('[data-bravais-account-toggle]')).toHaveCount(1);

        await openCard(page);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'full');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'y');
        await rowSettled(page);

        // 「⋯ 更多」：選單完整落在視口裡，從離按鈕近的一側彈出（橫條在上半往下、下半往上）。
        const more = seam(page).locator('[data-bravais-seam-action="more"]');
        await more.click();
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        await expect(menu).toBeVisible();
        await page.waitForTimeout(300);
        const [menuBox, moreBox, half] = await Promise.all([
            menu.boundingBox(),
            more.boundingBox(),
            seam(page).getAttribute('data-bravais-seam-half'),
        ]);
        const viewport = page.viewportSize()!;
        expect(menuBox!.y).toBeGreaterThanOrEqual(0);
        expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(viewport.height);
        expect(menuBox!.width).toBeGreaterThanOrEqual(200);
        if (half === 'top') expect(menuBox!.y).toBeGreaterThanOrEqual(moreBox!.y + moreBox!.height);
        else expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(moreBox!.y);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);

        // 列表面板是豎的開口：橫條合上、豎著張開；關上面板換回橫條。
        await seam(page).locator('[data-bravais-seam-action="list"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'panel', { timeout: 5_000 });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'x');
        await seam(page).locator('[data-bravais-seam-action="close-list"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'full', { timeout: 5_000 });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'y');

        // 改回豎向：橫條換成豎的完整資訊條。
        await setDirection(page, 'vertical');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-axis', 'x', { timeout: 5_000 });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'full');
    });
});
