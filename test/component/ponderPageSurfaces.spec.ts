import { expect, test } from './fixtures';

// test/component/ponderPageSurfaces.spec.ts

type Mount = (component: string) => Promise<unknown>;

test.beforeEach(async ({ mount }) => {
    await (mount as unknown as Mount)('ponderPageSurfaces');
});

test('Grid3D 使用真实页头和轨道结构，并演示打开集合的结果', async ({ page }) => {
    await page.locator('[data-probe-open="grid-card-result"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await expect(stage.locator('[data-ponder-grid-tabs]')).toBeVisible();
    await expect(stage.locator('[data-ponder-grid-shelf]')).toBeVisible();
    await expect(stage.locator('[data-ponder-grid-card]')).toHaveCount(5);

    const result = stage.locator('[data-ponder-surface-state="collection-open"]');
    await expect(result).toHaveCSS('opacity', '1', { timeout: 7000 });
});

test('GridView 演示标题点击后出现真实信息面板', async ({ page }) => {
    await page.locator('[data-probe-open="grid-view-info"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-grid-view-cards]').first()).toBeVisible();
    await expect(stage.locator('[data-ponder-surface-state="info-open"]')).toHaveCSS('opacity', '1', { timeout: 5000 });
    await expect(stage.locator('[data-ponder-grid-view-info]')).toBeVisible();
});

test('Lattice 是不规则海报墙，并演示海报展开后的播放控制', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-poster"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-lattice-poster]').first()).toBeVisible();
    await expect(stage.locator('[data-ponder-surface-state="poster-expanded"]')).toHaveCSS('opacity', '1', { timeout: 5000 });
    await expect(stage.locator('[data-ponder-lattice-chrome]')).toBeVisible();
});

/**
 * 錨點框和合成介面裡那個真實元素必須嚴絲合縫。
 *
 * 兩邊各寫一份百分比時它們會差上幾個百分點 —— 高亮落在元素旁邊、指向線指偏，
 * 正是「骨架和真實元素錯位」。每張合成介面旁邊的 *.geometry.ts 是這條約束的唯一來源。
 */
/**
 * 進場期間整層帶著縮放、每個框還各自錯開落位，這時量到的兩個盒子縮放進度不同，差值沒有意義。
 * 等整層和所有落位動畫都停下來再量。
 */
const settled = async (stage: any) => {
    await expect(stage).toHaveCSS('opacity', '1', { timeout: 3000 });
    await expect(stage.locator('[data-ponder-stage-content]'))
        .toHaveCSS('transform', 'none', { timeout: 3000 });
    await stage.page().waitForFunction(() => !document.getAnimations().some(animation => (
        animation.playState === 'running'
        && String((animation as unknown as { animationName?: string }).animationName ?? '').startsWith('ponder-skeleton')
    )), undefined, { timeout: 3000 });
};

const expectAligned = async (stage: any, anchor: string, element: string) => {
    const anchorBox = await stage.locator(`[data-ponder-anchor="${anchor}"]`).boundingBox();
    const elementBox = await stage.locator(element).first().boundingBox();
    expect(anchorBox, `anchor ${anchor}`).not.toBeNull();
    expect(elementBox, `element ${element}`).not.toBeNull();
    for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(anchorBox![side] - elementBox![side]), `${anchor}.${side}`).toBeLessThan(1.5);
    }
};

