import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';

// test/component/bravaisSeamTab.spec.ts
// Tab 在牆與縫之間切換（設計稿 §7.6；使用者實測：原先進縫後按 DOM 順序一格格走、縫摺疊時焦點跳到牆上的按鈕、過濾位裡的
// Tab 走到清除按鈕）。真實按鍵，斷言 document.activeElement 的落點：
// - 沒有焦點（body）/ 牆上 → Tab 進縫（首頁落在選中的頁籤，集合層落在第一個控制元件 ‹），縫裡 → Tab 回牆（上次的焦點磁貼）；
//   Shift+Tab 同樣是換到另一站；連按不會離開 stage；
// - 縫裡的控制元件之間用方向鍵走（DOM 順序，到頭停住），Tab 回縫時還給上次停的那個；
// - 過濾位（輸入框）裡 Tab 也回牆，輸入結束；
// - 縫摺疊時 Tab 落在縫的邊緣標籤上（不再交給瀏覽器、跳到牆上的按鈕）；在標籤上按 Enter 恢復縫後，等縫張開把焦點交進縫裡
//   （落點同 Tab 進縫），滑鼠點標籤不挪焦點。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
    await settled(page);
};

/** 此刻的焦點在哪：縫裡（seam）、縫的邊緣標籤（seam-tab）、牆（wall：stage 裡、縫外）、body，或 stage 之外（outside）。 */
const focusArea = (page: Page) => page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return 'body';
    if (active.closest('[data-bravais-seam]')) return 'seam';
    if (active.classList.contains('bravais-seam-tab')) return 'seam-tab';
    if (active.closest('[data-library-stage="bravais"]')) return 'wall';
    return 'outside';
});

/** 焦點元素的一個可辨認的名字（縫的動作名、頁籤 key、過濾位、牆的 field）。 */
const focusedName = (page: Page) => page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return null;
    if (active.dataset.bravaisTab) return `tab:${active.dataset.bravaisTab}`;
    if (active.dataset.bravaisSeamAction) return `action:${active.dataset.bravaisSeamAction}`;
    if (active.hasAttribute('data-bravais-filter-input')) return 'filter-input';
    if (active.classList.contains('bravais-field')) return 'field';
    return `${active.tagName.toLowerCase()}:${active.getAttribute('aria-label') ?? active.textContent?.trim().slice(0, 24) ?? ''}`;
});

const focusedTile = (page: Page) => page.locator('.bravais-tile[data-bravais-focused]').getAttribute('data-bravais-slot');

