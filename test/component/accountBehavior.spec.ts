import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
    ACCOUNT_ALPHA,
    ACCOUNT_BETA,
    ACCOUNT_CANCEL_COOLDOWN_MS,
    ACCOUNT_GAMMA,
    ACCOUNT_MODO,
    ACCOUNT_NETEASE,
    ACCOUNT_QQ,
    ACCOUNT_QUILL,
    accountRule,
} from '../../dev/probes/accountBehavior/accountFixtureRules';
import type { AccountCall, AccountCallOp, AccountQrState, AccountSelfCheckScript } from '../../dev/probes/accountBehavior/probeApi';
import '../../dev/probes/accountBehavior/probeApi';
import { BRAVAIS_NARROW_SEAM_VIEWPORT } from './bravaisHomeNav';

// test/component/accountBehavior.spec.ts
// 線上賬戶的行為迴歸閘門（Library v2 賬戶重構 A0 起每一步都跑）：掃碼登入、選平臺、切換、登出。
//
// 斷言的是語義：呼叫賬（要碼 / 輪詢 / keyed 取消 / 讀賬號 / 宿主登出 / 切換清理，見 dev/probes/accountBehavior/probeApi.ts）、
// 賬戶 store、當前平臺，再加上介面上使用者能看到的結果（登入視窗的標題與那一句話、重試、詳情裡的診斷入口）。
//
// 登入、切換、退出登入都在共用的登入窗口裡（src/components/login：App 掛一個 LoginHost，探針照著掛；視窗左邊是平臺那一列
// `listbox "Online music provider"`，右邊是選中那一行的賬號 / 登入）。各 suite 只是進這個視窗的門不同，用例按 suite 引數化的
// 就是這道門，集中在下面的驅動裡：
// - grid：右下角的切換器（data-testid="online-provider-switcher"）只是一個按鈕，點了開啟登入視窗、開在正在用的平臺上；
//   當前平臺未登入時首頁還有一個「Login」按鈕，開啟視窗但不替用的人選平臺。選一行：已登入 / 不用登入的平臺給「Switch to …」，
//   未登入的平臺當場開始登入。全部用滑鼠點。
// - tui：首頁線上頁籤的平臺列表（未登入時就是頁籤內容，已登入時 F2 開啟），用按鍵（↑↓ / Home 移動、Enter 選、Delete 登出）。
//   選已登入的平臺直接切；選未登入的平臺開啟同一個登入視窗。TUI 自己的登入框已經沒有了。
// 標題字首 `[grid]` / `[tui]` 的用例對兩個 suite 各跑一遍（看的是「從這道門進去之後」的切換、登入、關窗、登出）；
// `[login-window]` 的用例只看窗口裡面（二維碼壽命、失敗的情況與診斷、登入方式、本地後端），兩個 suite 是同一個視窗，
// 只從網格進一遍；`[switch]` 在兩套之間切換。
// bravais 沒有自己的賬戶介面：首頁窄縫裡的賬戶入口只打開同一個登入視窗，最後的 `[bravais]` 用例只看入口在、點了視窗開啟、
// 沒有替用的人選平臺。
//
// 時序：二維碼每 2 秒輪詢一次（core/account/providerLoginSession.service 的 PROVIDER_LOGIN_POLL_INTERVAL_MS），探針用真即時鍾，所以
// 編排的狀態要在要碼之前排好，每一步最多等一個輪詢週期。登入確認、賬號讀到之後視窗放一段登入成功的動畫才關。

const SUITES = ['grid', 'tui'] as const;
type Suite = (typeof SUITES)[number];

const shortName = (providerId: string) => accountRule(providerId)!.shortName;

// ---- 探針介面 ----
const calls = (page: Page, op?: AccountCallOp, providerId?: string): Promise<AccountCall[]> => page.evaluate(
    ([callOp, callProvider]) => window.__accountProbe!.calls().filter(call => (
        (callOp === null || call.op === callOp) && (callProvider === null || call.providerId === callProvider)
    )),
    [op ?? null, providerId ?? null] as const,
);
const countCalls = async (page: Page, op: AccountCallOp, providerId?: string) => (await calls(page, op, providerId)).length;
const lastKey = async (page: Page, providerId: string) => (await calls(page, 'create', providerId)).at(-1)?.key;
const activeProvider = (page: Page) => page.evaluate(() => window.__accountProbe!.activeProvider());
const accountStatus = (page: Page, providerId: string) => page.evaluate(id => window.__accountProbe!.accountStatus(id), providerId);
const pendingSwitch = (page: Page) => page.evaluate(() => window.__accountProbe!.pendingSwitch());
const requestGeneration = (page: Page) => page.evaluate(() => window.__accountProbe!.requestGeneration());
const scriptQr = (page: Page, providerId: string, states: AccountQrState[]) => page.evaluate(
    ([id, queued]) => window.__accountProbe!.scriptQr(id, queued),
    [providerId, states] as const,
);
const setQrTtl = (page: Page, providerId: string, ttlMs: number | null) => page.evaluate(
    ([id, ttl]) => window.__accountProbe!.setQrTtl(id, ttl),
    [providerId, ttlMs] as const,
);
const setSelfCheck = (page: Page, providerId: string, script: AccountSelfCheckScript | null) => page.evaluate(
    ([id, value]) => window.__accountProbe!.setSelfCheck(id, value),
    [providerId, script] as const,
);
const setAccount = (page: Page, providerId: string, status: 'authenticated' | 'anonymous') => page.evaluate(
    ([id, value]) => window.__accountProbe!.setAccount(id, value),
    [providerId, status] as const,
);
const setActive = (page: Page, providerId: string) => page.evaluate(id => window.__accountProbe!.setActive(id), providerId);
const requestSwitch = (page: Page, providerId: string) => page.evaluate(id => window.__accountProbe!.requestSwitch(id), providerId);
const switchResult = (page: Page) => page.evaluate(() => window.__accountProbe!.switchResult());

