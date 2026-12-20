import { expect, test, type Page } from '@playwright/test';
import { installBaseState, localImportFixture, mockKugouApi, openApp } from './helpers/appFixtures';

// test/ui/gridCommandFilter.spec.ts
// 首頁網格的「打字即篩選」現在由命令面板承擔：網格只註冊自己讀鍵入，面板負責畫框、
// 收字元、寫回去。這條鏈路橫跨 store 註冊、inline 呈現和 portal 定位，單測覆蓋不到接縫。

const filterBox = (page: Page) => page.getByTestId('command-palette-filter');
const filterInput = (page: Page) => filterBox(page).getByRole('combobox');
const trackCard = (page: Page) => page.getByText('Midnight Train');

/** 匯入韌體庫，再開啟其中一個合集——網格檢視是在這一層才出現的。 */
const openTrackGrid = async (page: Page) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    await mockKugouApi(page);
    await openApp(page);

    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(trackCard(page).first()).toBeVisible();
};

/**
 * 網格的註冊和麵板的鍵盤監聽都比首屏晚裝上一拍，定長 sleep 只是賭它們已經就位。
 * 反覆敲直到框真的出現——多敲進去的字元隨後被 fill 覆蓋。
 */
const typeUntilFilterOpens = async (page: Page, key: string) => {
    await expect.poll(async () => {
        await page.keyboard.press(key);
        return filterBox(page).count();
    }).toBeGreaterThan(0);
};

test('a printable character opens the palette as the grid filter box', async ({ page }) => {
    await openTrackGrid(page);

    await typeUntilFilterOpens(page, 'm');

    await expect(filterInput(page)).toBeFocused();
    // 觸發的那一下是被刻意丟掉的：把它補進輸入框，會在同一次按鍵正在啟動的輸入法
    // 組合前面塞一個多餘的拉丁字元。網格自己的框當年就是為此吞掉第一個鍵的。
    await expect(filterInput(page)).toHaveValue('');
});

test('takes the caret with it when picked out of the command list', async ({ page }) => {
    await openTrackGrid(page);

    // 從 Ctrl/Cmd+K 的根列表進——這一步會把面板從遮罩換成 inline 框，輸入框是重新掛載的，
    // 不重新取焦點的話游標會落在空處。
    await expect.poll(async () => {
        await page.keyboard.press('ControlOrMeta+k');
        return page.getByTestId('command-palette-panel').count();
    }).toBeGreaterThan(0);
    await page.getByTestId('command-palette-panel').getByRole('combobox').fill('filter');
    await page.waitForTimeout(400);
    await page.getByTestId('command-palette-panel').getByText('Filter this view', { exact: true }).first().click();

    await expect(filterBox(page)).toBeVisible();
    await expect(filterInput(page)).toBeFocused();

    // 焦點真的在框裡：直接打字就能篩。
    await page.keyboard.type('nothing matches this');
    await expect(trackCard(page)).toHaveCount(0);
});

test('filters the grid as the listener types, and keeps the box up on Enter', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');

    await filterInput(page).fill('nothing matches this');
    await expect(trackCard(page)).toHaveCount(0);

    // Enter 在網格自己的框裡也是被吞掉的：關掉框就等於篩過的網格上沒有任何說明。
    await page.keyboard.press('Enter');
    await expect(filterBox(page)).toBeVisible();
    await expect(trackCard(page)).toHaveCount(0);
});

test('the primary modifier and F opens it, and Escape puts the grid back', async ({ page }) => {
    await openTrackGrid(page);

    await typeUntilFilterOpens(page, 'ControlOrMeta+f');
    await filterInput(page).fill('nothing matches this');
    await expect(trackCard(page)).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(filterBox(page)).toBeHidden();
    await expect(trackCard(page).first()).toBeVisible();
});

test('the colon opens execute mode on a grid instead of the filter', async ({ page }) => {
    await openTrackGrid(page);

    // ':' 是執行模式的入口，在網格上也一樣。網格讀鍵入的一方原本連它也吞掉，執行模式在網格上
    // 就完全進不去了；冒號又從來不是有意義的篩選字元，所以讓給命令。
    const panel = page.getByTestId('command-palette-panel');
    await expect.poll(async () => {
        await page.keyboard.press(':');
        return panel.count();
    }).toBeGreaterThan(0);

    await expect(panel.getByText('Execute mode')).toBeVisible();
    await expect(filterBox(page)).toHaveCount(0);
});

test('other printable keys still filter the grid', async ({ page }) => {
    await openTrackGrid(page);

    await typeUntilFilterOpens(page, 'r');

    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
});

/** 直接寫 store：這幾條驗的是設定的效果，不是設定面板本身。 */
const setInteractionSetting = async (page: Page, patch: Record<string, unknown>) => {
    await page.evaluate(async (values) => {
        const storeModulePath = '/src/stores/useInteractionSettingsStore.ts';
        const { useInteractionSettingsStore } = await import(storeModulePath);
        useInteractionSettingsStore.setState(values);
    }, patch);
};

