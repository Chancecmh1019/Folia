import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { ProbeCallKind } from '../../dev/probes/libraryBehavior/probeLog';
import { HOME_FM_COUNT, HOME_FM_PREFIX, homeUserName, onlinePlaybackKey, onlineSongId, PROBE_PROVIDER_A, PROBE_PROVIDER_B } from '../../dev/probes/libraryBehavior/fixtureRules';
import { HOME_LOCAL_FOLDER_IDS, homeFolderId } from '../../dev/probes/homeBehavior/homeFixtureRules';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';
import { BRAVAIS_NARROW_SEAM_VIEWPORT, homeGroupTab, selectOnlinePage } from './bravaisHomeNav';

// test/component/bravaisHome.spec.ts
// B9 bravais 首頁的元件用例（homeBehavior 探針 + setSuite('bravais')），覆蓋引數化用例（homeBehavior.spec）摸不到的
// bravais 專屬介面：換頁的整牆出場 / 入場與 F6、私人 FM 直接播放、本地三行是縫裡的二級切換（不換層）、目錄樹面板
// （批次模式：牆退化為有限拼貼、點卡片只切換選中、批次按鍵、確認態、關面板丟掉選擇）、管理隱藏檢視與眼睛按鈕、
// 縫裡的全域性搜尋（提交走 onSearchCommitted）、本地「⋯」與 Navidrome 重新整理。
// 首頁是兩級頁籤：縫裡一級是組（Folia、當前線上音源、本地、Navidrome），線上組的歌單 / 電臺 / 專輯是縫裡的二級切換
// （bravaisHomeNav 的 selectOnlinePage：先確保在線上組，再點二級）。
// 牆是虛擬化的：只找此刻在 DOM 裡的磁貼；探針左下角的 DEV 浮層可能蓋住磁貼，點磁貼用派發點選（同一個 onClick）。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seam = (page: Page) => page.locator('[data-bravais-seam]');
const calls = (page: Page, kind: ProbeCallKind) => (
    page.evaluate(callKind => window.__homeProbe!.calls().filter(call => call.kind === callKind), kind)
);
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());
const batchScope = (page: Page) => page.evaluate(() => window.__homeProbe!.batchScope());
const card = (page: Page, itemKey: string) => page.locator(`.bravais-tile[data-library-card="${itemKey}"]`).first();
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
    await settled(page);
};

/** fb3：二級切換（線上組的頁、本地三行、Navidrome 的 section）只有啟用項有文字，按 role / 可訪問名（全名）找；只在中段裡找，
 * 免得撞上同名的一級頁籤（Albums）。 */
const section = (page: Page, name: string) => seam(page).locator('[data-bravais-home-body]').getByRole('tab', { name, exact: true });

/** fb3：工具格固定四格，其餘在「⋯」選單裡；方案 C 起目錄、匯入、重新整理這些按優先順序在工具格上面的本頁一組裡直接成格
 *  （放不下才進「⋯」）。本頁一組裡有就點它，否則開啟選單點那一項。 */
const runMenuItem = async (page: Page, id: string) => {
    const cell = seam(page).locator(`[data-bravais-page-tools] [data-bravais-seam-action="${id}"]`);
    if (await cell.count() > 0) {
        await cell.click();
        return;
    }
    await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]').click();
    await seam(page).locator(`[data-bravais-seam-menu] [data-bravais-seam-action="${id}"]`).click();
};

const showLocal = async (page: Page) => {
    await homeGroupTab(page, 'local').click();
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:local');
    await settled(page);
    await expect(page.locator('.bravais-tile[data-library-card^="card:folder:"]').first()).toBeAttached();
};

// 按首頁窄縫（120px）寫的用例：視口釘在寬資訊條的閾值（1100px）以下。
test.use({ viewport: BRAVAIS_NARROW_SEAM_VIEWPORT });

