import { expect, test, type Page } from '@playwright/test';
import { installBaseState, localImportFixture, mockKugouApi, openApp } from './helpers/appFixtures';
import { waitForAppMounted } from '../helpers/appState';

// test/ui/libraryNavigation.spec.ts
// 真實應用裡集合的入口與返回（P4.0 基線）：搜尋結果、播放器面板的封面頁、集合裡巢狀開啟，以及瀏覽器後退與重新整理。
// 行為探針只掛宿主，覆蓋不到這一層——真實的 useAppNavigation（history state、hash）、搜尋 / 播放器來源的返回落點。
//
// 資料是匯入的本地曲庫（一首「Test Artist - Midnight Train」，專輯「Fixture Album」）：不出網，歌手 / 專輯都有本地實體。
// P4.5 起「完成」語義由宿主統一：返回按鈕 = 完成（清會話），瀏覽器後退 = 離開但保留（檔案末尾兩套 suite 各一條）；
// 瀏覽器後退也跑 suite 的 beforeBack（網格的反向移形換影，單獨一條開啟轉場來看）。
// B11 起 bravais 也在這裡：它的換層由 stage 觀察導航深度驅動，根節點的 data-bravais-shift(-seq) 記下每次換層的種類，
// 用它數「每次返回只翻一次」（應用內返回、瀏覽器後退、N1 折回、麵包屑跳層），以及從搜尋頁 / 播放頁開啟集合時的
// 整牆入場（enter）與回到來源時的整牆出場（exit）。

const collectionLayer = (page: Page) => page.locator('[data-library-renderer]');
const grid = (page: Page) => page.locator('[data-library-renderer="grid"]');
const tui = (page: Page) => page.locator('[data-library-renderer="tui"]');
const gridBack = (page: Page) => grid(page).locator('button').filter({ has: page.locator('svg.lucide-chevron-left') }).first();
const bravais = (page: Page) => page.locator('[data-library-renderer="bravais"]');
const bravaisStage = (page: Page) => page.locator('[data-library-stage="bravais"]');
/** 縫裡的 ‹（完成：onDone）。 */
const bravaisBack = (page: Page) => bravaisStage(page).locator('[data-bravais-seam-action="back"]').first();
const crumb = (page: Page, kind: string) => bravaisStage(page).locator(`[data-bravais-crumb="${kind}"]`);
/** 等牆上的翻牌放完。 */
const waitForWall = (page: Page) => expect(page.locator('[data-library-stage="bravais"][data-bravais-settling]')).toHaveCount(0);
/**
 * 從現在起記下 bravais stage 每一次換層的種類（push / back / replace / enter / exit / first）。stage 可能解除安裝再掛載
 * （去播放頁再回來），所以盯整個文件，按「哪個根節點 + 序號」認新的一次。
 */