const isMuted = (page: Page) => page.evaluate(async () => {
    const storeModulePath = '/src/stores/useAudioSettingsStore.ts';
    const { useAudioSettingsStore } = await import(storeModulePath);
    return useAudioSettingsStore.getState().isMuted;
});

const currentView = (page: Page) => page.evaluate(async () => {
    const storeModulePath = '/src/stores/useAppViewStore.ts';
    const { useAppViewStore } = await import(storeModulePath);
    return useAppViewStore.getState().view;
});

test('points the action button at the command list when asked to', async ({ page }) => {
    await openTrackGrid(page);
    await setInteractionSetting(page, { gridActionButtonSlideTarget: 'command-palette' });

    // 手勢本身不變：按住右下角按鈕往左拖過閾值。變的只是它落到哪裡。
    const button = page.getByRole('button', { name: 'View tracks' });
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();

    await expect(page.getByTestId('command-palette-panel')).toBeVisible();
    await expect(filterBox(page)).toBeHidden();
});

test('hands S to the command list only once the setting says so', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 's');
    // 預設下 S 和別的字母一樣，進篩選框。
    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
    // 關框前先等焦點真的在輸入框裡：網格自己的 Escape 梯子也聽著這個鍵，只靠
    // 「焦點在 input 裡」讓路，而焦點是在一幀之後才取的。
    await expect(filterInput(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(filterBox(page)).toBeHidden();

    await setInteractionSetting(page, { gridCommandPaletteHotkey: true });
    const panel = page.getByTestId('command-palette-panel');
    await page.keyboard.press('s');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('combobox')).toBeFocused();

    // 其餘字元仍然是篩選輸入，只有 S 被讓出去。
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await page.keyboard.press('m');
    await expect(filterBox(page)).toBeVisible();
});

test('runs the listeners own Alt shortcut from anywhere', async ({ page }) => {
    await openTrackGrid(page);
    await setInteractionSetting(page, { customShortcutLetter: 'j', customShortcutCommandId: 'navigate-player' });

    expect(await currentView(page)).toBe('home');
    await page.keyboard.press('Alt+j');

    await expect.poll(() => currentView(page)).toBe('player');
});

test('binds a controls-tab action that used to need the panel open', async ({ page }) => {
    await openTrackGrid(page);
    await setInteractionSetting(page, { customShortcutLetter: 'm', customShortcutCommandId: 'playback-mute' });

    expect(await isMuted(page)).toBe(false);
    await page.keyboard.press('Alt+m');
    await expect.poll(() => isMuted(page)).toBe(true);

    // 面板一次都沒開過，檢視也沒動——這正是「全域性可用」要保證的。
    expect(await currentView(page)).toBe('home');
    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
});

test('ignores an Alt shortcut whose letter has been claimed since', async ({ page }) => {
    await openTrackGrid(page);
    // ':' 是執行模式的入口，但它沒有 alt——真正會被拒的是綁到需要特定介面的命令上，
    // 那種繫結即使存進去了也不該開火。
    await setInteractionSetting(page, { customShortcutLetter: 'j', customShortcutCommandId: 'panel-cover' });

    await page.keyboard.press('Alt+j');
    await page.waitForTimeout(400);

    expect(await currentView(page)).toBe('home');
    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
});

test('gives the keyboard back when the grid is left', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');
    await page.keyboard.press('Escape');
    await expect(filterBox(page)).toBeHidden();

    // 第二下 Escape 落到網格自己的返回梯子上——篩選已清空，所以直接退出這一層。
    await page.keyboard.press('Escape');
    await expect(trackCard(page)).toHaveCount(0);
    await page.keyboard.press('m');
    await page.waitForTimeout(500);

    // 首頁那層沒有註冊篩選，單字元不該再把框拉起來。
    await expect(filterBox(page)).toBeHidden();
});

test('takes the filter box down when the view leaves the grid under it', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');
    await expect(filterInput(page)).toBeFocused();

    // 直接寫 view：真實觸發是「篩選框開著時播放一首歌」，但韌體裡的假音訊到不了播放頁。
    // 這條要盯的接縫在檢視之後——網格隨之登出，面板得自己知道宿主沒了。
    await page.evaluate(async () => {
        const storeModulePath = '/src/stores/useAppViewStore.ts';
        const { useAppViewStore } = await import(storeModulePath);
        useAppViewStore.getState().setView('player');
    });
    await expect.poll(() => currentView(page)).toBe('player');

    // 留著它，面板會退回遮罩形態，頂上還掛著一顆指向不存在的網格的「篩選當前檢視」藥丸。
    await expect(filterBox(page)).toBeHidden();
    await expect(page.getByTestId('command-palette-panel')).toHaveCount(0);
});

