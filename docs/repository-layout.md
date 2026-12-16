# Folia 儲存庫導覽

**繁體中文** · [English](repository-layout.en.md) · [日本語](repository-layout.ja.md) · [한국어](repository-layout.ko.md)

請從[文件首頁](README.md)、[貢獻指南](../CONTRIBUTING.md)或[發布政策](release-policy.zh-TW.md)開始。以下依用途列出主要程式碼位置；共享介面只有一份，請勿為不同平台複製。

| 用途 | 位置 |
| --- | --- |
| Web 與桌面版共用介面、播放與歌詞 | [應用程式](../src/)；[瀏覽器入口](../index.html) |
| 網站公開指南與靜態資源 | [公開資源](../public/) |
| Web API 與部署 | [API 處理器](../api/)、[API TypeScript 原始碼](../api-ts/)、[Vercel 服務](../deploy/vercel/)、[自架環境](../deploy/docker/) |
| Windows、macOS、Linux | [Electron 主程序與橋接層](../electron/)、[平台封裝](../packaging/)、[建置工具](../build/) |
| Android | [原生應用程式與驗收](../native/android/)；不使用 Web 介面 |
| 音源、擴充與共用程式庫 | [音源](../sources/)、[擴充模組](../mods/)、[程式庫](../packages/)、[共享程式](../shared/) |
| 開發、驗證與發布 | [開發工具](../dev/)、[測試](../test/)、[CI](../.github/workflows/)、[需求與發布驗證](../project/)、[雙語開發更新](../updates/) |

## 開發準則

- 相容性：公開過的儲存鍵與格式不要任意更名；若需變更，加入明確遷移與回復驗證。保留相容層、授權及原作者註記。
- 模組邊界：應用程式入口僅負責組裝；把行為放在相應模組。由既有音樂服務介面統一處理來源資料。
- 紀錄與介面：不要記錄憑證。重用既有元件及翻譯系統；新增設定須檢查相應的匯入、匯出與快捷操作。
- 建置與發布：修改生成物的來源而非產物。正式版不得用開發探針或測試產物替代發布檔案。

README 使用的圖片放在 [文件圖片](media/)；只用於圖像比對的素材歸入[測試素材](../test/fixtures/artwork-comparison/)，不放入公開網站。

## 維護工具索引

保留以下技術參考，以維持既有檢查、開發流程與貢獻文件。獨立發行版請一律採用本專案的發布政策，不使用上游的版本標記或發布流程。

- [`development-workflow`](../skills/development-workflow/SKILL.md)
- [`codebase-navigation`](../skills/codebase-navigation/SKILL.md)
- [`file-modularization`](../skills/file-modularization/SKILL.md)
- [`testing-strategy`](../skills/testing-strategy/SKILL.md)
- [`glossary-alignment`](../skills/glossary-alignment/SKILL.md)
- [`frontend-runtime-guardrails`](../skills/frontend-runtime-guardrails/SKILL.md)
- [`reuse-project-utilities`](../skills/reuse-project-utilities/SKILL.md)
- [`settings-feature-integration`](../skills/settings-feature-integration/SKILL.md)
- [`online-song-omni-routing`](../skills/online-song-omni-routing/SKILL.md)
- [`kugou-provider-alignment`](../skills/kugou-provider-alignment/SKILL.md)
- [`coven-supervisor`](../skills/coven-supervisor/SKILL.md)
- [`run-desktop`](../skills/run-desktop/SKILL.md)
