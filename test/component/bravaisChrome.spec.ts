import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { ProbeCallKind } from '../../dev/probes/libraryBehavior/probeLog';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';

// test/component/bravaisChrome.spec.ts
// 實測意見回饋 1 的元件用例（homeBehavior 探針 + setSuite('bravais')）：
// - Lattice 的牆面外觀設定（燈光、疊色）作用到 bravais 根節點，三檔透光下熄燈不塗黑窗；
// - 右下角共享工具按鈕（components/wall/WallToolsButton）：點按打開面板、滑動開啟命令面板、Esc 只收面板；面板分三組——
//   頂部一排純圖示快捷格（定位、佇列洗牌、生成主題、佇列、前往 Lattice、前往播放頁：牆面工具宿主 wallToolsHost——探針裡是
//   只記賬的 probeWallToolsHost——與 onOpenLattice）、音量滑條（應用的音量 store）、牆面外觀（透光、疊色、燈）；
// - 左上角隱藏式返回（WallBackButton concealed）：熱區 / 鍵盤聚焦出現；首頁根層有歌時回到播放頁、沒有歌時不畫，
//   集合層上與縫裡的 ‹ 同一個返回（先關面板再退層）；
// - 聚焦卡：立即播放是純圖示按鈕，「已在佇列」懸停 / 聚焦時顯示「插入佇列」。
// 探針左下角的 DEV 浮層可能蓋住磁貼，點磁貼用 article 的 click（磁貼都在螢幕中部）。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
const calls = (page: Page, kind: ProbeCallKind) => (
    page.evaluate(callKind => window.__homeProbe!.calls().filter(call => call.kind === callKind), kind)
);
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());
const tools = (page: Page) => page.getByRole('button', { name: 'Wall tools', exact: true });
const panel = (page: Page) => page.getByRole('menu', { name: 'Wall tools', exact: true });
const quick = (page: Page, id: string) => panel(page).locator(`[data-wall-tools-quick="${id}"]`);
const volumeSlider = (page: Page) => panel(page).getByRole('slider', { name: 'Volume', exact: true });
const audio = (page: Page) => page.evaluate(() => window.__homeProbe!.volume());
const back = (page: Page) => page.locator('[data-library-stage="bravais"] .lattice-back');
const opacityOf = (page: Page, selector: string) => page.locator(selector).first().evaluate(node => Number(getComputedStyle(node).opacity));

/** 在 fixtures 的種子指令碼之後再寫幾項儲存（store 在模組 import 時讀，必須在頁面指令碼之前落地）。 */
const seedStorage = (page: Page, entries: [string, string][]) => page.addInitScript(pairs => {
    for (const [key, value] of pairs) localStorage.setItem(key, value);
}, entries);

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
    await settled(page);
};

/**
 * 一張此刻在視口中部、沒被縫蓋住的磁貼（slot key）。集合頁整層傾斜著：磁貼與縫的外接框都是轉過的（縫還帶上下的出血），
 * 所以按磁貼的中心點找——中心在視口中部、最上層就是它自己。
 */
const middleTile = (page: Page, attribute: 'data-library-card' | 'data-library-entry') => page.evaluate(name => {
    const tile = [...document.querySelectorAll<HTMLElement>(`.bravais-tile[${name}]`)].find((element) => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        if (x < 320 || y < 240 || x > window.innerWidth - 320 || y > window.innerHeight - 320) return false;
        const hit = document.elementFromPoint(x, y);
        return Boolean(hit && element.contains(hit));
    });
    return tile?.dataset.bravaisSlot ?? null;
}, attribute);

const tile = (page: Page, slotKey: string) => page.locator(`[data-bravais-slot="${slotKey}"]`);

/** 點開一張首頁卡片，等集合層接管牆面、翻牌放完。 */
const openCard = async (page: Page) => {
    const slot = await middleTile(page, 'data-library-card');
    expect(slot).not.toBeNull();
    await tile(page, slot!).locator('article').click();
    await expect.poll(() => stack(page)).toHaveLength(1);
    await expect(page.locator('.bravais-tile[data-library-card]')).toHaveCount(0, { timeout: 10_000 });
    await settled(page);
};

