# 在本機自架 Folia 同步服務

**繁體中文** · [English](sync-local.en.md) · [日本語](sync-local.ja.md) · [한국어](sync-local.ko.md)

同步服務與 Folia One 網站分開運作，不會隨 Cloudflare 部署啟動。本指南使用 Docker Compose 和 SQLite，僅供同一台電腦存取。若需跨裝置連線，請另行設定受管控的私人網路或 HTTPS、存取限制與備份；不要移除本機綁定位址後直接對外開放。

## 啟動

先安裝 Docker Compose v2。在程式庫根目錄建立 `sync-server/.env`，填入 `SYNC_TOKEN`（建議使用密碼管理器產生至少 32 個隨機字元）。持有此權杖即可讀取及寫入同步資料。請勿提交或分享該檔案，並保留 `DASHBOARD_TOKEN` 未設定。以下指令適用於 Bash：

```bash
export FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_SYNC_PORT=13000
docker compose -f deploy/docker/compose.sync.yaml config --quiet
docker compose -f deploy/docker/compose.sync.yaml up --build -d
curl --fail http://127.0.0.1:13000/health
```

## 驗證

`/health` 回報正常只代表服務有回應，不代表已登入或有資料完成同步。請在同一台電腦的 Folia 同步設定填入 `http://127.0.0.1:13000` 及相同權杖，先用可捨棄的資料驗證上傳與還原。若無回應，先確認容器狀態與連接埠，不要把含憑證的設定或日誌貼到公開 Issue。

## 備份

以相同的 Compose 檔案執行 `stop` 停止服務，再備份整個 `sync-server/data/`（含 SQLite 附屬檔案，如果存在）。備份含有私人資料，請加密保存並在隔離環境驗證還原。這套服務的同步功能不能取代獨立備份。

[返回文件索引](../README.md)
