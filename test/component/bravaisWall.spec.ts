import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { ProbeCallKind } from '../../dev/probes/libraryBehavior/probeLog';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';
import { BRAVAIS_NARROW_SEAM_VIEWPORT, homeGroupTab, onlinePageTab } from './bravaisHomeNav';

// test/component/bravaisWall.spec.ts
// bravais 骨架（B6）的元件用例：掛真實的 Home（homeBehavior 探針：GridViewOverlayHost → registry 解析出的首頁與集合
// surface，以及生效 suite 的 stage），經 window.__homeProbe.setSuite('bravais') 切到 bravais。
// 牆是虛擬化的：條目不保證都在 DOM 裡，用例只找「此刻在視口裡、沒被縫擋住」的磁貼，或經鍵盤焦點走過去。
// 覆蓋：首頁歌單牆、從卡片開啟集合（被點的磁貼原地成為第 1 項）、縫裡的返回、聚焦卡與立即播放 / 加入佇列、
// 方向鍵 / Enter / Esc 階梯、外觀動作（縫的三級開口）。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seam = (page: Page) => page.locator('[data-bravais-seam]');
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());
const calls = (page: Page, kind: ProbeCallKind) => (
    page.evaluate(callKind => window.__homeProbe!.calls().filter(call => call.kind === callKind), kind)
);

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({
        contentType: 'text/javascript',
        body: buildServiceStubModule(),
    }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect.poll(() => page.evaluate(() => window.__homeProbe!.homeSuite())).toBe('bravais');
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
};

/**
 * 一張此刻完整在視口裡、沒被縫蓋住的磁貼（slot key）。`kind` 是 card（首頁卡片）或 entry（集合曲目），
 * `exclude` 排除某個 slot（例如起點磁貼）。
 */
const visibleTile = (page: Page, kind: 'card' | 'entry', exclude?: string) => page.evaluate(([attribute, skip]) => {
    const seamRect = document.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
    const tiles = [...document.querySelectorAll<HTMLElement>(`.bravais-tile[${attribute}]`)];
    const fits = (rect: DOMRect) => rect.left > 8 && rect.top > 8
        && rect.right < window.innerWidth - 8 && rect.bottom < window.innerHeight - 140
        && (!seamRect || seamRect.width < 1 || rect.right < seamRect.left - 4 || rect.left > seamRect.right + 4);
    const tile = tiles.find(element => element.dataset.bravaisSlot !== skip && fits(element.getBoundingClientRect()));
    return tile?.dataset.bravaisSlot ?? null;
}, [kind === 'card' ? 'data-library-card' : 'data-library-entry', exclude ?? ''] as const);

const tile = (page: Page, slotKey: string) => page.locator(`[data-bravais-slot="${slotKey}"]`);

/** 此刻開啟「思索當前頁面」會進哪一篇（與長按 Ctrl+G、觸屏燈泡同一條解析）。 */
const pageTarget = (page: Page) => page.evaluate(async () => {
    const modulePath = '/src/services/ponder/pagePonderTarget.ts';
    const { readCurrentPagePonderTarget } = await import(/* @vite-ignore */ modulePath);
    return readCurrentPagePonderTarget();
});

/** 點開一張首頁卡片，等集合層接管牆面。 */
const openCard = async (page: Page) => {
    const slot = await visibleTile(page, 'card');
    expect(slot).not.toBeNull();
    const name = await tile(page, slot!).locator('strong').getAttribute('aria-label');
    await tile(page, slot!).locator('article').click();
    await expect.poll(() => stack(page)).toEqual([name]);
    await expect(stage(page)).not.toHaveAttribute('data-bravais-layer', 'home:playlist');
    await expect(tile(page, slot!)).toHaveAttribute('data-library-entry', /.+/);
    // 翻牌放完：牆上已經沒有首頁卡片。
    await expect(page.locator('.bravais-tile[data-library-card]')).toHaveCount(0);
    return { slot: slot!, name: name! };
};

// 按首頁窄縫（120px）寫的用例：視口釘在寬資訊條的閾值（1100px）以下。
test.use({ viewport: BRAVAIS_NARROW_SEAM_VIEWPORT });

