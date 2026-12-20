import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';

// test/component/foliumHomeTabs.spec.ts
// Real Home adapters in both suites: owned page lifecycle, full-size layout, and ShadowRoot input isolation.
// 另外：頁頭原生頁籤走首頁 surface 的頁籤控制程式碼（Bravais 收起搜尋框）、集合 / 目錄圖開著時開啟的頁面畫在最上面、
// 頁內 Tab 只在越過首尾時才繞回。
// 再有：頁面開著時顯式開啟集合會關掉頁面、頁面不從別的接管鍵盤的窗口裡搶焦點、Bravais 的 F6 在頁面裡接著迴圈、
// TUI 下命令面板重選當前頁籤也能關掉頁面。
// 首頁兩級頁籤之後：兩級頁籤的 suite（網格、Bravais）裡，模組頁面的頁頭列的是一級的組（data-home-group：Folia、當前線上
// 音源、本地、Navidrome），點一個組去它記住的那一頁；Bravais 縫裡一級那一排同樣是組（data-bravais-tab）。Tab / F6 仍按
// 「頁」一個個輪，第一頁是 Folia。

type HomeTabWindow = Window & {
    __homeTabTest: { mounts: number; cleanups: number; unregister: () => void };
};

/** Bravais 首頁縫裡的全域性搜尋框開沒開；open 給了就先把它設成這個值。 */
const bravaisSearchOpen = (page: Page, open?: boolean) => page.evaluate(async value => {
    const storePath = '/src/library/suites/bravais/bravaisHomeUiStore.ts';
    const { setBravaisSearchOpen, useBravaisHomeUiStore } = await import(storePath);
    if (value !== undefined) setBravaisSearchOpen(value);
    return useBravaisHomeUiStore.getState().searchOpen as boolean;
}, open);

/** 與 ui.openHomeTab 一樣從模組那邊開啟頁面（不經首頁上的入口）。 */
const openPageFromMod = (page: Page, id = 'home-test:messages') => page.evaluate(async value => {
    const registryPath = '/src/mods/folium/registries/homeTabs.ts';
    const { selectFoliumHomeTab } = await import(registryPath);
    return selectFoliumHomeTab(value) as boolean;
}, id);

/** 第二個模組頁面（同一個模組；id 排在 messages 後面）。 */
const registerSecondPage = (page: Page) => page.evaluate(async () => {
    const registryPath = '/src/mods/folium/registries/homeTabs.ts';
    const { homeTabsRegistry } = await import(registryPath);
    homeTabsRegistry.register('home-test', {
        id: 'notes', label: { en: 'Home Notes' },
        mount(container: HTMLElement) {
            const heading = document.createElement('h2'); heading.textContent = 'Owned notes page';
            container.append(heading);
        },
    });
});

async function registerPage(page: Page) {
    await page.evaluate(async () => {
        const registryPath = '/src/mods/folium/registries/homeTabs.ts';
        const { homeTabsRegistry } = await import(registryPath);
        const state = { mounts: 0, cleanups: 0, unregister: () => {} };
        (window as unknown as HomeTabWindow).__homeTabTest = state;
        state.unregister = homeTabsRegistry.register('home-test', {
            id: 'messages', label: { en: 'Home Messages', 'zh-CN': '首页私信' },
            mount(container: HTMLElement) {
                state.mounts++;
                const heading = document.createElement('h2'); heading.textContent = 'Owned message page';
                const input = document.createElement('textarea'); input.setAttribute('aria-label', 'Message draft');
                const button = document.createElement('button'); button.textContent = 'Draft action';
                container.style.display = 'grid'; container.style.gridTemplateColumns = '240px 1fr';
                container.append(heading, input, button);
                return () => { state.cleanups++; };
            },
        }).unregister;
    });
}

