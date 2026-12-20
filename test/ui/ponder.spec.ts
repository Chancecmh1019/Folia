import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/ponder.spec.ts
// 思索在真實應用裡的驗證。這裡只做 probe 做不到的那部分：
//
// 選擇器是整套機制最脆的一環 —— 它對重構完全透明，刪掉一個屬性不會有任何東西報錯，
// 只是從此沒人能把教程調出來。契約測試 ponderSelectors（D515）從原始碼文本上守住屬性還在，
// 但「選擇器在真實 DOM 裡確實命中」只有把應用跑起來才知道，這就是本檔案存在的理由。

const openPlayerPage = async (page: Page, slots?: { primary: string; secondary: string }) => {
    await page.addInitScript(({ version, guideKey, slotPair }: {
        version: string;
        guideKey: string;
        slotPair?: { primary: string; secondary: string };
    }) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'zh-CN');
        localStorage.setItem('open_player_on_launch', 'true');
        localStorage.setItem('visualizer_mode', 'classic');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
        if (slotPair) {
            localStorage.setItem('player_control_slot_primary', slotPair.primary);
            localStorage.setItem('player_control_slot_secondary', slotPair.secondary);
        }
    }, { version: APP_VERSION, guideKey: GUIDE_VERSION_STORAGE_KEY, slotPair: slots });

    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('/');
    await waitForAppMounted(page);
    await page.waitForTimeout(2000);
};

/**
 * 底部控制條只在有當前歌曲時才掛載，兩個槽位還要控制條展開才渲染。
 * 這裡不去真的放一首歌 —— 要驗證的是選擇器命中不命中，不是播放鏈路。
 */
const showPlayerControls = async (page: Page) => {
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/usePlaybackStore.ts';
        const { usePlaybackStore } = await import(storeModulePath);
        usePlaybackStore.getState().setCurrentSong({
            id: 'ponder-e2e', name: '思索验证曲', artist: '测试', album: '测试', duration: 210,
        });
    });
    const bar = page.locator('[data-ponder="player-bar"]');
    await expect(bar).toHaveCount(1, { timeout: 5000 });
    // 懸停讓膠囊展開，槽位才會出現。使用者要懸停某個槽位，本來也必須先經過這一步。
    const box = (await bar.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('[data-ponder-slots]')).toHaveCount(1, { timeout: 5000 });
};

/** 登入檔裡每個目標的 hoverSelector，從應用自己的模組裡取，不在測試裡抄一份。 */
const hoverSelectors = (page: Page) => page.evaluate(async () => {
    const registryPath = '/src/components/ponder/ponderRegistry.ts';
    const { PONDER_TARGET_LIST } = await import(registryPath);
    return (PONDER_TARGET_LIST as { id: string; hoverSelector: string | null }[])
        .map(target => ({ id: target.id, selector: target.hoverSelector }));
});

