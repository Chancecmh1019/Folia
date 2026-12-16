<p align="center">
  <img src="https://github.com/user-attachments/assets/b5d0e863-48be-497b-b0e9-4bd8d8ce9bf0" alt="Folia プロジェクトバナー" width="100%">
</p>

<h1 align="center">Folia</h1>
<p align="center"><strong>歌詞を中心に、音楽体験を再構築する。</strong></p>
<p align="center">没入型歌詞プレーヤー、個人音楽ライブラリ、拡張可能な音源アーキテクチャ。</p>

<p align="center">
  <a href="README.md">繁體中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a>
</p>

<p align="center">
  <a href="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml"><img src="https://github.com/Chancecmh1019/Folia/actions/workflows/distribution-checks.yml/badge.svg?branch=main" alt="CI 状態"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="AGPL-3.0 ライセンス"></a>
  <a href="https://github.com/Chancecmh1019/Folia/releases"><img src="https://img.shields.io/badge/releases-GitHub-24292f" alt="リリース"></a>
</p>

**独立メンテナンス版。** 本リポジトリは [Chancecmh1019](https://github.com/Chancecmh1019) が保守し、[chthollyphile/folia-major](https://github.com/chthollyphile/folia-major) を基に開発されています。元の Git 履歴、著作権表示、貢献者情報、AGPL-3.0 ライセンスを継承しています。上流プロジェクトの公式リリースや承認を意味するものではありません。

## Folia について

Folia は、同期歌詞、全画面の視覚表現、音楽再生を一つの体験にまとめたプレーヤーです。Electron によるデスクトップアプリケーションとセルフホスト可能な Web アプリケーションを含み、Folium 拡張機構によって音源、歌詞機能、視覚コンポーネントを拡張できます。

本配布版では、再生の信頼性、歌詞の照合精度、性能、多言語対応、元の Folia のユーザーデータに干渉しない独立したインストールと更新機構を重視します。機能の提供状況は、計画ではなく検証済みのビルドとリリース記録に基づきます。

## ダウンロードと提供状況

**本配布版の正式な配布元は [Chancecmh1019/Folia Releases](https://github.com/Chancecmh1019/Folia/releases) のみです。** 上流版や第三者のインストーラーは本配布版とは別のものです。

| 対象 | 現在の状況 |
| --- | --- |
| Web | [Folia One](https://foliamusic-one.vercel.app/) を利用するか、[v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4) からフロントエンドを取得できます。 |
| Windows | デスクトップ実装と検証ワークフローあり。一般配布用インストーラーは個別の受け入れ試験が必要 |
| macOS | デスクトップ実装あり。本配布版のインストーラーは未公開 |
| Linux | デスクトップ実装あり。本配布版のパッケージは未公開 |
| Android | ネイティブ版は開発・検証段階 |
| iOS | ローカル再生の検証からネイティブ版の開発を再開。インストーラーは未公開 |

今後の安定版とプレリリースは、**Web、Windows、macOS、Linux、Android、iOS** を同じバージョンとソースリビジョンで検証し、同時に配布します。詳細は[リリースポリシー](docs/release-policy.ja.md)をご覧ください。

## 主な機能

- **没入型歌詞表示。** 同期歌詞、視覚スタイル、カスタマイズ可能な再生画面。単語単位の同期精度は歌詞ソースとデータに依存します。
- **複数の音楽ソース。** 上流からローカル音源、QQ Music、Kugou、Navidrome などの構造を継承しています。デスクトップ拡張には YouTube Music なども含まれます。利用可否は認証、サービス規約、バージョンによって異なります。
- **ローカルライブラリ。** ローカル音声と関連する歌詞ファイルを読み込めます。高度な操作や OS 権限についてはプラットフォーム別の検証が必要です。
- **Folium 拡張。** 音源、再生画面、視覚コンポーネントを拡張できます。
- **レスポンシブな操作画面。** 4 言語の入門ガイドはスマートフォン、タブレット、デスクトップ相当のブラウザー幅で検証済みです。Android ネイティブ版の完成を意味しません。

<p align="center"><img src="docs/media/visualizer.png" alt="Folia の歌詞ビジュアライザー" width="88%"></p>

## はじめに

**ウェブプレビュー：** [Folia One](https://foliamusic-one.vercel.app/) を開くか、[v0.0.1-web.preview.4](https://github.com/Chancecmh1019/Folia/releases/tag/v0.0.1-web.preview.4) からフロントエンドをダウンロードできます。アーカイブには音源バックエンドや認証サービスは含まれません。

**ウェブ版を自分で配信する：** [Vercel デプロイガイド](docs/deployment/vercel.ja.md)をご覧ください。

**入門ガイド：** [繁體中文](public/guide/index.html) · [English](public/guide/en.html) · [日本語](public/guide/ja.html) · [한국어](public/guide/ko.html)。

**ソースからの開発：** Node.js 24 以降が必要です。依存関係のインストール処理を確認したうえで、`npm ci`、`npm run typecheck`、`npm run test:unit`、`npm run build` を実行します。ネイティブパッケージには OS ごとのツールチェーンが必要です。現行の安全検証ゲートを回避しないでください。

技術資料：[アーキテクチャ](docs/technical.ja.md) · [ローカルライブラリ](docs/local-library-management.ja.md) · [Folium API](docs/folium/api.md)。

## 更新とリリースノート

デスクトップ版には GitHub Release を使った更新確認の実装と、アプリ内のリリースノート画面があります。ただし、**本配布版の自動更新は現在無効**です。インストール識別子、署名、更新メタデータ、インストールと復旧の検証が完了するまで有効化しません。アプリ内の説明は現在バージョンに紐付く固定データです。新バージョンの公開前には各言語の内容を必ず同期させます。

[リリース一覧](https://github.com/Chancecmh1019/Folia/releases) · [繁體中文の開発記録](updates/latest.zh-TW.md) · [English updates](updates/latest.en.md) · [リリースポリシー](docs/release-policy.ja.md)。

## 開発への参加

再現可能な不具合報告、互換性の検証、多言語対応、テスト済みの改善を歓迎します。投稿前に [コントリビューションガイド](CONTRIBUTING.ja.md)と[文書索引](docs/README.ja.md) を確認してください。外部 Issue、Pull Request、添付ファイル、コードは安全性の確認対象です。Cookie、Token などの機密情報を公開しないでください。

変更には明確な根拠と検証が必要です。計画段階の機能を提供済みとして扱いません。

## 元のプロジェクトとライセンス

Folia は [chthollyphile](https://github.com/chthollyphile) と[上流の貢献者](CONTRIBUTORS.md)によって開発されました。本配布版はその成果と Git 履歴を継承し、敬意を表します。元の著作権表示と第三者ライセンスを保持します。

本リポジトリは [GNU Affero General Public License v3.0](LICENSE) に基づき配布されます。再配布、改変、ネットワーク経由のサービス提供では、ライセンスと対応するソースコード提供義務を遵守してください。