const watchShifts = (page: Page) => page.evaluate(() => {
    const record: string[] = [];
    const flag = window as unknown as { __bravaisShifts?: string[] };
    flag.__bravaisShifts = record;
    let lastRoot: Element | null = document.querySelector('[data-library-stage="bravais"]');
    let lastSeq = lastRoot?.getAttribute('data-bravais-shift-seq') ?? null;
    new MutationObserver(() => {
        const root = document.querySelector('[data-library-stage="bravais"]');
        const seq = root?.getAttribute('data-bravais-shift-seq') ?? null;
        if (!root || seq === null || (root === lastRoot && seq === lastSeq)) return;
        lastRoot = root;
        lastSeq = seq;
        record.push(root.getAttribute('data-bravais-shift') ?? '');
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-bravais-shift-seq'] });
});
const shifts = (page: Page) => page.evaluate(() => (window as unknown as { __bravaisShifts?: string[] }).__bravaisShifts ?? []);
const historyState = (page: Page) => page.evaluate(() => ({
    hash: window.location.hash,
    view: (window.history.state as { view?: string } | null)?.view ?? null,
    stack: ((window.history.state as { collection?: { stack: Array<{ name: string }> } | null } | null)?.collection?.stack ?? [])
        .map(entry => entry.name),
    origin: (window.history.state as { collection?: { origin?: string } | null } | null)?.collection?.origin ?? null,
}));
const searchResult = (page: Page) => page.getByRole('button', { name: 'Play track' });
/** 命令面板篩選框背後的同一個埠（當前可互動的集合層註冊的那個）：讀 / 寫瀏覽會話裡的篩選詞。 */
const readQuery = (page: Page) => page.evaluate(async () => {
    const modulePath = '/src/stores/useAppViewStore.ts';
    const { useAppViewStore } = await import(/* @vite-ignore */ modulePath);
    return (useAppViewStore.getState().commandFilter?.getQuery() ?? null) as string | null;
});
const setQuery = (page: Page, query: string) => page.evaluate(async value => {
    const modulePath = '/src/stores/useAppViewStore.ts';
    const { useAppViewStore } = await import(/* @vite-ignore */ modulePath);
    useAppViewStore.getState().commandFilter?.setQuery(value);
}, query);

/**
 * 匯入本地曲庫，停在網格首頁的本地頁簽上。collectionMorph：開啟歌單展開轉場（基線把所有動效面都降級了，
 * 這裡在它的初始化指令碼之後再撤掉這一面）。
 */
const openLocalHome = async (page: Page, options: { collectionMorph?: boolean } = {}) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    if (options.collectionMorph) {
        await page.addInitScript(() => localStorage.removeItem('reduce_motion_collectionMorph'));
    }
    await mockKugouApi(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();
};

/**
 * 在本地頁籤的搜尋框裡搜。匯入之後曲庫的實體目錄要晚一拍才就緒，那之前的結果不帶實體（歌手鍊接是灰的、沒有專輯）；
 * 搜尋頁按當前目錄重算展示，目錄到了同一行就會補上鍊接，所以提交一次、等連結可點即可。
 * 以前這裡反覆回車直到連結可點，但輪詢裡的 isEnabled() 對不存在的專輯按鈕會一直等下去（不會拋錯落到 catch），
 * 第一次回車搜在目錄之前就把整個輪詢卡滿 15s。
 */
const searchLocal = async (page: Page, query: string) => {
    const input = page.getByPlaceholder('Search local songs...');
    await input.fill(query);
    await input.press('Enter');
    await expect(searchResult(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Fixture Album' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Test Artist' })).toBeEnabled();
    expect(await historyState(page)).toMatchObject({ hash: `#search/${query}`, view: 'home', stack: [] });
};

/**
 * 換成 bravais 後等它的 stage 掛上（stage 是 lazy 的）。搜尋頁下面的首頁外殼還掛著，stage 會在那裡先顯示一次首頁層
 * （記成 first）；不等的話，這次掛載可能落在 watchShifts 之後、點選之前（記下 first + enter），也可能落在點選之後
 * （直接以 enter 掛上），用例就隨 chunk 的載入快慢時過時不過。
 */
const waitForBravaisStage = (page: Page) => expect(bravaisStage(page)).toHaveAttribute('data-bravais-shift-seq', /.+/);

/** 搜尋頁還在、結果還在：返回落回的就是離開時的那一頁。 */
const expectSearchResults = async (page: Page, query: string) => {
    await expect(collectionLayer(page)).toHaveCount(0);
    await expect(page.getByPlaceholder('Search songs...')).toHaveValue(query);
    await expect(searchResult(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Test Artist' })).toBeEnabled();
    expect(await historyState(page)).toMatchObject({ hash: `#search/${query}`, view: 'home', stack: [] });
};

test.describe('search results', () => {
    test('[grid] an album opens as a collection, and Back returns to the search with its results', async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');

        await page.getByRole('button', { name: 'Fixture Album' }).click();
        await expect(grid(page)).toHaveCount(1);
        await expect(grid(page)).toHaveAttribute('data-library-surface', 'collection');
        await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();
        expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Fixture Album'], origin: 'search' });
        expect((await historyState(page)).hash).toMatch(/^#collection\/local\/album\//);

        await gridBack(page).click();
        await expectSearchResults(page, 'Midnight');
    });

    test('[grid] an artist opens the artist page, and Back returns to the search with its results', async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');

        await page.getByRole('button', { name: 'Test Artist' }).click();
        await expect(grid(page)).toHaveAttribute('data-library-surface', 'artist');
        await expect(grid(page).getByRole('heading', { name: 'Test Artist' })).toBeVisible();
        expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Test Artist'], origin: 'search' });

        await gridBack(page).click();
        await expectSearchResults(page, 'Midnight');
    });

    test('[tui] with the TUI selected an album opens in the TUI, and Back returns to the search', async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');
        await selectSuite(page, 'tui');

        await page.getByRole('button', { name: 'Fixture Album' }).click();
        await expect(tui(page)).toHaveCount(1);
        await expect(tui(page).locator('[data-tui-title]')).toHaveText('Fixture Album');
        await expect(tui(page).locator('[data-tui-row="0"]')).toContainText('Midnight Train');

        await tui(page).locator('[data-tui-back]').click();
        await expectSearchResults(page, 'Midnight');
    });

    // P4.3 起 TUI 自己渲染歌手頁（以前回退到網格歌手頁）。
    test('[tui] with the TUI selected an artist opens the TUI artist page, and Back returns to the search', async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');
        await selectSuite(page, 'tui');

        await page.getByRole('button', { name: 'Test Artist' }).click();
        await expect(tui(page)).toHaveAttribute('data-library-surface', 'artist');
        await expect(grid(page)).toHaveCount(0);
        await expect(tui(page).locator('[data-tui-title]')).toHaveText('Test Artist');
        await expect(tui(page).locator('[data-tui-artist-songs]')).toContainText('Midnight Train');
        await expect(tui(page).locator('[data-tui-artist-albums]')).toContainText('Fixture Album');
        expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Test Artist'], origin: 'search' });

        // 真點返回：頁頭在桌面版自繪標題欄的拖拽區之下（根節點 pt-8），點得到。
        await tui(page).locator('[data-tui-back]').click();
        await expectSearchResults(page, 'Midnight');
    });

    // B11：搜尋頁下面沒有首頁牆——開啟是整牆入場（不是從首頁翻過去），‹ 回到搜尋頁是整牆出場；麵包屑的根是「搜尋」。
    test('[bravais] an album from the search enters the whole wall, and Back exits it to the search', async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');
        await selectSuite(page, 'bravais');
        await waitForBravaisStage(page);
        await watchShifts(page);

        await page.getByRole('button', { name: 'Fixture Album' }).click();
        await expect(bravais(page)).toHaveAttribute('data-library-surface', 'collection');
        await expect(bravaisStage(page).locator('[data-bravais-seam-title]').first()).toHaveText('Fixture Album');
        await expect(bravaisStage(page).locator('.bravais-tile[data-library-entry]').first()).toBeAttached();
        expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Fixture Album'], origin: 'search' });
        await expect.poll(() => shifts(page)).toEqual(['enter']);
        await expect(crumb(page, 'root')).toHaveText('Search');

        await waitForWall(page);
        await bravaisBack(page).click();
        await expectSearchResults(page, 'Midnight');
        await expect.poll(() => shifts(page)).toEqual(['enter', 'exit']);
    });

    test('[bravais] an artist from the search opens the bravais artist page, and Back returns to the search', async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');
        await selectSuite(page, 'bravais');
        await waitForBravaisStage(page);
        await watchShifts(page);

        await page.getByRole('button', { name: 'Test Artist' }).click();
        await expect(bravais(page)).toHaveAttribute('data-library-surface', 'artist');
        await expect(grid(page)).toHaveCount(0);
        await expect(bravaisStage(page).locator('[data-bravais-seam-title]').first()).toHaveText('Test Artist');
        expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Test Artist'], origin: 'search' });
        await expect.poll(() => shifts(page)).toEqual(['enter']);

        await waitForWall(page);
        await bravaisBack(page).click();
        await expectSearchResults(page, 'Midnight');
        await expect.poll(() => shifts(page)).toEqual(['enter', 'exit']);
    });
});

