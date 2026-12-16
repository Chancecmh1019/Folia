# Folia リポジトリ構成

[繁體中文](repository-layout.md) · [English](repository-layout.en.md) · **日本語** · [한국어](repository-layout.ko.md)

[ドキュメントの目次](README.ja.md)、[コントリビューションガイド](../CONTRIBUTING.ja.md)、[リリース方針](release-policy.ja.md)を参照してください。Web とデスクトップでは共通のインターフェースを使用します。

| 用途 | 場所 |
| --- | --- |
| 共通 UI・再生・歌詞 | [アプリケーション](../src/), [ブラウザーのエントリーポイント](../index.html) |
| 公開サイトのガイドと素材 | [公開用素材](../public/) |
| Web API とデプロイ | [API ハンドラー](../api/), [TypeScript API ソース](../api-ts/), [Vercel サービス](../deploy/vercel/), [セルフホスト用サービス](../deploy/docker/) |
| Windows・macOS・Linux | [Electron のプロセスとブリッジ](../electron/), [パッケージング](../packaging/), [ビルドツール](../build/) |
| Android | [ネイティブアプリと受け入れテスト](../native/android/) |
| 音源・プラグイン・ライブラリ | [音源](../sources/), [プラグイン](../mods/), [ライブラリ](../packages/), [共通コード](../shared/) |
| 開発とリリース | [開発ツール](../dev/), [テスト](../test/), [CI](../.github/workflows/), [要件とリリース検証](../project/), [二言語の更新情報](../updates/) |

Android アプリは共通の Web UI を使用しません。互換レイヤー、保存キー、ライセンス、著作者表示を維持してください。README の画像は[資料用メディア](media/)に、比較用の画像は[テスト素材](../test/fixtures/artwork-comparison/)に置き、公開サイトには含めません。[メンテナンスツール一覧](repository-layout.md#維護工具索引)も参照してください。