/** 在集合層點開一首歌的聚焦卡，返回卡片與它的播放鍵。 */
const expandSong = async (page: Page) => {
    const slot = await middleTile(page, 'data-library-entry');
    expect(slot).not.toBeNull();
    await tile(page, slot!).locator('article').click();
    const card = page.locator('[data-bravais-expanded]');
    await expect(card).toHaveCount(1);
    const entry = (await card.getAttribute('data-library-entry'))!;
    return { card, playbackKey: entry.replace(/-\d+$/, '') };
};

test.describe('[bravais-only] wall chrome and shared appearance settings', () => {
    test('lights and poster tint from the Lattice settings land on the bravais root', async ({ mount, page }) => {
        await seedStorage(page, [
            ['library_wall_look', 'solid'],
            ['lattice_poster_tint_use_custom_color', 'true'],
            ['lattice_poster_tint_color', '#33aa66'],
            ['lattice_poster_tint_intensity', '0.3'],
        ]);
        await mountBravais(mount, page);
        const root = stage(page);
        await expect(root).toHaveClass(/\bhas-poster-tint\b/);
        await expect(root).toHaveClass(/\buses-custom-poster-tint\b/);
        await expect(root).not.toHaveClass(/\bis-lights-out\b/);
        expect(await root.evaluate(node => (node as HTMLElement).style.getPropertyValue('--lattice-poster-tint-color'))).toBe('#33aa66');
        expect(await root.evaluate(node => (node as HTMLElement).style.getPropertyValue('--lattice-poster-tint-intensity'))).toBe('0.3');
        // 疊色畫在普通磁貼上（自定義顏色、強度 0.3）；熄燈層此刻不顯示。
        await page.mouse.move(2, 600);
        const plainTile = '.bravais-tile:not(:hover) > .lattice-poster.bravais-tile-face:not(.is-current):not(.is-focused):not(.is-wall):not(.is-window)';
        expect(await page.locator(`${plainTile} .lattice-poster-tint`).first().evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(51, 170, 102)');
        await expect.poll(() => opacityOf(page, `${plainTile} .lattice-poster-tint`)).toBeCloseTo(0.3, 2);
        await expect.poll(() => opacityOf(page, `${plainTile} .lattice-poster-lights-out`)).toBe(0);

        // 面板裡關燈、關疊色：寫的是 Lattice 的同一個 store（同一份儲存），根節點的 class 跟著變。
        await tools(page).click();
        await panel(page).getByRole('menuitemcheckbox', { name: 'Poster lighting', exact: true }).click();
        await expect(root).toHaveClass(/\bis-lights-out\b/);
        await expect.poll(() => opacityOf(page, `${plainTile} .lattice-poster-lights-out`)).toBeCloseTo(0.82, 2);
        // 熄燈時疊色歸零（與 Lattice 相同），不疊兩層。
        await expect.poll(() => opacityOf(page, `${plainTile} .lattice-poster-tint`)).toBe(0);
        await panel(page).getByRole('menuitemcheckbox', { name: 'Poster focus tint', exact: true }).click();
        await expect(root).not.toHaveClass(/\bhas-poster-tint\b/);
        expect(await page.evaluate(() => [localStorage.getItem('lattice_lights_on'), localStorage.getItem('lattice_poster_tint_enabled')]))
            .toEqual(['false', 'false']);
    });

    test('lights out never paints the windows: partial windows have no layer, clear tiles only dim their text', async ({ mount, page }) => {
        await seedStorage(page, [['lattice_lights_on', 'false'], ['library_wall_look', 'partial']]);
        await mountBravais(mount, page);
        await expect(stage(page)).toHaveClass(/\bis-lights-out\b/);
        await page.mouse.move(2, 600);
        // 部分透明：窗沒有內容，也就沒有熄燈層；內容磁貼照常熄燈。
        await expect(page.locator('.bravais-tile[data-bravais-kind="window"]').first()).toBeAttached();
        await expect(page.locator('.bravais-tile[data-bravais-kind="window"] .lattice-poster-lights-out')).toHaveCount(0);
        const plainTile = '.bravais-tile:not(:hover) > .lattice-poster.bravais-tile-face:not(.is-current):not(.is-focused):not(.is-wall):not(.is-window)';
        await expect.poll(() => opacityOf(page, `${plainTile} .lattice-poster-lights-out`)).toBeCloseTo(0.82, 2);

        // 全透明：內容磁貼本身是窗，熄燈層不顯示，只壓暗標題。
        await page.evaluate(() => window.__homeProbe!.runChrome('wall-look'));
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'clear');
        await settled(page);
        const seeThrough = '.bravais-tile:not(:hover) > .lattice-poster.is-see-through:not(.is-current):not(.is-focused)';
        await expect(page.locator(seeThrough).first()).toBeAttached();
        await expect.poll(() => opacityOf(page, `${seeThrough} .lattice-poster-lights-out`)).toBe(0);
        await expect.poll(() => opacityOf(page, `${seeThrough} > .lattice-poster-copy`)).toBeCloseTo(0.28, 2);
    });

    test('the tools button opens its panel, the slide opens the command palette, Escape only closes the panel', async ({ mount, page }) => {
        await seedStorage(page, [['library_wall_look', 'partial']]);
        await mountBravais(mount, page);
        await tools(page).click();
        const menu = panel(page);
        await expect(menu).toBeVisible();
        // 定位不在面板裡了：它是工具按鈕上方單獨的一顆（有可定位的頁時才出現）。
        await expect(quick(page, 'queue')).toBeVisible();
        await expect(menu.getByRole('menuitem', { name: 'Locate the playing song', exact: true })).toHaveCount(0);
        await expect(menu.getByRole('menuitemcheckbox', { name: 'Poster lighting', exact: true })).toBeChecked();
        await expect(menu.getByRole('menuitemcheckbox', { name: 'Poster focus tint', exact: true })).toBeChecked();

        // 透光：點一下換下一檔，面板不收起，牆跟著換檔。
        const look = menu.getByRole('menuitem', { name: /^Wall transparency/ });
        await expect(look).toContainText('Partly see-through');
        await look.click();
        await expect(menu).toBeVisible();
        await expect(look).toContainText('See-through');
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'clear');

        // 幫助：每行一件事——左邊一個說明、右邊一個按鍵，內容是 bravais 實際的鍵位（bravaisHelp，單測核對鍵位規則）。
        await menu.getByRole('menuitem', { name: 'Operation guide', exact: true }).click();
        const help = menu.getByRole('note');
        await expect(help).toBeVisible();
        const rows = await help.locator('li').evaluateAll(items => items.map(item => ({
            children: [...item.children].map(child => child.tagName.toLowerCase()),
            label: item.querySelector(':scope > span')?.textContent ?? '',
            key: item.querySelector(':scope > kbd')?.textContent ?? '',
        })));
        expect(rows.map(row => row.children)).toEqual(Array.from({ length: 13 }, () => ['span', 'kbd']));
        expect(rows.map(row => [row.label, row.key])).toEqual([
            ['Type to filter this page', 'A–Z'],
            ['Search online platforms (home)', '/'],
            ['Move the focus (wall or info strip)', '↑ ↓ ← →'],
            ['Open a song card or a collection', 'Enter'],
            ['Play the song in the open card', 'Enter'],
            ['Add the focused song to the queue', 'Shift + Enter'],
            ['Step back one level', 'ESC'],
            ['Move between the wall and the info strip', 'Tab'],
            ['Switch the home tabs', 'F6'],
            ['Locate the playing song', ': + C'],
            ['Shuffle the play queue', ': + R'],
            ['Go to Lattice (queue collage)', 'Ctrl + B'],
            ['Open the command palette', 'Ctrl + K'],
        ]);

        // 在集合層上按 Esc：只收起面板，不退層。
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await openCard(page);
        await tools(page).click();
        await expect(panel(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(panel(page)).toHaveCount(0);
        expect(await stack(page)).toHaveLength(1);

        // 向左滑：開啟命令面板（根列表），不開啟工具面板。
        const before = await page.evaluate(() => window.__homeProbe!.paletteRequest().seq);
        const box = (await tools(page).boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let step = 1; step <= 6; step++) await page.mouse.move(x - step * 9, y);
        await page.mouse.up();
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.paletteRequest())).toEqual({ seq: before + 1, kind: 'root' });
        await expect(panel(page)).toHaveCount(0);
    });

    test('the tools panel groups one-shot actions on top, the volume below them and the wall appearance last', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await page.evaluate(() => window.__homeProbe!.setLattice(true));
        await tools(page).click();
        const menu = panel(page);
        await expect(menu).toBeVisible();

        // 順序：快捷格一排（六格）→ 音量 → 「牆面外觀」小標題 → 透光 → 疊色 → 燈與幫助。
        const order = await menu.evaluate(node => [...node.children].map(child => {
            if (child.classList.contains('lattice-tools-quick')) {
                return `quick:${[...child.querySelectorAll<HTMLElement>('[data-wall-tools-quick]')].map(button => button.dataset.wallToolsQuick).join(',')}`;
            }
            if (child.classList.contains('lattice-tools-slider')) return 'slider';
            if (child.classList.contains('lattice-tools-heading')) return 'heading';
            if (child.classList.contains('lattice-tools-help-section')) return 'lights+help';
            return child.textContent?.trim().split(/\s/)[0] ?? '';
        }));
        expect(order).toEqual([
            'quick:shuffle-queue,generate-theme,queue,open-lattice,open-player,open-settings',
            'slider',
            'heading',
            'Wall',
            'Poster',
            'lights+help',
        ]);
        await expect(menu.getByRole('separator', { name: 'Wall appearance', exact: true })).toBeAttached();
        // 快捷格是純圖示：可訪問名是全名，格子裡沒有字，tooltip 帶按鍵提示。
        await expect(quick(page, 'shuffle-queue')).toHaveAccessibleName('Shuffle the queue');
        await expect(quick(page, 'shuffle-queue')).toHaveText('');
        await expect(quick(page, 'shuffle-queue')).toHaveAttribute('title', /: \+ R/);
        await expect(quick(page, 'generate-theme')).toHaveAccessibleName('Generate a theme for this song');
        await expect(quick(page, 'open-lattice')).toHaveAccessibleName('Go to Lattice');
        await expect(quick(page, 'open-lattice')).toHaveAttribute('title', /Ctrl \+ B/);
        await expect(quick(page, 'queue')).toHaveAccessibleName('Play queue');
        await expect(quick(page, 'open-player')).toHaveAccessibleName('Open the player');
        await expect(quick(page, 'open-settings')).toHaveAccessibleName('Open settings');

        // 面板整個在屏內（不頂出頂部、不出右邊）；窄屏同樣放得下。
        const inside = async () => {
            const box = (await menu.boundingBox())!;
            const viewport = page.viewportSize()!;
            expect(box.y).toBeGreaterThanOrEqual(0);
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        };
        await inside();
        await page.setViewportSize({ width: 390, height: 760 });
        await expect(menu).toBeVisible();
        await inside();
    });

    test('without a playable song the theme and the shuffle are disabled with a reason; with one they reach the host and keep the panel open', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await tools(page).click();
        const menu = panel(page);
        // 探針的宿主預設沒給 onOpenLattice：沒有那一格。
        await expect(quick(page, 'open-lattice')).toHaveCount(0);

        // 預設（沒有歌）：主題、洗牌與前往播放頁都不可用，tooltip / aria-description 寫原因；佇列格在（開合佇列浮島，浮島本身見 wallToolsIsland.spec）。
        await expect(quick(page, 'generate-theme')).toBeDisabled();
        await expect(quick(page, 'generate-theme')).toHaveAttribute('aria-description', 'Needs a playing song with lyrics (or pure music)');
        await expect(quick(page, 'generate-theme')).toHaveAttribute('title', /Needs a playing song/);
        await expect(quick(page, 'shuffle-queue')).toBeDisabled();
        await expect(quick(page, 'shuffle-queue')).toHaveAttribute('aria-description', /two or more songs/);
        await expect(quick(page, 'open-player')).toBeDisabled();
        await expect(quick(page, 'open-player')).toHaveAttribute('aria-description', 'Nothing is playing yet');
        await expect(quick(page, 'queue')).toBeEnabled();

        // 宿主說可以了：兩格可用，點了交給宿主（命令面板的同一條命令），面板不收起。
        await page.evaluate(() => window.__homeProbe!.setWallToolsHost({ themeGeneration: 'ready', canShuffleQueue: true }));
        await expect(quick(page, 'generate-theme')).toBeEnabled();
        await expect(quick(page, 'generate-theme')).not.toHaveAttribute('aria-description', /.+/);
        await quick(page, 'shuffle-queue').click();
        await expect.poll(async () => (await calls(page, 'shuffleQueue')).length).toBe(1);
        await expect(menu).toBeVisible();
        await quick(page, 'generate-theme').click();
        await expect.poll(async () => (await calls(page, 'generateTheme')).length).toBe(1);
        await expect(menu).toBeVisible();

        // 生成中：停用、aria-busy，狀態進 tooltip 與 aria-description；生成完恢復。
        await page.evaluate(() => window.__homeProbe!.setWallToolsHost({ themeGeneration: 'busy' }));
        const theme = quick(page, 'generate-theme');
        await expect(theme).toBeDisabled();
        await expect(theme).toHaveAttribute('aria-busy', 'true');
        await expect(theme).toHaveClass(/\bis-busy\b/);
        await expect(theme).toHaveAttribute('title', /Generating a theme…/);
        await expect(theme).toHaveAttribute('aria-description', 'Generating a theme…');
        await page.evaluate(() => window.__homeProbe!.setWallToolsHost({ themeGeneration: 'ready' }));
        await expect(theme).toBeEnabled();
        await expect(theme).not.toHaveAttribute('aria-busy', /.*/);
        await expect(theme).toHaveAttribute('title', 'Generate a theme for this song');
        expect(await calls(page, 'generateTheme')).toHaveLength(1);
    });

    test('go to Lattice hands over to the host entry and closes the panel', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await page.evaluate(() => window.__homeProbe!.setLattice(true));
        await tools(page).click();
        await quick(page, 'open-lattice').click();
        await expect.poll(async () => (await calls(page, 'openLattice')).length).toBe(1);
        await expect(panel(page)).toHaveCount(0);
    });

    // 私人 FM 下 Lattice 那一格照常能點（進去是電臺牆）；沒有可編輯的佇列，佇列格停用並寫原因。
    test('in Personal FM the queue cell is disabled with a reason, and Lattice stays open to the radio wall', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await page.evaluate(() => window.__homeProbe!.setLattice(true));
        await page.evaluate(async () => {
            const path = '/src/stores/usePlaybackStore.ts';
            const { usePlaybackStore } = await import(/* @vite-ignore */ path);
            usePlaybackStore.setState({ isFmMode: true });
        });
        await tools(page).click();
        await expect(quick(page, 'open-lattice')).toBeEnabled();
        await expect(quick(page, 'open-lattice')).not.toHaveAttribute('aria-description', /.+/);
        await expect(quick(page, 'queue')).toBeDisabled();
        await expect(quick(page, 'queue')).toHaveAttribute('aria-description', 'Personal FM has no queue to edit');
    });

    test('open the player goes through the host and closes the panel', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await page.evaluate(() => window.__homeProbe!.setNowPlaying('online:probe:loaded'));
        await tools(page).click();
        await quick(page, 'open-player').click();
        await expect.poll(async () => (await calls(page, 'openPlayer')).length).toBe(1);
        await expect(panel(page)).toHaveCount(0);
    });

    test('the last quick cell opens settings through the host and closes the panel', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await tools(page).click();
        await quick(page, 'open-settings').click();
        await expect.poll(async () => (await calls(page, 'openSettings')).length).toBe(1);
        await expect(panel(page)).toHaveCount(0);
    });

    test('the volume slider reads and writes the app volume: keys step it, a drag previews then commits, the icon mutes', async ({ mount, page }) => {
        await seedStorage(page, [['player_volume', '0.4'], ['player_is_muted', 'false']]);
        await mountBravais(mount, page);
        await tools(page).click();
        const slider = volumeSlider(page);
        await expect(slider).toHaveValue('0.4');
        await expect(slider).toHaveAttribute('aria-valuetext', '40%');
        await expect(panel(page).locator('.lattice-tools-slider-value')).toHaveText('40%');

        // 鍵盤：方向鍵一步 5%，PageUp 10%，Home / End 到頭；每一下都直接寫進同一個音量 store（與播放條、播放頁面板同一份）。
        await slider.focus();
        await page.keyboard.press('ArrowUp');
        await expect.poll(() => audio(page)).toEqual({ volume: 0.45, isMuted: false });
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        await expect.poll(async () => (await audio(page)).volume).toBe(0.35);
        await page.keyboard.press('PageUp');
        await expect.poll(async () => (await audio(page)).volume).toBe(0.45);
        await page.keyboard.press('End');
        await expect.poll(async () => (await audio(page)).volume).toBe(1);
        await expect(slider).toHaveAttribute('aria-valuetext', '100%');
        await page.keyboard.press('Home');
        await expect.poll(async () => (await audio(page)).volume).toBe(0);
        expect(await page.evaluate(() => localStorage.getItem('player_volume'))).toBe('0');
        // 牆沒有把這些方向鍵當成移動焦點（焦點還在滑條上，牆上沒有鍵盤聚焦環）。
        await expect(slider).toBeFocused();
        await expect(page.locator('.lattice-poster.is-focused')).toHaveCount(0);

        // 拖動：途中只經宿主預覽（不寫 store），鬆手才寫。
        await page.evaluate(() => window.__homeProbe!.clearLog());
        const box = (await slider.boundingBox())!;
        const y = box.y + box.height / 2;
        await page.mouse.move(box.x + box.width * 0.2, y);
        await page.mouse.down();
        for (let step = 1; step <= 6; step++) await page.mouse.move(box.x + box.width * (0.2 + step * 0.09), y);
        expect((await audio(page)).volume).toBe(0);
        expect((await calls(page, 'previewVolume')).length).toBeGreaterThan(0);
        await page.mouse.up();
        await expect.poll(async () => (await audio(page)).volume).toBeGreaterThan(0.6);
        const dragged = (await audio(page)).volume;
        expect(dragged).toBeLessThan(0.85);
        await expect(slider).toHaveAttribute('aria-valuetext', `${Math.round(dragged * 100)}%`);

        // 左側圖示：靜音切換（同一個 isMuted）；靜音時滑條顯示 0、讀作「Muted」，再拖 / 按鍵就先解除靜音。
        await panel(page).getByRole('button', { name: 'Mute', exact: true }).click();
        await expect.poll(() => audio(page)).toEqual({ volume: dragged, isMuted: true });
        await expect(panel(page).getByRole('button', { name: 'Unmute', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(slider).toHaveValue('0');
        await expect(slider).toHaveAttribute('aria-valuetext', 'Muted');
        await slider.focus();
        await page.keyboard.press('ArrowUp');
        await expect.poll(() => audio(page)).toEqual({ volume: 0.05, isMuted: false });
        await expect(panel(page).getByRole('button', { name: 'Mute', exact: true })).toHaveAttribute('aria-pressed', 'false');
    });

    test('the hidden back button shows in the top-left corner or on keyboard focus; at the home root it returns to the player only with a song', async ({ mount, page }) => {
        await mountBravais(mount, page);
        const button = back(page);
        // 首頁根層、沒有正在播放 / 已載入的歌：不畫（播放頁是空的，不能把人送過去）。
        await expect(button).toHaveCount(0);

        // 有歌：回到播放頁。
        await page.evaluate(() => window.__homeProbe!.setNowPlaying('online:probe:loaded', false));
        await expect(button).toHaveAccessibleName('Back to the player');
        await expect(button).toHaveAttribute('title', 'Back to the player');
        await page.mouse.move(700, 500);
        await expect.poll(() => button.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(0);
        await expect(button).not.toHaveClass(/\bis-revealed\b/);

        // 滑鼠進左上角熱區：出現，點了回到播放頁。
        await page.mouse.move(60, 60);
        await expect(button).toHaveClass(/\bis-revealed\b/);
        await expect.poll(() => button.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1);
        await button.click();
        await expect.poll(async () => (await calls(page, 'backToPlayer')).length).toBe(1);

        // 離開熱區就藏起來；鍵盤聚焦時出現（可聚焦）。
        await page.mouse.move(700, 500);
        await expect(button).not.toHaveClass(/\bis-revealed\b/);
        await page.keyboard.press('Shift');
        await button.focus();
        await expect(button).toBeFocused();
        await expect.poll(() => button.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await calls(page, 'backToPlayer')).length).toBe(2);

        // 歌沒了：首頁根層上又不畫了。
        await page.evaluate(() => window.__homeProbe!.setNowPlaying(null));
        await expect(button).toHaveCount(0);
    });

    test('off the home root the hidden back button is the info strip back: panel first, then the layer', async ({ mount, page }) => {
        await mountBravais(mount, page);
        // 集合層上有沒有歌都在，語義與縫裡的 ‹ 相同（返回），不是回到播放頁。
        await openCard(page);
        const button = back(page);
        await expect(button).toHaveAccessibleName('Back');
        await expect(button).toHaveAttribute('title', 'Back');

        // 列表面板開著：先關面板（與 ‹、Esc 一致），不退層。
        await page.locator('[data-bravais-seam-action="list"]').click();
        await expect(stage(page).locator('[data-bravais-seam="panel"]')).toBeAttached();
        await settled(page);
        await page.mouse.move(700, 500);
        await page.mouse.move(60, 60);
        await expect(button).toHaveClass(/\bis-revealed\b/);
        await expect(button).toHaveAccessibleName('Back');
        await button.click();
        await expect(stage(page).locator('[data-bravais-seam="full"]')).toBeAttached();
        expect(await stack(page)).toHaveLength(1);

        // 再點：退回首頁（縫裡 ‹ 的同一個 onDone），牆翻回首頁層。
        await settled(page);
        await button.click();
        await expect.poll(() => stack(page)).toHaveLength(0);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 10_000 });
        expect(await calls(page, 'backToPlayer')).toHaveLength(0);
        // 回到首頁根層、沒有歌：按鈕不畫。
        await expect(button).toHaveCount(0);
    });

    test('the focus card plays from an icon-only button and offers insert-into-queue on a queued song', async ({ mount, page }) => {
        await mountBravais(mount, page);
        await openCard(page);
        const { card, playbackKey } = await expandSong(page);

        const play = card.locator('[data-bravais-action="play"]');
        await expect(play).toHaveAccessibleName('Play now');
        await expect(play).toHaveAttribute('title', 'Play now');
        expect((await play.innerText()).trim()).toBe('');

        const enqueue = card.locator('[data-bravais-action="enqueue"]');
        await expect(enqueue).toHaveAccessibleName('Add to queue');

        // 已在佇列：靜止時「已在佇列」，懸停 / 鍵盤聚焦時「插入佇列」，點了仍交給入隊（應用按入隊規則挪位置）。
        await page.evaluate(key => window.__homeProbe!.setPlayQueue([key]), playbackKey);
        await expect(enqueue).toHaveAttribute('data-bravais-queued', 'true');
        await page.mouse.move(2, 600);
        await expect(enqueue).toHaveAccessibleName('In queue');
        await expect(enqueue.locator('.bravais-enqueue-hover')).toBeHidden();

        await enqueue.hover();
        await expect(enqueue.locator('.bravais-enqueue-hover')).toBeVisible();
        await expect(enqueue.locator('.bravais-enqueue-rest')).toBeHidden();
        await expect(enqueue).toHaveAccessibleName('Insert into queue');

        await page.mouse.move(2, 600);
        await expect(enqueue.locator('.bravais-enqueue-rest')).toBeVisible();
        await page.keyboard.press('Shift');
        await enqueue.focus();
        await expect(enqueue.locator('.bravais-enqueue-hover')).toBeVisible();

        await page.evaluate(() => window.__homeProbe!.clearLog());
        await enqueue.dispatchEvent('click');
        await expect.poll(async () => (await calls(page, 'addSongToQueue')).map(call => call.ids[0])).toEqual([playbackKey]);
    });
});
