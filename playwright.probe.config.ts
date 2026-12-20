import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config';

// playwright.probe.config.ts
// Runs the *.probe.ts measurement files, which are deliberately excluded from `npm run test:ui`.
// A render count is only attributable on a machine that is not otherwise busy: under the parallel
// suite the app never goes idle, and the numbers stop meaning anything. One worker, on purpose.
//
// 必須自己定義 project：base config 拆成 e2e / components 之後，頂層的 testMatch 對 project 內的
// 用例不再生效，照抄 `...baseConfig` 會連帶把那兩個 project 拉進來，測量檔案反而一個都跑不到。
export default defineConfig({
  ...baseConfig,
  projects: [
    {
      name: 'render-probe',
      testDir: './test/ui',
      testMatch: '**/*.probe.ts',
    },
  ],
  workers: 1,
  fullyParallel: false,
});
