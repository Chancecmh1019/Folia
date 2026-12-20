import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

// test/helpers/appState.ts

/**
 * 與 vite.config.ts 注入的 __APP_VERSION__ 同源。
 *
 * 測試裡絕對不要硬編碼這個版本號。使用者指引彈窗的判定是「已看版本 !== 當前版本就自動彈出」，
 * 硬編碼的種子會在下一次發版時靜默失效：彈窗以 z-[200] 蓋住整頁，所有點選被攔截，
 * 相關用例會以「locator 超時」或「截圖大面積不一致」的形式失敗，且看不出和版本號有關。
 */
export const APP_VERSION: string = JSON.parse(
    readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'),
).version as string;

/** Read expected release copy independently of the UI resolver. No fallback to older versions. */
export const readExactEnglishReleaseIntro = (): string => {
    const file = new URL('../../src/components/modal/distributionReleaseNotes.json', import.meta.url);
    const data = JSON.parse(readFileSync(fileURLToPath(file), 'utf8'));
    const intro = data.byVersion?.[APP_VERSION]?.intro?.en;
    if (typeof intro !== 'string' || !intro.trim()) {
        throw new Error(`Missing English release notes for ${APP_VERSION}`);
    }
    return intro;
};

/** 對應 src/stores/useSettingsModalStore.ts 的 LAST_SEEN_GUIDE_VERSION_STORAGE_KEY */
export const GUIDE_VERSION_STORAGE_KEY = 'folia_last_seen_ponder_onboarding_version';

/**
 * 應用首幀掛載的超時。dev server 下每個新頁面都要逐個拉取幾千個未打包的模組：單獨跑約 9s，
 * 並行 worker 同時開頁時實測 16–19s，超過 expect 預設的 15s。首批用例於是隨機掛在
 * 「面板沒開啟」「Daily Mix 沒出現」這類斷言上，其實只是應用還沒掛載完。
 */
export const APP_MOUNT_TIMEOUT_MS = 60_000;

/**
 * 等應用掛載完：AppSplashGate 在第一次 mount effect 裡摘掉 index.html 的 #app-splash。
 * 掛載單獨給足時間，之後的斷言照舊用預設超時，真正的迴歸不會被放寬的超時掩蓋。
 */
export const waitForAppMounted = async (page: Page) => {
    await page.locator('#app-splash').waitFor({ state: 'detached', timeout: APP_MOUNT_TIMEOUT_MS });
};
