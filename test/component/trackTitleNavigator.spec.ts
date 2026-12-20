import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/trackTitleNavigator.spec.ts
// 覆蓋浮動播放條標題區的切歌箭頭。這裡的每一條都對應一個實際發生過、且只有在真實瀏覽器裡
// 才暴露的迴歸（層疊命中測試、StrictMode 下 effect 雙呼叫、非同步切歌期間的舊標題閃現），
// 所以走 dev 元件探針而不是整應用，見 dev/probes/trackTitleNavigator.probe.tsx。

const CURRENT_LAYER = '.group\\/title .relative.h-6 > div:not([aria-hidden])';
const PREVIEW_LAYER = '.group\\/title .relative.h-6 > div[aria-hidden]';

/** 懸浮膠囊使其展開，返回標題區的 locator */
async function expandBar(page: Page): Promise<Locator> {
    const capsule = page.locator('.rounded-full.cursor-pointer').first();
    await capsule.hover();
    const titleArea = page.locator('.group\\/title');
    await expect(titleArea).toBeVisible();
    return titleArea;
}

/** 把指標移到標題區右側感應區（右緣往裡 8px，落在 next 箭頭上，同樣在感應區內） */
async function hoverNextZone(titleArea: Locator): Promise<void> {
    // 不能在標題區一可見就量 boundingBox 再 mouse.move：膠囊展開是 framer-motion 的 layout 彈簧
    // （transform 縮放，約 0.7s 才落定，會過沖），那一刻量到的是動畫中途縮小的盒子。指標按它落下時
    // 還在感應區裡，動畫落定後感應區從指標下移走，瀏覽器補發 mouseleave，預覽隨之熄滅。
    // locator.hover 會先等盒子連續兩幀不變再落指標；偏移取不受 transform 影響的佈局尺寸，
    // 落點與原來的「右緣往裡 8px、垂直居中」相同。
    const { width, height } = await titleArea.evaluate(el => ({
        width: (el as HTMLElement).offsetWidth,
        height: (el as HTMLElement).offsetHeight,
    }));
    await titleArea.hover({ position: { x: width - 8, y: height / 2 } });
}

/** 取樣當前標題層在一段時間內出現過的橫向位移，用來判斷有沒有播方向性入場動畫 */
async function sampleTranslateX(page: Page, durationMs = 450): Promise<number[]> {
    return page.evaluate(async ({ selector, duration }) => {
        const seen = new Set<number>();
        const start = performance.now();
        while (performance.now() - start < duration) {
            const el = document.querySelector(selector);
            if (el) {
                const { transform } = getComputedStyle(el);
                seen.add(transform === 'none' ? 0 : Math.round(new DOMMatrix(transform).m41));
            }
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
        return [...seen];
    }, { selector: CURRENT_LAYER, duration: durationMs });
}

test.beforeEach(async ({ mount }) => {
    await mount('trackTitleNavigator');
});

test('箭头可命中：文字层不得吞掉指针事件', async ({ page }) => {
    const titleArea = await expandBar(page);
    await hoverNextZone(titleArea);

    const nextArrow = page.getByRole('button', { name: 'Next track' });
    await expect(nextArrow).toBeVisible();

    // 曾經的迴歸：標題文字層是 position:relative 且 DOM 序在感應區之後，
    // 後來居上蓋住箭頭，點選被靜默吞掉。
    const box = (await nextArrow.boundingBox())!;
    const topmost = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label') ?? null,
        [box.x + box.width / 2, box.y + box.height / 2],
    );
    expect(topmost).toBe('Next track');

    await nextArrow.click();
    await expect(page.locator('[data-probe-track]')).toHaveAttribute('data-probe-track', 'Charlie Song');
});