// 搜尋結果是提交那一刻的快照。匯入後緊接著搜，實體目錄還沒載入完，快照裡的行沒有專輯、歌手不帶實體；
// 搜尋頁渲染時要按當前目錄重算，否則這些行會一直缺連結到重新搜尋為止。這裡把 store 裡的結果換回那種快照，
// 確定性地復現「目錄比搜尋晚到」，不靠機器負載去撞時序。
test('local search results pick up the entity catalog that arrives after the search', async ({ page }) => {
    await openLocalHome(page);
    await searchLocal(page, 'Midnight');

    await page.evaluate(async () => {
        const modulePath = '/src/stores/useSearchNavigationStore.ts';
        const { useSearchNavigationStore } = await import(/* @vite-ignore */ modulePath);
        const results = useSearchNavigationStore.getState().searchResults as Array<{
            artists: Array<{ id: number; name: string }>;
            album?: Record<string, unknown>;
        }>;
        useSearchNavigationStore.setState({
            searchResults: results.map(track => ({
                ...track,
                artists: track.artists.map(artist => ({ id: 0, name: artist.name })),
                album: { ...track.album, id: 0, name: '', entityId: undefined },
            })),
        });
    });

    await expect(searchResult(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Fixture Album' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Test Artist' })).toBeEnabled();
});

