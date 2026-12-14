# 在 Vercel 啟用 QQ 音樂

**繁體中文** · [English](qq-vercel.en.md) · [日本語](qq-vercel.ja.md) · [한국어](qq-vercel.ko.md)

Folia One 的網頁前端不需要 QQ 帳號即可建置。這份指南只說明管理者如何選擇啟用同網域的 QQ 音源，不會替你登入，也不會公開網站。桌面版、Docker 或 Cloudflare 請使用各自的部署參考。

## 設定方式

完成 Vercel 網頁版部署後，在你要測試的環境設定下列前端位址，再重新建置。不要把任何服務金鑰放入前端變數。

```env
VITE_QQ_API_BASE=/api/qq
```

另外在同一環境新增伺服器端機密 `QQ_SESSION_SECRET`。它不是 QQ 帳號、密碼或登入 Cookie；請使用新產生的隨機金鑰。不要替名稱加上 `VITE_`，也不要寫進儲存庫、公開記錄或截圖。正式與預覽環境使用不同金鑰，修改後重新部署。不要手動填寫 `FOLIA_WEB_API_URL`，這是 Vercel 自動提供給閘道的內部連線。

## 先看設定，再測登入和播放

使用有權限的 Vercel 帳號，在自己的部署網址上開啟 `/api/qq/login/channels`。正常應是 JSON，不是 Folia 首頁。檢查 `data.channels` 和 `data.configured`：`configured: false` 表示尚未完成伺服器端設定；`true` 只表示設定存在，不表示已登入或能播放。

Vercel 提供 QQ 網頁登入和微信掃碼，不提供 QQ 音樂 App 本身的掃碼模式。設定完成後，用獲授權的測試帳號與可播放的曲目分別驗證登入和播放；不要用真實帳號憑證當作測試資料或貼至 Issues。

若回傳首頁或 404，先核對同網域路由和部署版本。若回傳 502 或 503，查看閘道與內部服務的狀態，不要把內部服務設定成公開。只有 `wechat` 時，核對部署版本是否包含 QQ 網頁登入。從受保護的預覽驗證即可，不需將網站公開。

[Vercel 設定](vercel.md) · [其他平台的 QQ 音樂參考](../qq-music-deployment.md) · [路由測試](../../project/vercel-deployment.test.cjs)
