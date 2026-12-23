# Folia v0.0.1-dev.6

Folia v0.0.1-dev.5 から v0.0.1-dev.6 への変更点です。

## 新機能

- `feat(visualizer):` Compose bilingual lyrics in Director
  6 種類のスタイルから選び、ポスターを保存したり、歌詞を含まない構成を共有したりできます。

## 修正

- `fix(sources):` Clarify source build and packaging errors
  音源のビルドとパッケージ作成時に、依存関係の不足、無効なエントリーポイント、サイズ制限を英語で表示します。

- `fix(ytm):` Keep restored mixes on the signed-in account
  復元した Mix とラジオで現在のアカウントを使用し、応答が不明な場合はログインを維持します。機密情報を除いた診断記録を確認できます。

- `fix(lyrics):` Check recording editions across catalog languages
  同じ録音の日本語と英語の情報を照合し、アップロードした曲名から音声ファイルの拡張子を除きます。
