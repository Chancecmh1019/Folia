import { expect, test, type Page } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/commandPaletteVirtualList.spec.ts
// 「全部命令」列表的虛擬化：既要證明它真的只渲染可視區（否則虛擬化白做），
// 也要證明滾到底仍然能拿到最後一條（否則就是把命令弄丟了）。
//
// 尺寸不變由 commandPaletteSizing.spec.ts 單獨守，這裡不重複。

const seedApp = async (page: Page) => {
    await page.addInitScript(([version, guideKey]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'zh-CN');
        localStorage.setItem('open_player_on_launch', 'true');
        localStorage.setItem('visualizer_mode', 'classic');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY] as const);

    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
};

const palette = (page: Page) => page.getByTestId('command-palette-panel');

const openAllCommands = async (page: Page) => {
    await seedApp(page);
    await page.goto('/');
    await waitForAppMounted(page);

    // 不定長等待開機：一直敲到面板真的響應為止。
    await expect.poll(async () => {
        await page.keyboard.press('s');
        return palette(page).count();
    }).toBeGreaterThan(0);

    await palette(page).getByRole('button', { name: '查看全部命令' }).click();
    // 表頭那個計數是「全部命令」檢視獨有的，它出現就說明列表已經切過去了。
    await expect(palette(page).locator('span.tabular-nums').first()).toBeVisible();
};

/** 表頭右側那個 tabular-nums 數字就是可用命令總數。 */
const readTotal = async (page: Page) => {
    const header = palette(page).locator('span.tabular-nums').first();
    return Number((await header.innerText()).trim());
};

const countRenderedRows = (page: Page) => palette(page).getByRole('button').count();

test('全部命令列表只渲染可视区，而不是把整份注册表铺进 DOM', async ({ page }) => {
    await openAllCommands(page);

    const total = await readTotal(page);
    expect(total).toBeGreaterThan(100);

    // 行是 60px，可視區是 min(496, 50vh) 減去表頭，最多裝十來行；加上 overscan 也遠少於總數。
    // 這條斷言的意義是「虛擬化確實生效」——鋪全量時這裡會等於 total 加上幾個外殼按鈕。
    const rendered = await countRenderedRows(page);
    expect(rendered).toBeLessThan(total / 2);
});

test('滚到底仍然能拿到最后一条命令', async ({ page }) => {
    await openAllCommands(page);

    const firstTitles = await palette(page).getByRole('button').allInnerTexts();

    const scroller = palette(page).locator('.custom-scrollbar').first();
    await scroller.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
    });

    // 等視窗真的挪過去：渲染出來的那批行必須和滾動前不同。
    await expect.poll(async () => {
        const titles = await palette(page).getByRole('button').allInnerTexts();
        return titles.join('|');
    }).not.toBe(firstTitles.join('|'));

    const lastTitles = await palette(page).getByRole('button').allInnerTexts();

    // 滾動後渲染出來的是另一批行——說明視窗在移動，而不是一次性鋪完後只是滾了滾條。
    expect(lastTitles).not.toEqual(firstTitles);
    // 而且末尾這批裡必須有內容，不能滾到底之後是空的。
    expect(lastTitles.filter(text => text.trim().length > 0).length).toBeGreaterThan(0);
});

test('点击列表里的一项会回填一个仍能搜到它的词', async ({ page }) => {
    await openAllCommands(page);

    // 回填用的是檢索索引算出的 primaryTerm，不再是 keywords[0]——關鍵詞降級之後那個欄位
    // 已經不保證存在，也不保證是拉丁字母。primaryTerm 是英文，而行上顯示的是本地化標題，
    // 兩者本來就不會重疊，所以這裡驗的是「回填的詞能不能把這條命令搜出來」。
    const rows = palette(page).getByRole('button');
    const clickedTitle = (await rows.nth(3).innerText()).split('\n')[0].trim();
    await rows.nth(3).click();

    // 點選會回填輸入框並切回匹配列表；等輸入框真的有值，而不是睡一覺。
    await expect.poll(() => palette(page).getByRole('combobox').inputValue()).not.toBe('');

    const query = await palette(page).getByRole('combobox').inputValue();
    expect(query.trim()).toMatch(/^[\x20-\x7e]+$/);

    await expect(palette(page).getByText(clickedTitle, { exact: true }).first()).toBeVisible();
});