test.describe('[bravais] skeleton wall', () => {
    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('draws the playlists tab as a wall behind the narrow home seam', async ({ page }) => {
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-level', 'full');
        // 兩級頁籤：一級在線上組，二級（縫裡的二級切換）在歌單頁。
        await expect(homeGroupTab(page, 'online')).toHaveAttribute('aria-selected', 'true');
        await expect(onlinePageTab(page, 'playlist')).toHaveAttribute('aria-selected', 'true');
        // 頁面教程是牆（bravais-wall）：長按 Ctrl+G、觸屏燈泡、命令面板「思索當前頁面」都解析到它。
        await expect(page.locator('[data-library-surface="home"][data-ponder-page-scope="bravais-wall"]')).toHaveCount(1);
        expect(await pageTarget(page)).toBe('bravais-wall');
        // 無限拼貼：五張歌單卡在牆上迴圈鋪開，屏內都看得到。
        const names = await page.locator('.bravais-tile[data-library-card] strong').evaluateAll(
            elements => [...new Set(elements.map(element => element.getAttribute('aria-label')))].sort(),
        );
        expect(names).toEqual(expect.arrayContaining(['Big Playlist', 'Owned Playlist', 'Public Playlist']));
    });

    test('a wheel gesture starting on the spine pans the wall, not browser zoom', async ({ page }) => {
        expect(await page.evaluate(() => window.__homeProbe!.runChrome('seam-spine'))).toBe(true);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', 'true');
        const transform = () => page.locator('[data-bravais-half="left"]').evaluate(node => (node as HTMLElement).style.transform);
        const zoom = await seam(page).evaluate(node => {
            const half = document.querySelector<HTMLElement>('[data-bravais-half="left"]');
            if (!half) throw new Error('Bravais wall is missing');
            const beforeZoom = half.style.transform;
            const cancelled = !node.dispatchEvent(new WheelEvent('wheel', {
                bubbles: true, cancelable: true, deltaX: 12, deltaY: 20, ctrlKey: true,
            }));
            // Compare within one browser turn so asynchronous layout settling cannot masquerade as input.
            return { cancelled, moved: half.style.transform !== beforeZoom };
        });
        expect(zoom).toEqual({ cancelled: false, moved: false });
        const wheel = await seam(page).evaluate(node => {
            const half = document.querySelector<HTMLElement>('[data-bravais-half="left"]');
            if (!half) throw new Error('Bravais wall is missing');
            const before = half.style.transform;
            const cancelled = !node.dispatchEvent(new WheelEvent('wheel', {
                bubbles: true, cancelable: true, deltaX: 12, deltaY: 20,
            }));
            return { before, cancelled };
        });
        expect(wheel.cancelled).toBe(true);
        await expect.poll(transform).not.toBe(wheel.before);
    });

    test('a scrollable seam region keeps native wheel ownership even at its edge', async ({ page }) => {
        const result = await seam(page).evaluate(node => {
            const readTransform = () => document.querySelector<HTMLElement>('[data-bravais-half="left"]')?.style.transform;
            const scroll = document.createElement('div');
            Object.assign(scroll.style, { height: '48px', width: '48px', overflowY: 'auto' });
            const child = document.createElement('div');
            child.style.height = '250px';
            scroll.append(child);
            node.append(scroll);
            scroll.scrollTop = scroll.scrollHeight;
            try {
                if (scroll.scrollHeight <= scroll.clientHeight) throw new Error('Scroll fixture is not scrollable');
                const before = readTransform();
                const cancelled = !child.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }));
                return { cancelled, sameTransform: readTransform() === before };
            } finally {
                scroll.remove();
            }
        });
        expect(result).toEqual({ cancelled: false, sameTransform: true });
    });

    test('opens a playlist in place and the done button flips the wall back', async ({ page }) => {
        const { slot, name } = await openCard(page);
        // 被點的磁貼原地成為新層的第 1 項；縫保持張開，內容翻成完整資訊條。
        await expect(tile(page, slot).locator('.lattice-poster-badge')).toHaveText(/^0*1$/);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'full');
        await expect(seam(page).locator('.bravais-seam-vtitle')).toHaveText(name);
        await expect(page.locator('[data-library-surface="collection"][data-ponder-page-scope="bravais-wall"]')).toHaveCount(1);
        expect(await pageTarget(page)).toBe('bravais-wall');

        await seam(page).locator('[data-bravais-seam-action="back"]').click();
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist');
        await expect(tile(page, slot)).toHaveAttribute('data-library-card', /.+/);
        // 返回時焦點回到當初被點的那張。
        await expect(tile(page, slot)).toHaveAttribute('data-bravais-focused', 'true');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
    });

    test('a song tile opens the focus card; play now and add to queue go to the player', async ({ page }) => {
        const { slot: start } = await openCard(page);
        const song = await visibleTile(page, 'entry', start);
        expect(song).not.toBeNull();
        const entry = await tile(page, song!).getAttribute('data-library-entry');
        await page.evaluate(() => window.__homeProbe!.clearLog());

        await tile(page, song!).locator('article').click();
        const card = page.locator('[data-bravais-expanded]');
        await expect(card).toHaveAttribute('data-library-entry', entry!);
        await expect(card.locator('[data-bravais-focus-card]')).toHaveAttribute('data-bravais-focus-card', entry!);
        // 點開不播放（聚焦不是播放）。
        expect(await calls(page, 'playSong')).toEqual([]);

        // 探針左下角的 DEV suite 浮層會蓋住卡片底部的按鈕：直接派發點選（同一個 onClick）。
        await card.locator('[data-bravais-action="enqueue"]').dispatchEvent('click');
        await expect.poll(async () => (await calls(page, 'addSongToQueue')).map(call => call.ids[0])).toEqual([entry!.replace(/-\d+$/, '')]);
        await card.locator('[data-bravais-action="play"]').dispatchEvent('click');
        await expect.poll(async () => (await calls(page, 'playSong')).map(call => call.ids[0])).toEqual([entry!.replace(/-\d+$/, '')]);
    });

    test('arrow keys walk the wall, Enter expands then plays, Escape climbs back one level at a time', async ({ page }) => {
        await openCard(page);
        // 開啟時點過的那張帶著鍵盤焦點；先清掉，從「沒有焦點」開始。
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-bravais-focused]')).toHaveCount(0);
        await page.evaluate(() => window.__homeProbe!.clearLog());

        await page.keyboard.press('ArrowRight');
        const first = await page.locator('[data-bravais-focused]').getAttribute('data-bravais-slot');
        expect(first).not.toBeNull();
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('[data-bravais-focused]')).not.toHaveAttribute('data-bravais-slot', first!);
        const focused = page.locator('[data-bravais-focused]');
        const entry = await focused.getAttribute('data-library-entry');

        await page.keyboard.press('Enter');
        await expect(page.locator('[data-bravais-expanded]')).toHaveAttribute('data-library-entry', entry!);
        expect(await calls(page, 'playSong')).toEqual([]);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await calls(page, 'playSong')).map(call => call.ids[0])).toEqual([entry!.replace(/-\d+$/, '')]);

        await page.keyboard.press('Escape');
        await expect(page.locator('[data-bravais-expanded]')).toHaveCount(0);
        await expect(page.locator('[data-bravais-focused]')).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-bravais-focused]')).toHaveCount(0);
        expect(await stack(page)).toHaveLength(1);
        await page.keyboard.press('Escape');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist');
    });

    test('chrome actions fold, spine and restore the seam', async ({ page }) => {
        // 只看縫的開口動作（透光等其它外觀動作在各自的用例裡，B6b③ 起預設的部分透明檔還會多出三條）。
        const chrome = () => page.evaluate(() => {
            const current = window.__homeProbe!.chrome();
            return current && { ...current, available: current.available.filter(id => id.startsWith('seam-')) };
        });
        await expect.poll(chrome).toEqual({ suiteId: 'bravais', available: ['seam-spine', 'seam-hide'] });

        expect(await page.evaluate(() => window.__homeProbe!.runChrome('seam-spine'))).toBe(true);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await expect.poll(chrome).toEqual({ suiteId: 'bravais', available: ['seam-full', 'seam-hide'] });

        expect(await page.evaluate(() => window.__homeProbe!.runChrome('seam-hide'))).toBe(true);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'none');
        const tab = page.locator('.bravais-seam-tab');
        await expect(tab).toBeVisible();
        await tab.click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await expect(tab).toBeHidden();

        expect(await page.evaluate(() => window.__homeProbe!.runChrome('seam-full'))).toBe(true);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        // 首頁沒有正在播放的那首：定位不可用，執行也不做事。
        expect(await page.evaluate(() => window.__homeProbe!.runChrome('locate-playing'))).toBe(false);
    });
});