test.describe('[bravais-only] home', () => {
    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('switching pages lifts the whole wall off and lands the next one; F6 cycles the pages', async ({ page }) => {
        // 整牆出場 / 入場：內容層先抬起（出場的 WAAPI 動畫往上抬 90 個世界單位），翻牌期間 stage 掛著 settling。
        // 點之前先裝一個逐幀計數（記下同時在跑的「抬起」動畫最多有幾個）。
        await page.evaluate(() => {
            const probe = window as unknown as { __b9Lifted: number };
            probe.__b9Lifted = 0;
            const started = performance.now();
            const count = () => {
                const lifted = document.getAnimations().filter(animation => {
                    const keyframes = (animation.effect as KeyframeEffect | null)?.getKeyframes() ?? [];
                    return keyframes.some(frame => String(frame.transform ?? '').includes('-90px'));
                }).length;
                probe.__b9Lifted = Math.max(probe.__b9Lifted, lifted);
                if (performance.now() - started < 2500) requestAnimationFrame(count);
            };
            requestAnimationFrame(count);
        });
        await selectOnlinePage(page, 'albums');
        await expect(stage(page)).toHaveAttribute('data-bravais-settling', 'true');
        await expect.poll(() => page.evaluate(() => (window as unknown as { __b9Lifted: number }).__b9Lifted)).toBeGreaterThan(5);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:albums');
        await settled(page);
        await expect(page.locator('.bravais-tile[data-library-card^="card:album:"]').first()).toBeAttached();
        await expect(page.locator('.bravais-tile[data-library-card^="card:playlist:"]')).toHaveCount(0);

        // F6 按頁一個個輪（不按組）：線上組的最後一頁（專輯）之後是本地，一級頁籤跟著換組；Shift+F6 回到專輯。
        await expect(homeGroupTab(page, 'online')).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('F6');
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:local');
        await expect(homeGroupTab(page, 'local')).toHaveAttribute('aria-selected', 'true');
        await expect(homeGroupTab(page, 'online')).toHaveAttribute('aria-selected', 'false');
        await page.keyboard.press('Shift+F6');
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:albums');
        await expect(homeGroupTab(page, 'online')).toHaveAttribute('aria-selected', 'true');
        expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('albums');
    });

    test('Personal FM plays straight away and stays on the radio wall', async ({ page }) => {
        await selectOnlinePage(page, 'radio');
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:radio');
        await settled(page);
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await card(page, 'card:radio:personal_fm').locator('article').dispatchEvent('click');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const fmKeys = Array.from({ length: HOME_FM_COUNT }, (_, index) => onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(HOME_FM_PREFIX, index)));
        expect((await calls(page, 'playSong'))[0]).toMatchObject({ ids: [fmKeys[0]], isFm: true });
        expect(await stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:radio');
    });

    test('the local rows switch inside the seam without changing the layer', async ({ page }) => {
        await showLocal(page);
        await expect(section(page, 'Folders')).toHaveAttribute('aria-selected', 'true');
        // fb3：只有啟用項顯示豎排文字，其餘只有圖示（全名在 aria-label / title）。
        await expect(section(page, 'Folders').locator('.is-label')).toHaveText('Folders');
        await expect(section(page, 'Albums').locator('.is-label')).toHaveCount(0);
        await expect(section(page, 'Albums')).toHaveAttribute('title', 'Albums');
        await section(page, 'Albums').click();
        await expect(section(page, 'Albums')).toHaveAttribute('aria-selected', 'true');
        await expect(section(page, 'Albums').locator('.is-label')).toHaveText('Albums');
        await expect(section(page, 'Folders').locator('.is-label')).toHaveCount(0);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:local');
        await settled(page);
        await expect(page.locator('.bravais-tile[data-library-card^="card:album:"]').first()).toBeAttached();
        await expect(page.locator('.bravais-tile[data-library-card^="card:folder:"]')).toHaveCount(0);
    });

    test('the directory panel is batch mode: cards only toggle, batch keys work, and closing drops the selection', async ({ page }) => {
        await showLocal(page);
        await runMenuItem(page, 'directory');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'panel');
        await expect(seam(page).locator('[data-bravais-directory="home:local"]')).toBeVisible();
        await settled(page);
        // 面板一開啟就是批次模式：牆上每張卡都只有一份（有限拼貼），全都還沒選中、灰著。
        const folderKeys = HOME_LOCAL_FOLDER_IDS.map(id => `card:folder:${id}`);
        await expect.poll(() => page.locator('.bravais-tile[data-library-card]').evaluateAll(
            elements => elements.map(element => element.getAttribute('data-library-card')).sort(),
        )).toEqual([...folderKeys].sort());
        await expect(page.locator('.bravais-tile[data-library-card][data-bravais-dimmed]')).toHaveCount(folderKeys.length);

        // 點卡片只切換選中，絕不進入資料夾。
        const beta = `card:folder:${homeFolderId('Music/Beta')}`;
        await card(page, beta).locator('article').dispatchEvent('click');
        await expect(card(page, beta)).not.toHaveAttribute('data-bravais-dimmed', /.*/);
        await expect(card(page, beta).locator('[data-bravais-selected]')).toHaveCount(1);
        expect(await stack(page)).toEqual([]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Beta')]);
        // 樹上對應的節點跟著勾上（上層是部分）。
        await expect(seam(page).locator(`[data-bravais-dir-row="item:${homeFolderId('Music/Beta')}"] [role="checkbox"]`)).toHaveAttribute('aria-checked', 'true');
        await expect(seam(page).locator('[data-bravais-dir-row]').filter({ has: page.locator('strong', { hasText: /^Music$/ }) })
            .locator('[role="checkbox"]')).toHaveAttribute('aria-checked', 'mixed');

        // Ctrl+A 全選，Ctrl+Enter 播放所選，Delete 先翻成確認態，Esc 撤銷確認態。
        await page.keyboard.press('Control+a');
        await expect.poll(async () => (await batchScope(page))?.itemIds.length).toBe(folderKeys.length);
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await page.keyboard.press('Control+Enter');
        await expect.poll(() => calls(page, 'playAll')).toHaveLength(1);
        await page.keyboard.press('Delete');
        await expect(seam(page).locator('[data-bravais-form-id="remove"]')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(seam(page).locator('[data-bravais-form-id="remove"]')).toHaveCount(0);
        expect(await page.evaluate(() => window.__homeProbe!.localSongIds())).toHaveLength(8);

        // Esc 階梯：先清掉點卡片時落下的鍵盤焦點，再關面板 = 退出批次模式：選擇清空，牆翻回無限拼貼（不再灰）。
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-bravais-focused]')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.getQuery())).toBe('');
        await settled(page);
        await expect(page.locator('.bravais-tile[data-library-card][data-bravais-dimmed]')).toHaveCount(0);
        await card(page, beta).locator('article').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Music/Beta']);
    });

    test('creating a playlist from the panel turns its foot into a form and keeps it open until it works', async ({ page }) => {
        await showLocal(page);
        await runMenuItem(page, 'directory');
        await settled(page);
        await page.evaluate(id => window.__homeProbe!.batchSelect([id]), homeFolderId('Extra'));
        await seam(page).locator('[data-bravais-dir-action="create-playlist"]').click();
        const form = seam(page).locator('[data-bravais-form-id="create-playlist"]');
        await expect(form).toBeVisible();
        await form.locator('input').fill('Wall Mix');
        await form.locator('input').press('Enter');
        await expect(form).toHaveCount(0);
        await expect.poll(async () => (await page.evaluate(() => window.__homeProbe!.localPlaylists())).map(playlist => playlist.name)).toContain('Wall Mix');
    });

    test('manage hidden flips the hidden cards up greyed; hidden-only narrows it; Escape leaves the view', async ({ page }) => {
        // 無限牆上同一張卡有好幾份，挑此刻整張在視口裡、沒被縫擋住的那一份。
        const ownedSlot = await page.evaluate(() => {
            const seamRect = document.querySelector('[data-bravais-seam]')!.getBoundingClientRect();
            const copies = [...document.querySelectorAll<HTMLElement>('.bravais-tile[data-library-card="card:playlist:owned"]')];
            return copies.find(copy => {
                const rect = copy.getBoundingClientRect();
                return rect.left > 8 && rect.top > 8 && rect.right < window.innerWidth - 8 && rect.bottom < window.innerHeight - 140
                    && (rect.right < seamRect.left - 4 || rect.left > seamRect.right + 4);
            })?.dataset.bravaisSlot ?? null;
        });
        expect(ownedSlot).not.toBeNull();
        const owned = page.locator(`[data-bravais-slot="${ownedSlot}"]`);
        // 平時沒有眼睛按鈕（懸停也不出現），只有「管理隱藏」裡才有。
        await owned.hover();
        await expect(owned.locator('[data-bravais-action="toggle-hidden"]')).toBeHidden();

        await runMenuItem(page, 'manage-hidden');
        // 管理模式裡點眼睛隱藏一張：變灰留在原地。
        await settled(page);
        await expect(owned.locator('[data-bravais-action="toggle-hidden"]')).toBeVisible();
        await owned.locator('[data-bravais-action="toggle-hidden"]').click();
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.storedHidden())).toEqual({ [`online:${PROBE_PROVIDER_A}`]: ['owned'] });
        await expect(seam(page).locator('[data-bravais-manage]')).toHaveAttribute('data-bravais-manage', 'manage');
        await expect(stage(page)).toHaveClass(/is-managing-hidden/);
        await settled(page);
        await expect(owned).toHaveAttribute('data-bravais-dimmed', 'true');
        // 原地取消隱藏：變色不重排。
        const slot = await owned.getAttribute('data-bravais-slot');
        await owned.locator('[data-bravais-action="toggle-hidden"]').dispatchEvent('click');
        await expect(page.locator(`[data-bravais-slot="${slot}"]`)).not.toHaveAttribute('data-bravais-dimmed', /.*/);
        await expect(page.locator(`[data-bravais-slot="${slot}"]`)).toHaveAttribute('data-library-card', 'card:playlist:owned');
        await owned.locator('[data-bravais-action="toggle-hidden"]').dispatchEvent('click');

        await seam(page).locator('[data-bravais-seam-action="hidden-only"]').click();
        await expect(seam(page).locator('[data-bravais-manage]')).toHaveAttribute('data-bravais-manage', 'manage-hidden-only');
        await settled(page);
        await expect.poll(() => page.locator('.bravais-tile[data-library-card]').evaluateAll(
            elements => [...new Set(elements.map(element => element.getAttribute('data-library-card')))],
        )).toEqual(['card:playlist:owned']);

        await page.keyboard.press('Escape');
        await expect(seam(page).locator('[data-bravais-manage]')).toHaveCount(0);
        expect(await page.evaluate(() => window.__homeProbe!.hiddenView())).toBe('browse');
    });

    test('the seam search box submits through onSearchCommitted, the one way off the wall', async ({ page }) => {
        await page.keyboard.press('/');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'search');
        const input = seam(page).locator('input[name="bravais-search"]');
        await expect(input).toBeFocused();
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await input.fill('blue train');
        await input.press('Enter');
        // 線上頁籤的來源是當前 provider，不是頁簽名；提交前先真的搜過一次（搜尋 store 裡有這次的結果），
        // 否則歷史恢復查不到快取，搜尋頁永遠顯示無結果。
        await expect.poll(async () => (await calls(page, 'searchCommitted')).map(call => [call.text, call.key])).toEqual([['blue train', PROBE_PROVIDER_A]]);
        expect(await page.evaluate(async () => {
            const modulePath = '/src/stores/useSearchNavigationStore.ts';
            const { useSearchNavigationStore } = await import(/* @vite-ignore */ modulePath);
            const state = useSearchNavigationStore.getState();
            return { query: state.searchQuery, source: state.searchSourceTab, results: state.searchResults };
        })).toEqual({ query: 'blue train', source: PROBE_PROVIDER_A, results: [] });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');

        await seam(page).locator('[data-bravais-seam-action="search"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'search');
        await seam(page).locator('[data-bravais-seam-action="close-search"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
    });

    // 設計稿 §7.6：每面牆都有當前頁過濾——首頁各頁籤也一樣。牆上直接打字進縫裡的輸入位（窄縫裡，平時不佔地方），
    // 過濾詞是這一頁的目錄會話 query；它只收窄當前牆，不發 provider 請求。搜尋線上平臺是另一個入口（⌕ / `/`）。
    const filterField = (page: Page) => seam(page).locator('[data-bravais-input-kind="filter"]');
    const filterInput = (page: Page) => seam(page).locator('[data-bravais-filter-input]');
    const wallCards = (page: Page) => page.locator('.bravais-tile[data-library-card]').evaluateAll(
        elements => elements.map(element => element.getAttribute('data-library-card')),
    );
    const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    test('typing on a home tab filters its wall into a finite collage through the narrow seam input, without any request', async ({ page }) => {
        await expect(filterField(page)).toHaveCount(0);
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await blur(page);
        await page.keyboard.press('o');
        await expect(filterInput(page)).toBeFocused();
        await page.keyboard.type('wned');
        await expect(filterInput(page)).toHaveValue('owned');
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.getQuery())).toBe('owned');
        // 縫還是首頁窄縫（不是搜尋），牆退化為有限拼貼：只剩匹配的那張、不重複。
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await settled(page);
        await expect.poll(() => wallCards(page)).toEqual(['card:playlist:owned']);
        await expect(filterField(page).locator('[data-bravais-filter-count]')).toHaveText('1 / 5');
        // 過濾不發請求、不走搜尋提交。
        expect(await page.evaluate(() => window.__homeProbe!.requests())).toEqual([]);
        expect(await calls(page, 'searchCommitted')).toEqual([]);

        // Esc：先清空（翻回無限拼貼），再結束輸入（輸入位收起，窄縫不留它）。
        await page.keyboard.press('Escape');
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.getQuery())).toBe('');
        await settled(page);
        await expect.poll(async () => {
            const cards = await wallCards(page);
            return new Set(cards).size < cards.length;
        }).toBe(true);
        await page.keyboard.press('Escape');
        await expect(filterField(page)).toHaveCount(0);
    });

    test('search and filter are told apart: the online search is its own box, the page filter its own line', async ({ page }) => {
        // 搜尋線上平臺：`/`（或工具格的 ⌕）把縫換成搜尋態——放大鏡、帶框的輸入框、「搜尋線上平臺」、麵包屑「書庫 › 搜尋」。
        await blur(page);
        await page.keyboard.press('/');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'search');
        const search = seam(page).locator('[data-bravais-input-kind="search"]');
        await expect(search.locator('input[name="bravais-search"]')).toHaveAttribute('placeholder', 'Search online platforms');
        await expect(search.locator('[data-bravais-seam-action="submit-search"]')).toBeVisible();
        await expect(filterField(page)).toHaveCount(0);
        await seam(page).locator('[data-bravais-seam-action="close-search"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect(seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="search"]')).toHaveAttribute('aria-label', 'Search online platforms');

        // 過濾當前頁：「⋯」裡的「過濾當前頁」（或直接打字）在窄縫裡叫出下劃線輸入位，縫不換形態。
        await runMenuItem(page, 'filter');
        await expect(filterInput(page)).toBeFocused();
        await expect(filterInput(page)).toHaveAttribute('placeholder', 'Filter this page');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect(seam(page).locator('[data-bravais-input-kind="search"]')).toHaveCount(0);
        // 輸入位裡 `/` 只是一個字元（焦點在輸入框裡，不開搜尋）。
        await page.keyboard.type('a/b');
        await expect(filterInput(page)).toHaveValue('a/b');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.getQuery())).toBe('a/b');
    });

    test('the directory panel shows the same page filter; closing the panel keeps the words', async ({ page }) => {
        await showLocal(page);
        await blur(page);
        await page.keyboard.press('b');
        await page.keyboard.type('eta');
        await expect(filterInput(page)).toHaveValue('beta');
        await settled(page);
        await expect.poll(() => wallCards(page)).toEqual([`card:folder:${homeFolderId('Music/Beta')}`]);
        await page.keyboard.press('ArrowDown');
        await runMenuItem(page, 'directory');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'panel');
        const panelInput = seam(page).locator('[data-bravais-directory] [data-bravais-filter-input]');
        await expect(panelInput).toHaveValue('beta');
        // 面板裡 `/` 是過濾字元（批次模式不開搜尋）。
        await blur(page);
        await page.keyboard.press('/');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'panel');
        await expect(panelInput).toHaveValue('beta/');
        await page.keyboard.press('Backspace');
        await expect(panelInput).toHaveValue('beta');
        // 結束輸入，Esc 階梯關面板（退出批次模式）：選擇丟掉，過濾詞留著。
        // （先清掉 ↓ 落下的鍵盤焦點，再關面板。）
        await blur(page);
        if (await page.locator('.bravais-tile[data-bravais-focused]').count() > 0) {
            await page.keyboard.press('Escape');
            await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveCount(0);
        }
        await page.keyboard.press('Escape');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect.poll(() => page.evaluate(() => window.__homeProbe!.getQuery())).toBe('beta');
        await expect(filterInput(page)).toHaveValue('beta');
    });

    test('the local seam menu imports a folder; the Navidrome seam refreshes the overview', async ({ page }) => {
        await showLocal(page);
        await page.evaluate(() => window.__homeProbe!.clearLog());
        // 方案 C：匯入資料夾在工具格上面的本頁一組裡直接成格。
        await expect(seam(page).locator('[data-bravais-page-tools] [data-bravais-seam-action="home-import-folder"]')).toBeVisible();
        await runMenuItem(page, 'home-import-folder');
        await expect.poll(async () => (await calls(page, 'service')).map(call => call.key)).toEqual(['importFolder']);

        await homeGroupTab(page, 'navidrome').click();
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:navidrome');
        await expect(section(page, 'Albums')).toHaveAttribute('aria-selected', 'true');
        const refresh = seam(page).locator('[data-bravais-page-tools] [data-bravais-seam-action="refresh-navidrome"]');
        await expect(refresh).toBeEnabled();
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await refresh.click();
        await expect.poll(async () => (await page.evaluate(() => window.__homeProbe!.requests())).filter(request => request.op === 'getAlbumList2').length)
            .toBeGreaterThan(0);
    });
});

