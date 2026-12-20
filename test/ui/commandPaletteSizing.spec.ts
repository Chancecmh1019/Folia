import { expect, test, type Page } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/commandPaletteSizing.spec.ts
// 命令面板同時是攜帶 UI 的命令（surface）的畫布，所以面板的外框尺寸是一條硬契約：
// 無論當前是匹配列表、空態、全部命令列表還是任何一個 surface，尺寸都必須一模一樣。
//
// 這份用例是「先於改動寫的基線」，不是對現有實現的描述。它鎖住的是
// CommandPalette.tsx 裡那個 h-[min(496px,50vh)] 的 body 盒子必須始終由 CSS 解出高度，
// 不允許被內容撐開，也不允許有人改成測量式尺寸（ResizeObserver / AutoSizer /
// getBoundingClientRect）。虛擬化長列表時最容易破壞的就是這條。

const QUEUE_FIXTURE = [
    { id: 1, name: 'Current', artists: [{ id: 10, name: 'Alpha' }], album: { id: 20, name: 'Shared Album' }, durationMs: 180_000 },
    { id: 2, name: 'Same Artist', artists: [{ id: 10, name: 'Alpha' }], album: { id: 21, name: 'Other Album' }, durationMs: 180_000 },
    { id: 3, name: 'Same Album', artists: [{ id: 11, name: 'Beta' }], album: { id: 20, name: 'Shared Album' }, durationMs: 180_000 },
];

/** 對應 src/stores/pinnedCommandPreferences.ts */
const PINNED_COMMANDS_STORAGE_KEY = 'command_palette_pinned_commands_v1';

const palette = (page: Page) => page.getByTestId('command-palette-panel');
const paletteBody = (page: Page) => page.getByTestId('command-palette-body');
const paletteInput = (page: Page) => palette(page).getByRole('combobox');

type PinnedSlots = [string | null, string | null, string | null];

/** 三個槽全空 —— 注意不能靠刪除這個鍵來表達，缺鍵會回落到三個預設固定命令。 */
const NO_PINNED_COMMANDS: PinnedSlots = [null, null, null];

/**
 * 三個槽全空時 PinnedCommandRow 直接 return null，外層包裝會矮一整行。它掛在被測面板的外面
 * （見最後一條用例），但基線仍然顯式釘死這個狀態，免得將來結構一變就冒出和虛擬化毫無關係的抖動。
 */
const seedApp = async (page: Page, pinnedCommandIds: PinnedSlots) => {
    await page.addInitScript(([version, guideKey, pinnedKey, pinned]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'zh-CN');
        localStorage.setItem('open_player_on_launch', 'true');
        localStorage.setItem('visualizer_mode', 'classic');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
        localStorage.setItem(pinnedKey, JSON.stringify(pinned));
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY, PINNED_COMMANDS_STORAGE_KEY, pinnedCommandIds] as const);

    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
};

const openPlayerPage = async (page: Page, pinnedCommandIds: PinnedSlots = NO_PINNED_COMMANDS) => {
    await seedApp(page, pinnedCommandIds);

    await page.goto('/');
    await waitForAppMounted(page);
    // 重試到真的寫進 IndexedDB 為止；定長 sleep 只是在賭模組圖和 DB 都已就緒。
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
    }, QUEUE_FIXTURE)).toBe(true);
    await page.reload();
    await waitForAppMounted(page);
    // 過載後不定長等待：pressUntilPaletteOpens 會一直敲到面板真的響應。
};

// 全域性鍵盤監聽比首屏晚裝上一拍，定長 sleep 只是在賭它已經裝好了。反覆敲直到面板真的響應。
const pressUntilPaletteOpens = async (page: Page, key = 's') => {
    await expect.poll(async () => {
        await page.keyboard.press(key);
        return palette(page).count();
    }).toBeGreaterThan(0);
};

type Box = { width: number; height: number };

/**
 * 面板入場是 framer-motion 的 scale 0.98 -> 1（0.18s），動畫途中讀到的是縮放後的盒子。
 *
 * 「連續兩次讀數相同就算穩定」不夠：50ms 取樣 + 取整，動畫尾段兩次取樣完全可能落在同一個整數上，
 * 於是把一個 0.995 倍的中途值當成了最終值——實測就是這麼產生 3px 假陽性的。
 * 所以直接等變換歸位：framer-motion 停下時會把 transform 置為 none 或單位矩陣。
 */
