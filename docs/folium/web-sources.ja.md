# 外部ウェブ音源モジュール（ウェブ版・Docker）

[繁體中文](web-sources.md) · [English](web-sources.en.md) · **日本語** · [한국어](web-sources.ko.md)

ウェブ版ではデスクトップ用モジュールを実行しません。サイトの管理者がビルドまたはデプロイ時に V1 の ES モジュールを追加できます。デスクトップ版については音源モジュールのガイドを参照してください。

[Folium sources](sources.md) · [Cloudflare](../../deploy/web/CLOUDFLARE_MIGRATION.md) · [Docker](../../deploy/docker/README.md)

## デプロイ設定

静的ホスティングと Cloudflare ではビルド時の JSON 配列を使用します。変更後は再ビルドしてください。以下の URL は例示用です。

```env
VITE_FOLIA_WEB_SOURCES=[{"module":"https://source.example/_folia/web.mjs","apiBase":"https://source.example"}]
```

Docker の `FOLIA_EXTRA_SOURCES=<id>=<upstream>` は `/runtime-config.js` に `webSources` を設定し、`/<id>/` をサービスに中継します。サービスでは `/_folia/web.mjs` を提供します。Docker の設定がビルド設定より先に評価され、同じモジュール URL は最初の項目が有効です。`module` はページ相対パスまたは HTTP(S) URL、`apiBase` は同一オリジンの絶対パスまたは絶対 HTTP(S) URL です。`//host` は使用できず、末尾のスラッシュは削除されます。

## モジュール仕様 V1

```ts
export const foliaWebSource = 1;
export const manifest = { /* mod.json */ };
export const locales = { en: { /* ... */ } };
export function createSource(env) { /* FoliumSourceDef or FoliumSourceDef[] */ }
```

マニフェストはデスクトップ版の `mod.json` と同様です。`id`、`name`、`version` と一件以上の `sources` を指定します。モジュール ID は `[a-z0-9][a-z0-9-]*`、音源 ID は `[A-Za-z0-9][A-Za-z0-9_-]{0,63}` に従い、モジュールの接頭辞を付けません。音源名は文字列または言語別マップで、`requires` と `keepForMatching` は任意です。簡体字から繁体字は自動生成されないため、言語データを個別に用意します。

`createSource(env)` は音源定義または配列を返します。ID はマニフェストに必要で、一件でも不正ならそのモジュールは登録されません。`env` は `modId`、`text`、`translate`、`error`、`isPureMusicText`、`pageStore`、`web.apiBase` を提供します。デスクトップのメインプロセスがないため、`env.call` は使用できません。

[Types](api.md#foliumsourcedef) · [Loader](../../src/services/onlineMusic/web/externalWebSources.ts) · [Configuration parser](../../src/services/onlineMusic/web/externalWebSourceConfig.ts)

## 読み込み・トラブル対応・権限

各モジュールは並行して読み込み、個別の上限は 15 秒です。設定順に登録し、起動やセッションの復元では最大 3 秒待ちます。一項目の失敗は他に影響しません。`[ExternalWebSources]` ログを確認してください。既存または同梱されている ID との重複はできません。

依存関係を同梱し、HTTPS サイトでは HTTPS モジュールを使用します。クロスオリジンではモジュールと API の双方でサイトのオリジンを許可し、モジュールは JavaScript の MIME タイプで返します。CSP を使用する場合は `script-src` と `connect-src` に必要なオリジンだけ許可します。ZIP や強制ダウンロードの添付ファイルはモジュール URL として使えません。

外部モジュールはページ内で動作し、ページが読み取れるローカルデータにアクセスできます。デスクトップのサンドボックスとは異なるため、確認済みの信頼できるモジュールのみを使用し、フロントエンドのビルド変数に認証情報を入れないでください。

## 匿名の歌詞フォールバック

同一オリジンの `/api/lyric-proxy` を使います。Cloudflare Pages では関連付けた Folia Worker に転送し、静的ファイルのみのホスティングには含まれません。ウェブの既定は QQ Music と KuGou、デスクトップと Docker は NetEase も含みます。`FOLIA_LYRIC_FALLBACK_PLATFORMS` を指定する場合は、ビルドとバックエンドで同じ値（カンマ区切り、空なら無効）にし、対象音源の曲 ID はホストの形式に合わせます。