test('the player panel Cover tab opens the album, and Back returns to the player', async ({ page }) => {
    await openLocalHome(page);
    await searchLocal(page, 'Midnight');
    await searchResult(page).click();
    await expect.poll(async () => (await historyState(page)).view).toBe('player');
    await expect(page.getByTestId('panel-toggle')).toBeVisible();

    await page.getByTestId('panel-toggle').locator('button').last().click();
    // 面板預設開在控制頁，先切到封面頁：歌名下面是歌手與專輯，點專輯名開啟它。
    await page.locator('[data-ponder-panel-tab-button="cover"]').click();
    await page.getByText('Fixture Album', { exact: true }).last().click();
    await expect(grid(page)).toHaveAttribute('data-library-surface', 'collection');
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();
    expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Fixture Album'], origin: 'player' });

    await gridBack(page).click();
    await expect(collectionLayer(page)).toHaveCount(0);
    await expect.poll(async () => (await historyState(page)).view).toBe('player');
    expect(await historyState(page)).toMatchObject({ hash: '#player', stack: [] });
    await expect(page.getByTestId('panel-toggle')).toBeVisible();
});

// B11：從播放頁開啟的集合下面也沒有首頁牆（首頁外殼那時已解除安裝，stage 隨開啟重新掛載）：整牆入場；‹ 回到播放頁是整牆出場。
test('[bravais] the player panel Cover tab enters the album as a whole wall, and Back exits it to the player', async ({ page }) => {
    await openLocalHome(page);
    await searchLocal(page, 'Midnight');
    await selectSuite(page, 'bravais');
    await searchResult(page).click();
    await expect.poll(async () => (await historyState(page)).view).toBe('player');
    await expect(page.getByTestId('panel-toggle')).toBeVisible();
    await watchShifts(page);

    await page.getByTestId('panel-toggle').locator('button').last().click();
    await page.locator('[data-ponder-panel-tab-button="cover"]').click();
    await page.getByText('Fixture Album', { exact: true }).last().click();
    await expect(bravais(page)).toHaveAttribute('data-library-surface', 'collection');
    await expect(bravaisStage(page).locator('[data-bravais-seam-title]').first()).toHaveText('Fixture Album');
    expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['Fixture Album'], origin: 'player' });
    await expect.poll(() => shifts(page)).toEqual(['enter']);
    await expect(crumb(page, 'root')).toHaveText('Now Playing');

    await waitForWall(page);
    await bravaisBack(page).click();
    await expect.poll(async () => (await historyState(page)).view).toBe('player');
    expect(await historyState(page)).toMatchObject({ hash: '#player', stack: [] });
    await expect.poll(() => shifts(page)).toEqual(['enter', 'exit']);
    await expect(page.getByTestId('panel-toggle')).toBeVisible();
});

test('a nested album pops one level on browser back, and the next back leaves the collection', async ({ page }) => {
    await openLocalHome(page);
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(grid(page)).toHaveCount(1);
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();
    expect(await historyState(page)).toMatchObject({ view: 'home', stack: ['All Songs'], origin: 'home' });

    // 曲目卡片上的專輯名：在集合裡巢狀壓入這張專輯。
    await grid(page).getByText('Fixture Album', { exact: true }).first().dispatchEvent('click');
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Fixture Album']);
    await expect(grid(page)).toHaveCount(1);

    await page.goBack();
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs']);
    await expect(grid(page)).toHaveCount(1);
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();

    await page.goBack();
    await expect(collectionLayer(page)).toHaveCount(0);
    expect(await historyState(page)).toMatchObject({ view: 'home', stack: [] });
    await expect(page.getByText('All Songs').first()).toBeVisible();
});