test.describe('思索 · 真实 DOM 里的选择器', () => {
    test('播放页上的目标都能命中真实元素', async ({ page }) => {
        // 兩個槽位分別設成 shuffle 和 volume，這兩個目標才會在頁面上存在。
        await openPlayerPage(page, { primary: 'shuffle', secondary: 'volume' });
        await showPlayerControls(page);

        const targets = await hoverSelectors(page);
        const onPlayerPage = ['panel-slide', 'player-bar'];

        for (const id of onPlayerPage) {
            const target = targets.find(entry => entry.id === id);
            expect(target, `注册表里没有 ${id}`).toBeTruthy();
            await expect(
                page.locator(target!.selector!).first(),
                `${id} 的选择器 ${target!.selector} 在播放页上没有命中任何元素`,
            ).toHaveCount(1, { timeout: 5000 });
        }
    });

    test('整条控制条都能命中，不必对准某个小按钮', async ({ page }) => {
        await openPlayerPage(page, { primary: 'shuffle', secondary: 'volume' });
        await showPlayerControls(page);

        // 這才是這個目標按元件劃分的意義：隨便指向條上哪裡都算數。
        const bar = page.locator('[data-ponder="player-bar"]');
        await expect(bar).toHaveCount(1);
        await expect(page.locator('[data-ponder-slot]')).toHaveCount(2);

        const slot = page.locator('[data-ponder-slot]').first();
        const belongsToBar = await slot.evaluate(node => Boolean(node.closest('[data-ponder="player-bar"]')));
        expect(belongsToBar, '槽位按钮应当落在控制条这个目标内部').toBe(true);
    });

    test('面板展开后，封面和四格标签各自的选择器都命中真实元素', async ({ page }) => {
        await openPlayerPage(page);

        await page.getByTestId('panel-toggle').click();
        await expect(page.locator('[data-testid="unified-panel-surface"]')).toHaveCount(1, { timeout: 5000 });
        // 面板預設開在控制頁，封面那四顆按鈕在封面頁。
        await page.locator('[data-ponder-panel-tab-button="cover"]').click();

        const targets = await hoverSelectors(page);
        // 封面四顆按鈕和四個標籤頁各是一個目標，整塊面板的選擇器命中不了它們。
        const insidePanel = [
            'panel-cover-actions',
            'panel-cover-tab',
            'panel-controls-tab',
            'panel-queue-tab',
            'panel-account-tab',
        ];
        // 來源那一格只在當前這首有來源資訊時才渲染，播放頁這條 mock 歌曲沒有，
        // 所以它的選擇器不在上面這組裡 —— 那一格的存在性本身就是它那章要講的事。

        for (const id of insidePanel) {
            const target = targets.find(entry => entry.id === id);
            expect(target, `注册表里没有 ${id}`).toBeTruthy();
            await expect(
                page.locator(target!.selector!),
                `${id} 的选择器 ${target!.selector} 在展开的面板里没有命中任何元素`,
            ).toHaveCount(1, { timeout: 5000 });
        }
    });

    // 隨機那一章不再按槽位篩（合成膠囊裡直接把按鈕換成隨機），但 data-ponder-slot 的值
    // 仍然是槽位配置的唯一真源，改名了這裡就該紅。
    test('槽位按钮的 data-ponder-slot 跟着配置走', async ({ page }) => {
        await openPlayerPage(page, { primary: 'loop', secondary: 'like' });
        await showPlayerControls(page);

        await expect(page.locator('[data-ponder-slot="shuffle"]')).toHaveCount(0);
        await expect(page.locator('[data-ponder-slot]')).toHaveCount(2);
    });
});

test.describe('思索 · 进入链路', () => {
    test('悬停侧栏开关满 600ms 出提示，长按 G 进教程，Esc 退出', async ({ page }) => {
        await openPlayerPage(page);

        const toggle = page.getByTestId('panel-toggle');
        // 用配置的預設超時：播放頁在並行全量裡首幀可能超過 5s，這一步驗的是思索，不是啟動速度。
        await expect(toggle).toBeVisible();
        const box = (await toggle.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

        await expect(page.locator('[data-testid="ponder-hint-capsule"]')).toBeVisible({ timeout: 3000 });

        await page.keyboard.down('g');
        await expect(page.locator('[data-testid="ponder-stage"]')).toBeVisible({ timeout: 3000 });
        await page.keyboard.up('g');

        await page.keyboard.press('Escape');
        await expect(page.locator('[data-testid="ponder-stage"]')).toHaveCount(0);
    });

    test('教程层接管键盘：开着时按 S 不会打开命令面板', async ({ page }) => {
        await openPlayerPage(page);

        const box = (await page.getByTestId('panel-toggle').boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.locator('[data-testid="ponder-hint-capsule"]')).toBeVisible({ timeout: 3000 });
        await page.keyboard.down('g');
        await expect(page.locator('[data-testid="ponder-stage"]')).toBeVisible({ timeout: 3000 });
        await page.keyboard.up('g');

        await page.keyboard.press('s');
        await page.waitForTimeout(500);
        await expect(page.locator('[data-testid="command-palette-panel"]')).toHaveCount(0);
    });
});