test('悬浮感应区预览相邻曲名，移开还原', async ({ page }) => {
    const titleArea = await expandBar(page);
    await hoverNextZone(titleArea);

    const preview = page.locator(PREVIEW_LAYER);
    await expect(preview).toHaveText('Charlie Song');
    await expect
        .poll(() => preview.evaluate(el => Number(getComputedStyle(el).opacity)))
        .toBeGreaterThan(0.3);

    const box = (await titleArea.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect
        .poll(() => preview.evaluate(el => Number(getComputedStyle(el).opacity)))
        .toBeLessThan(0.05);
});

test('仅展开播放条不播入场动画（StrictMode 下 effect 会跑两次）', async ({ page }) => {
    // 曾經的迴歸：用「我掛載過沒」的布林 ref 做守衛，而 ref 在 StrictMode 的雙呼叫之間不會重置，
    // 於是每次 ExpandedView 掛載都被誤判成換歌，標題一顯示就滑一次。
    await expandBar(page);
    expect(await sampleTranslateX(page)).toEqual([0]);

    await page.mouse.move(10, 10);
    await expect(page.locator('.group\\/title')).toBeHidden();
    await expandBar(page);
    expect(await sampleTranslateX(page)).toEqual([0]);
});

test('点箭头切歌时不闪回旧曲名', async ({ page }) => {
    const titleArea = await expandBar(page);
    await hoverNextZone(titleArea);
    await expect(page.locator(PREVIEW_LAYER)).toHaveText('Charlie Song');
    // 必須等交叉淡入走完再點，否則取樣到的是 hover 淡出途中的舊標題，與點選行為無關
    await expect
        .poll(() => page.locator(CURRENT_LAYER).evaluate(el => Number(getComputedStyle(el).opacity)))
        .toBeLessThan(0.05);

    // playSong 是非同步的，title prop 會晚幾幀才更新。曾經的迴歸：點選後當前標題層立刻亮起，
    // 亮出來的卻還是舊曲名，直到真實 props 到達才滑成新的。
    const visibleTexts = await page.evaluate(async (selectors) => {
        const seen: string[] = [];
        const start = performance.now();
        (document.querySelector('button[aria-label="Next track"]') as HTMLButtonElement).click();
        while (performance.now() - start < 900) {
            for (const selector of selectors) {
                const el = document.querySelector(selector);
                if (!el) continue;
                const text = (el as HTMLElement).innerText.trim();
                if (text && Number(getComputedStyle(el).opacity) >= 0.15 && seen[seen.length - 1] !== text) {
                    seen.push(text);
                }
            }
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
        return [...new Set(seen)];
    }, [CURRENT_LAYER, PREVIEW_LAYER]);

    expect(visibleTexts).toEqual(['Charlie Song']);
});

test('切歌确认窗口：先亮新曲名，指针未动则窗口结束后恢复预览', async ({ page }) => {
    const titleArea = await expandBar(page);
    await hoverNextZone(titleArea);

    const preview = page.locator(PREVIEW_LAYER);
    await page.getByRole('button', { name: 'Next track' }).click();

    // 視窗內：預覽必須壓住，否則使用者會以為預覽的那首就是正在播放的
    await expect(page.locator('[data-probe-track]')).toHaveAttribute('data-probe-track', 'Charlie Song');
    expect(await preview.evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(0.05);

    // 視窗結束後指標仍在感應區，預覽恢復並指向新的下一首
    await expect(preview).toHaveText('Delta Song', { timeout: 3000 });
    await expect
        .poll(() => preview.evaluate(el => Number(getComputedStyle(el).opacity)), { timeout: 3000 })
        .toBeGreaterThan(0.3);
});

test('实验室开关开启时箭头常驻，不再依赖悬浮', async ({ mount, page }) => {
    // 這條 addInitScript 必須排在 fixtures 那條種子指令碼之後：種子會 localStorage.clear()。
    // 重掛用 mount() 而不是 page.reload()：gallery 的 URL 不帶 ?probe=，reload 之後回到的是索引頁。
    await page.addInitScript(() => {
        localStorage.setItem('always_show_track_switch_buttons', 'true');
    });
    await mount('trackTitleNavigator');

    // 懸浮播放按鈕把膠囊展開，但指標始終不進標題區：
    // 常駐模式下箭頭不能再靠 group-hover/title 才浮出
    const titleArea = await expandBar(page);
    await page.locator('button.h-12.w-12').first().hover();
    await expect(titleArea).toBeVisible();

    const nextArrow = page.getByRole('button', { name: 'Next track' });
    await expect
        .poll(() => nextArrow.evaluate(el => Number(getComputedStyle(el).opacity)))
        .toBeGreaterThan(0.3);
});