// ---- 登入視窗（兩個 suite 共用）：role=dialog，accessible name = 標題（選中平臺後是「Log in to 平臺名」） ----
const loginDialog = (page: Page) => page.getByRole('dialog');
/** 平臺那一列是 listbox，每個平臺一行 option（data-row = 平臺 id，選中的那一行 aria-selected）。 */
const loginWindowPlatforms = (page: Page) => loginDialog(page).getByRole('listbox', { name: 'Online music provider' });
const platformRow = (page: Page, providerId: string) => loginWindowPlatforms(page).locator(`[role="option"][data-row="${providerId}"]`);
/** 右邊那一句標題：現在怎麼了（等著掃、掃過了、哪一種失敗）。 */
const headline = (page: Page) => loginDialog(page).getByRole('heading', { level: 3 });
/** 二維碼圖片（探針的假二維碼把會話 key 寫在圖片裡）；過期之後它淡淡地留在重新整理按鈕裡。 */
const qrImage = (page: Page) => loginDialog(page).locator('img[src*="data-qr-key"]');
/** 等著掃的那一張：不在重新整理按鈕裡。 */
const liveQrImage = (page: Page) => loginDialog(page).locator(':not(button) > img[src*="data-qr-key"]');
const expectQrKey = async (page: Page, key: string | undefined) => {
    expect(key).toBeTruthy();
    await expect(qrImage(page)).toHaveAttribute('src', new RegExp(encodeURIComponent(key!).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
};
const HEADLINE = {
    scanned: 'Scanned! Confirm on your phone.',
    /** 沒掃就過期：不算失敗，沒有詳情。 */
    expired: 'The QR code has expired',
    /** 掃過才過期：算失敗，第二行才是「The QR code has expired」。 */
    expiredAfterScan: 'Not confirmed on the phone',
    /** 平臺什麼都沒說的失敗。 */
    failed: 'Sign-in failed',
    accountNotRead: 'Failed to read the account',
    chooseMethod: 'Choose sign-in method',
} as const;
/** 等著掃碼：二維碼在，標題是平臺的登入標題（假 provider 沒有自己的登入文案，就是「Log in to 平臺名」）。 */
const expectWaitingForScan = async (page: Page, providerId: string) => {
    await expect(liveQrImage(page)).toBeVisible();
    await expect(headline(page)).toHaveText(`Log in to ${shortName(providerId)}`);
};
/** 重試：訊息裡的那個按鈕。沒掃就過期時二維碼那一塊上還有一個同名的重新整理鈕（在它前面），所以取最後一個。 */
const retryButton = (page: Page) => loginDialog(page).getByRole('button', { name: 'Refresh QR code' }).last();
/** 失敗的詳情（事實、自檢結論、複製診斷與意見回饋）收在「Details」下面；有它就是「這一次給診斷」。 */
const detailsToggle = (page: Page) => loginDialog(page).getByRole('button', { name: 'Details' });
const diagnosticsButton = (page: Page) => loginDialog(page).getByRole('button', { name: 'Copy diagnostics' });
const methodButton = (page: Page, label: 'QQ scan' | 'WeChat scan') => loginDialog(page).getByRole('button', { name: label });
const restartButton = (page: Page) => loginDialog(page).getByRole('button', { name: /Restart backend|Restarting…/ });
const switchToButton = (page: Page, providerId: string) => (
    loginDialog(page).getByRole('button', { name: `Switch to ${shortName(providerId)}`, exact: true })
);
const windowLogoutButton = (page: Page) => loginDialog(page).getByRole('button', { name: 'Logout' });
const closeLogin = async (page: Page) => {
    await loginDialog(page).getByRole('button', { name: 'Close', exact: true }).click();
};
/** 換掉剪貼簿寫入，之後用 copiedText 讀回寫進去的內容。 */
const captureClipboard = (page: Page) => page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (text: string) => { (window as unknown as { __copied?: string }).__copied = text; } },
    });
});
const copiedText = (page: Page) => page.evaluate(() => (window as unknown as { __copied?: string }).__copied ?? '');

// ---- grid 的門：右下角的切換器（一個按鈕）與未登入首頁的「Login」按鈕 ----
const switcher = (page: Page) => page.getByTestId('online-provider-switcher');
const switcherToggle = (page: Page) => switcher(page).getByRole('button', { name: 'Switch online music provider' });
/** 切換器上畫的平臺（正在用的那個）。 */
const switcherPill = (page: Page) => switcher(page).locator('[data-login-pill]');
const gridGuestLogin = (page: Page) => page.getByRole('button', { name: 'Login', exact: true });
/** 開啟登入視窗（已經開著就不動）：點切換器，視窗開在正在用的平臺上。 */
const openLoginFromSwitcher = async (page: Page) => {
    if (await loginDialog(page).count() === 0) await switcherToggle(page).click();
    await expect(loginWindowPlatforms(page)).toBeVisible();
};

// ---- tui 的門：首頁線上頁籤的平臺列表 ----
const tuiHome = (page: Page) => page.locator('[data-library-home="tui"]');
const tuiAccounts = (page: Page) => page.locator('[data-tui-accounts]');
const tuiAccountRow = (page: Page, providerId: string) => tuiAccounts(page).locator(`[data-tui-account-provider="${providerId}"]`);
const tuiLogoutButtons = (page: Page) => tuiAccounts(page).locator('[data-tui-account-logout]');
/** 開啟平臺列表：未登入時它就是線上頁籤的內容，已登入時按 F2。 */
const tuiOpenAccounts = async (page: Page) => {
    if (await tuiAccounts(page).count() === 0) await page.keyboard.press('F2');
    await expect(tuiAccounts(page)).toBeVisible();
};
/** 平臺列表裡把焦點移到某個平臺上：Home 回到第一行，再按 ↓。 */
const tuiFocusProvider = async (page: Page, providerId: string) => {
    await tuiOpenAccounts(page);
    const ids = await tuiAccounts(page).locator('[data-tui-account-provider]')
        .evaluateAll(rows => rows.map(row => row.getAttribute('data-tui-account-provider')));
    const index = ids.indexOf(providerId);
    expect(index, `${providerId} in ${ids.join(', ')}`).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Home');
    for (let step = 0; step < index; step += 1) await page.keyboard.press('ArrowDown');
    await expect(tuiAccountRow(page, providerId)).toHaveAttribute('data-focused', 'true');
};

// ---- 切換確認：現在切換不再先問，哪個 suite 都不該出現（網格的 ConfirmDialog 與 TUI 的確認層標題都是這一句） ----
const switchConfirm = (page: Page) => page.getByRole('heading', { name: 'Switch online music provider' });

// ---- bravais：首頁窄縫裡的賬戶入口（未登入時是「連線線上平臺」），點了開啟共用的登入視窗 ----
const bravaisStage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const bravaisSwitcher = (page: Page) => page.locator('[data-bravais-account-slot] [data-bravais-account]');
const bravaisConnect = (page: Page) => page.locator('[data-bravais-account-toggle="connect"]');

type AccountDriver = {
    suite: Suite;
    /** 首頁掛好、賬戶入口可用。 */
    ready: (page: Page) => Promise<void>;
    /**
     * 從首頁的入口選一個平臺，走到頭：能直接切的（已登入、不用登入）切過去，要登入的停在登入窗口裡那個平臺的登入上。
     * 網格：切換器 → 登入窗口裡點那一行，給了「Switch to …」就點它；TUI：平臺列表 + Enter。
     */
    selectProvider: (page: Page, providerId: string) => Promise<void>;
    /** 當前平臺未登入時首頁上的入口（網格：「Login」按鈕；TUI：線上頁籤就是平臺列表）。 */
    guestEntry: (page: Page) => Locator;
    /** 從未登入的入口選一個平臺（網格的「Login」開啟視窗但不替用的人選平臺）。 */
    selectFromGuestEntry: (page: Page, providerId: string) => Promise<void>;
    /** 入口上標著某個平臺為當前平臺（網格：切換器上畫的；TUI：平臺列表裡的當前標記）。 */
    expectCurrent: (page: Page, providerId: string) => Promise<void>;
    /** 開啟入口，回里面的登出按鈕（網格：登入窗口裡選中那一行的「Logout」；TUI：平臺列表裡的）。 */
    openLogoutEntries: (page: Page) => Promise<Locator>;
    /** 登出按鈕是哪個平臺的。 */
    expectLogoutOn: (page: Page, providerId: string) => Promise<void>;
    /** 登出當前平臺。 */
    logoutCurrent: (page: Page, providerId: string) => Promise<void>;
    /** 收起入口（網格的登入視窗；TUI 的 F2 列表——未登入時它是頁籤內容，留著）。 */
    closeEntry: (page: Page) => Promise<void>;
};

