# 參與 Folia 開發

**臺灣繁體中文** · [English](CONTRIBUTING.en.md) · [日本語](CONTRIBUTING.ja.md) · [한국어](CONTRIBUTING.ko.md)

本指南適用於 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) 獨立發行版。若要向[上游 Folia](https://github.com/chthollyphile/folia-major)提交變更，請遵循該專案的貢獻規則。

## 回報問題

先查閱既有 Issue 和 Pull Request。回報時請附上版本、作業系統、使用的是網頁或 Electron 桌面版、重現步驟，以及預期與實際結果。若未能穩定重現，請說明發生頻率與測試環境。提供必要的截圖或節錄記錄前，請移除 Cookie、權杖、API 金鑰、帳號資訊及本機私人路徑。請勿在公開 Issue 貼出安全弱點的敏感細節。

建議新功能、變更架構或新增依賴前，先在 Issue 說明使用情境與影響。可獨立重現的小型修正與文件勘誤可直接提出 Pull Request。

## 開發與驗證

依 [.nvmrc](.nvmrc) 使用 Node.js 24。在儲存庫根目錄執行：

```bash
npm ci --ignore-scripts
npm run typecheck
npm run test:unit
npm run build
```

這組檢查針對程式碼及網頁建置，不會驗證原生安裝檔。若完整測試受環境限制，請說明實際執行的相關測試及未測範圍。不要停用測試以取得通過結果。依賴項應透過套件管理工具納入，並同步更新鎖定檔；不要以複製整個音源後端取代正常的依賴管理。架構檢查請參考 [Dedicatus](dev/dedicatus/README.md)。

## 提交 Pull Request

一個 PR 處理一個主題。附上問題、變更原因、測試結果、影響平台與已知限制；介面變更可附實際畫面。提交者須能解釋變更並驗證實際行為；AI 工具的輸出、審查意見及測試結論都不能代替查證。請保留其他開發分支的變更，勿將未通過驗收的產物標示為正式版。

## 文件與授權

文件以臺灣繁體中文為主，並維護英文、日文與韓文版本。這和應用程式的語言範圍不同；請勿移除簡體中文介面資源。請查閱[文件索引](docs/README.md)及[發布政策](docs/release-policy.zh-TW.md)。

僅提交您有權提供的內容，並依[本儲存庫授權](LICENSE)提供貢獻。原作者、[貢獻者](CONTRIBUTORS.md)及第三方的授權聲明必須保留。
