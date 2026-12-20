import { expect, test, type Page } from '@playwright/test';
import { installBaseState, localImportFixture, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/addToPlaylistCommand.spec.ts
// 歌單選擇器從 UnifiedPanel 裡搬了出來，於是有兩條都必須成立：命令能在面板關著的時候
// 把它拉起來，而面板上那顆星仍然照常工作——星星的可用性現在由搬出去的宿主釋出，
// 宿主沒掛上的話它會安靜地消失。

const dialog = (page: Page) => page.getByText('Add to Playlist', { exact: true });

/** 直接寫 store：這裡驗的是選擇器的歸屬，不是本地庫的匯入流程。 */
const seedLocalSong = (page: Page) => page.evaluate(async () => {
    const storeModulePath = '/src/stores/usePlaybackStore.ts';
    const { usePlaybackStore } = await import(storeModulePath);
    usePlaybackStore.setState({
        currentSong: {
            id: 'local-1',
            name: 'Midnight Train',
            isLocal: true,
            localRef: { songId: 'local-1' },
            artists: [{ id: 1, name: 'Test Artist' }],
        },
    });
});

const openLocalLibrary = async (page: Page) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    await mockKugouApi(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();
    await seedLocalSong(page);
};

test('a shortcut opens the picker with the panel closed', async ({ page }) => {
    await openLocalLibrary(page);
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useInteractionSettingsStore.ts';
        const { useInteractionSettingsStore } = await import(storeModulePath);
        useInteractionSettingsStore.setState({
            customShortcutLetter: 'p',
            customShortcutCommandId: 'playback-add-to-playlist',
        });
    });

    await expect.poll(async () => {
        await page.keyboard.press('Alt+p');
        return dialog(page).count();
    }).toBeGreaterThan(0);

    // 沒有導航、沒有開面板——這正是「全域性可用」要保證的。
    const view = await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useAppViewStore.ts';
        const { useAppViewStore } = await import(storeModulePath);
        const state = useAppViewStore.getState();
        return { view: state.view, isPanelOpen: state.isPanelOpen };
    });
    expect(view).toEqual({ view: 'home', isPanelOpen: false });
});

test('the panel star still reaches the same dialog', async ({ page }) => {
    await openLocalLibrary(page);
    // 面板只長在播放頁上，所以先過去；切頁會重放它自己的恢復流程，所以歌曲在那之後再放。
    await page.getByRole('button', { name: 'Back to Player' }).first().click();
    await page.waitForTimeout(1200);
    await seedLocalSong(page);
    await page.waitForTimeout(400);
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useAppViewStore.ts';
        const { useAppViewStore } = await import(storeModulePath);
        useAppViewStore.getState().setPanelTab('cover');
        useAppViewStore.getState().setIsPanelOpen(true);
    });

    // 星星的可用性由搬出去的宿主釋出；宿主沒掛上的話它根本不會出現。
    // 它只在指標停在封面上時才露出來，所以先懸停。
    const star = page.getByRole('button', { name: 'Add to Playlist' });
    await expect(star).toBeAttached();
    await expect(star).toBeEnabled();
    // 通過 DOM 觸發而不是真實指標：這顆星藏在封面的懸停層裡，那層的顯隱是本次沒有改動的
    // 既有 UI。這裡要驗的是它按下去之後還連著誰。
    await star.evaluate(node => (node as HTMLElement).click());

    await expect(dialog(page)).toBeVisible();
});