for (const suite of ['grid', 'bravais'] as const) {
    test(`${suite}: contributed navigation opens a full page, isolates input, and returns to native tabs`, async ({ mount, page }) => {
        await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
        await mount('homeBehavior');
        await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
        await page.evaluate(value => window.__homeProbe!.setSuite(value), suite);
        await registerPage(page);
        const nativeRoot = suite === 'grid' ? page.locator('[data-ponder-page-scope="grid-page"]') : page.locator('[data-bravais-seam]');
        const entry = suite === 'grid' ? nativeRoot.getByRole('button', { name: 'Home Messages', exact: true })
            : nativeRoot.locator('[data-bravais-tab="home-test:messages"]');
        await entry.click();
        const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
        await expect(homePage.getByText('Owned message page')).toBeVisible();
        const host = homePage.locator('[data-folium-kind="home-tab"]');
        const box = (await host.boundingBox())!;
        expect(box.width).toBeGreaterThan(1000);
        expect(box.height).toBeGreaterThan(800);
        // 桌面版自繪標題欄的拖拽區佔視窗最上面 32px（AppShell 的 h-8）：返回按鈕與頁籤整塊都要在它下面才點得到。
        for (const control of [homePage.getByRole('button', { name: 'Back to library' }), homePage.getByRole('navigation')]) {
            expect((await control.boundingBox())!.y).toBeGreaterThanOrEqual(32);
        }
        const nativeTab = await page.evaluate(() => window.__homeProbe!.tab());
        const draft = homePage.getByRole('textbox', { name: 'Message draft' });
        await draft.fill('Hello ');
        await draft.press('End');
        await page.keyboard.type('world');
        await draft.press('Enter');
        await page.keyboard.type('Second line');
        await expect(draft).toHaveValue('Hello world\nSecond line');
        await draft.press('Control+Enter');
        await draft.press('Tab');
        await expect(homePage.getByRole('button', { name: 'Draft action' })).toBeFocused();
        expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe(nativeTab);
        await expect(homePage).toBeVisible();
        // Native navigation still wins when it reselects the same source tab.
        // 首頁 surface 掛著：命令交給它的頁籤控制程式碼，宿主那一支（selectHomeViewTab）不該被用到。
        await page.evaluate(async key => {
            const factoryPath = '/src/components/command-palette/commandFactories.ts';
            const { createHomeTabCommand } = await import(factoryPath);
            createHomeTabCommand(key, '', '', []).execute('', { navigation: {
                selectHomeViewTab: () => { throw new Error('the mounted home surface should take the tab'); },
                navigateToHome: () => {},
            } });
        }, nativeTab);
        await expect(homePage).toHaveCount(0);
        await entry.click();
        await expect(homePage.getByText('Owned message page')).toBeVisible();
        // 頁頭的原生頁籤走首頁 surface 的頁籤控制程式碼，而不是直接寫 homeViewTab：Bravais 選頁籤時收起縫裡的搜尋框，
        // 這一步不能被繞過（直接寫 homeViewTab 時搜尋框會一直開著）。
        // 兩級頁籤的首頁，頁頭列的是一級的組：四個組都在，點「本地」去它那一頁。
        await expect(homePage.getByRole('navigation').locator('[data-home-group]')).toHaveCount(4);
        expect(await homePage.getByRole('navigation').locator('[data-home-group]').evaluateAll(
            buttons => buttons.map(button => (button as HTMLElement).dataset.homeGroup),
        )).toEqual(['folia', 'online', 'local', 'navidrome']);
        if (suite === 'bravais') expect(await bravaisSearchOpen(page, true)).toBe(true);
        await homePage.locator('[data-home-group="local"]').click();
        await expect(homePage).toHaveCount(0);
        expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('local');
        if (suite === 'bravais') expect(await bravaisSearchOpen(page)).toBe(false);
        expect(await page.evaluate(() => {
            const state = (window as unknown as HomeTabWindow).__homeTabTest;
            return state.mounts === state.cleanups;
        })).toBe(true);
    });
}

