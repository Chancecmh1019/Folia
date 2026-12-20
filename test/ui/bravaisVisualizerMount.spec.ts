import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/bravaisVisualizerMount.spec.ts
// bravais 透光檔與播放頁 visualizer 的掛載（B6b③，plan「實色檔解除安裝 visualizer」的驗證）：
// - 沒存過檔位時預設實色，首頁停穩後 visualizer 解除安裝；
// - 實色檔停在首頁時 DOM 裡沒有 visualizer（canvas 也沒有）；
// - 切到部分透明后 visualizer 重新挂上；
// - 從實色首頁回播放頁 visualizer 正常出現；
// - 開啟設定彈窗時 visualizer 仍不掛（2026-10-09 起設定蓋著時首頁照常顯示在半透明遮罩下面，透出的是實色牆）；
// - grid 首頁照舊掛著 visualizer（TUI 與切換的完整迴歸在 libraryRendererSwitch）；
// - 左上角隱藏式返回在首頁根層只在有歌時出現，點它回播放頁後 visualizer 掛上（沒有歌時播放頁是空的，深色主題下就是「黑屏」）。
// - 2026-10-09：「資訊條始終透明」時縫也是透光處——實色牆 + 透明縫不解除安裝 visualizer，關掉透明後照舊解除安裝；
// - 牆後畫面的模糊：有透光處時 visualizer 那一層加 CSS 模糊，回播放頁撤掉；歌詞開關經同一個通道報給 App。
// 遮擋由 bravais 的 stage 在 effect 裡報告，App 在首頁完全顯示 300ms 後才解除安裝，所以斷言一律輪詢。

test.use({ screenshot: 'only-on-failure' });

const surface = (page: Page) => page.getByTestId('player-visual-surface');
/** visualizer 掛著沒有：它是播放頁視覺層裡唯一的子樹。 */
const visualizerMounted = (page: Page) => surface(page).evaluate(element => element.childElementCount > 0);

/**
 * `look` 為 null 時不種透光檔位，走 store 的預設檔（實色）。資訊條始終透明 2026-10-09 起預設開（實色牆 + 透明縫不解除安裝
 * visualizer），所以驗證「實色檔解除安裝」的用例顯式種 `seamClear: false`；`seamClear: null` 不種、走預設。
 */
const bootHome = async (page: Page, suite: 'bravais' | 'grid', look: 'solid' | 'partial' | null, { seamClear = false }: { seamClear?: boolean | null } = {}) => {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(([suiteId, wallLook, clearSeam]) => {
        localStorage.setItem('library_suite', suiteId as string);
        if (wallLook) localStorage.setItem('library_wall_look', wallLook as string);
        if (clearSeam !== null) localStorage.setItem('library_wall_seam_clear', String(clearSeam));
        // 開啟設定彈窗要這兩個橋接方法（與 homeCardPosition 同一份最小橋）。
        Object.assign((window as Window & { electron?: Record<string, unknown> }).electron ?? {}, {
            getSettings: async () => ({}),
            getCacheDirectory: async () => ({ path: '', isDefault: true }),
        });
    }, [suite, look, seamClear] as const);
    await mockKugouApi(page);
    await openApp(page);
};

const setWallLook = (page: Page, look: 'solid' | 'partial' | 'clear') => page.evaluate(async (next) => {
    const path = '/src/stores/useLibraryWallLookStore.ts';
    const { useLibraryWallLookStore } = await import(path);
    useLibraryWallLookStore.getState().setLook(next);
}, look);

const patchWallLook = (page: Page, patch: Record<string, unknown>) => page.evaluate(async (next) => {
    const path = '/src/stores/useLibraryWallLookStore.ts';
    const { useLibraryWallLookStore } = await import(/* @vite-ignore */ path);
    useLibraryWallLookStore.setState(next);
}, patch);

const reportedBackdrop = (page: Page) => page.evaluate(async () => {
    const path = '/src/stores/useLibraryPlayerOcclusionStore.ts';
    const { selectLibraryPlayerBackdrop, useLibraryPlayerOcclusionStore } = await import(/* @vite-ignore */ path);
    return { ...selectLibraryPlayerBackdrop(useLibraryPlayerOcclusionStore.getState()) };
});