// 合併 B8 後：從首頁開啟集合（B7）/ 歌手頁（B8）再返回。首頁層第一次畫時沒有起點（佈局記憶裡的起點是 null），
// B8 的 stage 修復讓返回時照記憶恢復——牆回到離開時的排法，壓棧與返回各只翻一次（不走首頁之間的整牆出場 / 入場）。
// 歌單那條是這個修復的守衛（換回「一律取離縫最近的 slot」會失敗）；本地頁籤是換頁籤（replace）落下的層，起點不是 null，
// 那條只核對歌手頁（bravais）與首頁之間的往返。
test.describe('[bravais-only] home ↔ collection / artist', () => {
    /** 牆上此刻有內容的磁貼：slot → 卡片鍵。 */
    const wallContent = (page: Page) => page.evaluate(() => Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('.bravais-tile')]
            .map(tile => [tile.dataset.bravaisSlot ?? '', tile.dataset.libraryCard ?? tile.dataset.libraryEntry ?? ''])
            .filter(([, entry]) => entry),
    ));
    /** 從現在起數 stage 的翻牌次數（data-bravais-settling 出現一次算一次）與換過的層。 */
    const watchStage = (page: Page) => page.evaluate(() => {
        const root = document.querySelector('[data-library-stage="bravais"]')!;
        const record = { flips: 0, layers: [] as string[] };
        (window as unknown as { __bravaisStageWatch?: typeof record }).__bravaisStageWatch = record;
        let settling = root.hasAttribute('data-bravais-settling');
        let layer = root.getAttribute('data-bravais-layer');
        new MutationObserver(() => {
            const nextSettling = root.hasAttribute('data-bravais-settling');
            if (nextSettling && !settling) record.flips += 1;
            settling = nextSettling;
            const nextLayer = root.getAttribute('data-bravais-layer');
            if (nextLayer !== layer && nextLayer) record.layers.push(nextLayer);
            layer = nextLayer;
        }).observe(root, { attributes: true, attributeFilter: ['data-bravais-settling', 'data-bravais-layer'] });
    });
    const stageWatch = (page: Page) => page.evaluate(() => (
        (window as unknown as { __bravaisStageWatch?: { flips: number; layers: string[] } }).__bravaisStageWatch!
    ));
    /** 等牆落定，再多等一拍（落定後不該再有資料更新的翻牌）。 */
    const settle = async (page: Page) => {
        await settled(page);
        await page.waitForTimeout(500);
        await settled(page);
    };
    /** 開啟一張卡、再用縫裡的返回按鈕退回：壓棧翻一次、返回翻一次，牆的每個 slot 與離開前一致。 */
    const openAndBack = async (page: Page, cardKey: string, homeLayer: string, surface: 'collection' | 'artist') => {
        await settle(page);
        // 先把相機挪開（鍵盤焦點往下走幾行），返回時「離縫最近的 slot」就不是第一次畫時的原點。
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('ArrowRight');
        for (let step = 0; step < 8; step += 1) await page.keyboard.press('ArrowDown');
        await settle(page);
        const before = await wallContent(page);
        expect(Object.keys(before).length).toBeGreaterThan(0);

        await watchStage(page);
        await card(page, cardKey).locator('article').dispatchEvent('click');
        await expect.poll(async () => (await stack(page)).length).toBe(1);
        await expect(page.locator(`[data-library-surface="${surface}"][data-library-renderer="bravais"]`)).toHaveCount(1);
        await expect(stage(page)).not.toHaveAttribute('data-bravais-layer', homeLayer);
        await settle(page);
        expect((await stageWatch(page)).flips).toBe(1);

        await watchStage(page);
        await seam(page).locator('[data-bravais-seam-action="back"]').first().dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', homeLayer);
        await settle(page);
        const watch = await stageWatch(page);
        expect(watch.layers).toEqual([homeLayer]);
        expect(watch.flips).toBe(1);
        const after = await wallContent(page);
        const shared = Object.keys(before).filter(slot => slot in after);
        expect(shared.length).toBeGreaterThan(0);
        for (const slot of shared) expect(after[slot], slot).toBe(before[slot]);
    };

    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('a playlist opened from the home wall and closed again: one flip each way, the wall comes back as it was', async ({ page }) => {
        await openAndBack(page, 'card:playlist:owned', 'home:playlist', 'collection');
    });

    test('a local artist opened from the home wall and closed again: one flip each way, the wall comes back as it was', async ({ page }) => {
        await showLocal(page);
        await section(page, 'Artists').click();
        await settled(page);
        const artistCard = page.locator('.bravais-tile[data-library-card^="card:artist:"]').first();
        await expect(artistCard).toBeAttached();
        const cardKey = (await artistCard.getAttribute('data-library-card'))!;
        await openAndBack(page, cardKey, 'home:local', 'artist');
        await expect(section(page, 'Artists')).toHaveAttribute('aria-selected', 'true');
    });
});