test('Grid Tab and Shift+Tab reach contributed pages and then leave native cycling for page focus', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await registerPage(page);
    const nativeRoot = page.locator('[data-ponder-page-scope="grid-page"]');
    // 歌單是線上組的二級頁籤（頂部膠囊正下方的小膠囊裡，role=tab）；點它只是把焦點放進原生首頁。
    await nativeRoot.getByRole('tab', { name: 'Playlists', exact: true }).click();
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('playlist');
    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    for (let step = 0; step < 8 && await homePage.count() === 0; step++) await page.keyboard.press('Tab');
    await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
    const nativeTab = await page.evaluate(() => window.__homeProbe!.tab());
    await page.keyboard.press('Tab');
    await expect(homePage.getByRole('textbox', { name: 'Message draft' })).toBeFocused();
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe(nativeTab);
    // 頁頭列的是一級的組。回到第一頁（Folia），Shift+Tab 從第一頁繞到排在最後的模組頁面。
    await homePage.locator('[data-home-group="folia"]').click();
    await expect(homePage).toHaveCount(0);
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('folia');
    await page.keyboard.press('Shift+Tab');
    await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('folia');
});

test('page focus wraps inside the page through the ShadowRoot and returns to the opener on close', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await registerPage(page);
    const entry = page.locator('[data-ponder-page-scope="grid-page"]').getByRole('button', { name: 'Home Messages', exact: true });
    await entry.click();
    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    const back = homePage.getByRole('button', { name: 'Back to library' });
    const action = homePage.getByRole('button', { name: 'Draft action' });
    await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
    // 模組 ShadowRoot 裡的最後一個控制元件按 Tab 回到頁頭第一個，頁頭第一個按 Shift+Tab 回到它；焦點不漏到 inert 的原生首頁。
    await action.focus();
    await page.keyboard.press('Tab');
    await expect(back).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(action).toBeFocused();
    // 模組把焦點放在頁面中段 tabindex=-1 的元素上（常見的焦點管理寫法）：Tab 照瀏覽器的順序走到緊隨其後的控制元件，
    // 不跳回頁首；Shift+Tab 也照常回到它前面的頁籤。
    const heading = homePage.getByRole('heading', { name: 'Owned message page' });
    const focusHeading = () => heading.evaluate(element => { (element as HTMLElement).tabIndex = -1; (element as HTMLElement).focus(); });
    await focusHeading();
    await page.keyboard.press('Tab');
    await expect(homePage.getByRole('textbox', { name: 'Message draft' })).toBeFocused();
    await focusHeading();
    await page.keyboard.press('Shift+Tab');
    await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
    await back.click();
    await expect(homePage).toHaveCount(0);
    await expect(entry).toBeFocused();
});

test('grid: a page opened over an open collection or the directory map is drawn on top of it', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await registerPage(page);
    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    const back = homePage.getByRole('button', { name: 'Back to library' });
    // 與 ui.openHomeTab 一樣從模組那邊開啟（不經首頁上的頁籤）：集合 / 目錄圖開著時也能開，它們不會被關掉。
    const openFromMod = () => page.evaluate(async () => {
        const registryPath = '/src/mods/folium/registries/homeTabs.ts';
        const { selectFoliumHomeTab } = await import(registryPath);
        return selectFoliumHomeTab('home-test:messages') as boolean;
    });
    // 頁面是不是畫在最上面。inert 的子樹不參與命中測試（HTML 規範按 pointer-events: none 處理），蓋在頁面上面的
    // 集合層也會被「點穿」、照樣點得到返回按鈕，所以先摘掉原生首頁那一層的 inert 再量，量完放回。
    const pageOnTop = () => back.evaluate(button => {
        const section = button.closest('[data-folium-home-page]')!;
        const layer = section.parentElement!.querySelector<HTMLElement>(':scope > [inert]')!;
        const rect = button.getBoundingClientRect();
        layer.inert = false;
        try {
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return Boolean(hit && section.contains(hit));
        } finally {
            layer.inert = true;
        }
    });

    await expect.poll(() => page.evaluate(() => window.__homeProbe!.open('owned'))).toBe(true);
    const collection = page.locator('[data-library-surface="collection"]');
    await expect(collection).toBeVisible();
    expect(await openFromMod()).toBe(true);
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    expect(await pageOnTop()).toBe(true);
    await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
    await back.click();
    await expect(homePage).toHaveCount(0);
    await expect(collection).toBeVisible();
    expect(await page.evaluate(() => window.__homeProbe!.stack())).toEqual(['Owned Playlist']);

    await page.evaluate(() => window.__homeProbe!.closeCollection());
    await expect(collection).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__homeProbe!.openMap())).toBe(true);
    await expect.poll(() => page.evaluate(() => window.__homeProbe!.isMapOpen())).toBe(true);
    expect(await openFromMod()).toBe(true);
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    expect(await pageOnTop()).toBe(true);
    await back.click();
    await expect(homePage).toHaveCount(0);
    expect(await page.evaluate(() => window.__homeProbe!.isMapOpen())).toBe(true);
});

