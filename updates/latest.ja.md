# Folia v0.0.1-dev.4

YouTube Music の接続復旧、多言語の歌詞照合、ドキュメント、Folium モジュールの互換性を改善しました。

[v0.0.1-dev.3 → v0.0.1-dev.4](https://github.com/Chancecmh1019/Folia/compare/v0.0.1-dev.3...v0.0.1-dev.4)

## 新機能

- `feat(folium):` Support Folium 2.3 modules
  Folium 2.3 に対応し、ソース独自のログインフォームとウェブ版ソース API のバージョン確認を利用できます。署名と互換性の確認は従来どおりです。
- `feat(docs):` Redesign the project and documentation entry points
  プロジェクトのトップページとドキュメントを刷新し、プレーヤー、配布ファイル、ガイド、クレジットを英語・繁体字中国語・日本語・韓国語で案内します。

## 修正

- `fix(ytm):` Add account-scoped playback actions for uploads
  デスクトップ版は現在のアカウントのライブラリに表示されたアップロード曲のみ再生を試み、YouTube Music プレーヤーを開く操作も利用できます。実アカウントでの再生は未確認です。
- `fix(ytm):` Make upload-list failures recoverable
  グリッド、Bravais、ターミナル風の表示では、一時的な読み込み失敗を空の一覧として扱いません。再試行すると、読み込み済みの曲を保持したまま失敗したページから再開します。
- `fix(ytm):` Verify session rejection before signing out
  別のアカウント確認で、ログインの失効と一時的な失敗を区別します。再試行は対象の読み取りに限定し、書き込みは再送しません。補助的な曲情報取得は失敗後に一時停止します。
- `fix(ytm):` Keep personal Mixes on the account route
  ログイン中のホームから取得した個人向けミックスはアカウント情報を保持し、確認に失敗した場合もゲスト向けの結果で置き換えません。
- `fix(ytm):` Honor catalog language and alternate artist credits
  曲情報の言語に日本語を指定すると日本語のカタログ設定を使用します。歌詞の照合では、同じ録音の別言語の曲名やアーティスト表記も試せます。
- `fix(lyrics):` Honor the QQ Only setting throughout lookup
  「QQ 音楽のみ」を選んだ場合、他のソースのキャッシュ済み歌詞を一瞬表示したり、QQ に一致する歌詞がないときに残したりしません。録音とバージョンの確認は維持します。
- `fix(i18n):` Polish Traditional Chinese and Folia diagnostics
  画面、同梱ソース、ツールの繁体字中国語表記を見直しました。ビルド診断は Folia の名称を表示し、調査用のリビジョン情報を保持します。

## 対象プラットフォーム

- `scope(release):` Separate four-platform release checks from live account tests
  対象は Windows x64、macOS Apple シリコン、Linux x64、ウェブ版です。ウェブ版にゲスト向け YouTube Music ストリーミングは追加しておらず、自動インストールは無効のままです。
