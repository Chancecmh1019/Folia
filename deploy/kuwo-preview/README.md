# 非常刀・酷我音樂：Folia Web 隔離驗收
根據非常刀 v5／溯音所用的 OIAPI 酷我公開線路，實作 Folium 外部網頁 V1 模組。不載入或執行上游腳本，不改 Folia 的原生播放器、佇列、歌詞回退、桌面版或正式站。
- 固定上游；搜尋以簽名選取資料帶回同一首歌。解析時再核對曲目 ID、標題、藝人、專輯、時長；不默默換歌。沒有跨來源許可就不直接播放。
- 預設不轉送媒體。只有受限測試站確認有權轉送後才設 `KUWO_PREVIEW_RELAY_AUTHORIZED=true`。啟用時只轉送指定 HTTPS 酷我媒體主機及短效簽名網址，不接受使用者指定的網址、不帶上游憑證、不追蹤重新導向。預覽站要求獨立的 HTTP Basic 測試密碼，不對未授權訪客開放。
- 因使用現有 `lyrics` 回退，這個模組不聲稱另有酷我歌詞或原版逐字同步。原播放器是否實播、拖曳、音訊分析和歌詞對齊須透過測試站驗收。
建置：
```sh
VITE_FOLIA_WEB_SOURCES='[{"module":"/_folia/kuwo-preview.mjs","apiBase":"/api/kuwo-preview"}]' npm run build
node --test deploy/kuwo-preview/provider.test.mjs
```
只用 `wrangler.kuwo-preview.jsonc` 部署到獨立測試 Worker；**不要用部署正式站的根設定**。將 `KUWO_PREVIEW_HOST` 設為預覽站主機，`KUWO_PREVIEW_SECRET` 存於獨立 Worker secret（至少 32 字元的隨機值）。另設定 `KUWO_PREVIEW_HTTP_AUTH` 為至少 24 字元的獨立測試密碼，使用者名稱為 `tester`。兩個 secret 必須不同；網頁不會收到簽名金鑰。正式站不會載入此模組。