test.describe('[bravais-only] Tab switches between the wall and the info strip', () => {
    test('home: Tab and Shift+Tab toggle between the wall and the strip, arrows move inside the strip', async ({ mount, page }) => {
        await mountBravais(mount, page);
        expect(await focusArea(page)).toBe('body');

        // 沒有焦點：Tab 進縫，落在選中的頁簽上。
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('seam');
        expect(await focusedName(page)).toBe('tab:online');

        // 縫裡：Tab 回牆，鍵盤焦點落在一張磁貼上（沒有上次的焦點：離縫最近的一張）。
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');
        expect(await focusedName(page)).toBe('field');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveCount(1);

        // 牆上移一格，記下這張；Shift+Tab 也是進縫（只有兩站），回到上次停的頁籤。
        await page.keyboard.press('ArrowRight');
        const wallSlot = await focusedTile(page);
        expect(wallSlot).not.toBeNull();
        await page.keyboard.press('Shift+Tab');
        expect(await focusedName(page)).toBe('tab:online');

        // 縫裡方向鍵：↓ 下一個控制元件、↑ 回來；焦點一直在縫裡，牆上的鍵盤焦點不動。
        await page.keyboard.press('ArrowDown');
        const next = await focusedName(page);
        expect(await focusArea(page)).toBe('seam');
        expect(next).not.toBe('tab:online');
        await page.keyboard.press('ArrowUp');
        expect(await focusedName(page)).toBe('tab:online');
        await page.keyboard.press('ArrowDown');
        expect(await focusedName(page)).toBe(next);
        expect(await focusedTile(page)).toBe(wallSlot);

        // Shift+Tab 回牆：回到上次的焦點磁貼；再 Tab 回縫：還給上次停的那個控制元件。
        await page.keyboard.press('Shift+Tab');
        expect(await focusArea(page)).toBe('wall');
        expect(await focusedTile(page)).toBe(wallSlot);
        await page.keyboard.press('Tab');
        expect(await focusedName(page)).toBe(next);

        // 連按 Tab 只在兩站之間來回，不會走到 stage 之外（標題欄、工具按鈕）。
        const areas: string[] = [];
        for (let press = 0; press < 6; press++) {
            await page.keyboard.press('Tab');
            areas.push(await focusArea(page));
        }
        expect(areas).toEqual(['wall', 'seam', 'wall', 'seam', 'wall', 'seam']);
    });

    test('home: with the strip folded Tab lands on its edge label, and Enter there hands the focus into the reopened strip', async ({ mount, page }) => {
        await mountBravais(mount, page);
        // 先在縫裡停一下：Tab 進縫（選中的頁籤）→ ↓ 走到下一個控制元件 → Tab 回牆。縫記下這一個。
        await page.keyboard.press('Tab');
        await page.keyboard.press('ArrowDown');
        const remembered = await focusedName(page);
        expect(remembered).not.toBe('tab:online');
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');

        await page.locator('[data-bravais-seam-action="hide"]').first().click();
        await expect(stage(page).locator('[data-bravais-seam]')).toHaveAttribute('data-bravais-seam-level', 'hidden');
        await expect(page.locator('.bravais-seam-tab')).toBeVisible();
        await page.locator('.bravais-field').focus();
        await page.keyboard.press('ArrowRight');
        const wallSlot = await focusedTile(page);

        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('seam-tab');
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');
        expect(await focusedTile(page)).toBe(wallSlot);

        // 邊緣標籤上按 Enter：縫恢復（標籤藏起來），等縫張開後焦點直接交進縫裡，落點同 Tab 進縫（上次停過的那個）。
        await page.keyboard.press('Shift+Tab');
        expect(await focusArea(page)).toBe('seam-tab');
        await page.keyboard.press('Enter');
        await expect(stage(page).locator('[data-bravais-seam]')).not.toHaveAttribute('data-bravais-seam-level', 'hidden');
        await expect.poll(() => focusedName(page)).toBe(remembered);
        // 落在縫裡時內容已經完全張開（不透明、沒有在翻）。
        expect(await page.locator('.bravais-seam-content').evaluate(node => Number((node as HTMLElement).style.opacity))).toBe(1);
        await expect(page.locator('[data-bravais-seam] [data-bravais-seam-flip]')).toHaveCount(0);
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');

        // 滑鼠點邊緣標籤恢復：不替使用者挪焦點。
        await page.locator('[data-bravais-seam-action="hide"]').first().click();
        await expect(stage(page).locator('[data-bravais-seam]')).toHaveAttribute('data-bravais-seam-level', 'hidden');
        await page.locator('.bravais-seam-tab').click();
        await expect(page.locator('[data-bravais-tab="online"]')).toBeVisible();
        await page.waitForTimeout(400);
        expect(await focusArea(page)).not.toBe('seam');
    });

    test('collection: the strip entry is its first control, the filter field hands Tab back to the wall', async ({ mount, page }) => {
        await mountBravais(mount, page);
        // 開啟一張首頁卡片（鍵盤：方向鍵 + Enter）。
        await page.locator('.bravais-field').focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await expect.poll(() => stack(page)).toHaveLength(1);
        await expect(page.locator('.bravais-tile[data-library-card]')).toHaveCount(0, { timeout: 10_000 });
        await settled(page);
        await expect(stage(page).locator('[data-bravais-seam]')).toHaveAttribute('data-bravais-seam', 'full');

        // 焦點在牆上：Tab 進縫，落在第一個控制元件（‹ 返回）。
        expect(await focusArea(page)).toBe('wall');
        const wallSlot = await focusedTile(page);
        expect(wallSlot).not.toBeNull();
        await page.keyboard.press('Tab');
        expect(await focusedName(page)).toBe('action:back');
        // 方向鍵在縫裡走，跳過過濾位（它的方向鍵歸游標，↓ 交給牆），走到「播放全部」。
        const visited: (string | null)[] = [];
        for (let press = 0; press < 6; press++) {
            await page.keyboard.press('ArrowDown');
            visited.push(await focusedName(page));
        }
        expect(visited).not.toContain('filter-input');
        expect(visited).toContain('action:play-scope');
        expect(await stack(page)).toHaveLength(1);
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');
        expect(await focusedTile(page)).toBe(wallSlot);

        // 牆上打字：焦點進過濾位。過濾位裡按 Tab：回牆，輸入結束（輸入位不再有焦點）。
        await page.keyboard.type('t');
        await expect.poll(() => focusedName(page)).toBe('filter-input');
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');
        expect(await focusedName(page)).toBe('field');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveCount(1);
        expect(await page.locator('[data-bravais-filter-input]').inputValue()).toBe('t');

        // 再 Tab：回到上次停的過濾位；Shift+Tab 從過濾位同樣回牆。
        await page.keyboard.press('Tab');
        expect(await focusedName(page)).toBe('filter-input');
        await page.keyboard.press('Shift+Tab');
        expect(await focusArea(page)).toBe('wall');
    });

    // fb10：「收起」改成點標題區域。它是縫裡方向鍵序列裡的一個按鈕（‹、麵包屑之後）；Enter / Space 切換，
    // 縫整條翻完焦點交給新內容裡的標題，再按一次切回去。
    test('collection: the title area is in the arrow sequence, Enter / Space toggle full and spine and the focus follows', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await page.locator('.bravais-field').focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await expect.poll(() => stack(page)).toHaveLength(1);
        await expect(page.locator('.bravais-tile[data-library-card]')).toHaveCount(0, { timeout: 10_000 });
        await settled(page);
        const seam = stage(page).locator('[data-bravais-seam]');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
        // 完整資訊條的豎排大標題（標題區域按鈕裡的 span）字重 800。
        expect(await seam.locator('[data-bravais-seam-title]').evaluate(node => getComputedStyle(node).fontWeight)).toBe('800');

        await page.keyboard.press('Tab');
        expect(await focusedName(page)).toBe('action:back');
        for (let press = 0; press < 6 && await focusedName(page) !== 'action:spine'; press++) await page.keyboard.press('ArrowDown');
        expect(await focusedName(page)).toBe('action:spine');

        await page.keyboard.press('Enter');
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'spine');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'spine');
        await expect.poll(() => focusedName(page)).toBe('action:expand');
        expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-bravais-seam-title') ?? false)).toBe(true);
        // 書脊標題是 <button>：縫裡 `button { font: inherit }` 不能蓋掉豎排標題的字重（與完整資訊條的大標題同為 800）。
        expect(await seam.locator('[data-bravais-seam-title]').evaluate(node => getComputedStyle(node).fontWeight)).toBe('800');

        await page.keyboard.press('Space');
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'full');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
        await expect.poll(() => focusedName(page)).toBe('action:spine');
        expect(await stack(page)).toHaveLength(1);
        expect(await seam.locator('[data-bravais-seam-title]').evaluate(node => getComputedStyle(node).fontWeight)).toBe('800');

        // 兩站規則不變：Tab 回牆。
        await page.keyboard.press('Tab');
        expect(await focusArea(page)).toBe('wall');
    });
});
