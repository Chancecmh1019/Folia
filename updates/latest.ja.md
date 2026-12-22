# Folia v0.0.1-dev.5

Folia v0.0.1-dev.4 から v0.0.1-dev.5 への変更点です。

## 新機能

- `feat(updates):` Notify and download desktop updates
  デスクトップ版は対象の更新を定期的に確認し、インストーラーをバックグラウンドでダウンロードして SHA-256 を検証できます。インストールは手動です。
- `feat(ytm):` Add redacted sign-in diagnostics
  Cookie やトークンを表示せずにログイン状態を確認できます。ログイン方針は変更していません。
- `feat(docs):` Refresh the four-language project pages
  英語・繁体字中国語・日本語・韓国語の README を刷新し、ライト・ダーク用の画像とガイド・ダウンロードへの導線を整えました。

## 修正内容

- `fix(library):` Localize YouTube Music library labels
  カード、ショートカット、コレクション見出しで「アップロード」と「高く評価した音楽」が画面の言語に従います。ユーザー作成のプレイリスト名は保持し、ほかのサービスのクラウド領域とは区別します。
- `fix(ytm):` Keep library and saved Mixes tied to the signed-in account
  ライブラリの読み込みとプレイリストのページ管理をアカウントごとに分け、再起動後に保存済みのミックスを開く前に元のアカウントを確認します。実アカウントでのパーソナライズは未確認です。
- `fix(ytm):` Revalidate restored private uploads
  非公開のアップロード曲を開き直す際に、現在のアカウントのアップロード一覧をページごとに確認します。実アカウントでの再生は未確認です。
- `fix(backup):` Preserve legacy Ponder backup data
  バックアップと復元で旧版の Ponder 設定を保持します。
- `fix(desktop):` Register existing metadata and language settings
  デスクトップ版の既存メタデータ用チャンネルと、メタデータの言語設定を登録しました。
- `fix(i18n):` Align Traditional Chinese tool messages and documentation
  開発ツールの診断と課題の振り分け返信の繁体字中国語を整え、ソースマニフェストのテストを表示文言に合わせました。
- `fix(sync):` Update the optional sync server dependency
  オプションの同期サーバーを Hono 4.13.26 に固定しました。プレーヤーの配布物に同期サービスは追加していません。

## 対象プラットフォーム

- `scope(release):` Keep platform and account limits explicit
  Windows x64、macOS Apple シリコン、Linux x64、ウェブが対象です。ゲストでの YouTube Music 再生や無人インストールは追加していません。
