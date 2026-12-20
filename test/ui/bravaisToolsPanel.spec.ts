import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp, svgDataUrl } from './helpers/appFixtures';

// test/ui/bravaisToolsPanel.spec.ts
// bravais 右下角工具面板在真實應用裡的接線（設計稿 §7.5「浮層控制元件」）：快捷動作經牆面工具宿主（App 的 useAppWallToolsHost）落到命令面板的
// 同一條命令（佇列洗牌 playback-shuffle、生成主題 theme-generate-current，可用性也是命令面板那一份），音量滑條讀寫
// 應用的音量 store（與播放條、播放頁面板同一份）。前往 Lattice 的翻牌交接在 wallHandoff.spec。
// 佇列浮島（components/wall/WallToolsQueueIsland）：手柄拖拽經宿主的 moveQueueSong 改的是應用的播放佇列；點歌播放不跳頁
// （檢視仍是 home，hash 不變——首頁啟動時 hash 為空）。

test.use({ screenshot: 'only-on-failure' });

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const panel = (page: Page) => page.getByRole('menu', { name: 'Wall tools', exact: true });
const quick = (page: Page, id: string) => panel(page).locator(`[data-wall-tools-quick="${id}"]`);
const wallAnchorState = (page: Page) => page.getByRole('button', { name: 'Wall tools', exact: true }).evaluate(button => {
    const root = button.closest('.lattice-tools');
    if (!root) return null;
    const style = getComputedStyle(root);
    const wrapper = getComputedStyle(button.parentElement!);
    const pick = (node: Element) => {
        const { x, y, right, bottom } = node.getBoundingClientRect();
        return { x, y, right, bottom };
    };
    return { screen: { width: window.innerWidth, height: window.innerHeight },
        root: pick(root), button: pick(button), style: { position: style.position, right: style.right,
            bottom: style.bottom, translate: style.translate, wrapperTranslate: wrapper.translate } };
});

const boot = async (page: Page, preserveNativeMediaQueries = false) => {
    await installBaseState(page, { kugouMode: 'guest', preserveNativeMediaQueries });
    await page.addInitScript(() => {
        localStorage.setItem('library_suite', 'bravais');
        localStorage.setItem('player_volume', '0.5');
    });
    await mockKugouApi(page);
    await openApp(page);
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', /^home:/, { timeout: 20_000 });
    await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 15_000 });
};

/** 播放 store 的佇列（12 首、第一首在播、沒有歌詞）與當前狀態。 */
const seedQueue = (page: Page) => page.evaluate(async (covers) => {
    const path = '/src/stores/usePlaybackStore.ts';
    const { usePlaybackStore } = await import(/* @vite-ignore */ path);
    const queue = covers.map((coverUrl, index) => ({
        id: 7000 + index,
        name: `Tools Track ${index + 1}`,
        artists: [{ id: 1, name: 'Tools Artist' }],
        album: { id: 1, name: 'Tools Album', coverUrl },
        durationMs: 180_000,
    }));
    usePlaybackStore.setState({ playQueue: queue, currentSong: queue[0] });
}, Array.from({ length: 12 }, (_, index) => svgDataUrl(String(index + 1), `hsl(${(index * 37) % 360} 60% 42%)`)));

const queueIds = (page: Page) => page.evaluate(async () => {
    const path = '/src/stores/usePlaybackStore.ts';
    const { usePlaybackStore } = await import(/* @vite-ignore */ path);
    return (usePlaybackStore.getState().playQueue as { id: number }[]).map(song => song.id);
});

const volumeState = (page: Page) => page.evaluate(async () => {
    const path = '/src/stores/useAudioSettingsStore.ts';
    const { useAudioSettingsStore } = await import(/* @vite-ignore */ path);
    const { volume, isMuted } = useAudioSettingsStore.getState();
    return { volume, isMuted };
});

test('[bravais] the tools panel shuffles the real queue once, gates the theme on lyrics and drives the app volume', async ({ page }) => {
    await boot(page);
    await page.getByRole('button', { name: 'Wall tools', exact: true }).click();
    await expect(panel(page)).toBeVisible();

    // 空佇列：不能洗牌（命令面板同一份可用性 + 佇列至少兩首）。
    await expect(quick(page, 'shuffle-queue')).toBeDisabled();
    await seedQueue(page);
    await expect(quick(page, 'shuffle-queue')).toBeEnabled();
    const before = await queueIds(page);
    await quick(page, 'shuffle-queue').click();
    // 打亂一次：正在播放的那首留在隊首，其餘換了順序，同一批歌；面板不收起。
    await expect.poll(async () => (await queueIds(page)).join(',')).not.toBe(before.join(','));
    const after = await queueIds(page);
    expect(after[0]).toBe(before[0]);
    expect([...after].sort()).toEqual([...before].sort());
    await expect(panel(page)).toBeVisible();

    // 有歌但沒有歌詞（也不是純音樂）：生成主題不可用，寫原因（命令 theme-generate-current 的同一個判定）。
    await expect(quick(page, 'generate-theme')).toBeDisabled();
    await expect(quick(page, 'generate-theme')).toHaveAttribute('aria-description', 'Needs a playing song with lyrics (or pure music)');

    // 音量：方向鍵改的是應用的音量 store。
    const slider = panel(page).getByRole('slider', { name: 'Volume', exact: true });
    await expect(slider).toHaveAttribute('aria-valuetext', '50%');
    await slider.focus();
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => volumeState(page)).toEqual({ volume: 0.55, isMuted: false });
    await panel(page).getByRole('button', { name: 'Mute', exact: true }).click();
    await expect.poll(() => volumeState(page)).toEqual({ volume: 0.55, isMuted: true });
    await panel(page).getByRole('button', { name: 'Unmute', exact: true }).click();
    await expect.poll(() => volumeState(page)).toEqual({ volume: 0.55, isMuted: false });
});