const setView = (page: Page, view: 'home' | 'player') => page.evaluate(async (next) => {
    const path = '/src/stores/useAppViewStore.ts';
    const { useAppViewStore } = await import(path);
    useAppViewStore.getState().setView(next);
}, view);

test('with nothing stored the bravais home is a solid wall with a see-through info strip, so the visualizer stays', async ({ page }) => {
    await bootHome(page, 'bravais', null, { seamClear: null });
    const stage = page.locator('[data-library-stage="bravais"]');
    await expect(stage).toHaveAttribute('data-bravais-look', 'solid');
    // 資訊條始終透明預設開（使用者定，2026-10-09）：縫是透光處，visualizer 不解除安裝。
    await expect(stage).toHaveClass(/\bhas-clear-seam\b/);
    await page.waitForTimeout(800);
    expect(await visualizerMounted(page)).toBe(true);
    expect(await page.evaluate(() => [localStorage.getItem('library_wall_look'), localStorage.getItem('library_wall_seam_clear')])).toEqual([null, null]);
});

test('with only the info strip made solid, the default solid wall unmounts the visualizer', async ({ page }) => {
    await bootHome(page, 'bravais', null);
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveAttribute('data-bravais-look', 'solid');
    await expect.poll(() => visualizerMounted(page)).toBe(false);
    await expect(surface(page).locator('canvas')).toHaveCount(0);
});

test('the solid bravais home unmounts the visualizer; see-through looks and the player bring it back, settings do not', async ({ page }) => {
    await bootHome(page, 'bravais', 'solid');
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveAttribute('data-bravais-look', 'solid');
    await expect.poll(() => visualizerMounted(page)).toBe(false);
    await expect(surface(page).locator('canvas')).toHaveCount(0);

    // 部分透明：窗里要看得到 visualizer，立即重挂。
    await setWallLook(page, 'partial');
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveAttribute('data-bravais-look', 'partial');
    await expect.poll(() => visualizerMounted(page)).toBe(true);

    // 回到實色：首頁完全顯示且 stage 報遮擋後再解除安裝。
    await setWallLook(page, 'solid');
    await expect.poll(() => visualizerMounted(page)).toBe(false);

    // 從實色首頁去播放頁：立即掛上。
    await setView(page, 'player');
    await expect.poll(() => visualizerMounted(page)).toBe(true);
    await setView(page, 'home');
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveAttribute('data-bravais-look', 'solid');
    await expect.poll(() => visualizerMounted(page)).toBe(false);

    // 設定彈窗蓋住首頁：首頁照常顯示在遮罩下面，透出的是實色牆，visualizer 不重新掛上。
    await page.evaluate(async () => {
        const path = '/src/stores/useSettingsModalStore.ts';
        const { useSettingsModalStore } = await import(path);
        useSettingsModalStore.getState().openSettings('options');
    });
    await expect(page.locator('[data-ponder-page-scope="settings-page"]')).toBeVisible();
    await expect(page.locator('[data-library-stage="bravais"]')).toBeVisible();
    await page.waitForTimeout(600);
    expect(await visualizerMounted(page)).toBe(false);
    // 設定裡換到部分透明：窗裡要看得到 visualizer，設定開著也立即掛上。
    await setWallLook(page, 'partial');
    await expect.poll(() => visualizerMounted(page)).toBe(true);
});

test('the grid home keeps the visualizer mounted whatever the bravais look preference says', async ({ page }) => {
    await bootHome(page, 'grid', 'solid');
    await expect(page.getByRole('button', { name: 'Playlists', exact: true })).toBeVisible();
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveCount(0);
    await page.waitForTimeout(600);
    expect(await visualizerMounted(page)).toBe(true);
});

