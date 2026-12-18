# Folia 同期サーバーをローカルで運用する

[繁體中文](sync-local.md) · [English](sync-local.en.md) · **日本語** · [한국어](sync-local.ko.md)

同期サーバーは Folia One とは別のサービスで、Cloudflare にデプロイしても起動しません。この手順では Docker Compose と SQLite を使用し、同じコンピューターからのみ接続できます。別の端末から接続する場合は、管理されたプライベートネットワークまたは HTTPS、アクセス制御、バックアップを別途設定してください。ループバックの指定を外すだけで公開しないでください。

## 起動

Docker Compose v2 をインストールします。リポジトリのルートから `sync-server/.env` を作成し、パスワードマネージャーで生成した 32 文字以上のランダムな文字列を `SYNC_TOKEN` に設定します。このトークンがあれば同期データを読み書きできます。ファイルをコミットまたは共有せず、`DASHBOARD_TOKEN` は未設定にしてください。以下は Bash 用のコマンドです。

```bash
export FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_SYNC_PORT=13000
docker compose -f deploy/docker/compose.sync.yaml config --quiet
docker compose -f deploy/docker/compose.sync.yaml up --build -d
curl --fail http://127.0.0.1:13000/health
```

## 確認

`/health` の応答はサービスの稼働確認であり、認証やデータの転送を確認するものではありません。同じコンピューター上の Folia の同期設定に `http://127.0.0.1:13000` と同じトークンを入力し、破棄できるデータでアップロードと復元を試してください。応答しない場合はコンテナの状態とポートを確認してください。認証情報を含む設定やログを公開 Issue に投稿しないでください。

## バックアップ

同じ Compose ファイルを指定して `stop` でサービスを停止し、SQLite の補助ファイルも含めて `sync-server/data/` ディレクトリ全体をバックアップします。バックアップは暗号化し、分離した環境で復元を確認してください。同期は独立したバックアップの代わりにはなりません。

[ドキュメント一覧](../README.ja.md)
