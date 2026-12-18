# 從原始碼啟動 Docker 本機測試環境

**繁體中文** · [English](docker-local.en.md) · [日本語](docker-local.ja.md) · [한국어](docker-local.ko.md)

本指南用原始碼建置本機 Web 與同步測試環境，不下載上游維護者發布的映像，也不代表本發行版已有可下載的 Docker 發行成品。Cloudflare 託管與 Docker 為不同部署；本機資料不會同步到 Folia One。

## 在獨立 Docker 環境執行

需要 Docker Engine、Compose v2、OpenSSL 和 curl。從儲存庫根目錄執行，使用與日常服務分開的測試環境。Web 與同步端點都只繫結 `127.0.0.1`。若連接埠已占用，先更換 `FOLIA_HTTP_PORT` 或 `FOLIA_SYNC_PORT`，並用對應新連接埠檢查。不要修改或關閉既有容器。

```bash
export FOLIA_IMAGE_NAMESPACE=folia-local
export SYNC_TOKEN="$(openssl rand -hex 32)"
export FOLIA_HTTP_BIND=127.0.0.1 FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_HTTP_PORT=18080 FOLIA_SYNC_PORT=13000
export FOLIA_SYNC_DATA_DIR="$(mktemp -d)"

folia_compose() {
  docker compose -p folia-local-check \
    -f deploy/docker/compose.yaml -f deploy/docker/compose.build.yaml "$@"
}

folia_compose config --quiet
folia_compose build
folia_compose up -d --wait
folia_compose ps
curl --fail --silent --show-error http://127.0.0.1:18080/healthz
curl --fail --silent --show-error http://127.0.0.1:18080/api/healthz
curl --fail --silent --show-error http://127.0.0.1:13000/health
```

## 確認與停止

成功時可在同一臺電腦透過 `http://127.0.0.1:18080` 開啟網頁。健康檢查不是音源登入或播放測試。結束後在同一個 shell 執行以下指令；不刪除磁碟資料或 Docker 磁碟區。同步資料寫入本輪建立的暫存目錄；有要保留的資料請先備份。

```bash
folia_compose down
```

## 部署邊界

只有 Web 閘道和獨立同步服務映射到主機。Web API、QQ、酷狗不需要各自對外開埠。請勿把測試用的 HTTP 服務直接公開，也不要把同步權杖、API 金鑰或部署環境檔交給版本控制。本指南以原始碼中的 Compose 與測試腳本為準；完整參考仍包含上游歷史資訊。

[Compose 主設定](../../deploy/docker/compose.yaml) · [本機建置覆寫](../../deploy/docker/compose.build.yaml) · [完整 Docker 參考](../../deploy/docker/README.md) · [Cloudflare 指南](../../deploy/web/CLOUDFLARE_MIGRATION.md)