// B11：從搜尋頁 / 播放頁開啟的集合下面沒有首頁牆——整牆入場（磁貼從抬起落回，沒有起點磁貼）；‹ 回到來源是整牆出場
// （首頁層在遮蓋之下落回，相機回到離開時的位置）。探針裡沒有搜尋頁，用導航 store 以 search 來源開啟同一個歌單。
test.describe('[bravais-only] whole-wall entrance and exit from a source', () => {
    const wallContent = (page: Page) => page.evaluate(() => Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('.bravais-tile')]
            .map(tile => [tile.dataset.bravaisSlot ?? '', tile.dataset.libraryCard ?? tile.dataset.libraryEntry ?? ''])
            .filter(([, entry]) => entry),
    ));
    const watchShifts = (page: Page) => page.evaluate(() => {
        const root = document.querySelector('[data-library-stage="bravais"]')!;
        const record: string[] = [];
        (window as unknown as { __shifts?: string[] }).__shifts = record;
        let seq = root.getAttribute('data-bravais-shift-seq');
        new MutationObserver(() => {
            const next = root.getAttribute('data-bravais-shift-seq');
            if (next === seq || next === null) return;
            seq = next;
            record.push(root.getAttribute('data-bravais-shift') ?? '');
        }).observe(root, { attributes: true, attributeFilter: ['data-bravais-shift-seq'] });
    });
    const shifts = (page: Page) => page.evaluate(() => (window as unknown as { __shifts?: string[] }).__shifts ?? []);
    /** 此刻磁貼內容層上的動畫：抬起（整牆波次）、轉（翻牌）、fill。 */
    const tileAnimations = (page: Page) => page.evaluate(() => document.getAnimations()
        .filter(animation => {
            // 只看磁貼自己放的 WAAPI 動畫（CSS 的過渡 / 動畫也在 getAnimations 裡，例如懸停與日光切換的過渡）。
            if (animation instanceof CSSTransition || animation instanceof CSSAnimation) return false;
            const target = (animation.effect as KeyframeEffect | null)?.target;
            return target instanceof Element && target.classList.contains('bravais-tile-face');
        })
        .map(animation => {
            const effect = animation.effect as KeyframeEffect;
            const transforms = effect.getKeyframes().map(frame => String(frame.transform ?? '')).join(' ');
            return { lifts: transforms.includes('-90px'), rotates: transforms.includes('rotateY'), fill: effect.getTiming().fill };
        }));

    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('a playlist opened from the search enters the whole wall, and Back exits it with the home wall landing as it was', async ({ page }) => {
        // 先從首頁開啟一次拿到描述（宿主收到的同一份），退回首頁。
        await card(page, 'card:playlist:owned').locator('article').dispatchEvent('click');
        await expect.poll(async () => (await stack(page)).length).toBe(1);
        const descriptor = await page.evaluate(async () => {
            const modulePath = '/src/stores/useCollectionNavigationStore.ts';
            const { useCollectionNavigationStore } = await import(/* @vite-ignore */ modulePath);
            return useCollectionNavigationStore.getState().snapshot!.stack[0] as unknown;
        });
        await settled(page);
        await seam(page).locator('[data-bravais-seam-action="back"]').first().dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist');
        await settled(page);
        await page.waitForTimeout(400);
        const before = await wallContent(page);
        expect(Object.keys(before).length).toBeGreaterThan(0);

        await watchShifts(page);
        await page.evaluate(async collection => {
            const modulePath = '/src/stores/useCollectionNavigationStore.ts';
            const { useCollectionNavigationStore } = await import(/* @vite-ignore */ modulePath);
            useCollectionNavigationStore.getState().openRoot(collection, 'search');
        }, descriptor);
        await expect(stage(page)).toHaveAttribute('data-bravais-shift', 'enter');
        await expect.poll(async () => (await tileAnimations(page)).length).toBeGreaterThan(0);
        expect((await tileAnimations(page)).every(animation => animation.lifts && !animation.rotates && animation.fill === 'backwards')).toBe(true);
        await expect(stage(page).locator('[data-bravais-crumb="root"]')).toHaveText('Search');
        await settled(page);
        await page.waitForTimeout(400);

        await seam(page).locator('[data-bravais-seam-action="back"]').first().dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-shift', 'exit');
        await expect.poll(async () => (await tileAnimations(page)).length).toBeGreaterThan(0);
        expect((await tileAnimations(page)).some(animation => animation.lifts)).toBe(true);
        expect((await tileAnimations(page)).some(animation => animation.rotates)).toBe(false);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist');
        await settled(page);
        await page.waitForTimeout(400);
        expect(await shifts(page)).toEqual(['enter', 'exit']);
        const after = await wallContent(page);
        const shared = Object.keys(before).filter(slot => slot in after);
        expect(shared.length).toBeGreaterThan(0);
        for (const slot of shared) expect(after[slot], slot).toBe(before[slot]);
    });
});

