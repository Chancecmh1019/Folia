import { expect, test, type Page } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/capsuleQuickActionsTouch.spec.ts
// 手機上膠囊上方那排命令：手指沒有懸停，播放頁上點開膠囊、或者一暫停就直接浮出，4 秒沒碰連膠囊一起收起，
// 點別處立刻收；手指點開的這排沒有音量（手機有實體音量鍵），按鈕放大到 44px。桌面上開發時看不出來，釘在這裡。

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, screenshot: 'only-on-failure' });

const SONGS = [
    { id: 1, name: 'Current', artists: [{ id: 10, name: 'Alpha' }], album: { id: 20, name: 'Album' }, durationMs: 180_000 },
    { id: 2, name: 'Next', artists: [{ id: 10, name: 'Alpha' }], album: { id: 20, name: 'Album' }, durationMs: 180_000 },
];

const openPlayerWithSong = async (page: Page) => {
    // 假時鐘照常走，只在要看 4 秒那一下時快進，不按真即時間等。
    await page.clock.install();
    await page.addInitScript(([version, guideKey]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'zh-CN');
        localStorage.setItem('open_player_on_launch', 'true');
        localStorage.setItem('visualizer_mode', 'classic');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY] as const);
    await page.route('**/__mock_kugou__/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.goto('/');
    await waitForAppMounted(page);
    await expect.poll(async () => page.evaluate(async (songs) => {
        try {
            const dbModulePath = '/src/services/db.ts';
            const { saveToCache } = await import(dbModulePath);
            await saveToCache('last_song', songs[0]);
            await saveToCache('last_queue', songs);
            return true;
        } catch {
            return false;
        }
    }, SONGS)).toBe(true);
    await page.reload();
    await waitForAppMounted(page);
    await expect(page.locator('[data-ponder="player-bar"]')).toBeVisible();
};

/** 直接寫播放狀態：這裡要的只是「從播放到暫停」那一下，不需要真的出聲。 */
const setPlayerState = (page: Page, state: 'PLAYING' | 'PAUSED') => page.evaluate(async ([storePath, next]) => {
    const { usePlaybackStore } = await import(storePath) as {
        usePlaybackStore: { getState: () => { setPlayerState: (value: string) => void } };
    };
    usePlaybackStore.getState().setPlayerState(next);
}, ['/src/stores/usePlaybackStore.ts', state] as const);

const quickActions = (page: Page) => page.getByTestId('capsule-quick-actions');

const readPlayerState = (page: Page) => page.evaluate(async (storePath) => {
    const { usePlaybackStore } = await import(storePath) as { usePlaybackStore: { getState: () => { playerState: string } } };
    return usePlaybackStore.getState().playerState;
}, '/src/stores/usePlaybackStore.ts');

test('a tap on the capsule floats the row up without volume, and it folds away after 4 seconds or a tap elsewhere', async ({ page }) => {
    await openPlayerWithSong(page);
    await setPlayerState(page, 'PLAYING');
    const capsule = page.locator('[data-ponder="player-bar"]');
    await expect(quickActions(page)).toHaveCount(0);

    // 點在收起的膠囊正中偏下、進度條外的內邊距上：這裡瀏覽器會補發 click（點在進度條上不發），
    // 膠囊撐開後這個位置是播放鍵。Chromium 的 click 還落在原來的節點上，別的瀏覽器可能按新佈局落，
    // 所以這一下只點出那排、不能動播放狀態。
    const collapsedBox = (await capsule.boundingBox())!;
    await page.touchscreen.tap(collapsedBox.x + collapsedBox.width / 2, collapsedBox.y + collapsedBox.height - 4);
    await expect(quickActions(page)).toBeVisible();
    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
    expect(await readPlayerState(page)).toBe('PLAYING');
    await expect(quickActions(page).locator('[data-capsule-action="volume"]')).toHaveCount(0);
    const box = await quickActions(page).locator('[data-capsule-action="open-command-palette"]').boundingBox();
    expect(box?.width).toBe(44);

    // 還在 4 秒裡：浮著；過了 4 秒：連同膠囊一起收起。
    await page.clock.fastForward(2_500);
    await expect(quickActions(page)).toBeVisible();
    await page.clock.fastForward(2_000);
    await expect(quickActions(page)).toHaveCount(0);

    await capsule.tap();
    await expect(quickActions(page)).toBeVisible();
    await page.touchscreen.tap(195, 200);
    await expect(quickActions(page)).toHaveCount(0);
});

test('with the row up, a second tap on the capsule opens the command palette', async ({ page }) => {
    await openPlayerWithSong(page);
    await setPlayerState(page, 'PLAYING');
    const capsule = page.locator('[data-ponder="player-bar"]');

    await capsule.tap();
    await expect(quickActions(page)).toBeVisible();
    // 點膠囊上標題那一行的空處，不點到裡面的按鈕。
    const capsuleBox = await capsule.boundingBox();
    await page.touchscreen.tap(capsuleBox!.x + 16, capsuleBox!.y + 16);
    await expect(page.getByTestId('command-palette-panel')).toBeVisible();
});

test('pausing floats the row up on its own and it folds away 4 seconds later', async ({ page }) => {
    await openPlayerWithSong(page);
    await setPlayerState(page, 'PLAYING');
    await expect(quickActions(page)).toHaveCount(0);

    await setPlayerState(page, 'PAUSED');
    await expect(quickActions(page)).toBeVisible();
    await page.clock.fastForward(4_500);
    await expect(quickActions(page)).toHaveCount(0);
});
