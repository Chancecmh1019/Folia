import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { HOME_FM_COUNT, HOME_FM_PREFIX, onlinePlaybackKey, onlineSongId, PROBE_PROVIDER_A, PROBE_PROVIDER_B } from '../../dev/probes/libraryBehavior/fixtureRules';
import { HOME_ALL_SONGS_ID, HOME_LOCAL_SONGS, homeLocalSongId } from '../../dev/probes/homeBehavior/homeFixtureRules';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';
import { BRAVAIS_NARROW_SEAM_VIEWPORT, selectHomePage, type BravaisHomeGroup, type BravaisOnlinePage } from './bravaisHomeNav';

// test/component/bravaisSpecialCards.spec.ts
// bravais 首頁的特殊集合（我喜歡的音樂、雲盤、私人 FM、每日推薦、全部歌曲、Folia 的「我喜歡」、Navidrome 隨機 / 收藏）：
// - 牆上那張卡左上角的型別標籤換一身（is-special + data-bravais-special：強調色底、帶小圖示），普通卡片不變；
// - 縫裡中段底部的直達入口（fb11：豎排文字，顯示種類的短名，並排成列；貼在賬戶入口 / 工具格上方）：只在那張集合此刻真有時出現（線上看當前頁籤的卡；provider 沒有、未登入都不出現），
//   點它與點牆上那張卡同一條開啟路徑——牆上（屏內）找得到那張卡就以它為起點磁貼，找不到（別的 section）就以縫為中心，
//   不拿鍵盤焦點所在的那張不相干的磁貼當起點；私人 FM 直接播放；鍵盤可達（Tab 進縫、方向鍵、Enter）；
// - 放不下時入口先於二級切換讓位，挪進「⋯」選單。
// fixture：probe-a 的 public 在首頁歌單列表上標成 isLiked（HOME_LIKED_PLAYLIST），只有 probe-a 有云盤；「我喜歡」
// 是自帶的聚合歌單（本地歌單並進 Folia 之後在 Folia 頁籤裡，本地頁籤只剩「全部歌曲」）；Navidrome 的隨機 / 收藏是概覽裡的虛擬歌單。
// 首頁是兩級頁籤：歌單 / 電臺 / 專輯是線上組裡的二級切換（selectHomePage 先確保在線上組再點二級），Folia / 本地 / Navidrome 是一級。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const seam = (page: Page) => page.locator('[data-bravais-seam]');
const settled = (page: Page) => expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
const card = (page: Page, itemKey: string) => page.locator(`.bravais-tile[data-library-card="${itemKey}"]`).first();
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());
const lastOpened = async (page: Page) => (await page.evaluate(() => window.__homeProbe!.opened())).at(-1);
const calls = (page: Page, kind: string) => page.evaluate(callKind => window.__homeProbe!.calls().filter(call => call.kind === callKind), kind);
const shortcutsGroup = (page: Page) => seam(page).locator('[data-bravais-home-jumps] [data-bravais-shortcuts]');
const shortcut = (page: Page, special: string) => seam(page).locator(`[data-bravais-home-jumps] [data-bravais-shortcut="${special}"]`);
const shortcutKinds = (page: Page) => seam(page).locator('[data-bravais-home-jumps] [data-bravais-shortcut]').evaluateAll(
    elements => elements.map(element => [(element as HTMLElement).dataset.bravaisShortcut, element.getAttribute('aria-label'), element.getAttribute('title')]),
);

const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
    await settled(page);
};

const showTab = async (page: Page, tab: BravaisOnlinePage | Exclude<BravaisHomeGroup, 'online'>) => {
    await selectHomePage(page, tab);
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', `home:${tab}`);
    await settled(page);
};

/** 焦點所在的縫裡控制元件（動作名 / 一級頁籤 key / 二級切換 key）。 */
const focusedAction = (page: Page) => page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active?.dataset.bravaisSeamAction) return active.dataset.bravaisSeamAction;
    if (active?.dataset.bravaisTab) return `tab:${active.dataset.bravaisTab}`;
    if (active?.dataset.bravaisSection) return `section:${active.dataset.bravaisSection}`;
    return active?.tagName ?? null;
});

const section = (page: Page, name: string) => seam(page).locator('[data-bravais-home-body]').getByRole('tab', { name, exact: true });

