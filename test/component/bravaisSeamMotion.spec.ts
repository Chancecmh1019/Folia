import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';
import { BRAVAIS_NARROW_SEAM_VIEWPORT, homeGroupTab, selectOnlinePage } from './bravaisHomeNav';

// test/component/bravaisSeamMotion.spec.ts
// 縫裡的過渡（設計稿 §7「縫內的過渡」）：homeBehavior 探針 + setSuite('bravais')。
// - 換層：整條縫的內容層翻牌（data-bravais-seam-flip 依次是 flip-out → flip-in，放完摘掉），換完內容是新的一層；
// - 首頁換組（一級頁籤：線上 → 本地）：整條縫翻一次（2026-10-09 起與原型一致；之前只翻中段，看上去是硬切），一級頁籤列
//   還是原來那些節點（不重建），中段不再單獨翻；
// - 線上組裡換頁（歌單 → 專輯，點縫裡的二級切換）：資訊條是同一條（resolveSeamContentIdentity 給線上組的頁同一個身份），
//   整條不翻，只有裡面的按鈕自己過渡；
// - 「⋯」選單：彈出時從縮小、透明開始，收起時放完動畫才解除安裝，Esc 後焦點回到「⋯」；
// - 降低動態效果（reduce_motion_lattice）：換層與中段都走 fade-out → fade-in，不出現翻轉；選單隻淡入、不縮放。
// 過渡很短，輪詢抓不穩：在頁面裡用 MutationObserver 記下標記的每一次變化，再斷言順序。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seam = (page: Page) => page.locator('[data-bravais-seam]');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
/** 縫裡所有過渡放完。 */
const seamStill = (page: Page) => expect(seam(page).locator('[data-bravais-seam-flip]')).toHaveCount(0);

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
    await settled(page);
    await seamStill(page);
};

type FlipLog = Record<string, string[]>;

/** 開始記錄：`selectors` 裡每個元素的 data-bravais-seam-flip 依次變成過什麼（null 記作 'still'）。 */
const recordFlips = (page: Page, selectors: Record<string, string>) => page.evaluate(entries => {
    const log: Record<string, string[]> = {};
    const seamElement = document.querySelector<HTMLElement>('[data-bravais-seam]')!;
    const snap = () => {
        for (const [name, selector] of Object.entries(entries)) {
            const element = seamElement.querySelector<HTMLElement>(selector);
            const phase = element?.getAttribute('data-bravais-seam-flip') ?? 'still';
            const list = (log[name] ??= []);
            if (list.at(-1) !== phase) list.push(phase);
        }
    };
    snap();
    new MutationObserver(snap).observe(seamElement, { attributes: true, subtree: true, attributeFilter: ['data-bravais-seam-flip'] });
    (window as Window & { __flipLog?: typeof log }).__flipLog = log;
}, selectors);

const flipLog = (page: Page) => page.evaluate(() => (window as Window & { __flipLog?: Record<string, string[]> }).__flipLog!) as Promise<FlipLog>;

/** 記下選單出現後頭幾幀的透明度與 transform（彈出動畫的起點）。 */
const watchMenu = (page: Page) => page.evaluate(() => {
    const frames: { opacity: number; transform: string }[] = [];
    const tick = () => {
        const menu = document.querySelector<HTMLElement>('[data-bravais-seam-menu]');
        if (menu) {
            const style = getComputedStyle(menu);
            frames.push({ opacity: Number(style.opacity), transform: style.transform });
        }
        if (frames.length < 40) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as Window & { __menuFrames?: typeof frames }).__menuFrames = frames;
});

const menuFrames = (page: Page) => page.evaluate(() => (
    (window as Window & { __menuFrames?: { opacity: number; transform: string }[] }).__menuFrames ?? []
));

const openOwnedPlaylist = async (page: Page) => {
    await page.locator('.bravais-tile[data-library-card="card:playlist:owned"]').first().locator('article').dispatchEvent('click');
    await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'full');
    await expect(seam(page).locator('[data-bravais-seam-title]')).toHaveText('Owned Playlist');
};

// 按首頁窄縫（120px）寫的用例：視口釘在寬資訊條的閾值（1100px）以下。
test.use({ viewport: BRAVAIS_NARROW_SEAM_VIEWPORT });