const GRID_DRIVER: AccountDriver = {
    suite: 'grid',
    ready: async page => {
        await expect(switcher(page)).toBeVisible();
    },
    selectProvider: async (page, providerId) => {
        await openLoginFromSwitcher(page);
        const row = platformRow(page, providerId);
        // 已經選中的那一行不再點：視窗開在它上面時登入已經開始了。
        if (await row.getAttribute('aria-selected') !== 'true') await row.click();
        await expect(row).toHaveAttribute('aria-selected', 'true');
        // 選中的行和右邊那一幅是同一次渲染：有「Switch to …」就是能直接切的平臺，切成了視窗自己關。
        const switchTo = switchToButton(page, providerId);
        if (await switchTo.count() > 0) {
            await switchTo.click();
            await expect(loginDialog(page)).toHaveCount(0);
        }
    },
    guestEntry: gridGuestLogin,
    selectFromGuestEntry: async (page, providerId) => {
        await gridGuestLogin(page).click();
        await expect(loginWindowPlatforms(page)).toBeVisible();
        // 不替用的人選平臺：沒有哪一行被選中，也沒有開始登入。
        await expect(loginWindowPlatforms(page).locator('[role="option"][aria-selected="true"]')).toHaveCount(0);
        expect(await countCalls(page, 'create')).toBe(0);
        await GRID_DRIVER.selectProvider(page, providerId);
    },
    expectCurrent: async (page, providerId) => {
        await expect(switcherPill(page)).toHaveAttribute('data-login-pill', providerId);
    },
    openLogoutEntries: async page => {
        await openLoginFromSwitcher(page);
        return windowLogoutButton(page);
    },
    expectLogoutOn: async (page, providerId) => {
        await expect(platformRow(page, providerId)).toHaveAttribute('aria-selected', 'true');
    },
    logoutCurrent: async page => {
        await windowLogoutButton(page).click();
        // 真的退出了窗口才關。
        await expect(loginDialog(page)).toHaveCount(0);
    },
    closeEntry: async page => {
        if (await loginDialog(page).count() > 0) await closeLogin(page);
        await expect(loginDialog(page)).toHaveCount(0);
    },
};

const TUI_DRIVER: AccountDriver = {
    suite: 'tui',
    ready: async page => {
        await expect(tuiHome(page)).toBeVisible();
    },
    selectProvider: async (page, providerId) => {
        await tuiFocusProvider(page, providerId);
        await page.keyboard.press('Enter');
    },
    guestEntry: page => page.locator('[data-tui-accounts="guest"]'),
    selectFromGuestEntry: async (page, providerId) => {
        await expect(page.locator('[data-tui-accounts="guest"]')).toBeVisible();
        await tuiFocusProvider(page, providerId);
        await page.keyboard.press('Enter');
    },
    expectCurrent: async (page, providerId) => {
        await tuiOpenAccounts(page);
        await expect(tuiAccountRow(page, providerId)).toHaveAttribute('data-current', 'true');
        await expect(tuiAccounts(page).locator('[data-current="true"]')).toHaveCount(1);
    },
    openLogoutEntries: async page => {
        await tuiOpenAccounts(page);
        return tuiLogoutButtons(page);
    },
    expectLogoutOn: async (page, providerId) => {
        await expect(tuiAccountRow(page, providerId).locator('[data-tui-account-logout]')).toHaveCount(1);
    },
    logoutCurrent: async (page, providerId) => {
        await tuiFocusProvider(page, providerId);
        await page.keyboard.press('Delete');
    },
    closeEntry: async page => {
        if (await page.locator('[data-tui-accounts="panel"]').count() > 0) await page.keyboard.press('Escape');
        await expect(page.locator('[data-tui-accounts="panel"]')).toHaveCount(0);
    },
};

const DRIVERS: Record<Suite, AccountDriver> = { grid: GRID_DRIVER, tui: TUI_DRIVER };

const setSuite = async (page: Page, suite: Suite) => {
    await page.evaluate(id => window.__accountProbe!.setSuite(id), suite);
    await expect.poll(() => page.evaluate(() => window.__accountProbe!.suite())).toBe(suite);
    await DRIVERS[suite].ready(page);
};

/** 掛探針、等網格首頁（切換器）出現；要 TUI 時再換過去（與 DEV 浮層同一個 store）。 */
const mountAccount = async (mount: (id: string) => Promise<unknown>, page: Page, suite: Suite = 'grid') => {
    await mount('accountBehavior');
    await expect.poll(() => page.evaluate(() => window.__accountProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await GRID_DRIVER.ready(page);
    if (suite !== 'grid') await setSuite(page, suite);
};

/** 切換不先問：沒有確認框、沒有待確認請求，當前平臺直接換過去。 */
const expectSwitchedWithoutAsking = async (page: Page, providerId: string) => {
    await expect.poll(() => activeProvider(page)).toBe(providerId);
    await expect(switchConfirm(page)).toHaveCount(0);
    expect(await pendingSwitch(page)).toBeNull();
};

for (const suite of SUITES) {
const driver = DRIVERS[suite];

test.describe(`[${suite}] switching`, () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, suite);
    });

    test(`[${suite}] switching to a signed-in provider switches at once and leaves the old provider once`, async ({ page }) => {
        const generation = await requestGeneration(page);

        // 選當前平臺：同一個 provider，不問也不清理（網格：登入視窗開在它的賬號那一幅上，沒有「Switch to …」）。
        await driver.selectProvider(page, ACCOUNT_ALPHA);
        await expect(switchConfirm(page)).toHaveCount(0);
        expect(await pendingSwitch(page)).toBeNull();
        expect(await countCalls(page, 'switch-cleanup')).toBe(0);

        await driver.selectProvider(page, ACCOUNT_BETA);
        // 能直接切的平臺：不問（佇列留著，切換不拿走什麼），不開始登入，登入視窗不留著。
        await expectSwitchedWithoutAsking(page, ACCOUNT_BETA);
        await expect(loginDialog(page)).toHaveCount(0);
        expect(await countCalls(page, 'create')).toBe(0);
        // 離開舊平臺恰好一次、目標是新平臺；提交前作廢一次在途請求；提交後讀一次新平臺的賬號。
        expect((await calls(page, 'switch-cleanup')).map(call => call.providerId)).toEqual([ACCOUNT_BETA]);
        expect(await requestGeneration(page)).toBe(generation + 1);
        await expect.poll(() => calls(page, 'refresh')).toEqual([expect.objectContaining({ providerId: ACCOUNT_BETA, ok: true })]);
        await driver.expectCurrent(page, ACCOUNT_BETA);
    });

    test(`[${suite}] a provider without accounts switches at once too`, async ({ page }) => {
        await driver.selectProvider(page, ACCOUNT_MODO);
        await expectSwitchedWithoutAsking(page, ACCOUNT_MODO);
        await expect(loginDialog(page)).toHaveCount(0);
        expect(await countCalls(page, 'resolve-methods')).toBe(0);
        expect(await countCalls(page, 'create')).toBe(0);
        expect((await calls(page, 'switch-cleanup')).map(call => call.providerId)).toEqual([ACCOUNT_MODO]);
        // 沒有賬戶的源沒有人可問：不讀賬號。
        expect(await countCalls(page, 'refresh')).toBe(0);
    });

    test(`[${suite}] the signed-out home entry follows the same rules as the switcher`, async ({ page }) => {
        // 當前平臺未登入時首頁上的入口（網格：「Login」按鈕，開啟登入視窗、不替用的人選平臺；TUI：線上頁籤就是平臺列表）。
        await setActive(page, ACCOUNT_GAMMA);
        await expect(driver.guestEntry(page)).toBeVisible();

        await driver.selectFromGuestEntry(page, ACCOUNT_QUILL);
        await expect(loginDialog(page)).toBeVisible();
        await expect(platformRow(page, ACCOUNT_QUILL)).toHaveAttribute('aria-selected', 'true');
        await expect(switchConfirm(page)).toHaveCount(0);
        await expect.poll(() => countCalls(page, 'resolve-methods', ACCOUNT_QUILL)).toBe(1);
        expect(await activeProvider(page)).toBe(ACCOUNT_GAMMA);
    });

    test(`[${suite}] picking a signed-in provider on the signed-out home switches at once`, async ({ page }) => {
        await setActive(page, ACCOUNT_GAMMA);
        await expect(driver.guestEntry(page)).toBeVisible();

        await driver.selectFromGuestEntry(page, ACCOUNT_BETA);
        await expectSwitchedWithoutAsking(page, ACCOUNT_BETA);
        await expect(loginDialog(page)).toHaveCount(0);
    });
});

