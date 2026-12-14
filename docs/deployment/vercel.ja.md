# Folia のウェブ版を Vercel でホストする

[繁體中文](vercel.md) · [English](vercel.en.md) · **日本語** · [한국어](vercel.ko.md)

[Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) のウェブ版をビルドし、既存の API エントリーポイントを保持する設定です。デスクトップやモバイルのインストーラー、音楽アカウント、音源サービスは提供しません。

## GitHub に接続する

[Vercel のインポート画面](https://vercel.com/new/import)で、上流ではなく **Chancecmh1019/Folia** を選びます。対象ブランチに[この配布版の Vercel 設定](../../vercel.json)があることを確認してください。ルートは `public/` や `dist/` ではなくリポジトリのルートです。Node.js 24 と互換性のある環境を使用します。

| 項目 | 値 |
| --- | --- |
| Framework Preset | Vite |
| Install Command | `npm ci --ignore-scripts --include=dev` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

プレビュー前に Production Branch を確認してください。接続済みの別ブランチは Preview になります。初回インポートで **Deploy** を選ぶと本番デプロイが作成される場合があります。公開しない場合はビルドやリンク共有の前にアクセス設定を確認してください。[Git 連携](https://vercel.com/docs/git)と [Vite の公式資料](https://vercel.com/docs/frameworks/frontend/vite)を参照してください。

## サービスとルーティング

`folia-one` は公開の Vite サービスです。ブラウザーは同一オリジンの `/api/qq`、`/api/qq/…`、`/api/lyric-proxy` に接続し、`folia-one` のサーバー関数が非公開の `folia-one-api` に転送します。Vercel は実行時に `FOLIA_WEB_API_URL` を設定します。手動で設定したり `VITE_*` に含めたりしないでください。この構成では Windows の壁紙用プログラム、Docker バックエンド、同期サーバーをデプロイしません。有料 AI 機能を有効にする前にアクセスを制限してください。

## フロントエンドを先に確認する

最初は音源や AI のキーなしで画面とガイドを確認できます。未設定の音源は再生可能とは限りません。

- KuGou：`VITE_KUGOU_API_BASE` には、到達可能で使用権限のある自分のサービスを指定できます。
- QQ Music：検証済みの API を指定するか、付属の Vercel ハンドラーを使う場合は `VITE_QQ_API_BASE=/api/qq` とし、`QQ_SESSION_SECRET` を Vercel のサーバー側に保存します。`/api/qq/...` がホームではなく API に届くことを確認してください。[QQ Music のデプロイ資料](../qq-music-deployment.md)を参照してください。
- AI 機能は任意です。`GEMINI_API_KEY` や `OPENAI_API_KEY` に `VITE_` を付けたり、GitHub や公開ログに記載したりしないでください。外部音源モジュールは確認済みのものだけを読み込みます。[環境設定の例](../../.env.example)を参照してください。

## デプロイを検証する

ホームを表示し、`/guide/index.html` で繁体字中国語、英語、日本語、韓国語を切り替え、プレーヤーへの移動を確認します。API を有効にした場合は、許可のあるアカウントで応答、ログイン、再生を確認します。画面が表示されても再生を確認したことにはなりません。本番 URL の公開は Preview の確認後に行ってください。

この手順は公開済みの URL があるという意味ではありません。`npm run build` と `npm run preview` ではローカルの確認のみ行えます。Vercel Functions の検証や公開は行いません。
