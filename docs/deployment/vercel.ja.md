# Folia のウェブ版を Vercel でホストする

[繁體中文](vercel.md) · [English](vercel.en.md) · **日本語** · [한국어](vercel.ko.md)

[Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) のウェブ版をビルドし、既存の API エントリーポイントを保持する設定です。デスクトップやモバイルのインストーラー、音楽アカウント、音源サービスは提供しません。

## GitHub に接続する

[Vercel のインポート画面](https://vercel.com/new/import)で、上流ではなく **Chancecmh1019/Folia** を選びます。対象ブランチに[この配布版の Vercel 設定](../../vercel.json)があることを確認してください。ルートは `public/` や `dist/` ではなくリポジトリのルートです。Node.js 24 と互換性のある環境を使用します。

GitHub へのプッシュやマージでは自動デプロイを行いません。コードは引き続き GitHub Actions で検証します。Web のプレビューやリリースが必要な場合は、接続済みの Vercel プロジェクトでコミットの完全な SHA を指定してデプロイし、環境とアクセス設定を確認してください。同じコミットをアクセス制限のあるプレビューで検証してから本番に昇格させます。初回インポートでは直ちにデプロイされることがあるため、事前にアクセス設定を確認してください。[Git デプロイ設定](https://vercel.com/docs/project-configuration/git-configuration)と[本番への昇格](https://vercel.com/docs/deployments/promoting-a-deployment)を参照してください。

## サービスとルーティング

`folia-one` は Vite でウェブサイトとガイドをビルド・配信します。Express の `folia-one-gateway` は同一オリジンの既存 QQ、歌詞、任意の AI ルートを処理します。QQ と歌詞のリクエストは、Vercel が実行時に注入する `FOLIA_WEB_API_URL` 経由で非公開の `folia-one-api` に転送されます。バインディングを手動設定したり `VITE_*` に含めたりしないでください。Windows の壁紙用プログラム、Docker バックエンド、同期サーバーは対象外です。有料 AI を有効にする前にサイトへのアクセスを制限してください。

## フロントエンドを先に確認する

最初は音源や AI のキーなしで画面とガイドを確認できます。未設定の音源は再生可能とは限りません。

保護されたプレビューで、サーバー環境変数 `FOLIA_KUGOU_CATALOG_ORIGIN` に利用許可のある HTTPS カタログサービスのオリジンを設定できます。パス、認証情報、クエリは含めないでください。`GET /api/kugou-catalog/search` は曲、アルバム、公開プレイリストの検索に対応します。認証情報は転送せず、ログイン、再生、歌詞には対応しません。完全版の音楽ソースの `VITE_KUGOU_API_BASE` には指定しないでください。 同じプレビューで `VITE_KUGOU_GUEST_CATALOG=true` を設定して再ビルドすると、既存の KuGou 検索画面でゲスト用カタログが使えます。既定では無効です。完全版の音楽ソースを設定している場合は、そちらが優先されます。

Vercel ゲートウェイで `FOLIA_KUGOU_GUEST_CATALOG=true` を設定するとゲスト検索が有効になり、`false` を設定すると無効になります。ゲートウェイの `/runtime-config.js` が公開するのはスイッチの状態だけで、カタログサービスの URL は公開しません。変更後はゲートウェイを再デプロイしてください。フロントエンドの再ビルドは不要です。カタログのオリジンが未設定または無効な場合は、ゲスト検索はオフのままです。

- KuGou：`VITE_KUGOU_API_BASE` には、到達可能で使用権限のある自分のサービスを指定できます。 同じサイトに認可済みの KuGou サービスがある場合は、`/runtime-config.js` の `musicApiBases.kugou` に `/api/kugou` のようなパスを設定できます。フロントエンドの再ビルドは不要です。この設定ではサービスは作成されません。認証情報や鍵は書かないでください。
- QQ Music：検証済みの API を指定するか、付属の Vercel ハンドラーを使う場合は `VITE_QQ_API_BASE=/api/qq` とし、`QQ_SESSION_SECRET` を Vercel のサーバー側に保存します。`/api/qq/...` がホームではなく API に届くことを確認してください。[QQ Music のデプロイ資料](qq-vercel.ja.md)を参照してください。
- AI 機能は任意です。`GEMINI_API_KEY` や `OPENAI_API_KEY` に `VITE_` を付けたり、GitHub や公開ログに記載したりしないでください。外部音源モジュールは確認済みのものだけを読み込みます。[環境設定の例](../../.env.example)を参照してください。

## デプロイを検証する

ホームを表示し、`/guide/index.html` で繁体字中国語、英語、日本語、韓国語を切り替え、プレーヤーへの移動を確認します。API を有効にした場合は、許可のあるアカウントで応答、ログイン、再生を確認します。画面が表示されても再生を確認したことにはなりません。本番 URL の公開は Preview の確認後に行ってください。

この手順は公開済みの URL があるという意味ではありません。`npm run build` と `npm run preview` ではローカルの確認のみ行えます。Vercel Functions の検証や公開は行いません。
