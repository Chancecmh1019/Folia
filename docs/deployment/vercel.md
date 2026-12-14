# 在 Vercel 託管 Folia 網頁版

**繁體中文** · [English](vercel.en.md) · [日本語](vercel.ja.md) · [한국어](vercel.ko.md)

這份設定適用於 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) 的網頁版。它會建置網頁前端並保留儲存庫既有的 API 進入點，不會產生桌面或手機安裝檔，也不會替您提供音樂帳號或所有音源服務。

## 連接 GitHub

在 [Vercel 匯入專案](https://vercel.com/new/import)選擇 **Chancecmh1019/Folia**，不要選上游儲存庫。匯入前先確認準備部署的分支已包含[本專案的 Vercel 設定](../../vercel.json)。根目錄為儲存庫根目錄，不是 `public/` 或 `dist/`。使用 Node.js 24 相容環境。設定檔已明確指定下列值：

| 項目 | 設定 |
| --- | --- |
| Framework Preset | Vite |
| Install Command | `npm ci --ignore-scripts --include=dev` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

若要先驗證預覽，請先核對 Production Branch；Vercel 會把其他連線分支建成 Preview。首次建立 Git 專案時，按下 **Deploy** 可能直接建立正式部署。若不準備公開，請先在 Vercel 核對該部署的存取設定，再建置或分享連結。見 [Vercel Git 部署說明](https://vercel.com/docs/git)和 [Vite 設定](https://vercel.com/docs/frameworks/frontend/vite)。

## 服務與路由

`folia-one` 是公開的 Vite 服務。網頁仍使用同網域的 `/api/qq`、`/api/qq/…` 和 `/api/lyric-proxy`；這些請求由 `folia-one` 的伺服器函式轉送至不公開的 `folia-one-api`。Vercel 在執行時注入 `FOLIA_WEB_API_URL`，不要手動設定，也不要把它放進 `VITE_*`。本配置不部署 Windows 桌布程式、Docker 後端或同步伺服器。啟用付費 AI 功能前，請先限制網站存取。

## 先建置前端，再選擇音源

首次驗證可不填音源或 AI 金鑰。基本畫面和指南可以建置，未設定的連線不等於可播放的音源。

- 酷狗：若已有合法授權且自管的服務，可將公開服務位址設為 `VITE_KUGOU_API_BASE`。
- QQ 音樂：可指向一個已驗證的 API；若選用儲存庫內建的 Vercel 進入點，使用 `VITE_QQ_API_BASE=/api/qq`，並在 Vercel 將 `QQ_SESSION_SECRET` 存為伺服器端機密。檢查 `/api/qq/...` 路由保留給該 API，不以網站首頁回覆。詳見 [QQ 音樂部署參考](../qq-music-deployment.md)。
- AI 功能為選填。`GEMINI_API_KEY`、`OPENAI_API_KEY` 等伺服器端金鑰不加 `VITE_`，也不得貼進 GitHub 或公開記錄。外部音源模組只載入已審查的來源。相關欄位見 [環境設定範例](../../.env.example)。

## 驗證部署

確認首頁可以開啟；再開啟 `/guide/index.html`，切換繁體中文、英文、日文和韓文，測試返回播放器。若啟用了 API，再以授權帳號核對實際端點、回應、登入和播放。網站成功顯示不能證明音源可播放。預覽內容確認後，才考慮公開正式網址。

此指南說明如何連接 Vercel，不表示本專案已代管一個可用網址。若只要本機體驗，可用 `npm run build` 和 `npm run preview`；這不會驗證 Vercel 函式環境，也不會發布網站。