test('bravais: F6 includes contributed pages and aria-selected follows the open page', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    const stage = page.locator('[data-library-stage="bravais"]');
    const settled = () => expect(stage).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
    await expect(stage).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await settled();
    await registerPage(page);
    const seam = page.locator('[data-bravais-seam]');
    const entry = seam.locator('[data-bravais-tab="home-test:messages"]');
    const selected = seam.locator('[data-bravais-tab][aria-selected="true"]');
    await expect(entry).toHaveAttribute('aria-selected', 'false');
    // 一級那一排是組：歌單頁在線上組裡。
    await expect(seam.locator('[data-bravais-tab="online"]')).toHaveAttribute('aria-selected', 'true');
    await expect(selected).toHaveCount(1);
    // F6 按頁輪，第一頁是 Folia：先到 Folia。
    await seam.locator('[data-bravais-tab="folia"]').click();
    await expect(stage).toHaveAttribute('data-bravais-layer', 'home:folia');
    await settled();
    await expect(seam.locator('[data-bravais-tab="folia"]')).toHaveAttribute('aria-selected', 'true');
    // Shift+F6 from the first native tab wraps to the contributed page at the end of the row.
    await page.keyboard.press('Shift+F6');
    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    await expect(entry).toHaveAttribute('aria-selected', 'true');
    await expect(selected).toHaveCount(1);
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('folia');
    await homePage.getByRole('button', { name: 'Back to library' }).click();
    await expect(homePage).toHaveCount(0);
    await expect(entry).toHaveAttribute('aria-selected', 'false');
    await expect(seam.locator('[data-bravais-tab="folia"]')).toHaveAttribute('aria-selected', 'true');
    await expect(selected).toHaveCount(1);
    // F6 from the last native tab continues into the contributed page as well.
    await seam.locator('[data-bravais-tab="navidrome"]').click();
    await expect(stage).toHaveAttribute('data-bravais-layer', 'home:navidrome');
    await settled();
    await page.keyboard.press('F6');
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    await expect(entry).toHaveAttribute('aria-selected', 'true');
    await expect(seam.locator('[data-bravais-tab="navidrome"]')).toHaveAttribute('aria-selected', 'false');
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('navidrome');

    // 進了頁面之後 F6 接著迴圈：牆的按鍵監聽讓出了，頁面經首頁 surface 的頁籤控制程式碼轉交。
    await registerSecondPage(page);
    const messagesTab = homePage.getByRole('button', { name: 'Home Messages', exact: true });
    const notesPage = page.locator('[data-folium-home-page="home-test:notes"]');
    // 在模組的輸入框裡按的不接（與縫裡的過濾框一樣）。
    await homePage.getByRole('textbox', { name: 'Message draft' }).press('F6');
    await expect(homePage).toBeVisible();
    // 下一個模組頁面：頁面換成它，焦點跟到它的頁簽上。
    await messagesTab.press('F6');
    await expect(notesPage.getByText('Owned notes page')).toBeVisible();
    await expect(notesPage.getByRole('button', { name: 'Home Notes', exact: true })).toBeFocused();
    await expect(seam.locator('[data-bravais-tab="home-test:notes"]')).toHaveAttribute('aria-selected', 'true');
    // 最後一個模組頁面再按 F6：繞回第一個原生頁籤（Folia），頁面關掉。
    await page.keyboard.press('F6');
    await expect(page.locator('[data-folium-home-page]')).toHaveCount(0);
    await expect(seam.locator('[data-bravais-tab="folia"]')).toHaveAttribute('aria-selected', 'true');
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('folia');
    await expect(stage).toHaveAttribute('data-bravais-layer', 'home:folia');
    await settled();
    // Shift+F6 反方向：從第一個原生頁籤繞到最後一個模組頁面，再往前是前一個模組頁面，再往前回到最後一個原生頁籤。
    await page.keyboard.press('Shift+F6');
    await expect(notesPage.getByText('Owned notes page')).toBeVisible();
    await page.keyboard.press('Shift+F6');
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    await page.keyboard.press('Shift+F6');
    await expect(page.locator('[data-folium-home-page]')).toHaveCount(0);
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('navidrome');
});