test.describe(`[${suite}] signing in`, () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, suite);
    });

    test(`[${suite}] signing in to another provider opens the login first, then switches to it`, async ({ page }) => {
        await scriptQr(page, ACCOUNT_GAMMA, ['scanned', 'confirmed']);
        await driver.selectProvider(page, ACCOUNT_GAMMA);

        // 未登入的平臺：先登入，不確認；登入視窗開在這個平臺上（TUI 開啟的也是這一個視窗）。
        await expect(loginDialog(page)).toBeVisible();
        await expect(platformRow(page, ACCOUNT_GAMMA)).toHaveAttribute('aria-selected', 'true');
        await expect(switchConfirm(page)).toHaveCount(0);
        expect(await pendingSwitch(page)).toBeNull();
        await expect(loginDialog(page)).toHaveAccessibleName(`Log in to ${shortName(ACCOUNT_GAMMA)}`);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
        await expect.poll(() => calls(page, 'create', ACCOUNT_GAMMA)).toEqual([
            expect.objectContaining({ methodId: null }),
        ]);
        const key = await lastKey(page, ACCOUNT_GAMMA);
        await expectQrKey(page, key);

        await expect(headline(page)).toHaveText(HEADLINE.scanned);
        // 確認後：讀賬號（賬戶先寫進 store）→ 不是當前平臺，直接切過去（不問）→ 視窗放完登入成功的動畫關掉。
        await expectSwitchedWithoutAsking(page, ACCOUNT_GAMMA);
        await expect(loginDialog(page)).toHaveCount(0);
        expect(await accountStatus(page, ACCOUNT_GAMMA)).toBe('authenticated');
        // 離開舊平臺恰好一次；啟用這一步不再讀賬號：登入事務裡的那一次就是全部。
        expect((await calls(page, 'switch-cleanup')).map(call => call.providerId)).toEqual([ACCOUNT_GAMMA]);
        expect((await calls(page, 'refresh')).map(call => call.providerId)).toEqual([ACCOUNT_GAMMA]);
        // 已確認的會話換成了登入憑據，不再取消。
        expect(await countCalls(page, 'cancel', ACCOUNT_GAMMA)).toBe(0);
        await driver.expectCurrent(page, ACCOUNT_GAMMA);
    });

    test(`[${suite}] signing in to the current provider needs no confirmation`, async ({ page }) => {
        await setActive(page, ACCOUNT_GAMMA);
        await scriptQr(page, ACCOUNT_GAMMA, ['confirmed']);
        await driver.selectProvider(page, ACCOUNT_GAMMA);
        await expect(loginDialog(page)).toBeVisible();

        await expect.poll(() => accountStatus(page, ACCOUNT_GAMMA)).toBe('authenticated');
        await expect(loginDialog(page)).toHaveCount(0);
        await expect(switchConfirm(page)).toHaveCount(0);
        expect(await pendingSwitch(page)).toBeNull();
        expect(await activeProvider(page)).toBe(ACCOUNT_GAMMA);
        expect(await countCalls(page, 'switch-cleanup')).toBe(0);
        expect(await countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(1);
    });
});

test.describe(`[${suite}] closing`, () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, suite);
    });

    test(`[${suite}] closing the login cancels the session and stops polling`, async ({ page }) => {
        await driver.selectProvider(page, ACCOUNT_GAMMA);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
        const key = await lastKey(page, ACCOUNT_GAMMA);
        await closeLogin(page);
        await expect(loginDialog(page)).toHaveCount(0);
        await expect.poll(() => calls(page, 'cancel')).toEqual([expect.objectContaining({ providerId: ACCOUNT_GAMMA, key })]);
        const checks = await countCalls(page, 'check');
        await page.waitForTimeout(2_500);
        expect(await countCalls(page, 'check')).toBe(checks);
        expect(await activeProvider(page)).toBe(ACCOUNT_ALPHA);
    });
});

test.describe(`[${suite}] logout`, () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, suite);
    });

    test(`[${suite}] logging out runs that provider's injected logout and leaves the other providers signed in`, async ({ page }) => {
        const logoutEntries = await driver.openLogoutEntries(page);
        // 入口開啟時登出按鈕只有一個，是當前平臺的（TUI 的平臺列表只在當前平臺那一行放它；登入視窗開在當前平臺上）。
        await expect(logoutEntries).toHaveCount(1);
        await driver.expectLogoutOn(page, ACCOUNT_ALPHA);
        if (suite === 'grid') {
            // 登入窗口裡選中的任何一個已登入的平臺都能退出（不只是當前平臺）：選 beta，這一幅也有「Logout」，外加「Switch to」。
            await platformRow(page, ACCOUNT_BETA).click();
            await expect(switchToButton(page, ACCOUNT_BETA)).toBeVisible();
            await expect(logoutEntries).toHaveCount(1);
            await platformRow(page, ACCOUNT_ALPHA).click();
            await expect(platformRow(page, ACCOUNT_ALPHA)).toHaveAttribute('aria-selected', 'true');
            await expect(switchToButton(page, ACCOUNT_BETA)).toHaveCount(0);
        }

        await driver.logoutCurrent(page, ACCOUNT_ALPHA);
        await expect.poll(() => calls(page, 'host-logout')).toEqual([expect.objectContaining({ providerId: ACCOUNT_ALPHA })]);
        await expect.poll(() => calls(page, 'auth-logout')).toEqual([expect.objectContaining({ providerId: ACCOUNT_ALPHA })]);
        // 退出只把這個平臺的歌移出播放器，一次。
        expect((await calls(page, 'drop-songs')).map(call => call.providerId)).toEqual([ACCOUNT_ALPHA]);
        await expect.poll(() => accountStatus(page, ACCOUNT_ALPHA)).toBe('anonymous');
        expect(await activeProvider(page)).toBe(ACCOUNT_ALPHA);
        expect(await accountStatus(page, ACCOUNT_BETA)).toBe('authenticated');
        await expect(switchConfirm(page)).toHaveCount(0);

        // 當前平臺登出後（未登入）：入口裡沒有任何登出按鈕（網格的視窗開在它的登入上）。
        await expect(await driver.openLogoutEntries(page)).toHaveCount(0);
        await driver.closeEntry(page);
    });
});
}