test('页面锚点和合成界面里的真实元素严丝合缝', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-poster"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'wall', '[data-ponder-lattice-wall]');
    await expectAligned(stage, 'poster', '[data-ponder-lattice-poster][data-focused]');
    await expectAligned(stage, 'back', '[data-ponder-lattice-back]');
    await expectAligned(stage, 'tools', '[data-ponder-lattice-tools]');
    await page.keyboard.press('Escape');

    await page.locator('[data-probe-open="grid-card-result"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'focusedCard', '[data-ponder-grid-card][data-focused]');
    await expectAligned(stage, 'tabs', '[data-ponder-grid-tabs]');
    await expectAligned(stage, 'search', '[data-ponder-grid-search]');
    await expectAligned(stage, 'shelf', '[data-ponder-grid-shelf]');
    await page.keyboard.press('Escape');

    await page.locator('[data-probe-open="grid-view-info"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'cards', '[data-ponder-grid-view-cards]');
    await expectAligned(stage, 'card', '[data-ponder-grid-view-card][data-focused]');
    await expectAligned(stage, 'back', '[data-ponder-grid-view-back]');
});

test('Bravais 墙：锚点和合成界面里的真实元素严丝合缝', async ({ page }) => {
    await page.locator('[data-probe-open="bravais-wall-tiles"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'seam', '[data-ponder-bravais-seam="home"]');
    await expectAligned(stage, 'song', '[data-ponder-bravais-tile="left:0:0:1"]');
    await expectAligned(stage, 'collection', '[data-ponder-bravais-tile="left:0:0:0"]');
    await expectAligned(stage, 'artist', '[data-ponder-bravais-tile="left:0:0:2"]');
    await expectAligned(stage, 'special', '[data-ponder-bravais-tile="right:0:0:2"]');
    await expectAligned(stage, 'fm', '[data-ponder-bravais-tile="right:0:0:4"]');
    await expectAligned(stage, 'tools', '[data-ponder-bravais-tools]');
    // 種類各有各的樣子：特殊卡是強調色標籤，歌手是雙色調人像。
    await expect(stage.locator('[data-ponder-surface-state="base"] [data-ponder-bravais-tile="right:0:0:2"] [data-ponder-bravais-badge="special"]')).toHaveCount(1);
    await expect(stage.locator('[data-ponder-surface-state="base"] [data-ponder-bravais-tile="left:0:0:2"] [data-ponder-bravais-portrait="duotone"]')).toHaveCount(1);
    await expect(stage.getByTestId('ponder-related-targets').locator('button').first()).toBeVisible();
    await page.keyboard.press('Escape');

    await page.locator('[data-probe-open="bravais-wall-focus"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'focusSong', '[data-ponder-bravais-tile="left:0:0:3"]');
    await expect(stage.locator('[data-ponder-surface-state="focus-expanded"]')).toHaveCSS('opacity', '1', { timeout: 6000 });
    await expectAligned(stage, 'focusCard', '[data-ponder-bravais-focus-card="open"]');
    await expectAligned(stage, 'focusPlay', '[data-ponder-bravais-focus-card="open"] [data-ponder-bravais-focus-play]');
    await expectAligned(stage, 'focusQueue', '[data-ponder-bravais-focus-card="open"] [data-ponder-bravais-focus-queue]');
    await expectAligned(stage, 'focusEnter', '[data-ponder-bravais-focus-card="playing"] [data-ponder-bravais-focus-enter]');
    await page.keyboard.press('Escape');

    await page.locator('[data-probe-open="bravais-wall-look"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'toolsPanel', '[data-ponder-bravais-tools-panel="solid"]');
    await expectAligned(stage, 'toolsLook', '[data-ponder-bravais-look-row="solid"]');
    await expectAligned(stage, 'toolsLattice', '[data-ponder-bravais-tools-panel="solid"] [data-ponder-bravais-quick="3"]');
    await expectAligned(stage, 'window', '[data-ponder-bravais-window="left:0:0:1"]');
});

test('Bravais 墙：点集合原地翻成新层，被点的那张成为 01 号', async ({ page }) => {
    await page.locator('[data-probe-open="bravais-wall-open"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    const origin = stage.locator('[data-ponder-surface-state="open-ring-0"] [data-ponder-bravais-tile]');
    await expect(origin).toHaveCount(1);
    await expect(origin.locator('[data-ponder-bravais-badge="track"]')).toHaveText('01');
    // 圈是依次放出來的：第一圈出來時最外圈還沒出來。
    await expect(stage.locator('[data-ponder-surface-state="open-ring-0"]')).toHaveCSS('opacity', '1', { timeout: 6000 });
    await expect(stage.locator('[data-ponder-surface-state="open-ring-3"]')).toHaveCSS('opacity', '1', { timeout: 6000 });
    await expect(stage.locator('[data-ponder-surface-state="open-seam"]')).toHaveCSS('opacity', '1');
    // 返回之後鍵盤焦點落回當初點的那張。
    await expect(stage.locator('[data-ponder-surface-state="back-ring-2"]')).toHaveCSS('opacity', '1', { timeout: 20000 });
    await expect(stage.locator('[data-ponder-surface-state^="back-ring-"] [data-ponder-bravais-tile][data-focused]')).toHaveCount(1);
});

test('Bravais 墙的末章能播完：透光三档轮一圈，最后翻进 Lattice', async ({ page }) => {
    await page.locator('[data-probe-open="bravais-wall-look"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    await expect(stage.locator('[data-ponder-surface-state="look-windows"]')).toHaveCSS('opacity', '1', { timeout: 15000 });
    await expect(stage.locator('[data-ponder-surface-state="base"]')).toHaveCSS('opacity', '0');
    await expect(stage.locator('[data-ponder-surface-state="look-clear"]')).toHaveCSS('opacity', '1', { timeout: 15000 });
    await expect(stage.locator('[data-ponder-surface-state="look-windows"]')).toHaveCSS('opacity', '0');
    await expect(stage.locator('[data-ponder-surface-state="look-solid"]')).toHaveCSS('opacity', '1', { timeout: 15000 });
    await expect(stage.locator('[data-ponder-surface-state="lattice-handoff"]')).toHaveCSS('opacity', '1', { timeout: 15000 });
    await expect(page.locator('[data-testid="ponder-chapters-done"]')).toBeVisible({ timeout: 15000 });
});

test('页面区域只提供几何，不再在合成界面上叠第二层描边框', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-poster"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    const regions = stage.locator('[data-ponder-anchor-role="region"]');
    await expect(regions.first()).toBeAttached();
    const widths = await regions.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).borderTopWidth));
    expect(new Set(widths)).toEqual(new Set(['0px']));
});

test('整屏替换的结果层会把它顶掉的那一层淡出，屏幕上不会同时有两面墙', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-poster"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await page.keyboard.press('[');

    const base = stage.locator('[data-ponder-surface-state="base"]');
    const panned = stage.locator('[data-ponder-surface-state="wall-panned"]');
    await expect(panned).toHaveCSS('opacity', '1', { timeout: 6000 });
    await expect(base).toHaveCSS('opacity', '0');
});

test('底部控制条画的是完整尺寸的合成胶囊，锚点和上面的控件对齐', async ({ page }) => {
    await page.locator('[data-probe-open="player-bar-basics"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);

    await expectAligned(stage, 'play', '[data-ponder-bar-play]');
    await expectAligned(stage, 'title', '[data-ponder-bar-title]');
    await expectAligned(stage, 'progress', '[data-ponder-bar-progress]');
    await expectAligned(stage, 'primarySlot', '[data-ponder-bar-slot="primary"]');
    await expectAligned(stage, 'secondarySlot', '[data-ponder-bar-slot="secondary"]');

    // 真實那條會收起來也會被縮放，所以這裡量的必須是合成膠囊，不是頁面上的控制條。
    const bar = stage.locator('[data-ponder-anchor="bar"]');
    const box = await bar.boundingBox();
    expect(box!.width).toBeGreaterThan(600);
    await expect(bar).toHaveCSS('border-radius', /9999px/);
});

test('随机和音量两章不依赖槽位里此刻放着什么', async ({ page }) => {
    for (const [probe, state] of [['player-bar-shuffle', 'slots-shuffle'], ['player-bar-volume', 'slots-volume']] as const) {
        await page.locator(`[data-probe-open="${probe}"]`).click();
        const stage = page.locator('[data-testid="ponder-stage"]');
        await expect(stage).toBeVisible();
        // 合成介面把第一個槽位換成這一章要講的那個按鈕，預設槽位層同時退場。
        await expect(stage.locator(`[data-ponder-surface-state="${state}"]`)).toHaveCSS('opacity', '1', { timeout: 6000 });
        await expect(stage.locator('[data-ponder-surface-state="slots"]')).toHaveCSS('opacity', '0');
        await page.keyboard.press('Escape');
    }
});

test('动作的结果等到那一步才出现，不是一进场就摆在屏幕上', async ({ page }) => {
    await page.locator('[data-probe-open="player-bar-height"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    // 「設定 · 控制欄」是這一章要講的那次操作的結果，開場時不該在場。
    const settings = stage.locator('[data-ponder-anchor="settings"]');
    await expect(settings).toHaveAttribute('data-ponder-anchor-hidden', 'true');
    await expect(settings).toHaveCSS('opacity', '0');
    // 膠囊本身是一直在的，不跟著藏。
    await expect(stage.locator('[data-ponder-anchor="bar"]')).toHaveCSS('opacity', '1');

    await expect(settings).toHaveCSS('opacity', '1', { timeout: 6000 });
    // 畫的是滑桿加「在播放頁拖動調整」，字幕說的就是這兩樣。
    await expect(stage.locator('[data-ponder-bottom-ui-offset-track]')).toBeVisible();
    await expect(stage.locator('[data-ponder-bottom-ui-reposition]')).toBeVisible();
    // 章節底下那個快速入口按鈕去的正是同一處設定。
    await expect(stage.getByRole('button', { name: /control bar settings/i })).toBeVisible();
});

test('骨架框逐个落位，而不是整幅图一次性出现', async ({ page }) => {
    await page.locator('[data-probe-open="grid-card-result"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    const delays = await stage.locator('[data-ponder-anchor]:not([data-ponder-anchor-hidden])')
        .evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationDelay));
    expect(delays.length).toBeGreaterThan(2);
    expect(new Set(delays).size, '所有框用同一个延迟就等于没有错开').toBeGreaterThan(1);
});

test('播放页画的是整屏形态，四个可单独思索的组件都列出来', async ({ page }) => {
    await page.locator('[data-probe-open="player-page-layout"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);

    await expectAligned(stage, 'lyrics', '[data-ponder-player-lyrics]');
    await expectAligned(stage, 'bar', '[data-ponder-player-bar]');
    await expectAligned(stage, 'toggle', '[data-ponder-player-toggle]');
    await expectAligned(stage, 'track', '[data-ponder-player-track]');
    // 手柄貼在滑軌右端、和滑軌同高。只比各自的錨點抓不到這個：兩者都和自己的錨點對齊，
    // 卻可以一個按頁面寬度、一個按頁面高度定高，手柄就縮到滑軌右下角去了。
    const toggleBox = (await stage.locator('[data-ponder-player-toggle]').boundingBox())!;
    const trackBox = (await stage.locator('[data-ponder-player-track]').boundingBox())!;
    expect(Math.abs(toggleBox.height - trackBox.height)).toBeLessThan(1.5);
    expect(Math.abs(toggleBox.y - trackBox.y)).toBeLessThan(1.5);
    expect(Math.abs(toggleBox.x + toggleBox.width - (trackBox.x + trackBox.width))).toBeLessThan(1.5);

    const related = stage.getByTestId('ponder-related-targets');
    for (const name of ['Bottom control bar', 'Command window', 'Side panel toggle', 'Side control panel']) {
        await expect(related.getByRole('button', { name })).toBeVisible();
    }
});

test('执行模式只从冒号进，键位一个键一条命令', async ({ page }) => {
    await page.locator('[data-probe-open="player-page-commands"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    // 先是普通的命令視窗；它要先關掉，冒號才按下去。視窗開著時按冒號只會打進輸入框，
    // 骨架若在開著的視窗下演冒號，講的就是那種錯誤用法。
    await expect(stage.locator('[data-ponder-surface-state="palette-open"]')).toHaveCSS('opacity', '1', { timeout: 6000 });
    await expect(stage.locator('[data-ponder-player-execute-mode]')).toHaveCount(1);
    await expect(stage.locator('[data-ponder-surface-state="palette-open"]')).toHaveCSS('opacity', '0', { timeout: 12000 });
    await expect(stage.locator('[data-ponder-surface-state="execute-mode"]')).toHaveCSS('opacity', '0');
    await expect(stage.locator('[data-ponder-surface-state="execute-mode"]')).toHaveCSS('opacity', '1', { timeout: 15000 });
    await expect(stage.locator('[data-ponder-player-execute-key]')).toHaveCount(3);
});

test('快捷键图例是一排键帽，不是挤成一行的文字', async ({ page }) => {
    await page.locator('[data-probe-open="player-page-layout"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    const caps = stage.locator('[data-ponder-key-cap]');
    // ← → [ ] Space Esc 六個鍵帽，各自帶說明。Esc 那一個畫在退出按鈕上，其餘五個在底下那行圖例裡。
    await expect(caps).toHaveCount(6);
    await expect(stage.locator('[data-ponder-legend] [data-ponder-key-cap]').first()).toHaveText('←');
    await expect(stage.locator('[data-ponder-key-combo]')).toHaveCount(4);
});

test('Lattice 展开卡片的控制条：中间两个就是底栏那两个槽位', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-chrome-slots"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);

    // 兩端固定是上一首/下一首，中間兩個才是可配置的那一對。
    await expectAligned(stage, 'prev', '[data-ponder-chrome-prev]');
    await expectAligned(stage, 'slotPrimary', '[data-ponder-chrome-slot-primary]');
    await expectAligned(stage, 'slotSecondary', '[data-ponder-chrome-slot-secondary]');
    await expectAligned(stage, 'next', '[data-ponder-chrome-next]');

    // 換掉底欄槽位之後，卡片裡那一個跟著換 —— 替換層落在同一個位置上。
    await expect(stage.locator('[data-ponder-surface-state="slots-swapped"]')).toHaveCSS('opacity', '1', { timeout: 8000 });
    await expectAligned(stage, 'slotPrimary', '[data-ponder-chrome-slot-primary-swapped]');
});

test('卡片滚出视口，底栏顶上来并把卡片带走', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-chrome-bar"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    await expect(stage.locator('[data-ponder-chrome-bottom-bar]')).toHaveCount(1);
    await expect(stage.locator('[data-ponder-surface-state="bottom-bar-shown"]')).toHaveCSS('opacity', '1', { timeout: 10000 });
    // 真實行為裡這兩者不會同框：海報離開視口，底欄才出現。
    await expect(stage.locator('[data-ponder-surface-state="base"]')).toHaveCSS('opacity', '0');
});

test('右侧面板：Tab 循环换页，四页各是一个独立目标', async ({ page }) => {
    await page.locator('[data-probe-open="side-panel-tabs"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    // Tab 往後一格：高亮從封面挪到它後面的來源那一格（畫的是有來源的那一排，五格）。
    await expect(stage.locator('[data-ponder-surface-state="source-tab"]')).toHaveCSS('opacity', '1', { timeout: 8000 });
    const activeIndex = await stage.locator('[data-ponder-surface-state="source-tab"] [data-ponder-panel-tab]')
        .evaluateAll(nodes => nodes.findIndex(node => node.hasAttribute('data-active')));
    expect(activeIndex).toBe(1);
    await expect(stage.locator('[data-ponder-surface-state="source-tab"] [data-ponder-panel-tab]')).toHaveCount(5);

    // 四頁各自預渲染在場。
    for (const state of ['cover-tab', 'source-tab', 'controls-tab', 'queue-tab', 'account-tab']) {
        await expect(stage.locator(`[data-ponder-surface-state="${state}"]`)).toHaveCount(1);
    }

    // 四頁不再是 side-panel 的章節，而是四個能單獨懸停進入的目標 —— 整塊面板的教程
    // 把它們連同封面下面那一行按鈕和側邊開關一起列在「本頁可單獨思索的元件」裡。
    // 斷言條數而不是文案：探針跑在英文下，寫死中文名會把這條測試綁死在某一份 locale 上。
    await expect(stage.getByTestId('ponder-related-targets').locator('button')).toHaveCount(7);
});

test('末章播完不读条，只给一行「看完了」', async ({ page }) => {
    // 自動續播只在後面還有章時發生。繞回第一章重播一遍不是「繼續」，是把人困住。
    await page.locator('[data-probe-open="grid3d-card-style"]').click();
    await expect(page.locator('[data-testid="ponder-stage"]')).toBeVisible();

    await expect(page.locator('[data-testid="ponder-chapters-done"]')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('[data-testid="ponder-next-chapter-countdown"]')).toHaveCount(0);
});

test('一章播完读条自动进下一章', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-style-tint"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await expect(stage.getByText('1 / 2').first()).toBeVisible();

    const countdown = page.locator('[data-testid="ponder-next-chapter-countdown"]');
    await expect(countdown).toBeVisible({ timeout: 70000 });
    await expect(countdown).toHaveCSS('animation-duration', '2s');
    await expect(stage.getByText('2 / 2').first()).toBeVisible({ timeout: 5000 });
});

test('「常用操作示例」复用三个已有命令骨架', async ({ page }) => {
    await page.locator('[data-probe-open="onboarding-command-examples"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    await expect(stage.locator('[data-ponder-surface-kind="volume"]')).toHaveCount(1);
    await expect(stage.locator('[data-ponder-surface-kind="queue-command"]')).toHaveCount(1);
    await expect(stage.locator('[data-ponder-surface-kind="grid-view-page"]')).toHaveCount(1);

    // 第三個示例要真的進入現有 filter-view 命令對應的結果層，
    // 只把 grid-view 底圖擺在這裡不算「二次檢索」骨架。
    // 跳關鍵幀會在那一拍播完後停住，不再自己播過去，所以直接點第三個示例開頭那根刻度
    // （音量、讀、佇列、讀、二次檢索 —— 第五根）。
    await stage.locator('[data-testid="ponder-keyframe-tick"]').nth(4).click();
    await expect(stage.locator('[data-ponder-surface-state="filter-open"]')).toHaveCSS('opacity', '1', { timeout: 3000 });
});

test('读条期间按任意键就取消，画面停在这一章', async ({ page }) => {
    await page.locator('[data-probe-open="lattice-style-tint"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();

    const countdown = page.locator('[data-testid="ponder-next-chapter-countdown"]');
    await expect(countdown).toBeVisible({ timeout: 70000 });
    // 正在讀字幕的人按一下任何鍵，都不該被推到下一章去。
    await page.keyboard.press('KeyQ');
    await expect(countdown).toHaveCount(0);

    await page.waitForTimeout(7000);
    await expect(stage.getByText('1 / 2').first()).toBeVisible();
});

test('封面下面那一行按钮各有自己的一段说明', async ({ page }) => {
    await page.locator('[data-probe-open="panel-cover-actions"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);

    // 這一行一直在封面頁上，不用懸停：五件各畫一顆，錨點正好壓在它身上。
    const base = '[data-ponder-surface-state="panel-body"]';
    await expectAligned(stage, 'coverLike', `${base} [data-ponder-panel-cover-like]`);
    await expectAligned(stage, 'coverPlaylist', `${base} [data-ponder-panel-cover-playlist]`);
    await expectAligned(stage, 'coverSource', `${base} [data-ponder-panel-cover-source]`);
    await expectAligned(stage, 'coverHome', `${base} [data-ponder-panel-cover-home]`);
    await expectAligned(stage, 'coverSettings', `${base} [data-ponder-panel-cover-settings]`);
});

test('设置里的歌词动画与主题两组各自能单独思索', async ({ page }) => {
    await page.locator('[data-probe-open="lyrics-animation"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'entry', '[data-ponder-lyrics-animation-entry]');
    // 點那一條開啟的是歌詞樣式視窗，不是又一屏設定。
    await expect(stage.locator('[data-ponder-lyrics-playground]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="theme-settings"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'presetDefault', '[data-ponder-theme-default]');
    await expectAligned(stage, 'presetCustom', '[data-ponder-theme-custom]');
    await expectAligned(stage, 'source', '[data-ponder-theme-source]');
    await expect(stage.locator('[data-ponder-theme-park-open]')).toHaveCount(1);
});

test('设置里剩下那四组：骨架锚点和合成界面里的真实元素对齐', async ({ page }) => {
    // 這四組共同點是「螢幕上沒寫出來的那件事」，而那件事全靠指著某個具體元素講 ——
    // 錨點錯位就等於指著旁邊的空白說話。
    await page.locator('[data-probe-open="custom-shortcut-key"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'capAlt', '[data-ponder-shortcut-alt]');
    await expectAligned(stage, 'capKey', '[data-ponder-shortcut-key]');
    await expectAligned(stage, 'command', '[data-ponder-shortcut-command]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="pinned-commands-slots"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'slotFirst', '[data-ponder-pinned-slot-first]');
    await expectAligned(stage, 'slotThird', '[data-ponder-pinned-slot-third]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="replay-gain-modes"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'modeOff', '[data-ponder-replay-gain-off]');
    await expectAligned(stage, 'modeAlbum', '[data-ponder-replay-gain-album]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="import-export-scope"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'textarea', '[data-ponder-import-textarea]');
    await expectAligned(stage, 'importButton', '[data-ponder-import-button]');
});

test('那四组各自的结果层真的演出来了', async ({ page }) => {
    // 「自定義快捷鍵的命令列表更短」「固定命令長在視窗下面」「增益在來源頁有第二處」
    // 「匯入會先彈對照框」—— 這四句都只在結果層上成立，結果層不起來就成了純旁白。
    await page.locator('[data-probe-open="custom-shortcut-command"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="command-list"]')).toHaveCSS('opacity', '1', { timeout: 8000 });
    await expect(stage.locator('[data-ponder-shortcut-command-row]')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="pinned-commands-palette"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="palette-preview"]')).toHaveCSS('opacity', '1', { timeout: 8000 });
    await expect(stage.locator('[data-ponder-pinned-chip]')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="replay-gain-mirror"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="panel-mirror"]')).toHaveCSS('opacity', '1', { timeout: 8000 });
    await expect(stage.locator('[data-ponder-replay-gain-summary]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="import-export-confirm"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="import-plan"]')).toHaveCSS('opacity', '1', { timeout: 8000 });
    await expect(stage.locator('[data-ponder-import-derived-block]')).toBeVisible();
});

test('对话框与两块整屏编辑器：锚点落在合成界面的真实元素上', async ({ page }) => {
    await page.locator('[data-probe-open="audio-equalizer-presets"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'presets', '[data-ponder-eq-presets]');
    await expectAligned(stage, 'customSlots', '[data-ponder-eq-custom-slots]');
    // 拖的是這一根，錨點必須正好壓在它身上 —— 差一根就等於指著旁邊那根說話。
    await expectAligned(stage, 'bandFader', '[data-ponder-eq-band-target]');
    await expectAligned(stage, 'noiseBadge', '[data-ponder-eq-noise-badge]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="vis-playground-layout"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'preview', '[data-ponder-playground-preview]');
    await expectAligned(stage, 'hotspotVisualizer', '[data-ponder-playground-hotspot-visualizer]');
    await expectAligned(stage, 'pause', '[data-ponder-playground-pause]');
    await expectAligned(stage, 'rows', '[data-ponder-playground-rows]');
    await expectAligned(stage, 'sectionReset', '[data-ponder-playground-section-reset]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="theme-park-target"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'targetToggle', '[data-ponder-park-target]');
    await expectAligned(stage, 'save', '[data-ponder-park-save]');
    await expectAligned(stage, 'colorWells', '[data-ponder-park-colors]');
    await expectAligned(stage, 'modeToggle', '[data-ponder-park-mode]');
});

test('那三处的结果层真的换上来了', async ({ page }) => {
    // 「拖一根就換槽」「熱區懸停才顯形」「儲存灰著、名字在另一頁」——
    // 三句話都只在結果層上成立。
    await page.locator('[data-probe-open="audio-equalizer-write"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="custom-written"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    // 換槽的證據：選中態從內建那排挪到了自定義那兩顆上。
    await expect(stage.locator('[data-ponder-eq-custom-slots-after] [data-ponder-eq-chip-selected]')).toHaveCount(1);
    await expect(stage.locator('[data-ponder-eq-presets-after] [data-ponder-eq-chip-selected]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="vis-playground-hotspots"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="hotspots-visible"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    await expect(stage.locator('[data-ponder-playground-hotspot-shown]')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // 換頁換的是整塊右欄：標籤高亮不跟著挪的話，畫面會停在「還選著上一頁」。
    await page.locator('[data-probe-open="vis-playground-subtitle"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="section-subtitle"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    const subtitleTab = await stage.locator('[data-ponder-surface-state="section-subtitle"] [data-ponder-editor-tab]')
        .evaluateAll(nodes => nodes.findIndex(node => node.hasAttribute('data-ponder-editor-tab-active')));
    expect(subtitleTab).toBe(3);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="theme-park-saving"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="save-blocked"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    await expect(stage.locator('[data-ponder-park-tab-details]')).toBeVisible();
});

test('控制面板那两章：模式列表压下来，FM 下这一格换成电台', async ({ page }) => {
    await page.locator('[data-probe-open="panel-controls-mode-list"]').click();
    let stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    // 「點中間那塊名稱」這句話只有在錨點正好壓在那塊上時才成立。
    await expectAligned(stage, 'modeName', '[data-ponder-panel-mode-name]');
    await expect(stage.locator('[data-ponder-surface-state="controls-mode-list"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    await expect(stage.locator('[data-ponder-panel-mode-list-footer]')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await page.locator('[data-probe-open="panel-queue-radio"]').click();
    stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage.locator('[data-ponder-surface-state="fm-tab"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    // 換的是同一格標籤，所以高亮仍然落在佇列那一格上：五格里的第四格。
    const activeIndex = await stage.locator('[data-ponder-surface-state="fm-tab"] [data-ponder-panel-tab]')
        .evaluateAll(nodes => nodes.findIndex(node => node.hasAttribute('data-active')));
    expect(activeIndex).toBe(3);
    await expect(stage.locator('[data-ponder-panel-fm-mode]')).toBeVisible();
});

test('歌词样式：骨架锚点落在合成界面的真实元素上', async ({ page }) => {
    await page.locator('[data-probe-open="lyric-style-per-style"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    await settled(stage);
    await expectAligned(stage, 'preview', '[data-ponder-lyric-style-preview]');
    await expectAligned(stage, 'settingsPanel', '[data-ponder-lyric-style-panel]');
    await expectAligned(stage, 'rows', '[data-ponder-lyric-style-rows]');
    await expectAligned(stage, 'subtitle', '[data-ponder-lyric-style-subtitle]');
    // 換樣式換的是整頁：預覽和右欄兩個槽位都要真的換上來。
    await expect(stage.locator('[data-ponder-surface-state="preview-style-b"]')).toHaveCSS('opacity', '1', { timeout: 12000 });
    await expect(stage.locator('[data-ponder-surface-state="panel-style-b"]')).toHaveCSS('opacity', '1');
    await expect(stage.locator('[data-ponder-surface-state="lyric-style-panel"]')).toHaveCSS('opacity', '0');
});

test('歌词样式：莫奈三件部件先在、再一起关掉', async ({ page }) => {
    await page.locator('[data-probe-open="lyric-style-monet"]').click();
    const stage = page.locator('[data-testid="ponder-stage"]');
    await expect(stage).toBeVisible();
    const monet = stage.locator('[data-ponder-surface-state="preview-monet"]');
    await expect(monet).toHaveCSS('opacity', '1', { timeout: 6000 });
    // 骨架的入場動畫（ponder-skeleton-in）還在放時錨點帶著縮放，量出來差幾個畫素：等它放完再量。
    await settled(stage);
    await expectAligned(stage, 'monetDescription', '[data-ponder-lyric-style-monet-description]');
    await expectAligned(stage, 'monetHanger', '[data-ponder-lyric-style-monet-hanger]');
    await expectAligned(stage, 'monetAudio', '[data-ponder-lyric-style-monet-audio]');
    // 自己排版的樣式不帶通用副字幕。
    await expect(monet.locator('[data-ponder-lyric-style-subtitle]')).toHaveCount(0);

    const bare = stage.locator('[data-ponder-surface-state="preview-monet-bare"]');
    await expect(bare).toHaveCSS('opacity', '1', { timeout: 30000 });
    await expect(bare.locator('[data-ponder-lyric-style-monet-description], [data-ponder-lyric-style-monet-hanger], [data-ponder-lyric-style-monet-audio]')).toHaveCount(0);
    await expect(monet).toHaveCSS('opacity', '0');
});