// 重新整理後不恢復開啟的集合：P4 決定維持現狀（非目標），這裡把它釘住，改變它要有意為之。
test('reloading with a collection open lands on the home without it', async ({ page }) => {
    await openLocalHome(page);
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(grid(page)).toHaveCount(1);
    expect((await historyState(page)).hash).toMatch(/^#collection\/local\//);

    await page.reload();
    await waitForAppMounted(page);
    // installBaseState 的初始化指令碼在重新整理時會再跑一次（localStorage 回到「歌單」頁籤），匯入的曲庫在 IndexedDB 裡還在。
    await expect(page.getByRole('button', { name: 'Folder' }).last()).toBeVisible();
    await page.waitForTimeout(800);
    await expect(collectionLayer(page)).toHaveCount(0);
    expect(await historyState(page)).toMatchObject({ view: 'home', stack: [] });
    expect((await historyState(page)).hash).not.toMatch(/^#collection/);
});

// P4.5：「完成」與「離開」由宿主統一，兩套 suite 同一個手勢同一個含義——顯式的返回按鈕 = 看完了（清掉這一層的
// 瀏覽會話與網格的佈局記錄），瀏覽器後退 = 離開但保留（Escape 同樣保留，探針裡覆蓋）。篩選詞在瀏覽會話裡，所以用它來看。
for (const suite of ['grid', 'tui', 'bravais'] as const) {
    test(`[${suite}] browser back keeps the filter, the Back button forgets it`, async ({ page }) => {
        await openLocalHome(page);
        await searchLocal(page, 'Midnight');
        await selectSuite(page, suite);
        const layer = suite === 'grid' ? grid(page) : suite === 'tui' ? tui(page) : bravais(page);
        const openAlbum = async () => {
            await page.getByRole('button', { name: 'Fixture Album' }).click();
            await expect(layer).toHaveAttribute('data-library-surface', 'collection');
            await expect.poll(() => readQuery(page)).not.toBeNull();
        };

        await openAlbum();
        await setQuery(page, 'midnight');
        await expect.poll(() => readQuery(page)).toBe('midnight');

        await page.goBack();
        await expectSearchResults(page, 'Midnight');
        await openAlbum();
        await expect.poll(() => readQuery(page)).toBe('midnight');

        if (suite === 'grid') await gridBack(page).click();
        else if (suite === 'tui') await tui(page).locator('[data-tui-back]').click();
        else await bravaisBack(page).click();
        await expectSearchResults(page, 'Midnight');
        await openAlbum();
        await expect.poll(() => readQuery(page)).toBe('');
    });
}

// P4.5：瀏覽器後退（popstate）與應用內返回一樣先跑渲染這一層的 suite 的 beforeBack——網格的反向移形換影（巢狀返回時
// hero 收回、卡片散開）。以前 popstate 繞過宿主，網格直接切走、沒有轉場。這一條要開啟歌單展開轉場（基線預設把動效全關了）。
test('[grid] browser back from a nested album plays the reverse transition', async ({ page }) => {
    await openLocalHome(page, { collectionMorph: true });
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(grid(page)).toHaveCount(1);
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();
    await grid(page).getByText('Fixture Album', { exact: true }).first().dispatchEvent('click');
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Fixture Album']);
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();
    await page.waitForTimeout(1500);

    // 退場層只存在幾百毫秒：用 MutationObserver 記下它出現過。
    await page.evaluate(() => {
        const flag = window as unknown as { __exitSeen?: boolean };
        flag.__exitSeen = false;
        new MutationObserver(() => {
            if (document.querySelector('[data-folia-collection-morph="exit-backdrop"]')) flag.__exitSeen = true;
        }).observe(document.body, { childList: true, subtree: true });
    });
    await page.goBack();
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs']);
    await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __exitSeen?: boolean }).__exitSeen))).toBe(true);
    await expect(page.locator('[data-folia-collection-morph="exit-backdrop"]')).toHaveCount(0, { timeout: 5_000 });
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();
});