test('[bravais] the queue island reorders the real queue by drag and plays a song without leaving home', async ({ page }) => {
    await boot(page);
    await seedQueue(page);
    await page.getByRole('button', { name: 'Wall tools', exact: true }).click();
    await quick(page, 'queue').click();
    const island = page.getByRole('region', { name: 'Play queue', exact: true });
    await expect(island).toBeVisible();
    await expect(island.locator('.lattice-tools-island-heading')).toHaveText('Play queue · 12 songs');
    expect(await page.evaluate(() => localStorage.getItem('wall_tools_queue_island_open'))).toBe('true');

    // 第 2 首（下標 1）拖到第 5 首的位置。
    const handle = island.locator('[data-queue-index="1"] .lattice-tools-island-handle');
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= 6; step += 1) {
        await page.mouse.move(x, y + step * 20);
        await page.waitForTimeout(20);
    }
    await page.mouse.up();
    await expect.poll(async () => (await queueIds(page)).slice(0, 6)).toEqual([7000, 7002, 7003, 7004, 7001, 7005]);
    await expect(panel(page)).toBeVisible();

    // 點一首：經應用的 playSong 換歌（這些歌沒寫平臺，按網易雲算，網頁版已經沒有它，解析不出地址，currentSong 不一定換得過去，所以認 playSong 的日誌），
    // 但留在首頁（不跳播放頁），面板與浮島都還開著。
    const played: string[] = [];
    page.on('console', message => {
        if (message.text().includes('playSong initiated')) played.push(message.text());
    });
    const hashBefore = await page.evaluate(() => window.location.hash);
    expect(['', '#home']).toContain(hashBefore);
    await island.locator('[data-queue-index="6"] .lattice-tools-island-song').click();
    await expect.poll(() => played.some(text => text.includes('Tools Track 7'))).toBe(true);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.location.hash)).toBe(hashBefore);
    expect(await page.evaluate(async () => {
        const path = '/src/stores/useAppViewStore.ts';
        const { useAppViewStore } = await import(/* @vite-ignore */ path);
        return useAppViewStore.getState().view as string;
    })).toBe('home');
    await expect(island).toBeVisible();
    await expect(panel(page)).toBeVisible();
});

test.describe('mobile wall controls', () => {
    test.use({ isMobile: true, hasTouch: true });

    for (const width of [320, 360, 393]) {
        test(`the wall tools open and close within a ${width}px touch viewport`, async ({ page }) => {
            await page.setViewportSize({ width, height: 720 });
            await boot(page, true);
            const button = page.getByRole('button', { name: 'Wall tools', exact: true });
            const tapInside = async () => {
                const box = await button.boundingBox();
                if (!box) throw new Error('Missing wall tools button');
                expect(box.width).toBeGreaterThanOrEqual(44);
                expect(box.height).toBeGreaterThanOrEqual(44);
                expect(box.x + box.width, JSON.stringify(await wallAnchorState(page))).toBeLessThanOrEqual(width - 24);
                expect(box.y + box.height).toBeLessThanOrEqual(720 - 24);
                // The area right of the center is close to the boundary reported by the user.
                await page.touchscreen.tap(Math.round(box.x + box.width * 0.78), Math.round(box.y + box.height / 2));
            };
            await tapInside();
            await expect(panel(page)).toBeVisible();
            await expect.poll(async () => (await panel(page).boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(16);
            await tapInside();
            await expect(panel(page)).toHaveCount(0);
        });
    }
});

test('narrow fine-pointer touch viewport keeps the wall tools inside the edge', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 720 });
    expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(true);
    await boot(page, true);
    const button = page.getByRole('button', { name: 'Wall tools', exact: true });
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    if (!box) throw new Error('Missing wall tools button');
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width, JSON.stringify(await wallAnchorState(page))).toBeLessThanOrEqual(393 - 24);
    expect(box.y + box.height).toBeLessThanOrEqual(720 - 24);
    await page.mouse.click(Math.round(box.x + box.width * 0.82), Math.round(box.y + box.height / 2));
    await expect(panel(page)).toBeVisible();
});