test('grid: explicitly opening a collection while a page is open closes the page and shows the collection', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await registerPage(page);
    // 主視窗的 bootstrap 裝的規則（探針不經 bootstrap，這裡照樣裝上）。
    await page.evaluate(async () => {
        const dismissalPath = '/src/components/app/home/foliumHomePageDismissal.ts';
        const { installFoliumHomePageDismissal } = await import(dismissalPath);
        installFoliumHomePageDismissal();
    });
    type SavedWindow = Window & { __savedCollection?: unknown };
    const collection = page.locator('[data-library-surface="collection"]');
    // 先照常開啟一次拿到真實的集合描述，再關掉。
    await expect.poll(() => page.evaluate(() => window.__homeProbe!.open('owned'))).toBe(true);
    await expect(collection).toBeVisible();
    await page.evaluate(async () => {
        const storePath = '/src/stores/useCollectionNavigationStore.ts';
        const { useCollectionNavigationStore } = await import(storePath);
        (window as SavedWindow).__savedCollection = useCollectionNavigationStore.getState().snapshot.stack[0];
        useCollectionNavigationStore.getState().clear();
    });
    await expect(collection).toHaveCount(0);

    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    expect(await openPageFromMod(page)).toBe(true);
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    // 與播放頁面板、搜尋結果裡點專輯一樣：navigateToCollection 在導航 store 上開啟一個根集合。
    await page.evaluate(async () => {
        const storePath = '/src/stores/useCollectionNavigationStore.ts';
        const { useCollectionNavigationStore } = await import(storePath);
        useCollectionNavigationStore.getState().openRoot((window as SavedWindow).__savedCollection, 'player');
    });
    await expect(homePage).toHaveCount(0);
    await expect(collection).toBeVisible();
    expect(await collection.evaluate(element => Boolean(element.closest('[inert]')))).toBe(false);
    expect(await page.evaluate(() => window.__homeProbe!.stack())).toEqual(['Owned Playlist']);
});

test('a page opened from inside another keyboard window leaves focus there until that window closes', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await registerPage(page);
    // 設定彈窗的替身：接管鍵盤的視窗，Esc 的監聽掛在 window 的冒泡階段（與 SettingsModal 一樣），收到就關掉自己。
    type EscapeWindow = Window & { __escapes: number };
    await page.evaluate(() => {
        const modal = document.createElement('div');
        modal.id = 'stand-in-settings';
        modal.setAttribute('data-folia-keyboard-window', 'true');
        modal.style.cssText = 'position: fixed; inset: 25%; z-index: 100; background: #222;';
        const run = document.createElement('button');
        run.textContent = 'Run mod command';
        modal.append(run);
        document.body.append(modal);
        (window as unknown as EscapeWindow).__escapes = 0;
        window.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            (window as unknown as EscapeWindow).__escapes++;
            modal.remove();
        });
    });
    const run = page.getByRole('button', { name: 'Run mod command' });
    await run.focus();
    // 彈窗裡執行一個會開啟首頁頁面的模組命令：頁面開在彈窗後面，焦點留在彈窗裡。
    expect(await openPageFromMod(page)).toBe(true);
    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    await expect(run).toBeFocused();
    // Esc 照常到達彈窗的監聽（沒被頁面攔下），彈窗關掉；焦點空出來之後交給頁面的當前頁籤。
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => (window as unknown as EscapeWindow).__escapes)).toBe(1);
    await expect(page.locator('#stand-in-settings')).toHaveCount(0);
    await expect(homePage.getByRole('button', { name: 'Home Messages', exact: true })).toBeFocused();
});