// 使用者實測「首頁點左上角返回回到黑屏」：那是沒有歌時的空播放頁（visualizer 照常掛上，只是沒有可畫的東西），不是掛載鏈路的問題。
// 現在首頁根層沒有歌時不畫這顆按鈕；有歌時它回到播放頁，實色檔解除安裝過的 visualizer 立即重新掛上。
test('the bravais back button at the home root only shows with a song and brings the visualizer back on the player', async ({ page }) => {
    await bootHome(page, 'bravais', 'solid');
    const stage = page.locator('[data-library-stage="bravais"]');
    await expect(stage).toHaveAttribute('data-bravais-look', 'solid');
    await expect(stage).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 15_000 });
    await expect.poll(() => visualizerMounted(page)).toBe(false);
    const back = stage.locator('.lattice-back');
    await expect(back).toHaveCount(0);

    await page.evaluate(async () => {
        const path = '/src/stores/usePlaybackStore.ts';
        const { usePlaybackStore } = await import(/* @vite-ignore */ path);
        const song = { id: 5001, name: 'Back Seed', artists: [{ id: 1, name: 'Seed Artist' }], album: { id: 1, name: 'Seed Album' }, durationMs: 180_000 };
        usePlaybackStore.setState({ playQueue: [song], currentSong: song });
    });
    await expect(back).toHaveAccessibleName('Back to the player');
    await page.mouse.move(700, 500);
    await page.mouse.move(60, 60);
    await expect(back).toHaveClass(/\bis-revealed\b/);
    await back.click();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe('#player');
    await expect.poll(() => visualizerMounted(page)).toBe(true);
});

test('a see-through info strip keeps the visualizer mounted under the solid wall', async ({ page }) => {
    await bootHome(page, 'bravais', 'solid');
    const stage = page.locator('[data-library-stage="bravais"]');
    await expect(stage).toHaveAttribute('data-bravais-look', 'solid');
    await expect.poll(() => visualizerMounted(page)).toBe(false);

    // 透明的縫：實色牆不再完全遮擋，visualizer 立即掛回、並且停穩後也不解除安裝。
    await patchWallLook(page, { seamClear: true });
    await expect(stage).toHaveClass(/\bhas-clear-seam\b/);
    await expect.poll(() => visualizerMounted(page)).toBe(true);
    await page.waitForTimeout(900);
    expect(await visualizerMounted(page)).toBe(true);
    // 縫的紙是半透明的紗，根節點不畫牆面。
    const alpha = await stage.locator('.bravais-seam').evaluate((node) => {
        const numbers = (getComputedStyle(node).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
        return numbers[3] ?? 1;
    });
    expect(alpha).toBeLessThan(1);
    expect(await stage.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');

    // 關掉透明：回到完全遮擋，visualizer 停穩後解除安裝。
    await patchWallLook(page, { seamClear: false });
    await expect.poll(() => visualizerMounted(page)).toBe(false);
});

test('the backdrop blur and lyrics reach the visualizer only while the wall lets it through', async ({ page }) => {
    await bootHome(page, 'bravais', 'partial');
    const stage = page.locator('[data-library-stage="bravais"]');
    await expect(stage).toHaveAttribute('data-bravais-look', 'partial');
    await expect.poll(() => visualizerMounted(page)).toBe(true);
    await expect(surface(page)).not.toHaveAttribute('data-library-backdrop-blur', /.*/);
    expect(await reportedBackdrop(page)).toEqual({ lyrics: false, blur: false });

    await patchWallLook(page, { backdropBlur: true, backdropLyrics: true });
    await expect(surface(page)).toHaveAttribute('data-library-backdrop-blur', 'true');
    await expect.poll(() => surface(page).evaluate(node => getComputedStyle(node).filter)).toBe('blur(24px)');
    await expect.poll(() => reportedBackdrop(page)).toEqual({ lyrics: true, blur: true });

    // 播放頁不受影響：模糊撤掉。
    await setView(page, 'player');
    await expect(surface(page)).not.toHaveAttribute('data-library-backdrop-blur', /.*/);
    await expect.poll(() => surface(page).evaluate(node => getComputedStyle(node).filter)).toBe('none');
    await setView(page, 'home');
    await expect(surface(page)).toHaveAttribute('data-library-backdrop-blur', 'true');

    // 牆回到實色（縫也不透明）：沒有透光處，開關不再報 true，visualizer 解除安裝。
    await setWallLook(page, 'solid');
    await expect.poll(() => reportedBackdrop(page)).toEqual({ lyrics: false, blur: false });
    await expect(surface(page)).not.toHaveAttribute('data-library-backdrop-blur', /.*/);
    await expect.poll(() => visualizerMounted(page)).toBe(false);
});
