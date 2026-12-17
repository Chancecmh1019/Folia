# 在 Vercel 託管 Folia 網頁版

**繁體中文** · [English](vercel.en.md) · [日本語](vercel.ja.md) · [한국어](vercel.ko.md)

這份設定適用於 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) 的網頁版。它會建置網頁前端並保留儲存庫既有的 API 進入點，不會產生桌面或手機安裝檔，也不會替您提供音樂帳號或所有音源服務。

## 連接 GitHub

在 [Vercel 匯入專案](https://vercel.com/new/import)選擇 **Chancecmh1019/Folia**，不要選上游儲存庫。匯入前先確認準備部署的分支已包含[本專案的 Vercel 設定](../../vercel.json)。根目錄為儲存庫根目錄，不是 `public/` 或 `dist/`。使用 Node.js 24 相容環境。設定會從儲存庫讀取，不必另外覆寫。

GitHub 的推送與合併不會自動部署。程式碼驗證由 GitHub Actions 負責。只有在確定需要網站預覽或發布時，才在已連線的 Vercel 專案以完整提交 SHA 建立部署，並確認環境及存取設定。先使用受保護的預覽驗證同一個提交，通過後再依專案流程升為正式部署。首次匯入可能直接部署，請先確認存取設定。見 [Git 部署設定](https://vercel.com/docs/project-configuration/git-configuration)與[升為正式部署](https://vercel.com/docs/deployments/promoting-a-deployment)。

## 服務與路由

`folia-one` 以 Vite 建置並託管網站與指南。`folia-one-gateway` 以 Express 接收既有的同網域 QQ、歌詞與選填的 AI 路徑；其中 QQ 與歌詞請求透過 Vercel 執行時注入的 `FOLIA_WEB_API_URL` 轉給不公開的 `folia-one-api`。不要手動設定此 binding 或將它放進 `VITE_*`。此配置不部署 Windows 桌布程式、Docker 後端或同步服務。啟用付費 AI 前，請先限制網站存取。

## 先建置前端，再選擇音源

首次驗證可不填音源或 AI 金鑰。基本畫面和指南可以建置，未設定的連線不等於可播放的音源。

以伺服器端環境變數 `FOLIA_KUGOU_CATALOG_ORIGIN` 可為受保護預覽接上您有權使用的酷狗目錄服務（僅填 HTTPS 來源，不含路徑、憑據或查詢參數）。`GET /api/kugou-catalog/search` 支援歌曲、專輯及公開歌單查詢。此端點不傳送帳號憑據，也不包含登入、播放或歌詞；請勿將它設為完整音源的 `VITE_KUGOU_API_BASE`。 在同一個預覽中設定 `VITE_KUGOU_GUEST_CATALOG=true`，重建後即可從既有酷狗搜尋頁使用這個訪客目錄；未開啟時不會使用。已設定完整音源時，完整音源仍優先。

在 Vercel Gateway 環境設定 `FOLIA_KUGOU_GUEST_CATALOG=true` 以開啟訪客搜尋，或設為 `false` 明確停用。Gateway 的 `/runtime-config.js` 只會回傳開關，不會公開目錄服務位址。更改後重新部署 Gateway 即可，不必重建前端；如來源未設定或格式無效，開關保持關閉。

- 酷狗：若已有合法授權且自管的服務，可將公開服務位址設為 `VITE_KUGOU_API_BASE`。 若已由網站管理者在同網域提供經授權的酷狗服務，可在 `/runtime-config.js` 的 `musicApiBases.kugou` 指定路徑，例如 `/api/kugou`，不必重建前端。此選項只接上已有的服務，不會建立酷狗後端；請勿在公開設定填寫金鑰或帳密。
- QQ 音樂：可指向一個已驗證的 API；若選用儲存庫內建的 Vercel 進入點，使用 `VITE_QQ_API_BASE=/api/qq`，並在 Vercel 將 `QQ_SESSION_SECRET` 存為伺服器端機密。檢查 `/api/qq/...` 路由保留給該 API，不以網站首頁回覆。詳見 [QQ 音樂部署參考](qq-vercel.md)。
- AI 功能為選填。`GEMINI_API_KEY`、`OPENAI_API_KEY` 等伺服器端金鑰不加 `VITE_`，也不得貼進 GitHub 或公開記錄。外部音源模組只載入已審查的來源。相關欄位見 [環境設定範例](../../.env.example)。

## 驗證部署

確認首頁可以開啟；再開啟 `/guide/index.html`，切換繁體中文、英文、日文和韓文，測試返回播放器。若啟用了 API，再以授權帳號核對實際端點、回應、登入和播放。網站成功顯示不能證明音源可播放。預覽內容確認後，才考慮公開正式網址。

此指南說明如何連接 Vercel，不表示本專案已代管一個可用網址。若只要本機體驗，可用 `npm run build` 和 `npm run preview`；這不會驗證 Vercel 函式環境，也不會發布網站。
