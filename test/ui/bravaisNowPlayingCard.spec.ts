import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/bravaisNowPlayingCard.spec.ts
// 左下角的正在播放卡片（NowPlayingToast）：首頁預設不顯示（「在首頁顯示」開關管網格），但資料庫介面是 bravais 時，
// 牆與 Lattice 同類，卡片在牆上常在、不看那個開關（2026-10-10）。

const seedSong = (page: Page) => page.evaluate(async () => {
    const path = '/src/stores/usePlaybackStore.ts';
    const { usePlaybackStore } = await import(/* @vite-ignore */ path);
    const song = { id: 9001, name: 'Card Track One', artists: [{ id: 1, name: 'Card Artist' }], album: { id: 1, name: 'Card Album' }, durationMs: 180_000 };
    usePlaybackStore.setState({ playQueue: [song], currentSong: song });
});

const boot = async (page: Page, suite: 'grid' | 'bravais') => {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript((id) => {
        localStorage.setItem('library_suite', id);
        localStorage.setItem('stage_track_pill_mode', 'always');
        localStorage.removeItem('stage_track_pill_on_home');
    }, suite);
    await mockKugouApi(page);
    await openApp(page);
};

test('the bravais wall carries the now playing card without the home opt-in; the grid home does not', async ({ page }) => {
    await boot(page, 'bravais');
    await expect(page.locator('[data-library-stage="bravais"]')).toBeAttached({ timeout: 20_000 });
    await seedSong(page);
    await expect(page.getByText('Card Track One')).toBeVisible();

    await boot(page, 'grid');
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveCount(0);
    await seedSong(page);
    await page.waitForTimeout(800);
    await expect(page.getByText('Card Track One')).toHaveCount(0);
});
