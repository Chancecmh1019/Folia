import { existsSync } from 'fs';
import { defineConfig } from '@playwright/test';

// CI can have a production preview on 4173; probes are served only by Vite dev.
const port = process.env.CI ? 4174 : 4173;
const testOrigin = `http://127.0.0.1:${port}`;

const loopbackNoProxy = '127.0.0.1,localhost,::1';
process.env.NO_PROXY = process.env.NO_PROXY ? `${process.env.NO_PROXY},${loopbackNoProxy}` : loopbackNoProxy;
process.env.no_proxy = process.env.no_proxy ? `${process.env.no_proxy},${loopbackNoProxy}` : loopbackNoProxy;

const chromiumCandidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
].filter((value): value is string => Boolean(value));

const chromiumExecutablePath = chromiumCandidates.find(candidate => existsSync(candidate));

export default defineConfig({
  // 每個 worker 都是一個完整 dev 模式應用加瀏覽器，預設的「CPU 核數一半」會把機器壓滿：
  // 20 執行緒機器上 10 個 worker 負載到 23，頁面掛載要 16–19s，十幾條用例在各種等待上超時，
  // 整輪反而要 16 分鐘。5 個 worker 只剩真實失敗，整輪約 14 分鐘。
  workers: 5,
  fullyParallel: false,
  reporter: 'line',
  timeout: 90_000,
  expect: {
    timeout: 15_000,
    // 多 worker 並行時 CPU 爭用會讓個別文字標籤的抗鋸齒/過渡落定結果有微小出入，
    // 實測抖動量級在 ~115px。真實 UI 變化的量級完全不同（基線過期時是 80 萬畫素），
    // 所以這個容差不會掩蓋迴歸。
    toHaveScreenshot: {
      maxDiffPixels: 600,
    },
  },
  // 與 Playwright 的預設模板只差一處：去掉 {-projectName}。拆 project 之前基線就叫
  // `local-library-linux.png`，跟著改名等於把三張基線作廢，而它們和 project 劃分毫無關係。
  // {snapshotDir} 預設等於 project 的 testDir；{testFileDir} 是從 testDir 到測試檔案的目錄段，
  // 平鋪時為空——所以它不能單獨當字首用。
  snapshotPathTemplate: '{snapshotDir}/{testFileDir}/{testFileName}-snapshots/{arg}{-snapshotSuffix}{ext}',
  use: {
    baseURL: testOrigin,
    // 沒釘 folia_app_language 的用例按「跟隨系統」走瀏覽器語言；固定成英文，中文開發機上也是同一套文案。
    locale: 'en-US',
    viewport: {
      width: 1440,
      height: 1100,
    },
    trace: 'on-first-retry',
    launchOptions: {
      executablePath: chromiumExecutablePath,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
      ],
    },
  },
  projects: [
    {
      name: 'e2e',
      testDir: './test/ui',
    },
    {
      // 元件測試走 @playwright/test 內建的 mount fixture。它會導航到 baseURL，所以 baseURL
      // 必須是 gallery 頁本身，而不是應用根。
      name: 'components',
      testDir: './test/component',
      use: {
        baseURL: `${testOrigin}/dev-probe.html`,
        // 應用在 dev 下也註冊 service worker（vite.config.ts 的 VitePWA devOptions.enabled）。
        // 不攔住它，快取響應會蓋掉 page.route() 的樁。
        serviceWorkers: 'block',
      },
    },
  ],
  // 刻意不開 reuseContext（Playwright 的 component testing skill 推薦開）。這批用例的逐條隔離
  // 靠的是每次導航時 addInitScript 裡的 localStorage.clear()：共享 context 會讓 init script
  // 累積、localStorage 跨用例串。8 個 spec 省下的那點時間不值這個風險。
  webServer: {
    // 應用和元件迴歸都顯式啟用開發驗證 suite，不依賴開發者的 .env.local。
    // 初始選擇釘在 grid：截圖基線與現有用例都假設沒選過 suite 的人看到網格（開發階段的初始選擇是 bravais）。
    // 建置類別釘成官方（FOLIA_DEV_BUILD_KIND 只在 vite serve 下生效，見 dev/build/buildIdentity.mjs）：
    // 不釘的話 dev server 一律被判成非官方，掃碼失敗的診斷入口換成「See diagnostics」、不給意見回饋按鈕，
    // 而賬戶用例斷言的是官方建置的入口。儲存庫 CI 不跑 Playwright，這些用例只在本機跑。
    // 只在 Playwright 自己拉起服務時生效：4173 上已有別的 dev server 會被複用（reuseExistingServer），先停掉它。
    // 首啟流程的開發捷徑釘成關：startupOnboarding 用例要等它自己彈出來（見 src/dev/devLaunchFlags.ts）。
    // 線上平臺只配酷狗：VITE_KUGOU_API_BASE 指向 /__mock_kugou__，由 test/ui/helpers/appFixtures.ts 的 mockKugouApi 應答。
    // QQ 的地址釘成空：.env.local 裡配了 QQ 的話，它排在酷狗前面接走本地歌的歌詞匹配，請求就發到真的後端去了。
    command: `cross-env VITE_LIBRARY_TUI=true VITE_LIBRARY_INITIAL_SUITE=grid VITE_SKIP_STARTUP_EXPERIENCE=false VITE_KUGOU_API_BASE=${testOrigin}/__mock_kugou__ VITE_QQ_API_BASE= FOLIA_DEV_BUILD_KIND=official npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: `${testOrigin}/dev-probe.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