// 登入窗口裡面的事：兩個 suite 是同一個視窗，只從網格的切換器進一遍。
test.describe('[login-window] signing in', () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
    });

    test('[login-window] a failed account read after confirmation keeps the window on the failure with retry and diagnostics', async ({ page }) => {
        await page.evaluate(id => window.__accountProbe!.failRefresh(id, 1), ACCOUNT_GAMMA);
        await scriptQr(page, ACCOUNT_GAMMA, ['confirmed']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);

        await expect.poll(() => calls(page, 'refresh')).toEqual([expect.objectContaining({ providerId: ACCOUNT_GAMMA, ok: false })]);
        await expect(loginDialog(page)).toBeVisible();
        await expect(headline(page)).toHaveText(HEADLINE.accountNotRead);
        await expect(detailsToggle(page)).toBeVisible();
        await expect(retryButton(page)).toBeVisible();
        await expect(switchConfirm(page)).toHaveCount(0);
        // 沒讀到賬號：不算登入上（賬戶 store 記下這一次沒讀成，平臺那一行仍是未登入），也不切過去。
        expect(await accountStatus(page, ACCOUNT_GAMMA)).toBe('error');
        await expect(platformRow(page, ACCOUNT_GAMMA)).toContainText('Not signed in');
        expect(await activeProvider(page)).toBe(ACCOUNT_ALPHA);
        expect(await countCalls(page, 'switch-cleanup')).toBe(0);
    });

    test('[login-window] several sign-in methods: no QR before a choice, one live session across choices', async ({ page }) => {
        await GRID_DRIVER.selectProvider(page, ACCOUNT_QUILL);
        await expect(loginDialog(page)).toBeVisible();
        // 步驟一：佔位框，不要碼，沒有重試。
        await expect(headline(page)).toHaveText(HEADLINE.chooseMethod);
        await expect(loginDialog(page).getByText('Pick a sign-in method to generate the QR code')).toBeVisible();
        await expect.poll(() => countCalls(page, 'resolve-methods', ACCOUNT_QUILL)).toBe(1);
        await expect(methodButton(page, 'QQ scan')).toHaveAttribute('aria-pressed', 'false');
        await expect(retryButton(page)).toHaveCount(0);
        await page.waitForTimeout(500);
        expect(await countCalls(page, 'create')).toBe(0);

        await methodButton(page, 'QQ scan').click();
        await expect.poll(() => calls(page, 'create', ACCOUNT_QUILL)).toEqual([expect.objectContaining({ methodId: 'qq' })]);
        const first = await lastKey(page, ACCOUNT_QUILL);
        await expectQrKey(page, first);
        // 選了之後登入方式還留著，可以再換。
        await expect(methodButton(page, 'QQ scan')).toHaveAttribute('aria-pressed', 'true');
        await expect(methodButton(page, 'WeChat scan')).toHaveAttribute('aria-pressed', 'false');
        await expectWaitingForScan(page, ACCOUNT_QUILL);

        // 換方式：舊會話按自己的 provider 取消，再要新碼；任何時候只有一個活躍會話。
        await methodButton(page, 'WeChat scan').click();
        await expect.poll(() => calls(page, 'create', ACCOUNT_QUILL)).toHaveLength(2);
        const second = await lastKey(page, ACCOUNT_QUILL);
        expect((await calls(page, 'create', ACCOUNT_QUILL))[1].methodId).toBe('wechat');
        await expect.poll(() => calls(page, 'cancel')).toEqual([expect.objectContaining({ providerId: ACCOUNT_QUILL, key: first })]);
        await expectQrKey(page, second);

        // 後端報過期（沒掃過）：不算失敗，沒有詳情；重試沿用已選的方式，並取消過期的那個會話。
        await scriptQr(page, ACCOUNT_QUILL, ['expired']);
        await expect(headline(page)).toHaveText(HEADLINE.expired);
        await expect(detailsToggle(page)).toHaveCount(0);
        await retryButton(page).click();
        await expect.poll(() => calls(page, 'create', ACCOUNT_QUILL)).toHaveLength(3);
        expect((await calls(page, 'create', ACCOUNT_QUILL))[2].methodId).toBe('wechat');
        expect((await calls(page, 'cancel')).map(call => call.key)).toEqual([first, second]);
        const third = await lastKey(page, ACCOUNT_QUILL);

        await closeLogin(page);
        await expect(loginDialog(page)).toHaveCount(0);
        await expect.poll(async () => (await calls(page, 'cancel')).map(call => call.key)).toEqual([first, second, third]);
    });

    test('[login-window] choosing another platform stops the previous session first, keyed to the provider that started it', async ({ page }) => {
        // 先給 gamma 要了碼，再在平臺那一列選 quill（多方式，停在選方式、不要碼）。
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
        const key = await lastKey(page, ACCOUNT_GAMMA);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_QUILL);
        // 單一在途登入：開始新的登入時先停掉舊會話——取消的是 gamma 的會話、交給 gamma，而不是等到關窗。
        await expect.poll(() => calls(page, 'cancel')).toEqual([expect.objectContaining({ providerId: ACCOUNT_GAMMA, key })]);
        await expect(loginDialog(page).getByText('Pick a sign-in method to generate the QR code')).toBeVisible();
        expect(await countCalls(page, 'create', ACCOUNT_QUILL)).toBe(0);
        // 舊會話停了就不再輪詢。
        const checks = await countCalls(page, 'check', ACCOUNT_GAMMA);
        await page.waitForTimeout(2_500);
        expect(await countCalls(page, 'check', ACCOUNT_GAMMA)).toBe(checks);

        // 關窗時沒有活著的會話可取消：取消記錄仍只有 gamma 那一條。
        await closeLogin(page);
        await expect(loginDialog(page)).toHaveCount(0);
        await page.waitForTimeout(300);
        expect(await calls(page, 'cancel')).toEqual([expect.objectContaining({ providerId: ACCOUNT_GAMMA, key })]);
    });
});

