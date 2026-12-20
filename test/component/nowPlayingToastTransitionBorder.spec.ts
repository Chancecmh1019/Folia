import { expect, test } from './fixtures';
// test/component/nowPlayingToastTransitionBorder.spec.ts

// 探針頁跑一次混音，確認卡片邊框上的發光描邊真的掛起來了、尺寸是繞著卡片算的。
// 斷言停在「畫布存在且尺寸對得上」這一層：畫素基線要 WebGL 逐幀穩定，而這個著色器本來
// 就是隨時間走的，釘基線只會得到一個每次都在抖的測試。

test('混音进度描边挂在卡片周围', async ({ mount, page }) => {
    await mount('nowPlayingToastTransitionBorder');
    const cue = page.locator('[data-probe-action="cue"]');
    await expect(cue).toBeVisible();

    // 混音之前沒有描邊：著色器 chunk 也還沒有被拉下來
    await expect(page.locator('canvas')).toHaveCount(0);

    const card = page.locator('[data-toast-card]');

    await cue.click();
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible({ timeout: 10_000 });
    // 兩個都有進場動畫（卡片滑入、描邊淡入），落定之後再量
    await page.waitForTimeout(1200);

    // 畫布 = 卡片 + 兩側各 22px 的輝光留白，位置也相應外擴
    const cardBox = (await card.boundingBox())!;
    const canvasBox = (await canvas.boundingBox())!;
    expect(canvasBox.width).toBeCloseTo(cardBox.width + 44, 0);
    expect(canvasBox.height).toBeCloseTo(cardBox.height + 44, 0);
    expect(canvasBox.x).toBeCloseTo(cardBox.x - 22, 0);
    expect(canvasBox.y).toBeCloseTo(cardBox.y - 22, 0);

    // 描邊在場就把卡片撐住：模式是限時 3 秒，早該淡出了
    await page.waitForTimeout(3500);
    await expect(card).toBeVisible();
    await expect(canvas).toBeVisible();

    // 提前結束（切歌）時描邊收掉，卡片留給它自己的計時
    await page.locator('[data-probe-action="end"]').click();
    await expect(canvas).toHaveCount(0, { timeout: 5_000 });
});

// 設定頁那個開關在同一個 click 處理函數里把設定撥上去、下一行就廣播預覽 cue，而 React 要等
// 事件結束才提交。訂閱或者開關判斷只要掛在 prop 上，這條預覽就永遠收不到——這個用例釘的就是它。
test('设置页开关的预览 cue 收得到', async ({ mount, page }) => {
    await mount('nowPlayingToastTransitionBorder');
    const preview = page.locator('[data-probe-action="settings-preview"]');
    await expect(preview).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);

    await preview.click();
    await expect(page.locator('canvas')).toBeVisible({ timeout: 10_000 });
});

// 卡片外面那層是 pointer-events-none（描邊和掃光都不該吃滑鼠），只有卡片本身把它翻回來。
// 這個用例釘的就是那一層翻轉：滑鼠點、鍵盤迴車都要到得了。
test('卡片本身可点，外面那层不吃鼠标', async ({ mount, page }) => {
    await mount('nowPlayingToastTransitionBorder');
    const card = page.locator('[data-toast-card]');
    await expect(card).toBeVisible();
    await expect(page.locator('[data-probe-activations="0"]')).toBeAttached();

    await card.click();
    await expect(page.locator('[data-probe-activations="1"]')).toBeAttached();

    // 是真的 button，所以鍵盤白送
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-probe-activations="2"]')).toBeAttached();
});

