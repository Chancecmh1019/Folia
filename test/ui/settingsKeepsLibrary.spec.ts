import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/settingsKeepsLibrary.spec.ts
// 設定彈窗蓋在資料庫首頁上時資料庫原地留著（2026-10-09，使用者要求）：
// - 首頁外殼、當前 suite 的 surface / stage 都掛著，並且在設定的半透明遮罩下面照常顯示（不淡出、不 visibility: hidden）；
// - 只是不可互動：首頁層不接指標，牆 / 網格的按鍵讓給設定；
// - 關掉設定後原樣回來：同一個 DOM 節點、沒有重新請求首頁資料；網格的當前卡不變；bravais 的牆沒有重新入場
//   （stage 根節點從沒掛上 data-bravais-settling），相機與聚焦的磁貼原地不變，實色牆下的 visualizer 整個過程都不掛。
// 首頁層的顯示 / 互動規則在 buildHomeSurfacePresentation，visualizer 的遮擋規則在 playerVisualizerMount（單測各有覆蓋）。

test.use({ screenshot: 'only-on-failure' });

const homeLayer = (page: Page) => page.locator('[data-wall-handoff-layer="home"]');
const settingsDialog = (page: Page) => page.locator('[data-ponder-page-scope="settings-page"]');
const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const focusedTitle = (page: Page) => page.locator('[data-grid3d-slider] + div h3');
/** visualizer 掛著沒有：它是播放頁視覺層裡唯一的子樹。 */
const visualizerMounted = (page: Page) => page.getByTestId('player-visual-surface').evaluate(element => element.childElementCount > 0);

const boot = async (page: Page, suite: 'bravais' | 'grid') => {
    // 保留真實的 matchMedia：設定彈窗的寬版佈局按 (min-width: 768px) 分支。
    await installBaseState(page, { kugouMode: 'logged-in', preserveNativeMediaQueries: true });
    await page.addInitScript((suiteId) => {
        localStorage.setItem('library_suite', suiteId);
        if (suiteId === 'bravais') {
            localStorage.setItem('library_wall_look', 'solid');
            // 資訊條始終透明預設開（2026-10-09）；這條看的是「實色牆 = 實色縫」下 visualizer 不重掛，顯式關掉。
            localStorage.setItem('library_wall_seam_clear', 'false');
        }
        // 開啟設定彈窗要這兩個橋接方法（與 bravaisSettingsGroup 同一份最小橋）。
        Object.assign((window as Window & { electron?: Record<string, unknown> }).electron ?? {}, {
            getSettings: async () => ({}),
            getCacheDirectory: async () => ({ path: '', isDefault: true }),
        });
    }, suite);
    await mockKugouApi(page);
    await openApp(page);
};

/** 記下首頁資料請求（mock 的酷狗介面）：設定開關前後數一遍，不應該多。 */
const countHomeRequests = (page: Page) => {
    const urls: string[] = [];
    page.on('request', (request) => {
        if (request.url().includes('__mock_kugou__')) urls.push(request.url());
    });
    return urls;
};

const setSettingsOpen = (page: Page, open: boolean) => page.evaluate(async (next) => {
    const path = '/src/stores/useSettingsModalStore.ts';
    const { useSettingsModalStore } = await import(/* @vite-ignore */ path);
    if (next) useSettingsModalStore.getState().openSettings('options');
    else useSettingsModalStore.getState().closeSettings();
}, open);

/** 首頁層此刻的顯示狀態：顯示著（visibility 與整層 opacity）、接不接指標。 */
const homeLayerState = (page: Page) => homeLayer(page).evaluate((layer) => {
    const fade = layer.firstElementChild as HTMLElement;
    return {
        visibility: getComputedStyle(layer).visibility,
        display: getComputedStyle(layer).display,
        pointerEvents: getComputedStyle(layer).pointerEvents,
        opacity: Number(getComputedStyle(fade).opacity),
    };
});

/**
 * 逐幀記下設定開關期間首頁有沒有動過：首頁層的 opacity 最小值、stage 根節點有沒有掛過 data-bravais-settling、
 * visualizer 有沒有掛上過、被標記的節點是不是一直在文件裡。
 */