test.describe('[login-window] QR lifetime', () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
    });

    test('[login-window] the TTL expires and cancels the code; an unscanned expiry is not a failure', async ({ page }) => {
        await setQrTtl(page, ACCOUNT_GAMMA, 1200);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
        const key = await lastKey(page, ACCOUNT_GAMMA);

        await expect(headline(page)).toHaveText(HEADLINE.expired);
        await expect.poll(() => calls(page, 'cancel')).toEqual([expect.objectContaining({ providerId: ACCOUNT_GAMMA, key })]);
        await expect(retryButton(page)).toBeVisible();
        await expect(detailsToggle(page)).toHaveCount(0);
        // 到點即停：之後不再輪詢。
        const checks = await countCalls(page, 'check');
        await page.waitForTimeout(2_500);
        expect(await countCalls(page, 'check')).toBe(checks);

        await setQrTtl(page, ACCOUNT_GAMMA, null);
        await retryButton(page).click();
        await expect.poll(() => countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(2);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
        await expectQrKey(page, await lastKey(page, ACCOUNT_GAMMA));
    });

    test('[login-window] expiring after a scan counts as a failure and offers diagnostics', async ({ page }) => {
        // TTL 計時：第一次輪詢（約 2 秒）報已掃碼，3.5 秒到點。
        await setQrTtl(page, ACCOUNT_GAMMA, 3_500);
        await scriptQr(page, ACCOUNT_GAMMA, ['scanned']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        const key = await lastKey(page, ACCOUNT_GAMMA);
        await expect(headline(page)).toHaveText(HEADLINE.scanned);
        await expect(headline(page)).toHaveText(HEADLINE.expiredAfterScan);
        await expect(loginDialog(page).getByText(HEADLINE.expired, { exact: true })).toBeVisible();
        // 掃過碼才過期算失敗：有詳情，展開是這一次的事實和複製診斷。
        await expect(detailsToggle(page)).toBeVisible();
        await expect(diagnosticsButton(page)).toHaveCount(0);
        await detailsToggle(page).click();
        await expect(loginDialog(page).getByText('Not finished · expired-after-scan')).toBeVisible();
        await expect(diagnosticsButton(page)).toBeVisible();
        expect((await calls(page, 'cancel')).map(call => call.key)).toEqual([key]);

        // 後端報的過期同理：掃過才算失敗。
        await setQrTtl(page, ACCOUNT_GAMMA, null);
        await scriptQr(page, ACCOUNT_GAMMA, ['scanned', 'expired']);
        await retryButton(page).click();
        await expect(headline(page)).toHaveText(HEADLINE.scanned);
        await expect(detailsToggle(page)).toHaveCount(0);
        await expect(headline(page)).toHaveText(HEADLINE.expiredAfterScan);
        await expect(detailsToggle(page)).toBeVisible();
    });
});

