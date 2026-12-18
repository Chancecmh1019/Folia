# Folia 開發、架構與部署

**繁體中文** · [English](technical.en.md) · [日本語](technical.ja.md) · [한국어](technical.ko.md)

本文件適用於 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) 獨立發行版。以 [Folia Releases](https://github.com/Chancecmh1019/Folia/releases) 核對可用產物：目前已發布的是網頁前端預覽封存檔，未提供本發行版的正式桌面或行動安裝檔。上游發行通道、AUR 套件、部署按鈕與下載連結不適用於本發行版。

## 從原始碼開發

依 [.nvmrc](../.nvmrc) 準備 Node.js 24，從儲存庫根目錄執行。各指令的實際定義以 [package.json](../package.json) 為準。

```bash
npm ci --ignore-scripts
npm run dev
```

修改後依[貢獻指南](../CONTRIBUTING.md)執行型別與測試檢查。建置及預覽網頁前端：

```bash
npm run build
npm run preview
```

`npm run preview` 用於在本機檢查建置結果。要部署網頁前端，從自己審查過的本發行版提交取得 `dist/`，交給靜態網站伺服器。此步驟不會啟動音源服務或 API，也不會發布 GitHub Release。若需要 Cloudflare 的 API 功能，請另行審查 [Cloudflare 部署](../deploy/web/CLOUDFLARE_MIGRATION.md) 及伺服器端入口，不能假設只上傳 `dist/` 就會啟用它們。

## 音源與環境設定

可用的環境變數及用途見 [環境設定範例](../.env.example)。未設定音源時，請勿把網頁版顯示的介面視為已連上該平台。

| 變數 | 用途與限制 |
| --- | --- |
| `VITE_KUGOU_API_BASE`、`VITE_QQ_API_BASE` | 選填的網頁 API 位址。需有可連線且獲授權的音源服務。 |
| `VITE_FOLIA_WEB_SOURCES` | 選填的外部音源模組清單。模組在網頁上執行，僅載入已審查且信任的模組。 |
| `GEMINI_API_KEY`、`OPENAI_API_KEY` | 選填的伺服器端金鑰。不要放進 `VITE_*`、前端封存檔、版本控制或公開記錄。 |

參閱[網頁音源模組](folium/web-sources.md)、[QQ 音樂部署參考](qq-music-deployment.md)與 [Docker 技術參考](../deploy/docker/README.md)。這些較深入的文件仍有待逐項複核，不代表本發行版已提供代管音源、鏡像或可公開使用的服務。

## 桌面開發、整合與發布

`npm run dev:electron` 啟動桌面開發環境，須先準備相應依賴。它不是安裝程式。桌面打包受獨立識別、資料隔離及共存驗收限制；現有 Web 檢查不能取代這些限制。自動更新仍停用。驗收範圍與命名規範見[發布政策](release-policy.zh-TW.md)，遇到 macOS 安全性警示時請見[獨立發行版指引](desktop/macos-app-damaged.md)。

播放器提供 [Stage API 聯調工具](../test/manual/stage-client/README.md)，可用 `npm run stage:client` 在本機開啟。Electron 的[歌詞 API](lyric-api.md)啟用後提供 `GET http://127.0.0.1:32109/v1/lyric` 本機介面；請勿直接將未驗證的本機介面暴露於網際網路。Linux 外部面板與視窗管理器整合須以實際安裝版的視窗識別及各發行版測試為準，勿套用上游安裝識別碼。

## 程式碼閱讀入口

| 領域 | 路徑 |
| --- | --- |
| 主介面、播放器與播放佇列 | `src/App.tsx`、`src/components/app/playback/` |
| 設定、命令面板與介面語系 | `src/components/modal/settings/`、`src/components/command-palette/`、`src/i18n/` |
| 歌詞解析、動畫與視覺化 | `src/utils/lyrics/`、`src/components/visualizer/` |
| 本機音樂、轉場與音源整合 | `src/services/localMusicService.ts`、`src/services/automix/`、`sources/` |
| 桌面程序與封裝 | `electron/`、`build/`、`packaging/` |

文書使用四種語言；應用程式的介面語系另行維護，不因文件改用繁體中文而移除簡體中文。

舊版 [開發說明快照](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/technical.md)保留上游整合及 Linux 視窗規則的歷史背景。它不是本發行版的現行下載、更新或部署指引。
