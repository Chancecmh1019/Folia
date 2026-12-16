<p align="center">
  <img src="https://github.com/user-attachments/assets/b5d0e863-48be-497b-b0e9-4bd8d8ce9bf0" alt="Folia 專案橫幅" width="100%">
</p>

<h1 align="center">Folia</h1>
<p align="center"><strong>讓歌詞成為聆聽體驗的核心。</strong></p>
<p align="center">沉浸式歌詞播放器、個人音樂資料庫與可擴充音源架構。</p>

<p align="center">
  <a href="README.md">繁體中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main" alt="CI 狀態"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="AGPL-3.0 授權"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img src="https://img.shields.io/badge/releases-GitHub-24292f" alt="版本發行"></a>
</p>

**獨立維護發行版。** 此儲存庫由 [Chancecmh1019](https://github.com/Chancecmh1019) 維護，源自 [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major)。本專案保留原始 Git 歷史、著作權資訊、貢獻者紀錄與 AGPL-3.0 授權；本發行版不代表原作者的官方版本或認可。

## 關於 Folia

Folia 將同步歌詞、全螢幕視覺效果與音樂播放整合在同一個介面。專案包含 Electron 桌面應用程式與可自行部署的網頁應用程式，並透過 Folium 模組架構延伸音源、歌詞及視覺功能。

本發行版的工程重點是播放穩定性、可靠的歌詞匹配、效能、國際化，以及不影響原版 Folia 使用者資料的獨立安裝與更新機制。各項能力的完成度，以經驗證的建置與發行紀錄為準。

## 下載與發行狀態

**所有本發行版的下載均以 [Chancecmh1019/Folia Releases](https://github.com/Chancecmh1019/Folia/releases) 為準。** 請勿將上游專案或第三方社群版的安裝檔視為本專案的發行成品。

| 發行目標 | 本發行版狀態 |
| --- | --- |
| Web | 公開網頁：[Folia One](https://foliamusic-one.vercel.app/)；前端下載包：[v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4)。 |
| Windows | 具備桌面原始碼與測試作業；公開安裝檔須通過個別驗收 |
| macOS | 具備桌面原始碼；尚未提供本發行版正式安裝檔 |
| Linux | 具備桌面原始碼；尚未提供本發行版正式安裝套件 |
| Android | 原生應用程式仍在開發與驗證階段 |
| iOS | 原生版恢復開發：先驗證本機播放；目前沒有可公開下載的安裝檔 |

未來的正式版與測試版均要求 **Web、Windows、macOS、Linux、Android、iOS** 使用相同版本與原始碼修訂，同步通過驗收與發布。完整規範參見[版本與發行政策](docs/release-policy.zh-TW.md)。

## 主要能力

- **沉浸式歌詞。** 支援同步歌詞顯示、視覺樣式與可調整的播放介面；實際逐字歌詞能力依音源及歌詞資料而異。
- **多種音樂來源。** 上游架構涵蓋本地音樂、QQ 音樂、酷狗、Navidrome 等來源；桌面整合另包含 YouTube Music 等模組。來源可用性受帳號授權、平台政策與版本影響。
- **本地音樂與歌詞。** 提供匯入本地音訊及搭配歌詞檔案的能力；進階功能及各系統權限仍須個別驗證。
- **Folium 模組。** 提供可擴充的音源、播放器與視覺模組架構。
- **跨裝置介面。** 已有可於手機、平板及桌面瀏覽器使用的四語入門指南；這不等同 Android 原生程式已完成。

<p align="center"><img src="docs/media/visualizer.png" alt="Folia 歌詞視覺化介面預覽" width="88%"></p>

## 開始使用

**網頁版：** 直接開啟 [Folia One](https://foliamusic-one.vercel.app/)，或前往 [v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4) 下載前端封存檔。封存檔不含音源後端或登入服務。

**自行託管網頁版：** 參閱 [Vercel 部署指南](docs/deployment/vercel.md)。

**閱讀使用指南：** [繁體中文](public/guide/index.html) · [English](public/guide/en.html) · [日本語](public/guide/ja.html) · [한국어](public/guide/ko.html)。

**從原始碼開發：** 專案要求 Node.js 24 或更新版本。Clone 本儲存庫後，依開發環境審核依賴安裝程序，執行 `npm ci`、`npm run typecheck`、`npm run test:unit` 與 `npm run build`。原生封裝可能還需要相應平台的工具鏈；目前不應繞過桌面安裝檔的安全驗收限制。

先查閱[文件索引](docs/README.md)。

技術文件：[架構說明](docs/technical.md) · [本機音樂庫](docs/local-library-management.md) · [Folium API](docs/folium/api.md)。

## 更新與版本紀錄

桌面程式包含檢查 GitHub Release 更新的既有程式架構，也有「版本更新」視窗。**本獨立發行版的自動更新仍維持停用**，直到安裝識別、簽署、更新中繼資料及實際安裝／回復測試完成。程式內更新紀錄目前仍是版本綁定內容；新版本發布前必須同步更新對應語言的發布說明，不得讓舊版紀錄冒充新版內容。

發行資訊：[GitHub Releases](https://github.com/Chancecmh1019/Folia/releases) · [繁體中文進度](updates/latest.zh-TW.md) · [English updates](updates/latest.en.md) · [發行政策](docs/release-policy.zh-TW.md)。

## 參與開發

歡迎提供可重現的錯誤報告、相容性資訊、翻譯改進與經驗證的修正。提交前請先閱讀 [CONTRIBUTING.md](CONTRIBUTING.md)。外部 Issue、Pull Request、附件與程式碼均須進行安全審查；請勿在公開報告中附上 Cookie、Token 或其他機密資料。

本專案以可驗證的工程成果為準：清楚的需求背景、可重現的測試、審慎的分支整合，以及具備實際產物的發行紀錄。各項平台與功能狀態不以規劃文字替代驗收。

## 原始專案、貢獻者與授權

Folia 最初由 [chthollyphile](https://github.com/chthollyphile) 與[上游貢獻者](CONTRIBUTORS.md)開發。本獨立發行版承接其程式碼與 Git 歷史，在此致謝。原有著作權及第三方授權聲明應完整保留。

本儲存庫依 [GNU Affero General Public License v3.0](LICENSE) 發布。再散布、修改及網路提供服務時，須遵守授權條款及相應原始碼提供義務。