/** 牆上每個 slot 此刻顯示的條目（虛擬化：只有 DOM 裡的）。 */
const wallContent = (page: Page) => page.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>('.bravais-tile')]
        .map(tile => [tile.dataset.bravaisSlot ?? '', tile.dataset.libraryCard ?? tile.dataset.libraryEntry ?? ''])
        .filter(([, entry]) => entry),
));

/** 裝一個記錄器：換層翻牌裡錯開延遲最小（= 起點）的那張磁貼的 slot。 */
const watchFlipOrigin = (page: Page) => page.evaluate(() => {
    const probe = window as unknown as { __flipOrigin: { slot: string | null; delay: number } };
    probe.__flipOrigin = { slot: null, delay: Number.POSITIVE_INFINITY };
    const started = performance.now();
    const look = () => {
        for (const animation of document.getAnimations()) {
            if (animation instanceof CSSTransition || animation instanceof CSSAnimation) continue;
            const effect = animation.effect as KeyframeEffect | null;
            const target = effect?.target;
            if (!(target instanceof Element) || !target.classList.contains('bravais-tile-face')) continue;
            const rotates = effect!.getKeyframes().some(frame => /rotateY\(-?90deg\)/.test(String(frame.transform ?? '')));
            if (!rotates) continue;
            const delay = Number(effect!.getTiming().delay ?? 0);
            if (delay < probe.__flipOrigin.delay) {
                probe.__flipOrigin = { slot: target.closest<HTMLElement>('.bravais-tile')?.dataset.bravaisSlot ?? null, delay };
            }
        }
        if (performance.now() - started < 5000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
});
const flipOrigin = (page: Page) => page.evaluate(() => (window as unknown as { __flipOrigin: { slot: string | null; delay: number } }).__flipOrigin);

// 按首頁窄縫（120px）寫的用例：視口釘在寬資訊條的閾值（1100px）以下。
test.use({ viewport: BRAVAIS_NARROW_SEAM_VIEWPORT });

test.describe('[bravais-only] special collections', () => {
    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('special cards wear an accent type label with an icon; ordinary cards keep the plain one', async ({ page }) => {
        const badge = (itemKey: string) => card(page, itemKey).locator('.lattice-poster-badge');
        const expectSpecial = async (itemKey: string, special: string, text: string) => {
            await expect(card(page, itemKey)).toHaveAttribute('data-bravais-special', special);
            await expect(badge(itemKey)).toHaveClass(/\bis-special\b/);
            await expect(badge(itemKey)).toHaveAttribute('data-bravais-special', special);
            await expect(badge(itemKey).locator('svg')).toHaveCount(1);
            // 文字仍是種類；集合的曲目數已知時帶在後面（「Playlist · 12」，設計稿 §7.7）。
            await expect(badge(itemKey)).toHaveText(new RegExp(`^${text}( · \\d+)?$`));
        };
        const expectPlain = async (itemKey: string) => {
            await expect(card(page, itemKey)).not.toHaveAttribute('data-bravais-special', /.*/);
            await expect(badge(itemKey)).not.toHaveClass(/\bis-special\b/);
            await expect(badge(itemKey).locator('svg')).toHaveCount(0);
        };

        await expectSpecial('card:playlist:public', 'liked', 'Playlist');
        await expectSpecial('card:cloud:cloud', 'cloud', 'Playlist');
        await expectPlain('card:playlist:owned');
        // 強調色底：與普通標籤的底色不同；層級與普通標籤相同（2026-10-09 起疊色與熄燈一律蓋住集合的標記）。
        const look = (itemKey: string) => badge(itemKey).evaluate(node => ({ background: getComputedStyle(node).backgroundColor, z: getComputedStyle(node).zIndex }));
        const special = await look('card:playlist:public');
        const plain = await look('card:playlist:owned');
        expect(special.background).not.toBe(plain.background);
        expect(special.z).toBe('auto');

        // 種類區分（設計稿 §7.7）：歌單類的特殊卡照樣是集合（疊頁邊），標籤在普通位置。
        await expect(card(page, 'card:playlist:public')).toHaveAttribute('data-bravais-form', 'stack');
        expect(await badge('card:playlist:public').evaluate(node => getComputedStyle(node).left)).toBe('14px');

        await showTab(page, 'radio');
        await expectSpecial('card:radio:personal_fm', 'personal-fm', 'Radio');
        await expectSpecial('card:daily_recommendations:daily_recommendations', 'daily', 'Radio');
        await expectPlain(`card:playlist:rec-${PROBE_PROVIDER_A}-0`);
        // 私人 FM 是直接播放的電臺流，不是集合；每日推薦是一張曲目表，是集合。
        await expect(card(page, 'card:radio:personal_fm')).not.toHaveAttribute('data-bravais-form', /.*/);
        await expect(card(page, 'card:daily_recommendations:daily_recommendations')).toHaveAttribute('data-bravais-form', 'stack');

        await showTab(page, 'local');
        await expectSpecial(`card:folder:${HOME_ALL_SONGS_ID}`, 'all-songs', 'Folder');
        await expectPlain('card:folder:folder-Extra');
        // 資料夾是集合：曲目數寫進型別標籤（副標題不再重複）。
        const allSongs = card(page, `card:folder:${HOME_ALL_SONGS_ID}`);
        await expect(allSongs).toHaveAttribute('data-bravais-form', 'stack');
        await expect(allSongs.locator('.lattice-poster-badge')).toHaveText(`Folder · ${HOME_LOCAL_SONGS.length}`);
        await expect(allSongs.locator('.lattice-poster-copy small')).not.toContainText('tracks');
    });

    test('online tabs offer jump-ins only for the special collections that exist', async ({ page }) => {
        // 歌單頁籤：我喜歡的音樂、雲盤；橫排文字是種類的短名（fb11；2026-10-09 改橫排），卡片全名在 aria-label / title；與二級切換不同，它們是一組普通按鈕。
        await expect(shortcutsGroup(page)).toHaveAttribute('role', 'group');
        await expect(shortcutsGroup(page)).toHaveAccessibleName('Jump to');
        expect(await shortcutKinds(page)).toEqual([
            ['liked', 'Public Playlist', 'Public Playlist'],
            ['cloud', 'Probe Cloud', 'Probe Cloud'],
        ]);
        await expect(shortcut(page, 'liked')).toHaveText('Liked Songs');
        await expect(shortcut(page, 'cloud')).toHaveText('Cloud Drive');
        await expect(shortcut(page, 'liked').locator('svg')).toHaveCount(0);
        // 無描邊、11px。
        const look = await shortcut(page, 'liked').evaluate(node => {
            const label = node.querySelector('.is-label')!;
            const style = getComputedStyle(label);
            return { writing: style.writingMode, border: getComputedStyle(node).borderTopWidth, size: style.fontSize };
        });
        // 橫排（使用者定，2026-10-09）。
        expect(look).toEqual({ writing: 'horizontal-tb', border: '0px', size: '11px' });
        const likedBox = (await shortcut(page, 'liked').boundingBox())!;
        const cloudBox = (await shortcut(page, 'cloud').boundingBox())!;
        // 一行一個、上下排列（同一列居中）。
        expect(cloudBox.y).toBeGreaterThanOrEqual(likedBox.y + likedBox.height - 0.5);
        expect(Math.abs((likedBox.x + likedBox.width / 2) - (cloudBox.x + cloudBox.width / 2))).toBeLessThan(1);
        // 靠下：入口一塊的底邊貼著賬戶入口（一個段間距，18px），不在中段中間。
        const jumpsBottom = await seam(page).locator('[data-bravais-home-jumps]').evaluate(node => node.getBoundingClientRect().bottom);
        const accountTop = await seam(page).locator('[data-bravais-account-slot]').evaluate(node => node.getBoundingClientRect().top);
        expect(accountTop - jumpsBottom).toBeGreaterThanOrEqual(17);
        expect(accountTop - jumpsBottom).toBeLessThan(26);
        await expect(seam(page).locator('[data-bravais-home-seam]')).toHaveAttribute('data-bravais-home-shortcuts', 'column');

        // 電臺頁籤：私人 FM、每日推薦。
        await showTab(page, 'radio');
        expect((await shortcutKinds(page)).map(([kind]) => kind)).toEqual(['personal-fm', 'daily']);
        await expect(shortcut(page, 'personal-fm')).toHaveAttribute('aria-label', 'Personal FM');

        // 收藏專輯頁籤：沒有特殊集合，就沒有入口。
        await showTab(page, 'albums');
        await expect(shortcutsGroup(page)).toHaveCount(0);
        await expect(seam(page).locator('[data-bravais-home-seam]')).not.toHaveAttribute('data-bravais-home-shortcuts', /.*/);

        // probe-b 沒有「我喜歡的音樂」、沒有云盤：歌單頁籤沒有入口。
        await showTab(page, 'playlist');
        expect(await page.evaluate(id => window.__homeProbe!.switchProvider(id), PROBE_PROVIDER_B)).toBe(true);
        await expect(page.locator('.bravais-tile[data-library-card="card:playlist:same"]').first()).toBeAttached();
        await settled(page);
        await expect(shortcutsGroup(page)).toHaveCount(0);

        // 回到 probe-a 又有；退出登入（未登入：牆空著）就沒有。
        expect(await page.evaluate(id => window.__homeProbe!.switchProvider(id), PROBE_PROVIDER_A)).toBe(true);
        await expect(shortcut(page, 'liked')).toBeVisible();
        await page.evaluate(id => window.__homeProbe!.signOut(id), PROBE_PROVIDER_A);
        await expect(page.locator('.bravais-tile[data-library-card]')).toHaveCount(0);
        await expect(shortcutsGroup(page)).toHaveCount(0);
    });

    test('a jump-in opens its collection like its card: from the card on the wall, and Personal FM plays straight away', async ({ page }) => {
        const before = await wallContent(page);
        const likedSlots = Object.entries(before).filter(([, entry]) => entry === 'card:playlist:public').map(([slot]) => slot);
        expect(likedSlots.length).toBeGreaterThan(0);
        await watchFlipOrigin(page);
        await shortcut(page, 'liked').click();
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        expect(await lastOpened(page)).toMatchObject({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'playlist', id: 'public' });
        await expect(page.locator('[data-library-surface="collection"][data-library-renderer="bravais"]')).toHaveCount(1);
        await expect(stage(page)).not.toHaveAttribute('data-bravais-layer', 'home:playlist');
        await expect(stage(page)).toHaveAttribute('data-bravais-shift', 'push');
        await settled(page);
        // 起點磁貼是牆上那張「我喜歡的音樂」（翻牌從它開始），它原地成了新層的第 1 項。
        const origin = await flipOrigin(page);
        expect(origin.slot).not.toBeNull();
        expect(likedSlots).toContain(origin.slot);
        await expect(page.locator(`.bravais-tile[data-bravais-slot="${origin.slot}"] .lattice-poster-badge`)).toHaveText('01');

        // 返回首頁；電臺頁籤的私人 FM：直接播放，不進新層。
        await seam(page).locator('[data-bravais-seam-action="back"]').first().click();
        await expect.poll(() => stack(page)).toEqual([]);
        await settled(page);
        await showTab(page, 'radio');
        await page.evaluate(() => window.__homeProbe!.clearLog());
        await shortcut(page, 'personal-fm').click();
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const fmKeys = Array.from({ length: HOME_FM_COUNT }, (_, index) => onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(HOME_FM_PREFIX, index)));
        expect((await calls(page, 'playSong'))[0]).toMatchObject({ ids: [fmKeys[0]], isFm: true });
        expect(await stack(page)).toEqual([]);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:radio');
    });

    test('local and Navidrome jump-ins reach their collections from any section, centred on the seam when the card is not on the wall', async ({ page }) => {
        await showTab(page, 'local');
        // 本地歌單並進 Folia 之後，本地頁籤的入口只剩「全部歌曲」；「我喜歡」的入口在 Folia 頁籤（本用例末尾）。
        expect((await shortcutKinds(page)).map(([kind, name]) => [kind, name])).toEqual([
            ['all-songs', 'All Songs'],
        ]);
        // 二級切換與入口之間一道分隔線；入口排在二級切換下面（fb11：貼在中段底部，二級切換仍在上面居中）。
        await expect(shortcut(page, 'all-songs')).toHaveText('All Songs');
        // 與啟用的二級切換區分：字號小一級、字重輕、顏色不是強調色。
        const activeLabel = await seam(page).locator('[data-bravais-home-body] .bravais-seam-section.is-active .is-label').evaluate(node => {
            const style = getComputedStyle(node);
            return { size: parseFloat(style.fontSize), weight: Number(style.fontWeight), color: getComputedStyle(node.parentElement!).color };
        });
        const jumpLabel = await shortcut(page, 'all-songs').evaluate(node => {
            const style = getComputedStyle(node.querySelector('.is-label')!);
            return { size: parseFloat(style.fontSize), weight: Number(style.fontWeight), color: getComputedStyle(node).color };
        });
        expect(jumpLabel.size).toBeLessThan(activeLabel.size);
        expect(jumpLabel.weight).toBeLessThan(activeLabel.weight);
        expect(jumpLabel.color).not.toBe(activeLabel.color);
        await expect(seam(page).locator('[data-bravais-home-jumps] .bravais-seam-shortcuts-rule')).toHaveCount(1);
        const sectionsBox = (await seam(page).locator('[data-bravais-home-body] [role="tablist"]').boundingBox())!;
        const shortcutsBox = (await shortcutsGroup(page).boundingBox())!;
        expect(shortcutsBox.y).toBeGreaterThanOrEqual(sectionsBox.y + sectionsBox.height);

        // 切到「專輯」：全部歌曲不在牆上，入口照樣在。
        await section(page, 'Albums').click();
        await settled(page);
        await expect(page.locator(`.bravais-tile[data-library-card="card:folder:${HOME_ALL_SONGS_ID}"]`)).toHaveCount(0);
        // 鍵盤焦點放在牆上一張專輯卡上（往右挪幾格，離開離縫最近的那張）。
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowRight');
        const focused = await page.locator('.bravais-tile[data-bravais-focused]').getAttribute('data-bravais-slot');
        expect(focused).not.toBeNull();
        // 用鍵盤進縫、走到入口上按 Enter（牆上的鍵盤焦點還在那張專輯卡上）。
        await page.keyboard.press('Tab');
        for (let press = 0; press < 16 && (await focusedAction(page)) !== 'shortcut-all-songs'; press += 1) await page.keyboard.press('ArrowDown');
        expect(await focusedAction(page)).toBe('shortcut-all-songs');
        expect(await page.locator('.bravais-tile[data-bravais-focused]').getAttribute('data-bravais-slot')).toBe(focused);
        await watchFlipOrigin(page);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:folder:${HOME_ALL_SONGS_ID}`);
        expect(await lastOpened(page)).toMatchObject({
            source: 'local',
            type: 'folder',
            isVirtual: true,
            songIds: HOME_LOCAL_SONGS.map(song => homeLocalSongId(song.index)),
        });
        await expect(stage(page)).not.toHaveAttribute('data-bravais-layer', 'home:local');
        await expect(stage(page)).toHaveAttribute('data-bravais-shift', 'push');
        await settled(page);
        // 沒有起點磁貼：不拿鍵盤焦點所在的那張專輯卡當起點。
        const origin = await flipOrigin(page);
        expect(origin.slot).not.toBeNull();
        expect(origin.slot).not.toBe(focused);
        await seam(page).locator('[data-bravais-seam-action="back"]').first().click();
        await expect.poll(() => stack(page)).toEqual([]);
        await settled(page);
        await expect(section(page, 'Albums')).toHaveAttribute('aria-selected', 'true');

        // Navidrome：隨機、收藏在歌單 section 裡；從「專輯」section 點「隨機」，集合型別仍是 random。
        await showTab(page, 'navidrome');
        await expect.poll(async () => (await shortcutKinds(page)).map(([kind]) => kind)).toEqual(['navidrome-random', 'navidrome-favorites']);
        await shortcut(page, 'navidrome-random').click();
        await expect.poll(async () => (await lastOpened(page))?.key).toBe('navidrome:random:__navi_random__');
        await seam(page).locator('[data-bravais-seam-action="back"]').first().click();
        await expect.poll(() => stack(page)).toEqual([]);
        await settled(page);

        // Folia 頁籤：「我喜歡」（自帶的聚合歌單，原先是本地頁籤的入口）——牆上那張卡是特殊卡，縫裡有它的直達入口；
        // Folia 組沒有二級切換，所以入口上面沒有分隔線。點入口開啟的就是那張歌單。
        await showTab(page, 'folia');
        expect((await shortcutKinds(page)).map(([kind, name]) => [kind, name])).toEqual([
            ['local-favorites', 'Liked Songs'],
        ]);
        await expect(shortcut(page, 'local-favorites')).toHaveText('Favorites');
        await expect(seam(page).locator('[data-bravais-home-jumps] .bravais-seam-shortcuts-rule')).toHaveCount(0);
        const favoriteCard = page.locator('.bravais-tile[data-bravais-special="local-favorites"]').first();
        await expect(favoriteCard).toBeAttached();
        const favoriteKey = (await favoriteCard.getAttribute('data-library-card'))!;
        expect(favoriteKey).toMatch(/^card:playlist:playlist-/);
        await shortcut(page, 'local-favorites').click();
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:playlist:${favoriteKey.slice('card:playlist:'.length)}`);
        expect(await lastOpened(page)).toMatchObject({ source: 'local', type: 'playlist', isVirtual: true });
    });

    test('the jump-ins are reachable from the keyboard: Tab into the strip, arrows down past the tabs, Enter opens', async ({ page }) => {
        const focusedName = () => focusedAction(page);
        await page.keyboard.press('Tab');
        // 進縫落在選中的一級頁籤（線上組）上。
        expect(await focusedName()).toBe('tab:online');
        const seen: (string | null)[] = [];
        for (let press = 0; press < 12 && (await focusedName()) !== 'shortcut-liked'; press += 1) {
            await page.keyboard.press('ArrowDown');
            seen.push(await focusedName());
        }
        expect(await focusedName()).toBe('shortcut-liked');
        // 方向鍵序列（DOM 順序）：一級頁籤走完是線上組的二級切換（歌單 / 電臺 / 專輯），緊接著是入口，下一個是雲盤。
        expect(seen).toEqual(['tab:local', 'tab:navidrome', 'section:playlist', 'section:radio', 'section:albums', 'shortcut-liked']);
        await page.keyboard.press('ArrowDown');
        expect(await focusedName()).toBe('shortcut-cloud');
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('Enter');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
    });

    test('when the strip runs short the jump-ins give way first, into the more menu, before the tabs shrink', async ({ page }) => {
        await showTab(page, 'local');
        const root = seam(page).locator('[data-bravais-home-seam]');
        const state = async () => `${await root.getAttribute('data-bravais-home-fit')}/${await root.getAttribute('data-bravais-home-shortcuts')}`;
        const order = ['titled/column', 'untitled/column', 'untitled/menu', 'short/menu'];
        const seenAt = new Map<string, number>();
        let previous = 0;
        for (let height = 1100; height >= 480; height -= 10) {
            await page.setViewportSize({ width: BRAVAIS_NARROW_SEAM_VIEWPORT.width, height });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const current = await state();
            const rank = order.indexOf(current);
            expect(rank, `${height}: ${current}`).toBeGreaterThanOrEqual(previous);
            previous = rank;
            if (!seenAt.has(current)) seenAt.set(current, height);
        }
        expect([...seenAt.keys()]).toEqual(order);

        // 挪進選單的入口：排在最前，圖示 + 全名，後面一道分隔線；點它照樣開啟。
        await page.setViewportSize({ width: BRAVAIS_NARROW_SEAM_VIEWPORT.width, height: seenAt.get('untitled/menu')! });
        await expect(root).toHaveAttribute('data-bravais-home-shortcuts', 'menu');
        await expect(shortcutsGroup(page)).toHaveCount(0);
        await seam(page).locator('.bravais-seam-tools [data-bravais-seam-action="more"]').click();
        const menu = seam(page).locator('[data-bravais-seam-menu]');
        await expect(menu).toBeVisible();
        const items = await menu.locator(':scope > *').evaluateAll(elements => elements.map(
            element => (element as HTMLElement).dataset.bravaisSeamAction ?? (element.getAttribute('role') === 'separator' ? 'rule' : '?'),
        ));
        expect(items.slice(0, 2)).toEqual(['shortcut-all-songs', 'rule']);
        await expect(menu.locator('[data-bravais-seam-action="shortcut-all-songs"]')).toHaveText('All Songs');
        await menu.locator('[data-bravais-seam-action="shortcut-all-songs"]').click();
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:folder:${HOME_ALL_SONGS_ID}`);

        // 拉回高處：入口回到中段。
        await seam(page).locator('[data-bravais-seam-action="back"]').first().click();
        await expect.poll(() => stack(page)).toEqual([]);
        await page.setViewportSize({ width: BRAVAIS_NARROW_SEAM_VIEWPORT.width, height: 1100 });
        await expect(root).toHaveAttribute('data-bravais-home-shortcuts', 'column');
    });
});