test.describe('[login-window] failures and diagnostics', () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
    });

    // 各平臺的掃碼失敗走同一套規則（對照組 gamma，QQ 不例外）：標題說是哪一種情況，「Details」下面是事實、自檢結論、
    // 複製診斷與意見回饋。失敗後由會話自動跑一次自檢。
    test('[login-window] a failure the platform asks to wait on holds the retry until the wait ends', async ({ page }) => {
        // 使用者在手機上取消：平臺報錯並要求等一會兒（探針縮短到 ACCOUNT_CANCEL_COOLDOWN_MS）才能再要碼。
        await scriptQr(page, ACCOUNT_GAMMA, ['canceled']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expect(headline(page)).toHaveText(`${shortName(ACCOUNT_GAMMA)}: try again later`);
        // 平臺的原話引在標題下面。
        await expect(loginDialog(page).getByText('probe: canceled on device', { exact: true })).toBeVisible();
        // 等的時候重試是一個倒數的佔位，不是按鈕；這期間不要碼。
        const countdown = loginDialog(page).getByText(/^Try again in \d+ s$/);
        await expect(countdown).toBeVisible();
        await expect(retryButton(page)).toHaveCount(0);
        expect(await countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(1);

        // 等完：倒數換成重試按鈕。
        await expect(retryButton(page)).toBeVisible({ timeout: ACCOUNT_CANCEL_COOLDOWN_MS + 2_000 });
        await expect(countdown).toHaveCount(0);
        expect(await countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(1);
        await scriptQr(page, ACCOUNT_GAMMA, ['waiting']);
        await retryButton(page).click();
        await expect.poll(() => countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(2);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
    });

    test('[login-window] a failed QQ sign-in offers retry and diagnostics like other providers', async ({ page }) => {
        await scriptQr(page, ACCOUNT_GAMMA, ['error']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expect(headline(page)).toHaveText(HEADLINE.failed);
        await expect(detailsToggle(page)).toBeVisible();
        await closeLogin(page);
        await expect(loginDialog(page)).toHaveCount(0);

        await scriptQr(page, ACCOUNT_QQ, ['scanned', 'error']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_QQ);
        await expect(headline(page)).toHaveText(HEADLINE.scanned);
        await expect(headline(page)).toHaveText(HEADLINE.failed);
        await expect(retryButton(page)).toBeVisible();
        await expect(detailsToggle(page)).toBeVisible();
        // 複製 QQ 的診斷報告：換掉剪貼簿寫入，讀回寫進去的內容。
        await captureClipboard(page);
        await detailsToggle(page).click();
        await diagnosticsButton(page).click();
        await expect.poll(() => copiedText(page)).toContain('### Folia QR login diagnostics');
        expect(await copiedText(page)).toContain(`provider: ${ACCOUNT_QQ}`);

        // 重試後新會話失敗同樣給診斷。
        await scriptQr(page, ACCOUNT_QQ, ['error']);
        await retryButton(page).click();
        await expect.poll(() => countCalls(page, 'create', ACCOUNT_QQ)).toBe(2);
        await expect(headline(page)).toHaveText(HEADLINE.failed);
        await expect(detailsToggle(page)).toBeVisible();
    });

    test('[login-window] a failed sign-in runs the automatic check once and shows where the connection broke', async ({ page }) => {
        await setSelfCheck(page, ACCOUNT_GAMMA, 'tls-reset');
        await scriptQr(page, ACCOUNT_GAMMA, ['error']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expect(headline(page)).toHaveText(HEADLINE.failed);
        await expect.poll(() => countCalls(page, 'self-check', ACCOUNT_GAMMA)).toBe(1);

        // 詳情一開始收著：展開之後才有自檢結論、複製與意見回饋。
        const verdict = loginDialog(page).getByText(/The connection to the Gamma servers was cut during the encryption handshake \(probe\.example 203\.0\.113\.7 \(IPv4\): ECONNRESET\)/);
        await expect(detailsToggle(page)).toHaveAttribute('aria-expanded', 'false');
        await expect(diagnosticsButton(page)).toHaveCount(0);
        await detailsToggle(page).click();
        await expect(loginDialog(page).getByText('Automatic check', { exact: true })).toBeVisible();
        await expect(verdict).toBeVisible();
        // 官方建置、不是一開始就失敗：照常去 GitHub 意見回饋。
        await expect(loginDialog(page).getByRole('button', { name: 'Report on GitHub' })).toBeVisible();
        expect(await countCalls(page, 'self-check', ACCOUNT_GAMMA)).toBe(1);

        // 報告裡帶著同一個結論與逐層的結果。
        await captureClipboard(page);
        await diagnosticsButton(page).click();
        await expect.poll(() => copiedText(page)).toContain('verdict: tls-reset');
        const copied = await copiedText(page);
        expect(copied).toContain('v4 203.0.113.7: tcp 10ms → ECONNRESET at tls: read ECONNRESET');
        expect(copied).toContain('probe: acct-gamma diagnostics');
    });

    test('[login-window] an automatic check that fails says so', async ({ page }) => {
        await setSelfCheck(page, ACCOUNT_QQ, 'error');
        await scriptQr(page, ACCOUNT_QQ, ['error']);
        await GRID_DRIVER.selectProvider(page, ACCOUNT_QQ);
        await expect(headline(page)).toHaveText(HEADLINE.failed);
        await detailsToggle(page).click();
        await expect(loginDialog(page).getByText('The automatic check could not finish: probe: self-check unavailable')).toBeVisible();
        expect(await countCalls(page, 'self-check', ACCOUNT_QQ)).toBe(1);
    });
});

test.describe('[login-window] NetEase backend', () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
    });

    test('[login-window] a backend failure shows the cause and restart instead of retry; a successful restart asks for a code', async ({ page }) => {
        const serviceDown = `The local ${shortName(ACCOUNT_NETEASE)} service is not running`;
        await page.evaluate(() => window.__accountProbe!.setNeteaseBackend({
            supported: true,
            status: 'error',
            error: 'probe: xeapi key missing',
        }));

        // 只有網易帶著本地服務：別的平臺照常出碼。
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expectWaitingForScan(page, ACCOUNT_GAMMA);
        await expect(restartButton(page)).toHaveCount(0);
        await closeLogin(page);
        await expect(loginDialog(page)).toHaveCount(0);

        await GRID_DRIVER.selectProvider(page, ACCOUNT_NETEASE);
        await expect(loginDialog(page)).toHaveAccessibleName(`Log in to ${shortName(ACCOUNT_NETEASE)}`);
        await expect(headline(page)).toHaveText(serviceDown);
        // 平臺沒說話時引本地服務自己的錯誤原話。
        await expect(loginDialog(page).getByText('probe: xeapi key missing')).toBeVisible();
        await expect(restartButton(page)).toHaveText('Restart backend');
        // 要碼照常發出（後端沒起來所以失敗）：重試被「重啟後端」換掉，診斷照樣給——
        // 報告裡有拉起的每一步與錯誤原文，重啟解決不了時使用者可以直接意見回饋。
        await expect.poll(() => countCalls(page, 'create', ACCOUNT_NETEASE)).toBe(1);
        await expect(retryButton(page)).toHaveCount(0);
        await expect(detailsToggle(page)).toBeVisible();
        await expect(qrImage(page)).toHaveCount(0);

        // 重啟失敗：故障留著，不要碼。
        await page.evaluate(() => window.__accountProbe!.setBackendRestart('error', 300));
        await restartButton(page).click();
        await expect.poll(() => countCalls(page, 'backend-restart')).toBe(1);
        await expect(restartButton(page)).toHaveText('Restart backend');
        await expect(restartButton(page)).toBeEnabled();
        await expect(headline(page)).toHaveText(serviceDown);
        expect(await countCalls(page, 'create', ACCOUNT_NETEASE)).toBe(1);

        // 重啟成功：故障消失，自動要碼。
        await page.evaluate(() => window.__accountProbe!.setBackendRestart('running', 600));
        await restartButton(page).click();
        await expect(restartButton(page)).toHaveText('Restarting…');
        await expect(restartButton(page)).toBeDisabled();
        await expect.poll(() => countCalls(page, 'create', ACCOUNT_NETEASE)).toBe(2);
        await expectWaitingForScan(page, ACCOUNT_NETEASE);
        await expect(restartButton(page)).toHaveCount(0);
        await expectQrKey(page, await lastKey(page, ACCOUNT_NETEASE));
        expect(await countCalls(page, 'backend-restart')).toBe(2);
    });
});

// 登入視窗掛在首頁外面（App 最外層，探針照著掛），登入會話在賬戶 controller 裡（宿主持有，換 suite 不重建）：
// 換 suite 只換首頁，視窗與會話都留著。TUI 沒有自己的登入框；切換不先問，哪個 suite 都不出確認框。
test.describe('[switch] grid and TUI share the login window', () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
    });

    test('[switch] with the TUI selected, the shared login window answers a sign-in, and switches ask nothing', async ({ page }) => {
        await setSuite(page, 'tui');
        await expect(switcher(page)).toHaveCount(0);

        // 登入：TUI 的平臺列表開啟共用的登入視窗（有平臺那一列，不是 TUI 自己的登入框），掃碼確認後直接切到登入的平臺。
        await scriptQr(page, ACCOUNT_GAMMA, ['scanned', 'confirmed']);
        await TUI_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expect(loginDialog(page)).toBeVisible();
        await expect(platformRow(page, ACCOUNT_GAMMA)).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('[data-tui-account-login]')).toHaveCount(0);
        await expect(loginDialog(page)).toHaveAccessibleName(`Log in to ${shortName(ACCOUNT_GAMMA)}`);
        await expectQrKey(page, await lastKey(page, ACCOUNT_GAMMA));
        await expect(headline(page)).toHaveText(HEADLINE.scanned);
        await expectSwitchedWithoutAsking(page, ACCOUNT_GAMMA);
        await expect(loginDialog(page)).toHaveCount(0);
        expect((await calls(page, 'switch-cleanup')).map(call => call.providerId)).toEqual([ACCOUNT_GAMMA]);
        expect(await accountStatus(page, ACCOUNT_GAMMA)).toBe('authenticated');

        // 切換（直接調 controller）：不問，直接切過去，離開舊平臺一次。
        await requestSwitch(page, ACCOUNT_ALPHA);
        await expect.poll(() => switchResult(page)).toBe('switched');
        await expectSwitchedWithoutAsking(page, ACCOUNT_ALPHA);
        expect((await calls(page, 'switch-cleanup')).map(call => call.providerId)).toEqual([ACCOUNT_GAMMA, ACCOUNT_ALPHA]);
        await expect(tuiHome(page)).toBeVisible();
    });

    test('[switch] a sign-in started on the grid keeps its window and session in the TUI and completes there', async ({ page }) => {
        await GRID_DRIVER.selectProvider(page, ACCOUNT_GAMMA);
        await expect(loginDialog(page)).toBeVisible();
        await expect.poll(() => countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(1);
        const key = await lastKey(page, ACCOUNT_GAMMA);
        await expectQrKey(page, key);

        // 換到 TUI：網格首頁解除安裝，登入視窗留著，還是同一個二維碼會話，不取消、不重新要碼。
        await setSuite(page, 'tui');
        await expect(switcher(page)).toHaveCount(0);
        await expect(platformRow(page, ACCOUNT_GAMMA)).toHaveAttribute('aria-selected', 'true');
        await expectQrKey(page, key);
        expect(await countCalls(page, 'cancel', ACCOUNT_GAMMA)).toBe(0);
        expect(await countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(1);

        // 回到網格：會話仍是同一個。
        await setSuite(page, 'grid');
        await expect(loginDialog(page)).toBeVisible();
        await expectQrKey(page, key);
        expect(await countCalls(page, 'cancel', ACCOUNT_GAMMA)).toBe(0);

        // 再到 TUI 掃碼確認：直接切到登入的平臺；整個過程只有一次要碼、沒有取消。
        await setSuite(page, 'tui');
        await expectQrKey(page, key);
        await scriptQr(page, ACCOUNT_GAMMA, ['confirmed']);
        await expectSwitchedWithoutAsking(page, ACCOUNT_GAMMA);
        await expect(loginDialog(page)).toHaveCount(0);
        expect(await countCalls(page, 'create', ACCOUNT_GAMMA)).toBe(1);
        expect(await countCalls(page, 'cancel', ACCOUNT_GAMMA)).toBe(0);
        expect((await calls(page, 'switch-cleanup')).map(call => call.providerId)).toEqual([ACCOUNT_GAMMA]);
    });
});