test('tui: reselecting the current native tab from the palette closes a page the mod opened', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('tui'));
    await registerPage(page);
    // TUI 不畫入口，頁面只能由模組開啟；它照樣蓋在 TUI 首頁上。
    expect(await openPageFromMod(page)).toBe(true);
    const homePage = page.locator('[data-folium-home-page="home-test:messages"]');
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    const nativeTab = await page.evaluate(() => window.__homeProbe!.tab());
    // 命令面板重選當前頁籤：TUI 的頁籤控制程式碼照契約通知宿主（onNativeTabSelected），homeViewTab 不變也能關掉頁面。
    expect(await page.evaluate(async key => {
        const factoryPath = '/src/components/command-palette/commandFactories.ts';
        const surfacePath = '/src/library/core/home/useLibraryHomeSurfaceStore.ts';
        const { createHomeTabCommand } = await import(factoryPath);
        const { useLibraryHomeSurfaceStore } = await import(surfacePath);
        const handled = Boolean(useLibraryHomeSurfaceStore.getState().tabs);
        createHomeTabCommand(key, '', '', []).execute('', { navigation: {
            selectHomeViewTab: () => { throw new Error('the TUI tab handle should take the tab'); }, navigateToHome: () => {},
        } });
        return handled;
    }, nativeTab)).toBe(true);
    await expect(homePage).toHaveCount(0);
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe(nativeTab);
});

test('the Home shell does not re-render for native tab changes while no page is open', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    type CountWindow = Window & { __renderCounts?: Record<string, number> };
    // 一個窗口裡 Home 渲染了幾次（src/dev/renderCount 的探針；arm 之後才計數）。write 為空時是對照視窗。
    const homeRenders = (tab: string | null) => page.evaluate(async key => {
        const searchPath = '/src/stores/useSearchNavigationStore.ts';
        const { useSearchNavigationStore } = await import(searchPath);
        (window as CountWindow).__renderCounts = {};
        if (key) useSearchNavigationStore.getState().setHomeViewTab(key);
        await new Promise(resolve => setTimeout(resolve, 400));
        return (window as CountWindow).__renderCounts?.Home ?? 0;
    }, tab);
    // 先等首頁靜下來（賬戶、本地曲庫種子的非同步更新會經首頁模型讓 Home 重渲染，與要量的寫入無關）。
    await expect.poll(() => homeRenders(null), { timeout: 15_000 }).toBe(0);
    expect(await homeRenders('albums')).toBe(0);
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('albums');
    // 裝了模組、頁面沒開時也一樣：外殼只訂閱登入檔條目與選中態。
    await registerPage(page);
    await expect.poll(() => homeRenders(null), { timeout: 15_000 }).toBe(0);
    expect(await homeRenders('local')).toBe(0);
});

test('an open page survives suite changes and disappears with owner teardown, including safe re-enabling', async ({ mount, page }) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false)).toBe(true);
    await registerPage(page);
    await page.getByRole('button', { name: 'Home Messages', exact: true }).click();
    const homePage = page.locator('[data-folium-home-page]');
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    const count = await page.evaluate(() => (window as unknown as HomeTabWindow).__homeTabTest.mounts);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(page.locator('[data-library-stage="bravais"]')).toBeAttached();
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as HomeTabWindow).__homeTabTest.mounts)).toBe(count);
    await page.evaluate(() => (window as unknown as HomeTabWindow).__homeTabTest.unregister());
    await expect(homePage).toHaveCount(0);
    expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('playlist');
    expect(await page.evaluate(() => {
        const state = (window as unknown as HomeTabWindow).__homeTabTest; return state.mounts === state.cleanups;
    })).toBe(true);
    await expect(page.locator('[data-bravais-tab="home-test:messages"]')).toHaveCount(0);
    await registerPage(page);
    await page.locator('[data-bravais-tab="home-test:messages"]').click();
    await expect(homePage.getByText('Owned message page')).toBeVisible();
    await homePage.getByRole('button', { name: 'Back to library' }).click();
    await expect(homePage).toHaveCount(0);
    await expect(page.locator('[data-library-stage="bravais"]')).toHaveAttribute('data-bravais-active', 'true');
});