test.describe('[bravais-only] seam motion', () => {
    test('switching home groups flips the whole seam once, keeping the tab nodes; pages of the online group do not flip it; opening a collection does', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await recordFlips(page, {
            content: '.bravais-seam-content',
            middle: '[data-bravais-home-body]',
            tab: '[data-bravais-tab="online"]',
            page: '[data-bravais-section="albums"]',
        });
        await page.evaluate(() => {
            (document.querySelector('[data-bravais-tab="online"]') as HTMLElement & { __kept?: boolean }).__kept = true;
        });
        // 線上組裡換頁：還是同一條資訊條，哪裡都不翻。
        await selectOnlinePage(page, 'albums');
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:albums');
        await settled(page);
        await seamStill(page);
        let log = await flipLog(page);
        expect(log.content).toEqual(['still']);
        expect(log.middle).toEqual(['still']);
        expect(log.tab).toEqual(['still']);
        expect(log.page).toEqual(['still']);
        await expect(seam(page).locator('[data-bravais-tab="online"]')).toHaveAttribute('aria-selected', 'true');
        await expect(seam(page).locator('[data-bravais-section="albums"]')).toHaveAttribute('aria-selected', 'true');

        // 換組：整條縫翻一次，裡面不再各自翻；頁籤列是同一批節點（不重建）。
        await homeGroupTab(page, 'local').click();
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:local');
        await seamStill(page);
        log = await flipLog(page);
        expect(log.content).toEqual(['still', 'flip-out', 'flip-in', 'still']);
        expect(log.middle).toEqual(['still']);
        expect(log.tab).toEqual(['still']);
        expect(await page.evaluate(() => (document.querySelector('[data-bravais-tab="online"]') as HTMLElement & { __kept?: boolean }).__kept)).toBe(true);
        await expect(seam(page).locator('[data-bravais-tab="local"]')).toHaveAttribute('aria-selected', 'true');
        await settled(page);

        // 換回歌單頁籤再開啟一張歌單：整條縫翻一次，翻完是集合層的完整資訊條，內容回正。
        await selectOnlinePage(page, 'playlist');
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist');
        await settled(page);
        await seamStill(page);
        await recordFlips(page, { content: '.bravais-seam-content' });
        await openOwnedPlaylist(page);
        await seamStill(page);
        log = await flipLog(page);
        expect(log.content).toEqual(['still', 'flip-out', 'flip-in', 'still']);
        expect(await seam(page).locator('.bravais-seam-content').evaluate(node => getComputedStyle(node).transform)).toBe('none');
    });

    test('the more menu pops out of the tools, waits for its exit, and hands focus back', async ({ mount, page }) => {
        await mountBravais(mount, page);
        const more = seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]');
        await watchMenu(page);
        await more.click();
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        await expect(menu).toBeVisible();
        // 放完：不透明、沒有殘留的縮放。
        await expect.poll(() => menu.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1);
        const frames = await menuFrames(page);
        expect(frames[0].opacity).toBeLessThan(1);
        expect(frames[0].transform).not.toBe('none');
        // 收起：先放收起動畫（還在 DOM 裡、不接指標），放完才解除安裝；焦點交回「⋯」。
        await menu.locator('[data-bravais-seam-action]').first().focus();
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await expect(menu).toHaveCount(0);
        await expect(more).toHaveAttribute('aria-expanded', 'false');
    });

    test('with reduced motion the seam fades instead of flipping, and the menu only fades', async ({ mount, page }) => {
        await page.addInitScript(() => localStorage.setItem('reduce_motion_lattice', 'true'));
        await mountBravais(mount, page);
        await recordFlips(page, { content: '.bravais-seam-content', middle: '[data-bravais-home-body]' });
        // 線上組裡換頁不動整條資訊條；換組才淡出淡入。
        await selectOnlinePage(page, 'albums');
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:albums');
        await settled(page);
        await seamStill(page);
        expect((await flipLog(page)).content).toEqual(['still']);
        await homeGroupTab(page, 'local').click();
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:local');
        await seamStill(page);
        let log = await flipLog(page);
        expect(log.content).toEqual(['still', 'fade-out', 'fade-in', 'still']);
        expect(log.middle).toEqual(['still']);
        await settled(page);
        await selectOnlinePage(page, 'playlist');
        await settled(page);
        await seamStill(page);

        await recordFlips(page, { content: '.bravais-seam-content' });
        await openOwnedPlaylist(page);
        await seamStill(page);
        log = await flipLog(page);
        expect(log.content).toEqual(['still', 'fade-out', 'fade-in', 'still']);
        // 沒有任何繞軸翻轉的動畫留下。
        expect(await page.evaluate(() => document.getAnimations().some(animation => (
            ((animation.effect as KeyframeEffect | null)?.getKeyframes() ?? []).some(frame => /rotate[XY]/.test(String(frame.transform ?? '')))
            && (animation.effect as KeyframeEffect).target instanceof Element
            && ((animation.effect as KeyframeEffect).target as Element).closest('[data-bravais-seam]') !== null
        )))).toBe(false);

        // 集合層的「⋯ 更多」：只淡入，不縮放、不位移。
        await watchMenu(page);
        await seam(page).locator('.bravais-seam-actions [data-bravais-seam-action="more"]').click();
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toBeVisible();
        await expect.poll(async () => (await menuFrames(page)).length).toBeGreaterThan(3);
        const frames = await menuFrames(page);
        expect(frames[0].opacity).toBeLessThan(1);
        expect(frames.every(frame => frame.transform === 'none')).toBe(true);
    });
});
