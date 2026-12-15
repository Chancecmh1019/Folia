# Folium の音源モジュールを開発する

[繁體中文](source-start.md) · [English](source-start.en.md) · **日本語** · [한국어](source-start.ko.md)

## 用途に合ったインターフェースを選ぶ

音源モジュールはデスクトップ版 Folia に新しい音源を登録します。有効な音源の検索や歌詞の読み取りだけなら `folium.omni` を使います。ウェブ用の音源を追加する場合は、デスクトップのエントリーではなく[ウェブ音源ガイド](web-sources.ja.md)に従ってください。

## オフラインのサンプルから始める

[完全なサンプルのマニフェスト](../../dev/folium/sample-source-full/mod.json)を確認してください。サンプルは合成音声とテストデータを使い、外部サービスやログインを必要としません。リポジトリのルートで下記のチェックを実行し、[デスクトップ開発手順](quickstart.ja.md)に従ってテスト環境で読み込みます。静的チェックでは再生は検証できません。

```bash
npm run folium:check dev/folium/sample-source-full
```

## 早期に登録し、失敗と空の結果を区別する

`mod.json` に `"folium": 2`、`client`、空ではない `sources` を指定します。`export default function activate(folium)` をエクスポートし、最初の非同期処理を待つ前に `folium.sources.register` を呼び出します。登録する音源 ID はマニフェストと一致させ、必要な標準機能のバージョンを `requires` に明記します。

該当データがないと確認できた場合だけ空の結果を返してください。通信エラー、タイムアウト、解釈できない応答は `folium.sources.error` で分類したエラーを投げ、一時的な失敗が歌詞なしとして記録されるのを防ぎます。

戻り値の型や各機能は[音源の契約](../../src/mods/folium/sources/contract.ts)と[詳細リファレンス](sources.md)を参照してください。