const waitForPanelAtRest = async (page: Page) => {
    await expect.poll(async () => page.evaluate(() => {
        const panel = document.querySelector('[data-testid="command-palette-panel"]');
        // 縮放寫在帶 max-w-2xl 的 motion 包裝上，不在面板自身。
        const animated = panel?.parentElement;
        if (!animated) {
            return 'missing';
        }
        const { transform } = window.getComputedStyle(animated);
        return transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)' ? 'rest' : transform;
    }), { timeout: 5_000 }).toBe('rest');
};

/** 取整抹掉亞畫素抗鋸齒：真正的尺寸迴歸是幾十上百畫素，不會被取整掩蓋。 */
const readBox = async (page: Page, testId: string, label: string): Promise<Box> => {
    const box = await page.getByTestId(testId).boundingBox();
    expect(box, `${label}必须可见才能测量`).not.toBeNull();
    return { width: Math.round(box!.width), height: Math.round(box!.height) };
};

const measure = async (page: Page) => {
    await waitForPanelAtRest(page);
    return {
        panel: await readBox(page, 'command-palette-panel', '面板'),
        body: await readBox(page, 'command-palette-body', 'body 盒子'),
    };
};

/**
 * 匹配行數：每一行都帶一個等寬的提示 chip，「全部命令」那套行沒有，所以它正好只數匹配列表。
 * 用它當「列表已經渲染出來」的訊號，比睡夠 120ms 防抖再賭一把可靠。
 */
const matchRows = (page: Page) => palette(page).locator('span.font-mono');

/** 輸入查詢，並等匹配列表鋪滿（MAX_COMMAND_MATCHES 是 10）。 */
const typeUntilFullList = async (page: Page, query: string) => {
    await paletteInput(page).fill(query);
    await expect(matchRows(page)).toHaveCount(10);
};

/** 輸入一個一條都匹配不上的查詢，等空態真的出現。 */
const typeUntilEmpty = async (page: Page, query: string) => {
    await paletteInput(page).fill(query);
    await expect(palette(page).getByText('没有匹配的命令')).toBeVisible();
};

test('面板与 body 的尺寸在所有内容状态下保持一致', async ({ page }) => {
    await openPlayerPage(page);
    await pressUntilPaletteOpens(page);
    await expect(palette(page)).toBeVisible();

    // 空查詢的落地列表就是基準。
    const baseline = await measure(page);
    // body 盒子是 min(496px, 50vh)：證明基線本身不是 0 或被內容撐爆的值。
    expect(baseline.body.height).toBeGreaterThan(0);
    expect(baseline.body.height).toBeLessThanOrEqual(496);

    // 滿列表：10 條匹配，足以在未虛擬化時溢位 body。
    await typeUntilFullList(page, 'e');
    expect(await measure(page)).toEqual(baseline);

    // 空態：一條都不匹配，內容遠少於一屏。
    await typeUntilEmpty(page, 'zzzzzzzzzzzz');
    expect(await measure(page)).toEqual(baseline);

    // 全部命令列表：125 條，未虛擬化時是最容易撐破盒子的一屏。
    await paletteInput(page).fill('');
    await palette(page).getByRole('button', { name: '查看全部命令' }).click();
    // 全部命令列表是另一套渲染，等它的計數出現再量。
    await expect(palette(page).locator('span.tabular-nums').first()).toBeVisible();
    expect(await measure(page)).toEqual(baseline);

    await page.keyboard.press('Escape');
    await expect(palette(page).locator('span.tabular-nums')).toHaveCount(0);
    expect(await measure(page)).toEqual(baseline);
});

