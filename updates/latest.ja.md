# Folia v0.0.1-dev.6

Folia v0.0.1-dev.5 から v0.0.1-dev.6 への変更点です。

## 新機能

- `feat(visualizer):` Compose bilingual lyrics in Director
  6 種類の対訳歌詞スタイルを任意で選択できます。サビのレイアウトを維持し、ポスター画像を保存したり、歌詞を含まない構成を共有したりできます。

## 修正

- `fix(ytm):` Keep Mixes and radio on the signed-in account
  復元した Mix リンクと曲のラジオにログイン中のアカウントを使用し、ゲストのキューで置き換えません。実アカウントでのパーソナライズは未検証です。
- `fix(ytm):` Keep redacted session evidence across restarts
  再起動後も機密情報を除いたログイン・復旧履歴を保持し、短時間の重複を抑えます。不明な応答が続く場合はログインし直すよう案内し、ログアウトとは判定しません。
- `fix(ytm):` Keep private uploads out of shared track caches
  非公開アップロードを共通の曲キャッシュに保存せず、曲名から音声の拡張子とファイル名形式の番号を取り除きます。実アカウントでの再生は未検証です。
- `fix(lyrics):` Match lyrics across catalog languages without changing recordings
  同じ曲の日本語と英語の別表記を試し、音源のバージョンを確認します。再生時と先読み時には同じ照合処理を使用します。
- `fix(sources):` Clarify source build and packaging errors
  音源のビルドとパッケージ作成時に、依存関係の不足、無効なエントリーポイント、サイズ制限を英語で表示します。照合の仕様もテストと Folium 文書に反映しました。
- `fix(ponder):` Report cycles in derived anchors
  Ponder の派生アンカーが循環参照するとき、関連するアンカーの順序を表示します。

## 対象プラットフォーム

- `scope(release):` Keep platform and account limits explicit
  対象は Windows x64、Apple シリコン搭載 Mac、Linux x64、Web です。YouTube Music のゲスト再生や無人インストールは追加されません。
