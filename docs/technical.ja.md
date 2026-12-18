# Folia の開発、構成、デプロイ

[繁體中文](technical.md) · [English](technical.en.md) · **日本語** · [한국어](technical.ko.md)

本書は独立配布版 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) に適用されます。実際に提供されている成果物は [Folia Releases](https://github.com/Chancecmh1019/Folia/releases) で確認してください。公開済みのプレビューはウェブのフロントエンド用アーカイブです。この配布版の安定したデスクトップ・モバイル用インストーラーは未公開です。上流のチャンネル、AUR パッケージ、デプロイボタン、ダウンロード先は本配布版には適用されません。

## ソースから開発する

[.nvmrc](../.nvmrc) に記載された Node.js 24 を使用し、リポジトリのルートで実行します。スクリプトの定義は [package.json](../package.json) を参照してください。

```bash
npm ci --ignore-scripts
npm run dev
```

変更後は[コントリビューションガイド](../CONTRIBUTING.ja.md)に従って型とテストを確認してください。ウェブ版をビルドし、ローカルで確認するには以下を実行します。

```bash
npm run build
npm run preview
```

`npm run preview` はローカル確認用です。ウェブ版を配信するには、確認済みのリビジョンからビルドした `dist/` を静的サイトとして提供します。この操作だけでは、音源サービスや API は起動せず、GitHub Release も作成されません。Cloudflare の API 機能を利用する場合は、[Cloudflare へのデプロイ](../deploy/web/CLOUDFLARE_MIGRATION.md) とサーバー側のエントリーポイントを別途確認してください。静的ファイルを配置するだけでは有効になりません。

## 音源と環境設定

設定項目は[環境設定の例](../.env.example)を参照してください。音源の画面が表示されても、サービスに接続しているとは限りません。

| 変数 | 用途と条件 |
| --- | --- |
| `VITE_KUGOU_API_BASE`、`VITE_QQ_API_BASE` | 任意のウェブ API の接続先。到達可能で、利用が許可されたサービスが必要です。 |
| `VITE_FOLIA_WEB_SOURCES` | 任意の外部音源モジュール一覧。ブラウザー内で実行されるため、確認済みで信頼できるものだけを読み込みます。 |
| `GEMINI_API_KEY`、`OPENAI_API_KEY` | 任意のサーバー側キー。`VITE_*`、フロントエンドのアーカイブ、バージョン管理、公開ログに入れないでください。 |

[ウェブ音源モジュール](folium/web-sources.ja.md)、[QQ Music のデプロイ資料](qq-music-deployment.md)、[Docker 技術資料](../deploy/docker/README.md)を参照してください。詳細資料は個別に確認が必要です。本配布版がホストする音源、イメージ、公開サービスが提供済みであることを示すものではありません。

## デスクトップ開発、連携、リリース

依存関係を準備したうえで `npm run dev:electron` を実行すると開発環境を起動できます。インストーラーではありません。デスクトップのパッケージ化には、独立した識別子、データの分離、共存の検証が必要です。ウェブ版の検証では代替できません。自動更新は無効です。[リリース方針](release-policy.ja.md)と [macOS の安全性ガイド](desktop/macos-app-damaged.ja.md)を参照してください。

`npm run stage:client` でローカルの [Stage API テストクライアント](../test/manual/stage-client/README.md)を開けます。Electron の[歌詞 API](lyric-api.ja.md)を有効にすると、ローカルで `GET http://127.0.0.1:32109/v1/lyric` を利用できます。未検証のローカルインターフェースをインターネットに公開しないでください。Linux のパネルやウィンドウ規則は、上流のウィンドウクラスを流用せず、実際のビルドと識別子で確認してください。

## 主なコードの参照先

| 分野 | パス |
| --- | --- |
| アプリ、プレーヤー、キュー | `src/App.tsx`、`src/components/app/playback/` |
| 設定、コマンドパレット、表示言語 | `src/components/modal/settings/`、`src/components/command-palette/`、`src/i18n/` |
| 歌詞とビジュアライザー | `src/utils/lyrics/`、`src/components/visualizer/` |
| ローカル楽曲、トランジション、音源 | `src/services/localMusicService.ts`、`src/services/automix/`、`sources/` |
| デスクトッププロセスと配布 | `electron/`、`build/`、`packaging/` |

文書は四言語です。アプリのロケールは別途維持し、この文書の移行で簡体字中国語を削除することはありません。

[以前の開発文書](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/technical.md)には、上流の連携や Linux のウィンドウ規則の履歴が残っています。本配布版の現在のダウンロード、更新、デプロイ手順ではありません。
