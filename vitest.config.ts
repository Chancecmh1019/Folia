import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vitest/config';
import { commandPinyinPlugin } from './dev/pinyin/commandPinyinPlugin.mjs';
import { webSourcePlugin } from './dev/sources/webSourcePlugin.mjs';
import { icuFoliaDataPlugin } from './dev/icuFolia/icuFoliaDataPlugin.mjs';
import { lyricFallbackPlatformsPlugin } from './dev/build/lyricFallbackPlatforms.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // 命令面板的檢索索引在單測裡也要讀到建置期生成的拼音字典。
  // 繁中 locale 由 zh-CN 在建置期轉換生成，同樣只以虛擬模組存在。
  // icu-folia 的 jieba 詞典和 HMM 表同樣以虛擬模組提供，單測走的是和正式建置同一條載入路徑。
  // 匿名歌詞保底的平臺清單（virtual:folia-lyric-fallback-platforms）在單測裡帶全部平臺。
  plugins: [commandPinyinPlugin(), webSourcePlugin(), icuFoliaDataPlugin(), lyricFallbackPlatformsPlugin()],
  // 單測預設按官方建置跑（vite.config 建置期注入的值）；非官方分支由各自的用例顯式傳入建置環境。
  define: {
    __BUILD_KIND__: JSON.stringify('official'),
    __BUILD_HOST__: JSON.stringify(''),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // 音源模組共用的純函式（packages/folium-source-kit），宿主和 sources/ 都從包的入口取。
      '@folia/folium-source-kit': path.resolve(__dirname, './packages/folium-source-kit/src/index.ts'),
      // 宿主的匿名歌詞保底（packages/lyric-fallback），只有 src/services/lyricFallback/ 取（D133）。
      '@folia/lyric-fallback': path.resolve(__dirname, './packages/lyric-fallback/src/index.ts'),
    }
  },
  test: {
    environment: 'node',
    // 第二消費者始終參與單測；test.env 與 vi.stubEnv 使用同一入口，可覆寫驗證關閉/生產邊界。
    // 初始選擇釘在 grid：現有用例都假設沒選過 suite 的人看到網格（開發階段的初始選擇是 bravais）。
    env: { VITE_LIBRARY_TUI: 'true', VITE_LIBRARY_INITIAL_SUITE: 'grid' },
    // test/formal 是有界窮舉模型（狀態機、排程、非同步交錯），見 docs/repository-layout.md 的“形式化檢查”。
    include: ['test/unit/**/*.test.ts', 'test/formal/**/*.model.test.ts', 'packages/*/test/**/*.test.mjs'],
    // Node 25 起自帶的 localStorage 佔位會蓋住 jsdom 的那份：jsdom 用例在這裡統一補記憶體實現，node 用例刪掉佔位。
    // 儲存庫裡的音源模組（sources/<id>/）在每個測試檔案開始前經適配層註冊；還沒有音源時它什麼都不做（helpers/builtinSources.ts）。
    setupFiles: ['test/unit/jsdomLocalStorage.ts', 'test/unit/helpers/builtinSources.ts']
  }
});