test('每个 surface 接管面板后尺寸都不变', async ({ page }) => {
    await openPlayerPage(page);
    await pressUntilPaletteOpens(page);

    const baseline = await measure(page);

    // 音量：居中的單控制元件 hero 佈局，靠 h-full 填滿固定父級。
    await paletteInput(page).fill('volume');
    const volumeRow = palette(page).getByText('音量条', { exact: true }).first();
    await expect(volumeRow).toBeVisible();
    await volumeRow.click();
    await expect(palette(page).locator('input[type="range"]')).toBeVisible();
    expect(await measure(page)).toEqual(baseline);

    await page.keyboard.press('Escape');
    await pressUntilPaletteOpens(page);

    // 佇列：唯一內容長度無上限的 surface，已用 react-window 釘在 height:100%。
    await paletteInput(page).fill('queue');
    const queueRow = palette(page).getByText('队列', { exact: true }).first();
    await expect(queueRow).toBeVisible();
    await queueRow.click();
    await expect(palette(page).locator('.custom-scrollbar').first()).toBeVisible();
    expect(await measure(page)).toEqual(baseline);

    await page.keyboard.press('Escape');
    await pressUntilPaletteOpens(page);

    // 視覺化選擇器：列表型 surface，走匹配行的形狀。
    //
    // 點這一行，然後清空查詢詞。原來是敲回車，但回車執行的是 activeIndex 那一行，而上面的斷言
    // 只證明這一行在列表裡；並行跑滿負載時這裡會開啟別的命令的 surface（實測三次，面板停在佇列
    // 模式）。改成點選就沒有這個不確定性 —— 清空查詢是因為點選會把詞留在輸入框，picker 接管後
    // 拿它當過濾條件，一行都篩不出來，這正是當初選擇回車的原因。
    await paletteInput(page).fill('选择可视化');
    const pickerRow = palette(page).getByRole('button').filter({ hasText: '选择可视化' }).first();
    await expect(pickerRow).toBeVisible();
    await pickerRow.click();
    await paletteInput(page).fill('');
    await expect(palette(page).locator('[data-picker-mode]').first()).toBeVisible();
    expect(await measure(page)).toEqual(baseline);
});

// 單獨一條用例而不是接在上面那串後面：picker 的分級 Escape 會把面板留在一箇中間狀態，
// 接著量下一個 surface 就變成在賭上一個 surface 的退出時序。
test('歌词分词 surface 接管面板后尺寸不变', async ({ page }) => {
    await openPlayerPage(page);
    await pressUntilPaletteOpens(page);

    const baseline = await measure(page);

    // 這個夾具只塞了歌曲、沒有已載入的歌詞，所以這裡量到的是空態那一版 h-full 佈局。
    // 裝滿內容的那一版（逐行預覽滾動區）在 test/component/lyricSegmentationSurface.spec.ts 裡量，
    // 那邊能直接把歌詞餵給元件。兩條合起來才蓋住這個 surface 的兩種形態。
    // 點這一行而不是敲回車。回車執行的是 activeIndex 那一行，而上面的斷言只證明這一行
    // 存在於列表裡、並沒有證明它排在第一位；排名一變就會開啟別的命令的 surface，量到的是
    // 另一個盒子。這個 surface 不讀查詢詞，所以點選把查詢留在輸入框裡也沒有副作用。
    await paletteInput(page).fill('歌词分词');
    const segmentationRow = palette(page).getByRole('button').filter({ hasText: '歌词分词调整' }).first();
    await expect(segmentationRow).toBeVisible();
    await segmentationRow.click();
    await expect(palette(page).getByText('当前没有可分词的歌词')).toBeVisible();
    expect(await measure(page)).toEqual(baseline);
});

test('固定命令行的有无不影响面板与 body 的尺寸', async ({ browser }) => {
    // 兩個 page 而不是在同一個 page 上重開：addInitScript 會累積，第二次 seed 不會覆蓋第一次，
    // 只是排在它後面，這種依賴註冊順序的寫法遲早會咬人。
    const viewport = { width: 1440, height: 1100 };
    const pageWithout = await browser.newPage({ viewport });
    const pageWith = await browser.newPage({ viewport });

    await openPlayerPage(pageWithout, NO_PINNED_COMMANDS);
    await pressUntilPaletteOpens(pageWithout);
    const withoutPins = await measure(pageWithout);

    await openPlayerPage(pageWith, ['playback-shuffle', null, null]);
    await pressUntilPaletteOpens(pageWith);
    await expect(pageWith.getByTestId('command-palette-pinned-row')).toBeVisible();
    const withPins = await measure(pageWith);

    const page = pageWith;

    // PinnedCommandRow 是 command-palette-panel 的**兄弟節點**（同掛在 max-w-2xl 的
    // motion.div 下），不是它的子節點。所以固定命令的有無既不影響 body 盒子，也不影響面板本身——
    // 只有外層包裝會高出一行。這條斷言把這個結構事實釘住：一旦有人把固定命令列挪進面板內部，
    // 面板高度就會隨使用者的固定命令數量變化，surface 畫布的尺寸契約當場作廢。
    expect(withPins.body).toEqual(withoutPins.body);
    expect(withPins.panel).toEqual(withoutPins.panel);

    // 有固定命令時，各內容狀態之間仍必須彼此一致。
    await typeUntilEmpty(page, 'zzzzzzzzzzzz');
    expect(await measure(page)).toEqual(withPins);

    await pageWithout.close();
    await pageWith.close();
});
