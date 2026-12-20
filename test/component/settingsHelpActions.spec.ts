import { expect, test } from './fixtures';
import { APP_VERSION, readExactEnglishReleaseIntro } from '../helpers/appState';
import { readFileSync } from 'node:fs';

// test/component/settingsHelpActions.spec.ts

test.beforeEach(async ({ mount }) => {
    await mount('settingsHelpActions');
});

test('版本更新按钮打开当前 release notes，并可关闭返回 Help', async ({ page }) => {
    await page.getByTestId('help-release-notes').click();
    await expect(page.getByTestId('release-notes-dialog')).toBeVisible();
    await expect(page.getByRole('dialog').filter({ has: page.getByTestId('release-notes-dialog') })).toContainText(`v${APP_VERSION}`);
    await expect(page.getByTestId('release-notes-dialog')).toContainText(readExactEnglishReleaseIntro());
    await page.getByTestId('release-notes-close').click();
    await expect(page.getByTestId('release-notes-dialog')).toHaveCount(0);
});

// 它掛著 data-folia-keyboard-window，全域性熱鍵的 Esc 都會讓路，關閉只能靠它自己的監聽。
test('release notes 按 Esc 关闭', async ({ page }) => {
    await page.getByTestId('help-release-notes').click();
    await expect(page.getByTestId('release-notes-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('release-notes-dialog')).toHaveCount(0);
});

test('Help Ponder 按钮打开的是导航页，不是直接开一段教程', async ({ page }) => {
    await page.getByTestId('help-page-ponder').click();
    const nav = page.getByTestId('ponder-navigation');
    await expect(nav).toBeVisible();
    // 教程不該自己開起來 —— 導航頁的意義就是讓人先挑一條。
    await expect(page.getByTestId('ponder-stage')).toHaveCount(0);

    // 每一條都是一張卡，卡上宣告自己教的是哪個目標。
    await expect(nav.locator('[data-ponder-nav-target]').first()).toBeVisible();
});

test('导航页上点一张卡，直接进那一条的教程', async ({ page }) => {
    await page.getByTestId('help-page-ponder').click();
    await page.locator('[data-ponder-nav-target="player-bar"]').click();

    await expect(page.getByTestId('ponder-stage')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Bottom control bar' })).toBeVisible();
});

test('导航页上悬停一张卡，长按 G 进的是那一条', async ({ page }) => {
    await page.getByTestId('help-page-ponder').click();
    const card = page.locator('[data-ponder-nav-target="player-bar"]');
    // 教程是一列行，這一條在第一屏之外：先滾到看得見，指標才落得到它身上。
    await card.scrollIntoViewIfNeeded();
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

    // 和在真實元件上完全一樣：600ms 出膠囊，長按 G 進去。
    await expect(page.getByTestId('ponder-hint-capsule')).toBeVisible({ timeout: 3000 });
    await page.keyboard.down('g');
    await expect(page.getByTestId('ponder-stage')).toBeVisible({ timeout: 3000 });
    await page.keyboard.up('g');
    await expect(page.getByRole('dialog', { name: 'Bottom control bar' })).toBeVisible();
});

test('导航页上按 Ctrl+G 进的是四章「认识 Folia」', async ({ page }) => {
    await page.getByTestId('help-page-ponder').click();
    await expect(page.getByTestId('ponder-navigation')).toBeVisible();

    await page.keyboard.down('ControlOrMeta');
    await page.keyboard.down('KeyG');
    await expect(page.getByTestId('ponder-stage')).toBeVisible({ timeout: 2000 });
    await page.keyboard.up('KeyG');
    await page.keyboard.up('ControlOrMeta');

    await expect(page.getByRole('dialog', { name: 'Getting to know Folia' })).toBeVisible();
    await expect(page.getByTestId('ponder-stage').getByText('1 / 4').first()).toBeVisible();
});

test('长按 Ctrl+G 在 Help 覆盖层中打开同一个 help-page', async ({ page }) => {
    // Ctrl+G 和懸停長按 G 一樣要按滿 400ms，press() 那種按下即松會被當成放棄。
    await page.keyboard.down('ControlOrMeta');
    await page.keyboard.down('KeyG');
    await expect(page.getByTestId('ponder-stage')).toBeVisible({ timeout: 2000 });
    await page.keyboard.up('KeyG');
    await page.keyboard.up('ControlOrMeta');
    await expect(page.getByRole('dialog', { name: 'Getting to know Folia' })).toBeVisible();
});

test('Ctrl+G 按不满就松手，只留下擦除过的胶囊，不进教程', async ({ page }) => {
    await page.keyboard.down('ControlOrMeta');
    await page.keyboard.down('KeyG');
    await expect(page.getByTestId('ponder-hint-capsule')).toHaveAttribute('data-ponder-hint-placement', 'page');
    await page.keyboard.up('KeyG');
    await page.keyboard.up('ControlOrMeta');

    await page.waitForTimeout(600);
    await expect(page.getByTestId('ponder-stage')).toHaveCount(0);
    await expect(page.getByTestId('ponder-hint-capsule')).toHaveCount(0);
});

type CloseAction = { key: string } | { click: string };

/**
 * 在頁面裡關掉它，量出它關掉之後還在 DOM 裡留了多久；3 秒還沒走則返回 -1。
 *
 * 從測試端「關掉 → 等 80ms → 查還在不在」要走好幾次往返，並行跑全量時這幾次往返本身就能
 * 超過 240ms 的退場，於是有退場也會被判成沒有。關閉和計時都在頁面裡做就不受往返影響。
 * 關閉也得在頁面裡觸發：教程層在 capture 階段把按鍵 stopImmediatePropagation 掉，
 * 頁面裡再掛監聽是等不到那一下的。
 */
const lingerAfterClose = (page: import('@playwright/test').Page, testId: string, close: CloseAction) => page.evaluate(
    ({ id, action }) => new Promise<number>(resolve => {
        let closedAt = 0;
        const observer = new MutationObserver(() => {
            if (document.querySelector(`[data-testid="${id}"]`)) return;
            observer.disconnect();
            resolve(performance.now() - closedAt);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        window.setTimeout(() => { observer.disconnect(); resolve(-1); }, 3000);
        closedAt = performance.now();
        if ('key' in action) {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: action.key, code: action.key, bubbles: true, cancelable: true }));
        } else {
            (document.querySelector(action.click) as HTMLElement).click();
        }
    }),
    { id: testId, action: close },
);

/**
 * 覆蓋層的退場靠 AnimatePresence 撐住那不到 300ms。
 *
 * 「條件為假就 return null」那種寫法一關就整棵樹消失，退場動畫沒有機會播 —— 從截圖上看不出
 * 區別，只有「關掉之後它還在不在 DOM 裡」這一條能把它釘住。
 */
const expectAnimatedExit = async (page: import('@playwright/test').Page, testId: string, close: CloseAction) => {
    await expect(page.getByTestId(testId)).toBeAttached();
    const lingeredMs = await lingerAfterClose(page, testId, close);
    expect(lingeredMs, `${testId} 关掉后立刻就没了，等于没有退场动画`).toBeGreaterThan(80);
    await expect(page.getByTestId(testId)).toHaveCount(0);
};

test('新版本功能页面有进出场过渡，不是直接出现和直接消失', async ({ page }) => {
    await page.getByTestId('help-release-notes').click();
    const dialog = page.getByTestId('release-notes-dialog');
    await expect(dialog).toBeAttached();
    // 外框是共用的 Sheet：淡入淡出在它的面板（role=dialog）上，這個 id 在面板裡面的內容上。
    const panel = page.getByRole('dialog').filter({ has: dialog });
    // 入場：第一幀還沒到終態。
    const enteringOpacity = await panel.evaluate(node => Number(getComputedStyle(node).opacity));
    expect(enteringOpacity).toBeLessThan(1);

    await expect(panel).toHaveCSS('opacity', '1', { timeout: 2000 });
    await expectAnimatedExit(page, 'release-notes-dialog', { click: '[data-testid="release-notes-close"]' });
});

test('思索教程层有进出场过渡，关掉时先播完退场', async ({ page }) => {
    await page.keyboard.down('ControlOrMeta');
    await page.keyboard.down('KeyG');
    await expect(page.getByTestId('ponder-stage')).toBeVisible({ timeout: 2000 });
    await page.keyboard.up('KeyG');
    await page.keyboard.up('ControlOrMeta');

    await expect(page.getByTestId('ponder-stage')).toHaveCSS('opacity', '1', { timeout: 2000 });
    await expectAnimatedExit(page, 'ponder-stage', { key: 'Escape' });
});

test('the About section uses the Folia Player name and shows the installed version', async ({ page }) => {
    const version = page.getByTestId('help-build-version');
    await expect(version).toContainText(`Folia Player v${APP_VERSION}`);
    await expect(version).not.toContainText(/Realeco|unknown|Self-hosted/);
    await expect(page.getByRole('button', { name: 'Folia Player', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Chancecmh1019|chthollyphile/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Discord/ })).toHaveCount(0);
    await expect(page.getByText('372521584')).toHaveCount(0);
});

test('release notes show English change headings with Traditional Chinese details on a phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(async () => {
        const path = '/src/i18n/config.ts';
        const { applyAppLanguagePreference } = await import(path);
        await applyAppLanguagePreference('zh-TW');
    });
    await page.getByTestId('help-release-notes').click();
    const dialog = page.getByTestId('release-notes-dialog');
    const catalog: typeof import('../../src/components/modal/distributionReleaseNotes.json') = JSON.parse(
        readFileSync(new URL('../../src/components/modal/distributionReleaseNotes.json', import.meta.url), 'utf8'),
    );
    const changes = catalog.byVersion[APP_VERSION as keyof typeof catalog.byVersion].changes;
    expect(changes.length).toBeGreaterThan(0);
    for (const kind of ['feat', 'fix', 'scope'] as const) {
        const change = changes.find(entry => entry.kind === kind);
        if (!change) {
            await expect(dialog.getByRole('heading', { name: catalog.sections[kind]['zh-TW'] })).toHaveCount(0);
            continue;
        }
        await expect(dialog.getByRole('heading', { name: catalog.sections[kind]['zh-TW'] })).toBeVisible();
        await expect(dialog.locator('p[lang="en"]').filter({ hasText: `${kind}(${change.scope}):` }).filter({ hasText: change.summary })).toBeVisible();
        await expect(dialog).toContainText(change.detail['zh-TW']);
    }
    expect(await dialog.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await dialog.evaluate(el => el.clientWidth + 1));
});

test.describe('phone-width Settings Help', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

    test('the Ponder entry stays available in Settings Help on touch', async ({ page }) => {
        await page.getByTestId('help-page-ponder').tap();
        await expect(page.getByTestId('ponder-navigation')).toBeVisible();
        await expect(page.getByTestId('ponder-stage')).toHaveCount(0);
        await expect(page.getByTestId('page-ponder-touch-button')).toHaveCount(0);
    });
});
