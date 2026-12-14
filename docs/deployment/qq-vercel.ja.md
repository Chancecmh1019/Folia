# Vercel で QQ Music を有効にする

[繁體中文](qq-vercel.md) · [English](qq-vercel.en.md) · **日本語** · [한국어](qq-vercel.ko.md)

Folia One は QQ アカウントなしでもビルドできます。このガイドは管理者向けの同一オリジン音源設定で、ログインやサイト公開は行いません。デスクトップ版、Docker、Cloudflare は別の資料を参照してください。

## 設定方法

Vercel のウェブ版をデプロイした後、検証する環境で次のフロントエンド用ベース URL を設定し、再ビルドします。フロントエンドの変数に秘密情報を入れないでください。

```env
VITE_QQ_API_BASE=/api/qq
```

同じ環境にサーバー専用の `QQ_SESSION_SECRET` を設定します。QQ のアカウント、パスワード、ログイン Cookie ではなく、新規のランダムな値を使用してください。`VITE_` は付けず、コミット・公開ログ・スクリーンショットに含めないでください。プレビューと本番では異なる値にし、変更後に再デプロイします。`FOLIA_WEB_API_URL` は Vercel がゲートウェイに注入するため、手動設定は不要です。

## 設定、ログイン、再生の確認

権限のある Vercel アカウントで、自分のデプロイ先の `/api/qq/login/channels` を開きます。Folia のホームではなく JSON が返ります。`data.channels` と `data.configured` を確認してください。`configured: false` はサーバー設定が不足している状態で、`true` でもログインや再生が確認できたわけではありません。

Vercel では QQ のウェブログインと WeChat の QR ログインを利用でき、QQ Music アプリの QR スキャンには対応しません。設定後、権限のある検証用アカウントと再生可能な曲で、ログインと再生を別々に確認してください。実際の認証情報をテストデータや Issues に含めないでください。

ホームまたは 404 が出る場合は同一オリジンのルートとリビジョンを確認します。502・503 の場合は公開設定に変えず、ゲートウェイと非公開サービスを確認してください。`wechat` のみなら QQ ウェブログインを含むリビジョンか確認します。保護されたプレビューで十分です。

[Vercel の設定](vercel.ja.md) · [他の環境での QQ Music](../qq-music-deployment.md) · [ルートのテスト](../../project/vercel-deployment.test.cjs)