const startSampling = (page: Page, selector: string) => page.evaluate((markSelector) => {
    const w = window as unknown as { __keepSamples: { minOpacity: number; settling: boolean; visualizer: boolean; detached: boolean }; __keepStop: boolean; __keepNode: Element | null };
    w.__keepNode = document.querySelector(markSelector);
    w.__keepStop = false;
    w.__keepSamples = { minOpacity: 1, settling: false, visualizer: false, detached: false };
    const tick = () => {
        if (w.__keepStop) return;
        const layer = document.querySelector('[data-wall-handoff-layer="home"]');
        const fade = layer?.firstElementChild as HTMLElement | null | undefined;
        if (fade) w.__keepSamples.minOpacity = Math.min(w.__keepSamples.minOpacity, Number(getComputedStyle(fade).opacity));
        if (document.querySelector('[data-library-stage][data-bravais-settling]')) w.__keepSamples.settling = true;
        if ((document.querySelector('[data-testid="player-visual-surface"]')?.childElementCount ?? 0) > 0) w.__keepSamples.visualizer = true;
        if (!w.__keepNode || !document.contains(w.__keepNode) || document.querySelector(markSelector) !== w.__keepNode) w.__keepSamples.detached = true;
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}, selector);

const stopSampling = (page: Page) => page.evaluate(() => {
    const w = window as unknown as { __keepSamples: unknown; __keepStop: boolean };
    w.__keepStop = true;
    return w.__keepSamples as { minOpacity: number; settling: boolean; visualizer: boolean; detached: boolean };
});

test('the grid home stays mounted and visible under the settings dialog and comes back untouched', async ({ page }) => {
    await boot(page, 'grid');
    await expect(focusedTitle(page)).toHaveText('Daily Mix');
    // 換到第二張卡：關掉設定後應該還停在這張。
    await page.locator('[data-grid3d-index="1"]').click();
    await expect(focusedTitle(page)).not.toHaveText('Daily Mix');
    await page.waitForTimeout(500);
    const title = (await focusedTitle(page).textContent()) ?? '';
    const requests = countHomeRequests(page);
    await startSampling(page, '[data-grid3d-slider]');

    await setSettingsOpen(page, true);
    await expect(settingsDialog(page)).toBeVisible();
    // 遮罩下面照常顯示，只是不接指標。
    await page.waitForTimeout(600);
    expect(await homeLayerState(page)).toEqual({ visibility: 'visible', display: 'block', pointerEvents: 'none', opacity: 1 });
    await expect(page.locator('[data-grid3d-slider]')).toBeVisible();
    // 鍵盤讓給設定：方向鍵不換卡。
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    await expect(focusedTitle(page)).toHaveText(title);

    await setSettingsOpen(page, false);
    await expect(settingsDialog(page)).toHaveCount(0);
    await page.waitForTimeout(600);
    const samples = await stopSampling(page);
    expect(samples.detached).toBe(false);
    expect(samples.minOpacity).toBe(1);
    expect(await homeLayerState(page)).toEqual({ visibility: 'visible', display: 'block', pointerEvents: 'auto', opacity: 1 });
    await expect(focusedTitle(page)).toHaveText(title);
    expect(requests).toEqual([]);
});

test('the bravais wall stays mounted under the settings dialog: no re-entry, same camera and focus, no visualizer', async ({ page }) => {
    await boot(page, 'bravais');
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', /^home:/, { timeout: 20_000 });
    await expect(page.locator('.bravais-tile').first()).toBeAttached();
    await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 15_000 });
    await expect(stage(page)).toHaveAttribute('data-bravais-look', 'solid');
    await expect.poll(() => visualizerMounted(page)).toBe(false);

    // 挪一下相機、用鍵盤聚焦一塊磁貼：關掉設定後它們都該原地不變。
    await page.mouse.move(720, 560);
    await page.mouse.down();
    await page.mouse.move(640, 520, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => {
        await page.keyboard.press('ArrowRight');
        return page.locator('.bravais-tile[data-bravais-focused]').count();
    }).toBe(1);
    await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 15_000 });
    await page.waitForTimeout(800);
    const camera = () => page.locator('[data-bravais-half="left"]').evaluate(node => (node as HTMLElement).style.transform);
    const focusedSlot = () => page.locator('.bravais-tile[data-bravais-focused]').getAttribute('data-bravais-slot');
    const cameraBefore = await camera();
    const slotBefore = await focusedSlot();
    expect(slotBefore).not.toBeNull();
    const requests = countHomeRequests(page);
    await startSampling(page, '[data-library-stage="bravais"]');

    await setSettingsOpen(page, true);
    await expect(settingsDialog(page)).toBeVisible();
    await page.waitForTimeout(600);
    expect(await homeLayerState(page)).toEqual({ visibility: 'visible', display: 'block', pointerEvents: 'none', opacity: 1 });
    await expect(stage(page)).toBeVisible();
    // 不可互動：stage 不再是 active，牆的按鍵讓給設定。
    await expect(stage(page)).not.toHaveAttribute('data-bravais-active', /.*/);
    await page.keyboard.press('ArrowRight');
    expect(await focusedSlot()).toBe(slotBefore);

    await setSettingsOpen(page, false);
    await expect(settingsDialog(page)).toHaveCount(0);
    await expect(stage(page)).toHaveAttribute('data-bravais-active', 'true');
    await page.waitForTimeout(800);
    const samples = await stopSampling(page);
    expect(samples).toEqual({ minOpacity: 1, settling: false, visualizer: false, detached: false });
    expect(await camera()).toBe(cameraBefore);
    expect(await focusedSlot()).toBe(slotBefore);
    expect(requests).toEqual([]);
});
