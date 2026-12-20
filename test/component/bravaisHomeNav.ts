import type { Locator, Page } from '@playwright/test';

// test/component/bravaisHomeNav.ts
// Bravais 首頁兩級頁籤的定位與切換（各 bravais 用例共用）。縫裡一級那一排是組（data-bravais-tab：folia / online / local /
// navidrome，後面接模組的首頁頁面）；線上組的頁（歌單 / 電臺 / 專輯 / 探索）是縫裡的二級切換（data-bravais-section，
// 與本地三行、Navidrome 的 section 同一個位置）。層名沒變：`home:<頁>`（home:playlist、home:radio、home:folia……）。

/**
 * 首頁窄縫（120px）的用例用的視口。元件測試預設 1440 寬，首頁在 ≥ 1100px 時畫的是寬資訊條（home-wide，272px，
 * bravaisSeamTarget），按窄縫寫的用例釘在 1100 以下；寬資訊條另有 bravaisHomeWide.spec.ts。
 */
export const BRAVAIS_NARROW_SEAM_VIEWPORT = { width: 1080, height: 1100 } as const;

export type BravaisHomeGroup = 'folia' | 'online' | 'local' | 'navidrome';
export type BravaisOnlinePage = 'playlist' | 'radio' | 'albums' | 'explore';

const ONLINE_PAGES: readonly string[] = ['playlist', 'radio', 'albums', 'explore'];

/** 一級頁籤（組，或模組頁面的 id）。 */
export const homeGroupTab = (page: Page, key: string): Locator => page.locator(`[data-bravais-seam] [data-bravais-tab="${key}"]`);

/** 線上組的二級切換裡的一頁。 */
export const onlinePageTab = (page: Page, key: BravaisOnlinePage): Locator => page.locator(`[data-bravais-seam] [data-bravais-section="${key}"]`);

/**
 * 切到線上組的某一頁：先確保一級在線上組，再點二級。
 */
export const selectOnlinePage = async (page: Page, key: BravaisOnlinePage) => {
    const group = homeGroupTab(page, 'online');
    if (await group.getAttribute('aria-selected') !== 'true') await group.click();
    await onlinePageTab(page, key).click();
};

/** 按「頁」切首頁：線上的四頁走二級切換，其餘（folia / local / navidrome）就是一級頁籤。 */
export const selectHomePage = async (page: Page, key: BravaisOnlinePage | Exclude<BravaisHomeGroup, 'online'>) => {
    if (ONLINE_PAGES.includes(key)) await selectOnlinePage(page, key as BravaisOnlinePage);
    else await homeGroupTab(page, key).click();
};