// N1（摺疊緊鄰往返）：在歌手頁和專輯頁之間來回點，棧和瀏覽器歷史都不再變長——要進入的歌手正好是上一層時當作一次
// 應用內返回（history.back()），棧深保持 2–3。返回（應用內或瀏覽器後退）落到上一個不同的集合，網格的反向轉場每次
// 返回只跑一次（折回也算一次返回）。要開啟歌單展開轉場才有反向轉場可數。
test('[grid] bouncing between an artist and an album keeps the depth at 2–3, and each back reverses once', async ({ page }) => {
    await openLocalHome(page, { collectionMorph: true });
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(grid(page)).toHaveCount(1);
    await expect(grid(page).getByText('Midnight Train').first()).toBeVisible();

    // 轉場期間退場的那一層還在 DOM 裡：只看當前那一層（網格給它或它的卡片容器打 data-folia-active-grid）。
    const active = (surface: 'artist' | 'collection') => page.locator(
        `[data-library-renderer="grid"][data-library-surface="${surface}"]:is([data-folia-active-grid], :has([data-folia-active-grid]))`,
    );
    const openArtist = async () => {
        // 曲目卡片上的歌手名（專輯頁頭的歌手名不是連結）。
        await active('collection').locator('[data-folia-grid-item-id]').getByText('Test Artist', { exact: true }).first().dispatchEvent('click');
        await expect(active('artist')).toHaveCount(1);
        await expect(active('artist').getByRole('heading', { name: 'Test Artist' })).toBeVisible();
    };
    const openAlbum = async () => {
        await active('artist').getByText('Fixture Album', { exact: true }).first().dispatchEvent('click');
        await expect(active('collection')).toHaveCount(1);
        await expect(active('collection').getByText('Midnight Train').first()).toBeVisible();
    };
    const historyLength = () => page.evaluate(() => window.history.length);
    // 反向轉場的次數：網格的 beforeBack 每次都經轉場 store 的 armExit / armNestedExit 武裝，包一層計數。
    const reverseRuns = () => page.evaluate(() => (window as unknown as { __reverseRuns?: number }).__reverseRuns ?? 0);
    await page.evaluate(async () => {
        const modulePath = '/src/library/suites/grid/transitions/collectionMorphStore.ts';
        const { useCollectionMorphStore } = await import(/* @vite-ignore */ modulePath);
        const flag = window as unknown as { __reverseRuns?: number };
        flag.__reverseRuns = 0;
        const { armExit, armNestedExit } = useCollectionMorphStore.getState();
        useCollectionMorphStore.setState({
            armExit: (...args: unknown[]) => { flag.__reverseRuns! += 1; return armExit(...args); },
            armNestedExit: (...args: unknown[]) => { flag.__reverseRuns! += 1; return armNestedExit(...args); },
        });
    });

    await openArtist();
    await openAlbum();
    expect(await historyState(page)).toMatchObject({ stack: ['All Songs', 'Test Artist', 'Fixture Album'] });
    const deepestLength = await historyLength();

    for (let round = 1; round <= 4; round += 1) {
        await page.waitForTimeout(600);
        await openArtist();
        await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist']);
        await expect.poll(reverseRuns).toBe(round);
        await page.waitForTimeout(600);
        await openAlbum();
        await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist', 'Fixture Album']);
        expect(await historyLength()).toBe(deepestLength);
    }
    expect(await reverseRuns()).toBe(4);

    // 瀏覽器後退：落到上一個不同的集合（歌手頁），反向轉場一次。
    await page.waitForTimeout(600);
    await page.goBack();
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist']);
    await expect(active('artist')).toHaveCount(1);
    await expect.poll(reverseRuns).toBe(5);

    // 前進回到專輯，再用應用內返回：落在同一層，反向轉場同樣只一次。
    await page.goForward();
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist', 'Fixture Album']);
    await expect(active('collection')).toHaveCount(1);
    await page.waitForTimeout(600);
    await active('collection').locator('button').filter({ has: page.locator('svg.lucide-chevron-left') }).first().click();
    await expect.poll(async () => (await historyState(page)).stack).toEqual(['All Songs', 'Test Artist']);
    await expect(active('artist')).toHaveCount(1);
    await page.waitForTimeout(600);
    expect(await reverseRuns()).toBe(6);
});

