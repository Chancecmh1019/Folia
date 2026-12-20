import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
// test/component/automixTransitionSwitches.spec.ts

// 一次混音的兩個畫法各有一個開關：螢幕正中的圓環、卡片邊框上的描邊。這一組釘的是「兩個開關
// 互不相干」，以及它下面那條機制——廣播只是叫一聲，正在跑的那次記在模組裡，誰要畫自己去問。
//
// 三條用例對應三個真出過的毛病：只撥圓環那個開關什麼都不出（圓環是被開關掛上來的，廣播發出去
// 的時候它還不存在）、混音中途關掉描邊開關它照樣畫完剩下的十幾秒、中途撥上開關的那個從零重跑
// 一條和音訊對不上的進度。

/** mount fixture 的結構型別：少宣告的形參和更窄的返回值都能接上真實簽名。 */
type Mount = (story: string) => Promise<Locator>;

const ring = (page: Page) => page.locator('div.fixed.inset-0.z-\\[170\\]');
const border = (page: Page) => page.locator('canvas');

/**
 * 兩個開關都記在 localStorage 裡，上一條用例留下的值會串進來，所以每次掛載前都寫死初值。
 *
 * 走 addInitScript 而不是掛載後 evaluate + reload：開關是在模組 import 時讀的，掛載完再寫
 * 已經晚了一步。fixtures 裡的種子指令碼會先 localStorage.clear()，這條排在它之後才有意義。
 */
const open = async (page: Page, mount: Mount) => {
    await page.addInitScript(() => {
        localStorage.setItem('folia_transition_animation', 'false');
        localStorage.setItem('folia_transition_animation_card', 'false');
    });
    await mount('automixTransitionSwitches');
    await expect(page.locator('[data-probe-action="cue"]')).toBeVisible();
};

// 設定頁是在同一個 click 裡先寫開關、下一行就廣播預覽，而 React 要等這次事件結束才提交，圓環
// 的懶載入 chunk 還得再晚一步。所以那條廣播它必然收不到——撥上開關什麼都不出，直到下一次廣播
// （比如再去撥另一個開關）才一起冒出來，讀起來就是兩個開關耦在一起。
test('只拨圆环那个开关，圆环自己就演示一次', async ({ mount, page }) => {
    await open(page, mount);
    await expect(ring(page)).toHaveCount(0);

    await page.click('[data-probe-action="ring-switch"]');
    await expect(ring(page)).toBeVisible({ timeout: 10_000 });
    // 另一個開關沒動，描邊就不該出來
    await expect(border(page)).toHaveCount(0);
});

// 開關得是活的。只在 cue 到達那一刻讀一次的寫法下，混音跑到一半把它關掉，描邊會自顧自畫完剩下
// 的十幾秒，卡片也被一起按住不退場——而圓環那邊關開關是直接解除安裝、立刻停。
test('混音中途关掉描边开关，描边立刻停', async ({ mount, page }) => {
    await open(page, mount);

    await page.click('[data-probe-action="card-switch"]');
    await expect(border(page)).toBeVisible({ timeout: 10_000 });

    // 這次演示有十秒，遠沒跑完
    await page.click('[data-probe-action="card-switch"]');
    await expect(border(page)).toHaveCount(0, { timeout: 3_000 });
});

// 中途接手要從當前進度起步：這兩個畫法都是這次混音的鐘，從零重跑會把進度放到音訊不在的位置上，
// 而且會一直畫到真混音結束之後。
for (const [name, which] of [['圆环', 'ring'], ['描边', 'card']] as const) {
    test(`混音跑到一半才拨上开关，${name}接着当前进度画完就走`, async ({ mount, page }) => {
        await open(page, mount);

        // 十秒的真混音，開關還關著
        await page.click('[data-probe-action="cue"]');
        await page.waitForTimeout(4000);
        const drawn = which === 'ring' ? ring(page) : border(page);
        await expect(drawn).toHaveCount(0);

        // 只點這一下：圓環任意左鍵點選就退場，多點一次就看不到要量的東西了
        await page.click(`[data-probe-action="${which}-switch"]`);
        await expect(drawn).toBeVisible({ timeout: 10_000 });

        // 混音在第 10 秒結束。從零重跑的話這時候還在畫。
        await page.waitForTimeout(8000);
        await expect(drawn).toHaveCount(0);
    });
}

// 使用者報的那一條：圓環開著的狀態下去撥卡片那個開關，圓環又演示了一遍。廣播是發給所有人的，
// 而演示只欠撥開關的那一個——沒有收件人的時候，碰巧開著的那個就會跟著重放。
// 先等圓環自己那次演示走完再撥，否則看到的是「點選讓圓環退場」那條既有規則，不是重放。
test('圆环开着时拨卡片开关，圆环不会重来一遍', async ({ mount, page }) => {
    await open(page, mount);

    await page.click('[data-probe-action="ring-switch"]');
    await expect(ring(page)).toBeVisible({ timeout: 10_000 });

    // 演示十秒，加上退場；等它徹底走完
    await expect(ring(page)).toHaveCount(0, { timeout: 15_000 });

    await page.click('[data-probe-action="card-switch"]');
    await expect(border(page)).toBeVisible({ timeout: 10_000 });
    await expect(ring(page)).toHaveCount(0);
    // 再看幾秒，確認不是慢一拍才冒出來
    await page.waitForTimeout(2000);
    await expect(ring(page)).toHaveCount(0);
});

// 反過來那一半：描邊正在畫的時候撥圓環的開關，描邊不能被打斷。模組裡只記得住最後廣播的
// 那一條，所以「不是寫給我的」必須是「維持原樣」，不能當成「結束了」。
test('描边正在画时拨圆环开关，描边不被打断', async ({ mount, page }) => {
    await open(page, mount);

    await page.click('[data-probe-action="card-switch"]');
    await expect(border(page)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(2000);

    await page.click('[data-probe-action="ring-switch"]');
    await expect(ring(page)).toBeVisible({ timeout: 10_000 });
    await expect(border(page)).toBeVisible();
    await page.waitForTimeout(2000);
    await expect(border(page)).toBeVisible();
});

// 忽略別人的演示不能壓過自己的關閉狀態：描邊在畫時撥開圓環，active 會暫時記成圓環演示；
// 這時再關描邊，舊實現會先走“圓環演示不關我的事”分支，把舊描邊原樣留到十秒結束。
test('圆环演示期间关掉描边开关，描边仍然立刻停', async ({ mount, page }) => {
    await open(page, mount);

    await page.click('[data-probe-action="card-switch"]');
    await expect(border(page)).toBeVisible({ timeout: 10_000 });

    await page.click('[data-probe-action="ring-switch"]');
    await expect(ring(page)).toBeVisible({ timeout: 10_000 });
    await expect(border(page)).toBeVisible();

    await page.click('[data-probe-action="card-switch"]');
    await expect(page.locator('[data-probe-action="card-switch"]')).toHaveAttribute('data-probe-card', 'off');
    await expect(border(page)).toHaveCount(0, { timeout: 3_000 });
});