// fb2：首頁窄縫（120px）重排。頁籤豎排、一列一個；縱向放不下全名時（按測量，不按斷點）縮成一個字，全名留在
// title / aria-label；導航區與工具格互不重疊，整體在播放條安全區之上。
// fb2 第二輪：「書庫」是頁頭最上面一行小字。縮減順序（都按測量）：先隱藏標題（視覺隱藏，讀屏仍有）→ 再縮頁籤
// → 再不夠導航區內部滾動。大高度：標題 + 全名；中等：無標題 + 全名；小：無標題 + 一個字。
// 第三輪：摺疊按鈕單獨一行，在標題之下、頁籤列之上，三級下都看得見、點得到。
// fb3：工具格固定四格（搜尋、設定、佇列、「⋯」；探針沒有佇列入口，只有三格），其餘（本頁籤的管理隱藏、目錄…，
// app 級的回到播放頁…）在「⋯」裡，本頁籤的在前、分隔線、app 級的在後。中段（二級切換、賬戶入口、狀態）在頁頭與
// 工具格之間豎直居中；二級切換只有啟用項有豎排文字，short 時與頁籤一起縮成一個字。書脊上一列圖示，「⋯」先展開縫再開選單。
// fb4：賬戶入口不在中段了——貼在工具格正上方（書脊上是工具列上面的一個圖示）；平臺列表從入口往上彈出、蓋在導航區上，
// 不推擠頁籤、不改變頁籤的縮減級別。中段（二級切換、狀態）在頁頭與賬戶入口（沒有入口時是工具格）之間豎直居中。
test.describe('[bravais-only] the narrow home seam layout', () => {
    type Box = { left: number; top: number; right: number; bottom: number };
    const root = (page: Page) => page.locator('[data-bravais-home-seam]');
    const overlaps = (a: Box, b: Box) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

    /** 窄縫裡各段的矩形、頁籤的文字與全名、工具格的按鈕。 */
    const seamLayout = (page: Page) => page.evaluate(() => {
        const box = (element: Element | null) => {
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        };
        const root = document.querySelector('[data-bravais-home-seam]')!;
        const body = root.closest('.bravais-seam-body')!;
        const bodyRect = body.getBoundingClientRect();
        return {
            seam: box(document.querySelector('[data-bravais-seam]')),
            safeBottom: bodyRect.bottom - parseFloat(getComputedStyle(body).paddingBottom),
            nav: box(root.querySelector('.bravais-seam-home-nav')),
            overflowing: root.querySelector('.bravais-seam-home-nav')!.classList.contains('is-overflowing'),
            head: box(root.querySelector('.bravais-seam-home-nav .bravais-seam-home-head')),
            middle: box(root.querySelector('[data-bravais-home-body]')),
            // fb11：中段底部的直達入口（入口挪進選單或沒有入口時沒有）：從看得見的第一樣（分隔線或入口）量到入口底邊。
            jumps: (() => {
                const wrap = root.querySelector('[data-bravais-home-jumps] .bravais-seam-shortcuts-wrap');
                if (!wrap) return null;
                const first = box(wrap.firstElementChild)!;
                return { ...box(wrap)!, top: first.top };
            })(),
            dock: box(root.querySelector('.bravais-seam-dock')),
            account: box(root.querySelector(':scope > [data-bravais-account-slot]')),
            accountInMiddle: root.querySelector('[data-bravais-home-body] [data-bravais-account-slot]') !== null,
            fit: root.getAttribute('data-bravais-home-fit'),
            title: (() => {
                const title = root.querySelector<HTMLElement>('[data-bravais-home-title]')!;
                const rect = title.getBoundingClientRect();
                return { state: title.dataset.bravaisHomeTitle, text: title.textContent, width: rect.width, height: rect.height, bottom: rect.bottom };
            })(),
            tablistName: root.querySelector('.bravais-seam-tabs[role="tablist"]')?.getAttribute('aria-label') ?? null,
            fold: box(root.querySelector('[data-bravais-seam-action="hide"]')),
            tabsBox: box(root.querySelector('.bravais-seam-tabs[role="tablist"]')),
            tabs: [...root.querySelectorAll<HTMLElement>('[data-bravais-tab]')].map(tab => ({
                key: tab.dataset.bravaisTab!,
                text: tab.textContent,
                name: tab.getAttribute('aria-label') ?? tab.textContent,
                title: tab.title,
                short: tab.dataset.bravaisTabShort === 'true',
                writingMode: getComputedStyle(tab).writingMode,
            })),
            sections: [...root.querySelectorAll<HTMLElement>('[data-bravais-section]')].map(section => {
                const label = section.querySelector<HTMLElement>('.is-label');
                return {
                    name: section.getAttribute('aria-label'),
                    active: section.getAttribute('aria-selected') === 'true',
                    label: label?.textContent ?? null,
                    writingMode: label ? getComputedStyle(label).writingMode : null,
                    icon: section.querySelector('svg') !== null,
                    ...box(section)!,
                };
            }),
            tools: [...root.querySelectorAll<HTMLElement>('.bravais-seam-tools [data-bravais-seam-action]')].map(tool => ({
                id: tool.dataset.bravaisSeamAction!,
                ...box(tool)!,
            })),
        };
    });

    /** 選單裡的東西（按鈕的 id，分隔線記作 rule）。 */
    const menuItems = (page: Page) => seam(page).locator('[data-bravais-seam-menu] > *').evaluateAll(elements => elements.map(
        element => (element as HTMLElement).dataset.bravaisSeamAction ?? (element.getAttribute('role') === 'separator' ? 'rule' : '?'),
    ));

    const expectTidy = async (page: Page, width = 120) => {
        // 縫開到目標寬度（開合補間放完）再量。
        await expect.poll(async () => Math.round((await seam(page).boundingBox())?.width ?? 0)).toBe(width);
        const toolSize = width === 120 ? 40 : 36;
        // 縫裡的過渡（整條翻、中段翻）放完再量（設計稿 §7「縫內的過渡」：過渡中的元素掛 data-bravais-seam-flip）。
        await expect(seam(page).locator('[data-bravais-seam-flip]')).toHaveCount(0);
        // 內容翻轉（換成書脊 / 窄縫那一套）放完：工具按鈕回到原尺寸。
        await expect.poll(async () => (await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action]').first().boundingBox())?.width ?? 0)
            .toBeGreaterThanOrEqual(toolSize - 0.5);
        const layout = await seamLayout(page);
        // fb4：賬戶入口不在中段，在工具格正上方（與工具格之間只留一小段，書脊上 6px、窄縫 8px）。
        expect(layout.accountInMiddle).toBe(false);
        const account = layout.account;
        if (account) {
            const gap = layout.dock!.top - account.bottom;
            expect(gap).toBeGreaterThanOrEqual(4);
            expect(gap).toBeLessThanOrEqual(10);
            expect(overlaps(layout.nav!, account)).toBe(false);
        }
        const lower = account ?? layout.dock!;
        const parts = [layout.head!, layout.middle!, ...(account ? [account] : []), layout.dock!];
        if (!layout.overflowing) {
            for (let i = 0; i < parts.length; i += 1) {
                for (let j = i + 1; j < parts.length; j += 1) expect(overlaps(parts[i], parts[j])).toBe(false);
            }
            // 中段在頁頭與下面那一段（賬戶入口，沒有時是工具格）之間豎直居中（上下留白相等），不貼著頁籤。
            // fb11：直達入口貼在中段底部（離下面那一段一個段間距），中段內層在頁頭與入口之間居中。
            const jumps = layout.jumps;
            if (jumps) {
                expect(jumps.bottom).toBeLessThanOrEqual(lower.top - 10);
                expect(jumps.top).toBeGreaterThanOrEqual(layout.middle!.bottom - 0.5);
            }
            const above = layout.middle!.top - layout.head!.bottom;
            const below = (jumps?.top ?? lower.top) - layout.middle!.bottom;
            expect(above).toBeGreaterThanOrEqual(10);
            expect(Math.abs(above - below)).toBeLessThanOrEqual(2);
        }
        expect(overlaps(layout.nav!, layout.dock!)).toBe(false);
        for (const tool of layout.tools) {
            expect(tool.right - tool.left).toBeGreaterThanOrEqual(toolSize - 0.5);
            // fb11：舞臺入口（舞臺開著時）單獨一行，寬同兩格。
            expect(tool.bottom - tool.top).toBeGreaterThanOrEqual(toolSize - 0.5);
            expect(tool.left).toBeGreaterThanOrEqual(layout.seam!.left);
            expect(tool.right).toBeLessThanOrEqual(layout.seam!.right);
        }
        for (let i = 0; i < layout.tools.length; i += 1) {
            for (let j = i + 1; j < layout.tools.length; j += 1) expect(overlaps(layout.tools[i], layout.tools[j])).toBe(false);
        }
        expect(layout.dock!.bottom).toBeLessThanOrEqual(layout.safeBottom + 0.5);
        // 摺疊按鈕單獨一行：在標題之下（標題顯示時）、頁籤列之上，不與頁籤並排；任何一級都看得見。
        const fold = layout.fold!;
        expect(fold.bottom - fold.top).toBeGreaterThan(20);
        expect(fold.bottom).toBeLessThanOrEqual(layout.tabsBox!.top + 0.5);
        if (layout.title.state === 'shown') expect(fold.top).toBeGreaterThanOrEqual(layout.title.bottom - 0.5);
        await expect(seam(page).locator('[data-bravais-home-seam] [data-bravais-seam-action="hide"]')).toBeVisible();
        return layout;
    };

    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    /** 改視窗大小，等兩幀（ResizeObserver 量完、React 提交）。 */
    const resize = async (page: Page, height: number, width: number = BRAVAIS_NARROW_SEAM_VIEWPORT.width) => {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };

    test('the title goes first, then the tabs shrink to one letter, and the tools never crowd', async ({ page }) => {
        // 1440×1100：標題 + 全名。
        let layout = await expectTidy(page);
        expect(layout.fit).toBe('titled');
        expect(layout.title).toMatchObject({ state: 'shown', text: 'Library' });
        expect(layout.title.height).toBeGreaterThan(10);
        // 標題是橫排的一行小字，不再與頁籤列並排佔一大塊。
        expect(layout.title.height).toBeLessThan(30);
        // 一級那一排是組：Folia、當前線上音源（名字是音源的名字）、本地、Navidrome。
        expect(layout.tabs.map(tab => tab.key)).toEqual(['folia', 'online', 'local', 'navidrome']);
        expect(layout.tabs.every(tab => !tab.short && tab.writingMode === 'vertical-rl' && tab.text === tab.title)).toBe(true);
        expect(layout.tabs.map(tab => tab.name)).toEqual(['Folia', PROBE_PROVIDER_A, 'Folder', 'Navi']);
        // 線上組的頁是中段的二級切換：歌單（啟用，帶文字）、電臺、專輯。
        expect(layout.sections.map(entry => [entry.name, entry.active, entry.label])).toEqual([
            ['Playlists', true, 'Playlists'],
            ['Radio', false, null],
            ['Albums', false, null],
        ]);
        // 工具格固定的幾格（探針沒有佇列入口）；本頁籤的與 app 級的入口都在「⋯」裡，本頁籤的在前、分隔線、app 級的在後。
        expect(layout.tools.map(tool => tool.id)).toEqual(['search', 'settings', 'more']);
        // 「回到播放頁」只在有當前歌曲時出現（與左上角返回同一個判斷，selectBravaisHasCurrentSong）：探針起始沒有歌。
        await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]').click();
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toBeVisible();
        expect(await menuItems(page)).toEqual(['filter', 'finite-wall', 'manage-hidden']);
        await page.keyboard.press('Escape');
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toHaveCount(0);
        await page.evaluate(() => window.__homeProbe!.setNowPlaying('online:probe:loaded', false));
        await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]').click();
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toBeVisible();
        expect(await menuItems(page)).toEqual(['filter', 'finite-wall', 'manage-hidden', 'rule', 'player']);
        await page.keyboard.press('Escape');
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toHaveCount(0);

        // 一路往下壓視窗高度：級別只按 titled → untitled → short 的順序走，三級都出現過。
        const order = ['titled', 'untitled', 'short'];
        const firstAt = new Map<string, number>();
        let previous = 0;
        for (let height = 1100; height >= 480; height -= 10) {
            await resize(page, height);
            const fit = await root(page).getAttribute('data-bravais-home-fit');
            const rank = order.indexOf(fit ?? '');
            expect(rank).toBeGreaterThanOrEqual(previous);
            previous = rank;
            if (!firstAt.has(fit!)) firstAt.set(fit!, height);
        }
        expect([...firstAt.keys()]).toEqual(order);

        // 中等高度：無標題 + 全名。標題視覺隱藏，可訪問名還在（標題文字與頁籤列的 aria-label）。
        await resize(page, firstAt.get('untitled')!);
        layout = await expectTidy(page);
        expect(layout.fit).toBe('untitled');
        expect(layout.title).toMatchObject({ state: 'hidden', text: 'Library' });
        expect(layout.title.width).toBeLessThanOrEqual(1);
        expect(layout.tablistName).toBe('Library');
        expect(layout.tabs.every(tab => !tab.short && tab.text === tab.title)).toBe(true);

        // 小高度：無標題 + 一個字，全名留在 aria-label / title。
        await resize(page, firstAt.get('short')!);
        layout = await expectTidy(page);
        expect(layout.fit).toBe('short');
        expect(layout.title.state).toBe('hidden');
        expect(layout.tabs.map(tab => [tab.text, tab.name, tab.title])).toEqual([
            // 一級是組。首字撞了的（Folia / Folder）各取兩個字：首字加第一個分得開的字（前三個字母相同 → Fi / Fd）。
            ['Fi', 'Folia', 'Folia'],
            ['P', PROBE_PROVIDER_A, PROBE_PROVIDER_A],
            ['Fd', 'Folder', 'Folder'],
            ['N', 'Navi', 'Navi'],
        ]);
        // 本地頁籤：二級切換在中段，啟用項的文字與頁籤同級退讓（short 時也是一個字）。
        await resize(page, 560);
        await seam(page).getByRole('tab', { name: 'Folder' }).click();
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:local');
        await settled(page);
        layout = await expectTidy(page);
        const active = layout.sections.find(entry => entry.active)!;
        expect(active.name).toBe('Folders');
        expect(active.label).toBe(layout.fit === 'short' ? 'F' : 'Folders');

        // 再拉高：回到全名。方案 C：本地頁籤的工具格上面多了本頁一組（目錄、匯入……）。兩級頁籤之後一級只有四個組、
        // 本地只剩三行、本頁一組少了匯入歌單檔案，1100 高時標題也放得下了（原先五個頁籤 + 四行時標題要讓出來）。
        await resize(page, 1100);
        await expect(root(page)).toHaveAttribute('data-bravais-home-fit', 'titled');
        await expect(seam(page).locator('[data-bravais-tab][data-bravais-tab-short]')).toHaveCount(0);
        await expectTidy(page);

        // 三級下摺疊按鈕都能點：小高度（標題隱藏、頁籤一個字）點它，縫折起來。
        // firstAt 是線上組那一頁量的；現在停在本地頁籤（三行，比線上頁松），同一高度不一定到 short，壓到最小的 480。
        await resize(page, 480);
        await expect(root(page)).toHaveAttribute('data-bravais-home-fit', 'short');
        await seam(page).locator('[data-bravais-home-seam] [data-bravais-seam-action="hide"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-level', 'hidden');
    });

    test('the local rows sit centred between the tabs and the tools: one vertical label on the active row, icons on the rest', async ({ page }) => {
        await showLocal(page);
        const layout = await expectTidy(page);
        expect(layout.fit).toBe('titled');
        // 本地歌單並進了 Folia：本地只剩三行。
        expect(layout.sections.map(entry => [entry.name, entry.active, entry.label])).toEqual([
            ['Folders', true, 'Folders'],
            ['Albums', false, null],
            ['Artists', false, null],
        ]);
        expect(layout.sections.every(entry => entry.icon)).toBe(true);
        expect(layout.sections.find(entry => entry.active)!.writingMode).toBe('vertical-rl');
        // 縱向一項一行：同一列、自上而下。
        for (let i = 1; i < layout.sections.length; i += 1) {
            expect(layout.sections[i].top).toBeGreaterThanOrEqual(layout.sections[i - 1].bottom - 0.5);
            expect(Math.abs((layout.sections[i].left + layout.sections[i].right) - (layout.sections[0].left + layout.sections[0].right))).toBeLessThanOrEqual(2);
        }
        // 方案 C：本地頁籤的目錄、匯入資料夾、重新整理在工具格上面的本頁一組裡（按優先順序；匯入歌單檔案搬去了 Folia 頁），目錄是開關；
        // 「⋯」裡只剩本頁的其餘項，分隔線後是 app 級的（有當前歌曲才有「回到播放頁」）。
        const pageTools = seam(page).locator('[data-bravais-page-tools] > *');
        await expect.poll(() => pageTools.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-bravais-seam-action'))))
            .toEqual(['directory', 'home-import-folder', 'home-refresh-folders']);
        await expect(seam(page).locator('[data-bravais-page-tools] [data-bravais-seam-action="directory"]')).toHaveAttribute('aria-pressed', 'false');
        await page.evaluate(() => window.__homeProbe!.setNowPlaying('online:probe:loaded', false));
        await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]').click();
        const items = await menuItems(page);
        expect(items).not.toContain('directory');
        expect(items).not.toContain('home-import-folder');
        expect(items.slice(items.indexOf('rule'))).toEqual(['rule', 'player']);
    });

    test('on the spine the tools are one column, and the more button opens the narrow seam with its menu', async ({ page }) => {
        await resize(page, 900, 820);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        const layout = await expectTidy(page, 64);
        expect(layout.tools.map(tool => tool.id)).toEqual(['search', 'settings', 'more']);
        expect(new Set(layout.tools.map(tool => Math.round(tool.left))).size).toBe(1);

        await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect.poll(async () => Math.round((await seam(page).boundingBox())?.width ?? 0)).toBe(120);
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toBeVisible();
        expect(await menuItems(page)).toEqual(['filter', 'finite-wall', 'manage-hidden']);
        await page.keyboard.press('Escape');
        await expect(seam(page).locator('[data-bravais-seam-menu]')).toHaveCount(0);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
    });

    // 賬戶入口貼在工具格正上方；點它開啟共用的登入視窗（src/components/login/loginWindowStore.ts）。視窗本身掛在
    // App 最外層（LoginHost），探針頁沒有掛它，所以讀視窗的開關：開沒開、開在哪個平臺上。
    const headSnapshot = (page: Page) => root(page).evaluate(element => ({
        fit: element.getAttribute('data-bravais-home-fit'),
        tabs: [...element.querySelectorAll<HTMLElement>('[data-bravais-tab]')].map(tab => {
            const rect = tab.getBoundingClientRect();
            return [tab.textContent, Math.round(rect.top), Math.round(rect.height)];
        }),
    }));
    const loginWindow = (page: Page) => page.evaluate(async () => {
        const modulePath = '/src/components/login/loginWindowStore.ts';
        const { useLoginWindowStore } = await import(/* @vite-ignore */ modulePath);
        const { isOpen, providerId } = useLoginWindowStore.getState();
        return { isOpen, providerId };
    });

    test('typing on the home spine opens the narrow seam for the page filter and folds back once the input ends', async ({ page }) => {
        await resize(page, 900, 820);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('o');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam-level', 'spine');
        const input = seam(page).locator('[data-bravais-filter-input]');
        await expect(input).toBeFocused();
        await page.keyboard.type('wned');
        await expect(input).toHaveValue('owned');
        // ↓ 交給牆：輸入結束，縮回書脊；書脊上是強調色的過濾圖示。
        await page.keyboard.press('ArrowDown');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await expect(seam(page).locator('[data-bravais-seam-action="filter"]')).toBeVisible();
        await seam(page).locator('[data-bravais-seam-action="filter"]').click();
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home');
        await expect(input).toBeFocused();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await expect(seam(page).locator('[data-bravais-seam-action="filter"]')).toHaveCount(0);
    });

    test('the account entry sits right above the tools and opens the login window on the current platform without changing the tab fit', async ({ page }) => {
        const layout = await expectTidy(page);
        expect(layout.account).not.toBeNull();
        const before = await headSnapshot(page);
        expect(before.fit).toBe('titled');
        expect(await loginWindow(page)).toEqual({ isOpen: false, providerId: null });

        await seam(page).locator('[data-bravais-account-toggle="strip"]').click();
        await expect.poll(() => loginWindow(page)).toEqual({ isOpen: true, providerId: PROBE_PROVIDER_A });
        expect(await headSnapshot(page)).toEqual(before);
        await expectTidy(page);
    });

    test('on the spine the account icon sits above the tools and opens the login window', async ({ page }) => {
        await resize(page, 900, 820);
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        const layout = await expectTidy(page, 64);
        expect(layout.account).not.toBeNull();
        await expect(seam(page).locator('[data-bravais-account-slot] [data-bravais-account-toggle="compact"]')).toBeVisible();

        await seam(page).locator('[data-bravais-account-toggle="compact"]').click();
        await expect.poll(() => loginWindow(page)).toEqual({ isOpen: true, providerId: PROBE_PROVIDER_A });
    });
    // fb8（使用者實測）：「⋯」選單蓋住後面的賬戶入口（不透明底，層級在賬戶位之上）。
    test('the more menu is opaque and covers the account entry', async ({ page }) => {
        await expectTidy(page);
        const toggle = seam(page).locator('[data-bravais-account-toggle="strip"]');
        const more = seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]');
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        await more.click();
        await expect(menu).toBeVisible();
        await expect.poll(() => menu.evaluate(node => Number(getComputedStyle(node).opacity))).toBe(1);
        // 底色不透明（alpha = 1），選單比工具格兩側各寬一些、仍在縫裡。
        const background = await menu.evaluate(node => getComputedStyle(node).backgroundColor);
        const alpha = /rgba?\(([^)]+)\)/.exec(background)?.[1].split(/[ ,/]+/).filter(Boolean)[3];
        expect(alpha === undefined || Number(alpha) === 1).toBe(true);
        const menuBox = (await menu.boundingBox())!;
        const dockBox = (await root(page).locator('.bravais-seam-dock').boundingBox())!;
        const seamBox = (await seam(page).boundingBox())!;
        expect(menuBox.width).toBeGreaterThan(dockBox.width);
        expect(menuBox.x).toBeGreaterThanOrEqual(seamBox.x - 0.5);
        expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(seamBox.x + seamBox.width + 0.5);
        // 選單與賬戶入口重疊的地方，最上面的是選單（入口不透出來）。
        const toggleBox = (await toggle.boundingBox())!;
        const probe = { x: toggleBox.x + toggleBox.width / 2, y: Math.max(toggleBox.y, menuBox.y) + 4 };
        expect(probe.y).toBeLessThan(menuBox.y + menuBox.height);
        expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-bravais-seam-menu]') !== null, probe)).toBe(true);
        // 常見的中文項一行；用例跑英文，「Filter this page」這類長項在窄縫的選單裡折成兩行（設計稿 fb3），不超過兩行。
        const heights = await menu.locator('button').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().height));
        expect(Math.max(...heights)).toBeLessThanOrEqual(Math.min(...heights) * 2);

    });

    // fb8：入口是 grid 切換器的樣子——頭像 / 平臺徽章 + 名字，不寫賬戶狀態（狀態在可訪問名與 title 裡）。
    test('the signed-in entry shows the avatar and the nickname, falling back to the platform badge', async ({ page }) => {
        await expectTidy(page);
        const toggle = seam(page).locator('[data-bravais-account-toggle="strip"]');
        const nickname = homeUserName(PROBE_PROVIDER_A);
        await expect(toggle.locator('[data-bravais-account-avatar="badge"]')).toBeVisible();
        await expect(toggle).toHaveText(new RegExp(`${nickname}$`));
        await expect(toggle.locator('.is-name')).toHaveText(nickname);
        await expect(toggle).toHaveAccessibleName(`Switch online music provider · ${PROBE_PROVIDER_A} · ${nickname}`);
        await expect(toggle).toHaveAttribute('title', `Switch online music provider · ${PROBE_PROVIDER_A} · ${nickname}`);

        await page.evaluate(async ({ providerId }) => {
            const modulePath = '/src/stores/useOnlineProviderAccountStore.ts';
            const { useOnlineProviderAccountStore } = await import(/* @vite-ignore */ modulePath);
            const store = useOnlineProviderAccountStore.getState();
            const avatar = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#f59e0b"/></svg>')}`;
            store.updateAccount(providerId, { user: { ...store.accounts[providerId].user, avatarUrl: avatar } });
        }, { providerId: PROBE_PROVIDER_A });
        const image = toggle.locator('img[data-bravais-account-avatar="image"]');
        await expect(image).toBeVisible();
        await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        await expect(toggle.locator('[data-bravais-account-avatar="badge"]')).toHaveCount(0);
        await expect(toggle.locator('.is-name')).toHaveText(nickname);
    });

    test('the collection more menu is opaque too', async ({ page }) => {
        await card(page, 'card:playlist:owned').locator('article').dispatchEvent('click');
        await settled(page);
        const more = seam(page).locator('.bravais-seam-actions [data-bravais-seam-action="more"]');
        await more.click();
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        await expect(menu).toBeVisible();
        const background = await menu.evaluate(node => getComputedStyle(node).backgroundColor);
        const alpha = /rgba?\(([^)]+)\)/.exec(background)?.[1].split(/[ ,/]+/).filter(Boolean)[3];
        expect(alpha === undefined || Number(alpha) === 1).toBe(true);
        expect(await menu.evaluate(node => getComputedStyle(node).boxShadow)).not.toBe('none');
    });
    // fb8：「⋯」裡的「回到播放頁」與左上角返回同一個判斷——沒有當前歌曲時不顯示（點了會進空的播放頁），有了才出現、點了回播放頁。
    test('the more menu offers back to the player only while a song is loaded', async ({ page }) => {
        const more = seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]');
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        const player = menu.locator('[data-bravais-seam-action="player"]');
        await more.click();
        await expect(menu).toBeVisible();
        await expect(player).toHaveCount(0);
        await expect(menu.locator('[role="separator"]')).toHaveCount(0);
        // 選單開著時歌載入進來：那一項（與分隔線）出現。
        await page.evaluate(() => window.__homeProbe!.setNowPlaying('online:probe:loaded', false));
        await expect(player).toBeVisible();
        await expect(player).toHaveText('Back to the player');
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await player.click();
        await expect.poll(() => calls(page, 'backToPlayer')).toHaveLength(1);
        // 歌沒了：又不顯示。
        await page.evaluate(() => window.__homeProbe!.setNowPlaying(null));
        await more.click();
        await expect(menu).toBeVisible();
        await expect(player).toHaveCount(0);
    });

    // fb11：舞臺模式開著時（宿主給了 onOpenStagePlayer 且 stageEnabled）舞臺入口單獨佔工具格最上面一行（窄縫裡圖示 +
    // 短名，寬同兩格；書脊上一列最上面的一個圖示），不再在「⋯」裡；舞臺關著時工具格與選單都與原來一樣。
    test('with the stage on its entry gets a row of its own in the tools; with it off the tools and the menu are as before', async ({ page }) => {
        const tools = () => seam(page).locator('.bravais-seam-tools [data-bravais-seam-action]').evaluateAll(elements => elements.map(
            element => (element as HTMLElement).dataset.bravaisSeamAction,
        ));
        const more = seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]');
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        const stageTool = seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="stage"]');
        // 舞臺關著：工具格搜尋、設定（探針沒有佇列）、「⋯」；選單裡也沒有舞臺。
        expect(await tools()).toEqual(['search', 'settings', 'more']);
        await more.click();
        await expect(menu).toBeVisible();
        await expect(menu.locator('[data-bravais-seam-action="stage"]')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);

        await page.evaluate(() => window.__homeProbe!.setStage({ enabled: true }));
        await expect.poll(tools).toEqual(['stage', 'search', 'settings', 'more']);
        await expect(stageTool).toHaveAccessibleName('Stage player');
        await expect(stageTool).toHaveText('Stage');
        await expect(stageTool).toHaveAttribute('data-stage-active', 'false');
        // 一整行：寬同兩格，在其餘工具上面。
        const wide = (await stageTool.boundingBox())!;
        const search = (await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="search"]').boundingBox())!;
        const settings = (await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="settings"]').boundingBox())!;
        expect(wide.y + wide.height).toBeLessThanOrEqual(search.y + 0.5);
        expect(Math.abs(wide.x - search.x)).toBeLessThan(1);
        expect(Math.abs((wide.x + wide.width) - (settings.x + settings.width))).toBeLessThan(1);
        // 選單裡沒有它。
        await more.click();
        await expect(menu).toBeVisible();
        await expect(menu.locator('[data-bravais-seam-action="stage"]')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await stageTool.click();
        await expect.poll(() => calls(page, 'openStagePlayer')).toHaveLength(1);
        // 正在用舞臺播放：與 grid 一樣只標 data-stage-active，不是按下態。
        await page.evaluate(() => window.__homeProbe!.setStage({ enabled: true, active: true }));
        await expect(stageTool).toHaveAttribute('data-stage-active', 'true');
        await expect(stageTool).not.toHaveAttribute('aria-pressed', /.*/);

        // 書脊：一列，舞臺入口在最上面，只有圖示。
        await page.setViewportSize({ width: 820, height: 900 });
        await expect(seam(page)).toHaveAttribute('data-bravais-seam', 'home-spine');
        await expect.poll(async () => Math.round((await seam(page).boundingBox())?.width ?? 0)).toBe(64);
        await expect.poll(tools).toEqual(['stage', 'search', 'settings', 'more']);
        await expect(stageTool).toHaveText('');
        await expect.poll(async () => Math.round((await stageTool.boundingBox())?.width ?? 0)).toBe(36);

        // 舞臺關掉：回到原來的樣子。
        await page.evaluate(() => window.__homeProbe!.setStage({ enabled: false }));
        await expect.poll(tools).toEqual(['search', 'settings', 'more']);
    });
});