// 預告「接下來播放」再真的播起來，是一件連續的事：卡片上已經是那首歌了，切過去的那一刻只有標籤
// 要變。用 trackKey 做 key 時它恰好在那一刻變，於是重掛 + 重放一次進場——這一組釘的就是這個。
test.describe('切歌交接', () => {
    /** 在當前卡片節點上蓋個戳。React 重掛會換掉 DOM 節點，戳就沒了。 */
    const stamp = (page: import('@playwright/test').Page) => page.evaluate(() => {
        const card = document.querySelector('[data-toast-card]') as HTMLElement | null;
        if (card) card.dataset.probeStamp = 'kept';
    });

    test('预告那首落地时不重挂，只换标签', async ({ mount, page }) => {
        await mount('nowPlayingToastTransitionBorder');
        const card = page.locator('[data-toast-card]');
        await expect(card).toBeVisible();
        await stamp(page);

        // 正在播放 → 預告下一首 → 那首真的播起來，全程同一個 DOM 節點。
        // 文案取英文：components project 的 fixtures 把 folia_app_language 釘成 en，這條用例以前沒有
        // 種子、讀的是瀏覽器預設語言，釘住之後才是確定的。
        await page.locator('[data-probe-action="next-up"]').click();
        await expect(card).toContainText('Next playing');
        expect(await card.getAttribute('data-probe-stamp')).toBe('kept');

        await page.locator('[data-probe-action="handover"]').click();
        await expect(card).toContainText('Now playing');
        expect(await card.getAttribute('data-probe-stamp')).toBe('kept');
    });

    // 標籤是 mode="wait" 換掉的，中途那一行是空的。不佔住高度的話歌名會往上跳一下再落回來,
    // 本來是為了不硬切,結果換來一次抖動。
    test('换标签的中途歌名不上下跳', async ({ mount, page }) => {
        await mount('nowPlayingToastTransitionBorder');
        const title = page.locator('[data-toast-card] .truncate').first();
        await page.locator('[data-probe-action="next-up"]').click();
        await page.waitForTimeout(700);
        const before = (await title.boundingBox())!;

        await page.locator('[data-probe-action="handover"]').click();
        // 淡出淡入之間，標籤那一行沒有字
        await page.waitForTimeout(150);
        const during = (await title.boundingBox())!;
        expect(Math.abs(during.y - before.y)).toBeLessThan(1);
    });

    // 換歌也不重掛：短的正在播放跳到長的下一首，看到的應該是卡片自己變長，而不是滑出再滑入。
    test('换歌是宽度补间，不是滑出再滑入', async ({ mount, page }) => {
        await mount('nowPlayingToastTransitionBorder');
        const card = page.locator('[data-toast-card]');
        await expect(card).toBeVisible();

        // 先走到第三首（標題一個字，寬度壓在 240 的下限上）
        await page.locator('[data-probe-action="skip"]').click();
        await page.locator('[data-probe-action="skip"]').click();
        await expect(card).toContainText('雨');
        await page.waitForTimeout(700);
        const short = (await card.boundingBox())!;
        await stamp(page);

        // 回到第一首的長標題
        await page.locator('[data-probe-action="skip"]').click();
        await page.waitForTimeout(700);
        const long = (await card.boundingBox())!;

        expect(await card.getAttribute('data-probe-stamp')).toBe('kept');
        expect(long.width).toBeGreaterThan(short.width);
        // 整卡沒有橫向滑出：x 是外層給的，全程不動
        expect(Math.abs(long.x - short.x)).toBeLessThan(1);
    });
});

test('短标题也不会把卡片缩到 240px 以下', async ({ mount, page }) => {
    await mount('nowPlayingToastTransitionBorder');
    const card = page.locator('[data-toast-card]');
    await expect(card).toBeVisible();

    // 第三首標題只有一個字，是最容易縮過頭的那種
    await page.locator('[data-probe-action="skip"]').click();
    await page.locator('[data-probe-action="skip"]').click();
    await expect(card).toContainText('雨');
    await page.waitForTimeout(600);

    const box = (await card.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(240);
});

// 卡片改成圓頭長條（progress-bar v3，和進度條膠囊同一種形狀）後，頂上那條進場掃光去掉了：
// 混音時描邊沿著邊緣畫，也不會再和它並排成兩條亮線。
test('卡片是圆头长条，没有顶部的扫光条', async ({ mount, page }) => {
    await mount('nowPlayingToastTransitionBorder');
    const card = page.locator('[data-toast-card]');
    await expect(card).toBeVisible();
    await expect(page.locator('[data-toast-sheen]')).toHaveCount(0);
    const radius = await card.evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius));
    const height = (await card.boundingBox())!.height;
    expect(radius).toBeGreaterThanOrEqual(height / 2 - 0.5);
});

// 封面 URL 非空但載入不出來（探針裡的 track-b 指向一個失效 blob，形狀和媒體快取 revoke 掉的
// object URL 一樣）。修之前「沒有封面才畫佔位圖示」那條判斷只看 URL 空不空，所以這種情況留下
// 的是一個純灰方塊——background-image 失敗是沒有聲音的。
test('封面加载失败时退回占位图标', async ({ mount, page }) => {
    await mount('nowPlayingToastTransitionBorder');
    const cover = page.locator('[data-toast-cover]');

    // 第一首有一張真的（data: URI）封面
    await expect(cover).toHaveAttribute('data-toast-cover', 'image');

    // 換到封面指向失效 blob 的那首
    await page.locator('[data-probe-action="skip"]').click();
    await expect(cover).toHaveAttribute('data-toast-cover', 'placeholder');

    // 再換到真的沒有封面的那首，結果應該一樣
    await page.locator('[data-probe-action="skip"]').click();
    await expect(cover).toHaveAttribute('data-toast-cover', 'placeholder');
});