// B11：bravais 的每一種返回都只翻一次——應用內返回（‹）、瀏覽器後退、N1 折回（聚焦卡上點上一層的歌手）、麵包屑跳層
// （列表面板開著，跳過摺疊的中間層回到第 1 層；導航層越過面板記錄）都是一次深度變淺，stage 各記一次 back；壓棧各記一次
// push。bravais 不宣告 beforeBack，翻牌由 stage 觀察深度驅動，所以這裡數的是 stage 的換層，不是鉤子。
test('[bravais] every way back flips the wall once: Back, browser back, the N1 fold and a breadcrumb jump past the list panel', async ({ page }) => {
    await openLocalHome(page);
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(grid(page)).toHaveCount(1);
    await selectSuite(page, 'bravais');
    await expect(bravais(page)).toHaveAttribute('data-library-surface', 'collection');
    await expect(bravaisStage(page).locator('.bravais-tile[data-library-entry]').first()).toBeAttached();

    const stackNow = async () => (await historyState(page)).stack;
    // 聚焦卡上的歌手（全部歌曲、專輯頁都有這一首）。
    const openArtist = async () => {
        await waitForWall(page);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await page.locator('[data-bravais-focus-card]').getByRole('button', { name: 'Test Artist', exact: true }).click();
        await expect(bravais(page)).toHaveAttribute('data-library-surface', 'artist');
    };
    // 歌手牆上的專輯磁貼。
    const openAlbum = async () => {
        await waitForWall(page);
        await page.locator('.bravais-tile[data-bravais-kind="album"]').filter({ hasText: 'Fixture Album' }).first()
            .locator('article').dispatchEvent('click');
        await expect.poll(stackNow).toEqual(['All Songs', 'Test Artist', 'Fixture Album']);
        await expect(bravais(page)).toHaveAttribute('data-library-surface', 'collection');
    };
    const settle = async () => {
        await waitForWall(page);
        await page.waitForTimeout(400);
    };

    await openArtist();
    await openAlbum();
    await settle();
    await watchShifts(page);

    // 應用內返回（縫裡的 ‹）。
    await bravaisBack(page).click();
    await expect.poll(stackNow).toEqual(['All Songs', 'Test Artist']);
    await settle();
    expect(await shifts(page)).toEqual(['back']);

    // 瀏覽器後退。
    await openAlbum();
    await settle();
    await page.goBack();
    await expect.poll(stackNow).toEqual(['All Songs', 'Test Artist']);
    await settle();
    expect(await shifts(page)).toEqual(['back', 'push', 'back']);

    // N1 折回：專輯頁的聚焦卡上點歌手（正好是上一層）。
    await openAlbum();
    await settle();
    await openArtist();
    await expect.poll(stackNow).toEqual(['All Songs', 'Test Artist']);
    await settle();
    expect(await shifts(page)).toEqual(['back', 'push', 'back', 'push', 'back']);

    // 麵包屑：列表面板開著，展開摺疊的中間層，點第 1 層（全部歌曲）。面板記錄被越過，落地後面板關著。
    await openAlbum();
    await settle();
    await bravaisStage(page).locator('[data-bravais-seam-action="list"]').click();
    await expect(page.locator('[data-bravais-list]')).toBeVisible();
    await expect(crumb(page, 'current')).toHaveText('Fixture Album');
    await expect(crumb(page, 'panel')).toHaveCount(1);
    await expect(crumb(page, 'layer')).toHaveText('Test Artist');
    await crumb(page, 'more').click();
    await expect(crumb(page, 'layer')).toHaveText(['All Songs', 'Test Artist']);
    await bravaisStage(page).locator('[data-bravais-crumb="layer"][data-bravais-crumb-depth="1"]').click();
    await expect.poll(stackNow).toEqual(['All Songs']);
    await expect(page.locator('[data-bravais-list]')).toHaveCount(0);
    await settle();
    expect(await shifts(page)).toEqual(['back', 'push', 'back', 'push', 'back', 'push', 'back']);

    // 根（書庫）：整個關掉，回到首頁牆。
    await expect(crumb(page, 'root')).toHaveText('Library');
    await crumb(page, 'root').click();
    await expect.poll(stackNow).toEqual([]);
    await expect(collectionLayer(page)).toHaveCount(0);
    await settle();
    expect(await shifts(page)).toEqual(['back', 'push', 'back', 'push', 'back', 'push', 'back', 'back']);
});

/**
 * 切換 suite。搜尋頁蓋住了開發版浮層（浮層在首頁之上、搜尋頁之下），所以直接調浮層按鈕背後的同一個函式
 * （switchLibrarySuite：先沖刷會話、清網格轉場，再寫 suite store）。
 */
async function selectSuite(page: Page, suite: 'grid' | 'tui' | 'bravais') {
    await page.evaluate(async id => {
        const modulePath = '/src/library/app/switchLibrarySuite.ts';
        const { switchLibrarySuite } = await import(/* @vite-ignore */ modulePath);
        switchLibrarySuite('home', id);
    }, suite);
    await expect.poll(() => page.evaluate(async () => {
        const modulePath = '/src/library/core/suite/useLibrarySuiteStore.ts';
        const { useLibrarySuiteStore } = await import(/* @vite-ignore */ modulePath);
        return useLibrarySuiteStore.getState().suite as string;
    })).toBe(suite);
}