/** 佇列與當前歌曲直接讀 store：這幾條驗的是 flag 真的落到了動作上。 */
const playbackSnapshot = (page: Page) => page.evaluate(async () => {
    const storeModulePath = '/src/stores/usePlaybackStore.ts';
    const { usePlaybackStore } = await import(storeModulePath);
    const state = usePlaybackStore.getState();
    return { queueLength: state.playQueue.length, currentSongName: state.currentSong?.name ?? null };
});

test('offers the two flags once -- is typed, and names what each would do', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');

    await filterInput(page).fill('--');

    const hints = page.getByTestId('command-palette-syntax-hints');
    await expect(hints).toBeVisible();
    await expect(hints.locator('[data-syntax-flag="play"]')).toBeVisible();
    await expect(hints.locator('[data-syntax-flag="add"]')).toBeVisible();

    // 藥丸裡沒有預覽行也沒有匹配列表，所以這一行是「回車會做什麼、對幾首做」的唯一說明——
    // 用的就是左側面板那兩個按鈕上的原話。
    await filterInput(page).fill('midnight --play');
    await expect(page.getByTestId('command-palette-filter-action')).toHaveText('Play 1 songs');

    await filterInput(page).fill('midnight --add');
    await expect(page.getByTestId('command-palette-filter-action')).toHaveText('Add 1 songs to queue');
});

test('--add appends the filtered songs and drops the flag, leaving the filter up', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');

    await filterInput(page).fill('midnight --add');
    await expect(trackCard(page).first()).toBeVisible();
    await page.keyboard.press('Enter');

    await expect.poll(async () => (await playbackSnapshot(page)).queueLength).toBeGreaterThan(0);
    // flag 被摘掉，篩選詞留下——面板裡那兩個按鈕也不會關掉自己，而 --add 值得再篩一次接著用。
    await expect(filterInput(page)).toHaveValue('midnight');
    await expect(filterBox(page)).toBeVisible();
});

test('--play takes the play path, not the queue path', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');

    await filterInput(page).fill('midnight --play');
    await expect(trackCard(page).first()).toBeVisible();
    await page.keyboard.press('Enter');

    // 佇列長度分不開兩條路：播放也會把這一首放進佇列。能分開的是當前曲目——播放路徑會把它
    // 設成這首歌，追加路徑（onAddAllToQueue）只往佇列裡塞，當前曲目保持為空。
    await expect.poll(async () => (await playbackSnapshot(page)).currentSongName).toBe('Midnight Train');
    // 播放會切到播放頁，網格和篩選框隨之離場，所以這裡不再檢查篩選框的值。
});

test('a filter with no flag never reaches the grid with the flag token in it', async ({ page }) => {
    await openTrackGrid(page);
    await typeUntilFilterOpens(page, 'm');

    // 半截 flag 不是動作，但它也不能被當成篩選詞——否則輸到一半網格就空了。
    await filterInput(page).fill('--pl');
    await expect(trackCard(page).first()).toBeVisible();
});

/** 根命令列表（遮罩態），與篩選藥丸是兩個不同的呈現。 */
const openRootPalette = async (page: Page) => {
    await expect.poll(async () => {
        await page.keyboard.press('ControlOrMeta+k');
        return page.getByTestId('command-palette-panel').count();
    }).toBeGreaterThan(0);
};

test('offers the grid commands only where a track grid is on screen', async ({ page }) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    await mockKugouApi(page);
    await openApp(page);

    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();

    // 合集這一層還沒有網格註冊自己，排序這類命令連匹配都不該產生。
    const panel = page.getByTestId('command-palette-panel');
    await openRootPalette(page);
    await panel.getByRole('combobox').fill('sort by file name');
    // 佇列在兩層都可用，用它當錨：它出現了才說明排序確實按新查詢跑過一遍。
    await expect(panel.getByText('Queue', { exact: true }).first()).toBeVisible();
    await expect(panel.getByText('Sort by file name', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    // 進到曲目網格里，同一條查詢就該命中——本地「所有歌曲」是支援排序的分支。
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(trackCard(page).first()).toBeVisible();

    await openRootPalette(page);
    await panel.getByRole('combobox').fill('sort by file name');
    await expect(panel.getByText('Sort by file name', { exact: true }).first()).toBeVisible();
});


test('runs a grid command against the grid it was offered on', async ({ page }) => {
    await openTrackGrid(page);

    const panel = page.getByTestId('command-palette-panel');
    await openRootPalette(page);
    await panel.getByRole('combobox').fill('reverse sort order');
    await panel.getByText('Reverse sort order', { exact: true }).first().click();

    // 方向存在 localStorage 裡，所以命令真的打到網格自己的 setter 上，而不是隻關掉了面板。
    await expect.poll(() => page.evaluate(() => localStorage.getItem('local_track_sort_direction'))).toBe('desc');
    await expect(panel).toHaveCount(0);
});