test.describe('[bravais] the seam account entry opens the shared login window', () => {
    // 按首頁窄縫寫的：視口釘在寬資訊條的閾值以下（寬資訊條的腰封見 bravaisHomeWide.spec.ts）。
    test.use({ viewport: BRAVAIS_NARROW_SEAM_VIEWPORT });
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
        await page.evaluate(() => window.__accountProbe!.setSuite('bravais'));
        // bravais 的首頁與 stage 是 lazy chunk：等牆上出現首頁層。
        await expect(bravaisStage(page)).toHaveAttribute('data-bravais-layer', /^home:/);
    });

    // fb3 / fb8：未登入時首頁窄縫裡只有一個「連線線上平臺」入口：連線圖示 + 文案，狀態只在可訪問名裡；
    // 「先搜幾首喜歡的歌試試看」那行在 bravais 裡不顯示。點了開啟登入視窗，不替用的人選平臺。
    test('[bravais] signed out, the seam shows one connect entry that opens the login window without a platform', async ({ page }) => {
        await setActive(page, ACCOUNT_GAMMA);
        await expect(bravaisSwitcher(page)).toHaveAttribute('data-bravais-account', 'guest');
        await expect(bravaisConnect(page)).toHaveText('Connect a streaming service');
        await expect(bravaisConnect(page).locator('[data-bravais-account-avatar="connect"] svg')).toBeVisible();
        await expect(bravaisConnect(page)).toHaveAccessibleName(/^Connect a streaming service · .+ · Not signed in$/);
        await expect(page.locator('[data-library-stage="bravais"] [data-bravais-seam]').getByText('Try searching a few songs first')).toHaveCount(0);
        await expect(loginDialog(page)).toHaveCount(0);

        await bravaisConnect(page).click();
        await expect(loginWindowPlatforms(page)).toBeVisible();
        // 不替用的人選平臺：沒有哪一行被選中，也沒有開始登入。
        await expect(loginWindowPlatforms(page).locator('[role="option"][aria-selected="true"]')).toHaveCount(0);
        expect(await countCalls(page, 'create')).toBe(0);
    });
});

// 寬資訊條（視口 ≥ 1100px，預設 1440）：沒登入時入口是橫跨書背與目錄頁的腰封（「連線線上平臺」+ 平臺 · 未登入），
// 線上與 Folia 頁籤都有；點了一樣開啟登入視窗、不替用的人選平臺。
test.describe('[bravais] the wide seam shows the connect obi when signed out', () => {
    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
        await page.evaluate(() => window.__accountProbe!.setSuite('bravais'));
        await expect(bravaisStage(page)).toHaveAttribute('data-bravais-layer', /^home:/);
    });

    test('[bravais] signed out, the wide seam carries the obi that opens the login window', async ({ page }) => {
        await setActive(page, ACCOUNT_GAMMA);
        const obi = page.locator('[data-bravais-home-wide] .bravais-wide-obi');
        await expect(obi).toHaveAttribute('data-bravais-account', 'guest');
        await expect(bravaisConnect(page)).toHaveAccessibleName(/^Connect a streaming service · .+ · Not signed in$/);
        await expect(bravaisConnect(page)).toContainText('Connect a streaming service');
        // 橫跨兩欄：和整條資訊條一樣寬。
        const seamBox = (await page.locator('[data-library-stage="bravais"] [data-bravais-seam]').boundingBox())!;
        const obiBox = (await obi.boundingBox())!;
        expect(Math.abs(obiBox.width - seamBox.width)).toBeLessThanOrEqual(1);

        await bravaisConnect(page).click();
        await expect(loginWindowPlatforms(page)).toBeVisible();
        await expect(loginWindowPlatforms(page).locator('[role="option"][aria-selected="true"]')).toHaveCount(0);
        expect(await countCalls(page, 'create')).toBe(0);
    });
});

test.describe('account tab', () => {
    const accountTab = (page: Page) => page.locator('[data-probe-account-tab]');

    test.beforeEach(async ({ page, mount }) => {
        await mountAccount(mount, page, 'grid');
    });

    test('[account-tab] NetEase logout runs the host logout', async ({ page }) => {
        await setAccount(page, ACCOUNT_NETEASE, 'authenticated');
        await setActive(page, ACCOUNT_NETEASE);
        await page.evaluate(() => window.__accountProbe!.showAccountTab(true));
        await accountTab(page).getByRole('button', { name: 'Logout' }).click();
        await expect.poll(() => calls(page, 'host-logout')).toEqual([expect.objectContaining({ providerId: ACCOUNT_NETEASE })]);
        await expect.poll(() => accountStatus(page, ACCOUNT_NETEASE)).toBe('anonymous');
    });

    test('[account-tab] non-NetEase logout signs the provider out', async ({ page }) => {
        await page.evaluate(() => window.__accountProbe!.showAccountTab(true));
        await accountTab(page).getByRole('button', { name: 'Logout' }).click();
        await expect.poll(() => calls(page, 'auth-logout')).toEqual([expect.objectContaining({ providerId: ACCOUNT_ALPHA })]);
        await expect.poll(() => accountStatus(page, ACCOUNT_ALPHA)).toBe('anonymous');
    });

    // A0 記下的缺陷：AccountTab 的非網易登出直接 omni.logout + clearAccount，繞過了平臺注入的 per-provider 登出
    // （酷狗的 clearAuthState 等），與切換器的登出路徑不一致。A4 讓 AccountTab 改走賬戶 controller 的 logout 後轉正。
    test('[account-tab] non-NetEase logout runs that provider\'s injected logout, like the switcher', async ({ page }) => {
        await page.evaluate(() => window.__accountProbe!.showAccountTab(true));
        await accountTab(page).getByRole('button', { name: 'Logout' }).click();
        await expect.poll(() => calls(page, 'host-logout')).toEqual([expect.objectContaining({ providerId: ACCOUNT_ALPHA })]);
    });
});
