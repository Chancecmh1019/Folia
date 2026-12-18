# ソースから Docker のローカル検証環境を起動する

[繁體中文](docker-local.md) · [English](docker-local.en.md) · **日本語** · [한국어](docker-local.ko.md)

このガイドでは、このリポジトリからウェブ版と同期サービスをローカルビルドします。上流配布のイメージは取得せず、本配布版が Docker イメージを公開していることも意味しません。Cloudflare とは別の環境で、ローカルデータは Folia One と同期しません。

## 独立した Docker 環境で実行する

Docker Engine、Compose v2、OpenSSL、curl が必要です。既存サービスとは別の環境で、リポジトリのルートから実行してください。ウェブと同期のポートは `127.0.0.1` のみにバインドします。ポートが使用中なら `FOLIA_HTTP_PORT` または `FOLIA_SYNC_PORT` を変更し、確認先も合わせて変更してください。既存コンテナは触りません。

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

## 確認と停止

ヘルスチェック成功後、同じコンピューターで `http://127.0.0.1:18080` を開きます。音源の認証や再生のテストではありません。下のコマンドは同じシェルで実行し、ファイルや Docker ボリュームは削除しません。同期データは今回作成した一時ディレクトリに入ります。必要なデータはバックアップしてください。

```bash
folia_compose down
```

## 公開範囲

ホストにポートを割り当てるのはウェブゲートウェイと独立した同期サーバーだけです。Web API、QQ、KuGou を個別に公開する必要はありません。検証用 HTTP サービスやトークン、API キー、環境ファイルを公開しないでください。このガイドは現在の Compose ソースに基づき、詳細資料には上流の履歴情報も残っています。

[Compose の基本設定](../../deploy/docker/compose.yaml) · [ローカルビルドの上書き設定](../../deploy/docker/compose.build.yaml) · [Docker の詳細資料](../../deploy/docker/README.md) · [Cloudflare ガイド](../../deploy/web/CLOUDFLARE_MIGRATION.md)
