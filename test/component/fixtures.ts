import { test as base } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY } from '../helpers/appState';

// test/component/fixtures.ts

/**
 * 元件用例的確定性起點。
 *
 * 為什麼是 addInitScript 而不是塞進 gallery 的 window.mount：src/stores/* 在模組 import 時就讀
 * localStorage，等 window.mount 執行，store 的初值早就定下來了。種子必須在頁面指令碼跑之前落地。
 *
 * localStorage.clear() 承擔逐條隔離——所以 playwright.config.ts 裡刻意沒開 reuseContext，
 * 共享 context 會讓這條 init script 累積，用例之間開始互相汙染。
 */
export const test = base.extend<{ seededStorage: void }>({
    seededStorage: [async ({ page }, use) => {
        await page.addInitScript(([version, guideKey]) => {
            localStorage.clear();
            localStorage.setItem('folia_app_language', 'en');
            localStorage.setItem('static_mode', 'true');
            localStorage.setItem(guideKey, version);
            // 首啟提問的「資料庫介面」頁每個安裝問一次、不看版本：種成已問過。
            localStorage.setItem('library_suite_prompt_seen', 'true');
        }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY]);
        await use();
    }, { auto: true }],
});

export { expect } from '@playwright/test';
